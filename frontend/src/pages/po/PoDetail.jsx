import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import LineItemsEditor, { newLine } from "../../components/LineItemsEditor";
import {
  Alert,
  Button,
  Card,
  ExportButtons,
  Field,
  Info,
  Loading,
  PageHeader,
  StatusBadge,
  Stepper,
  Table,
  Timeline,
  inputClass,
} from "../../components/ui";
import { Icon } from "../../components/icons";
import { useAuth } from "../../context/AuthContext";
import api from "../../lib/api";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQty,
  todayISO,
} from "../../lib/format";
import { useApi, useItems } from "../../lib/hooks";
import { bahanInfo } from "../../lib/items";
import { useDocument } from "../../lib/useDocument";
import PaymentSection from "./PaymentSection";
import ReceiveModal from "./ReceiveModal";
import { toast } from "../../lib/toast";
import DateInput from "../../components/DateInput";
import { promptDialog } from "../../lib/dialog";

const emptyForm = () => ({
  vendor_id: "",
  order_date: todayISO(),
  expected_date: "",
  note: "",
  rows: [newLine()],
});
const toForm = (d) => ({
  vendor_id: d.vendor?.id || "",
  order_date: d.order_date,
  expected_date: d.expected_date || "",
  note: d.note || "",
  rows: d.items.map((i) =>
    newLine({
      item_id: i.item_id,
      quantity: String(i.quantity),
      unit_price: String(i.unit_price ?? ""),
      note: i.note || "",
      name: i.name,
      unit: i.unit,
      info: bahanInfo(i),
    }),
  ),
});
const toPayload = (f) => ({
  vendor_id: f.vendor_id || null,
  order_date: f.order_date,
  expected_date: f.expected_date || null,
  note: f.note || null,
  items: f.rows
    .filter((r) => r.item_id || r.quantity !== "")
    .map((r) => ({
      item_id: r.item_id,
      quantity: r.quantity,
      note: r.note || null,
    })),
});

const STEPS = [
  "Purchasing membuat PO",
  "Approval Finance",
  "Kirim ke vendor",
  "Barang diterima gudang",
];
const stepIndex = {
  draft: 0,
  pending_approval: 1,
  rejected: 1,
  approved: 2,
  sent: 3,
  partially_received: 3,
  received: 4,
  closed: 4,
};

export default function PoDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const prId = params.get("pr");
  // PO baru pengganti PO yang ditolak Finance: vendor, estimasi tiba & catatan diisi dari PO lama.
  const fromId = params.get("from");
  const { user } = useAuth();
  const navigate = useNavigate();
  const [receiving, setReceiving] = useState(false);

  const d = useDocument({
    id,
    endpoint: "/purchase-orders",
    route: "/po",
    emptyForm,
    toForm,
    toPayload,
    createExtra: prId ? { purchase_requisition_id: Number(prId) } : undefined,
  });
  const { doc, form, setForm, editing, isNew } = d;

  // PO baru dari PR: barang & jumlah dari PR, harga dari master barang
  const pr = useApi(isNew && prId ? `/purchase-requisitions/${prId}` : null)
    .data?.data;
  const fromPo = useApi(isNew && fromId ? `/purchase-orders/${fromId}` : null)
    .data?.data;

  // Barang & vendor mengikuti gudang tujuan PO
  const whId = doc?.warehouse?.id || pr?.warehouse?.id || null;
  const items = useItems(whId);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const vendors =
    useApi(user.role === "logistic" || !whId ? null : "/vendors", {
      warehouse_id: whId,
    }).data?.data || [];
  useEffect(() => {
    if (!pr || !items.length) return;
    setForm((f) => ({
      ...f,
      note: f.note || `Berdasarkan ${pr.number}`,
      rows: pr.items.map((i) =>
        newLine({
          item_id: i.item_id,
          quantity: String(i.quantity),
          note: i.note || "",
        }),
      ),
    }));
  }, [pr, items, setForm]);
  useEffect(() => {
    if (!fromPo) return;
    setForm((f) => ({
      ...f,
      vendor_id: fromPo.vendor?.id || f.vendor_id,
      expected_date:
        fromPo.expected_date && fromPo.expected_date >= todayISO()
          ? fromPo.expected_date
          : f.expected_date,
      note: fromPo.note || f.note,
    }));
  }, [fromPo, setForm]);

  if (isNew && !prId) {
    return (
      <Card>
        <Alert kind="info">
          PO dibuat dari PR. Buka PR yang menunggu, lalu klik “Buat PO dari PR
          ini”.
        </Alert>
        <Link
          to="/pr?status=submitted"
          className="inline-flex items-center gap-1 link"
        >
          Lihat PR yang menunggu
          <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2} />
        </Link>
      </Card>
    );
  }
  if (d.loading)
    return (
      <Card>
        <Loading />
      </Card>
    );
  if (!isNew && !doc)
    return (
      <Card>
        <Alert>{d.message?.text}</Alert>
        <Link to="/po" className="link">
          ← Kembali
        </Link>
      </Card>
    );

  const can = doc?.can || {};
  const prices = isNew || can.view_prices;
  const editable = isNew || (can.update && editing);
  // Hanya Purchasing yang mengubah PO (vendor/tanggal/catatan). Barang & jumlah selalu terkunci sesuai PR.
  // Harga selalu harga master barang (diisi Admin) dan tidak bisa diubah di PO.
  // Saat mengisi/mengedit, tampilkan harga master terkini (BE memakai harga itu saat menyimpan);
  // selain itu tampilkan harga yang tersimpan di PO.
  const rowPrice = (r) =>
    editable ? (byId[r.item_id]?.price ?? null) : Number(r.unit_price);
  const busy = d.busy !== "";
  const total = form.rows.reduce(
    (s, r) => s + (Number(r.quantity) || 0) * (rowPrice(r) || 0),
    0,
  );
  const docLine = (itemId) =>
    doc?.items?.find((i) => i.item_id === Number(itemId));
  const onError = (t) => d.setMessage({ kind: "error", text: t });

  const reject = async () => {
    const note = await promptDialog({
      title: "Tolak PO ini?",
      message:
        "PO dibatalkan dan menjadi arsip. Purchasing akan membuat PO baru dari PR yang sama, atau mengembalikan PR ke Logistic bila jumlah / jenis barang perlu direvisi. Catatan Anda menjadi acuan perbaikannya.",
      label: "Alasan ditolak / hal yang perlu diperbaiki",
      placeholder: "mis. jumlah beras terlalu banyak untuk kebutuhan minggu ini",
      tone: "danger",
      icon: "x",
      confirmText: "Tolak PO",
    });
    if (note === null) return;
    d.action("reject", "reject", {
      body: { note },
      ok: "PO ditolak. Purchasing sudah diberi tahu.",
    });
  };
  const returnPr = async () => {
    const pr = doc.purchase_requisition;
    const note = await promptDialog({
      title: `Kembalikan ${pr.number} ke Logistic?`,
      message:
        "Logistic akan merevisi PR (jumlah / jenis barang) lalu mengirimkannya kembali kepada Anda untuk dibuatkan PO baru.",
      label: "Hal yang perlu direvisi Logistic",
      defaultValue: doc.rejection_note ? `Ditolak Finance: ${doc.rejection_note}` : "",
      tone: "warning",
      icon: "pencil",
      confirmText: "Kembalikan ke Logistic",
    });
    if (note === null) return;
    d.run("return_pr", async () => {
      await api.post(`/purchase-requisitions/${pr.id}/return`, { note });
      d.apply((await api.get(`/purchase-orders/${id}`)).data.data);
      toast(`${pr.number} dikembalikan ke Logistic untuk direvisi.`);
    });
  };
  const close = async () => {
    const note = await promptDialog({
      title: "Tutup PO? (khusus Admin)",
      message:
        "Gunakan hanya bila mendesak, mis. vendor tidak bisa mengirim sisa barang. PO yang ditutup tidak bisa menerima barang lagi dari vendor, dan sisanya tidak lagi tercetak sebagai PO terbuka.",
      label: "Alasan PO ditutup",
      placeholder: "mis. vendor tidak bisa mengirim sisa barang",
      tone: "danger",
      icon: "lock",
      confirmText: "Tutup PO",
    });
    if (note === null) return;
    d.action("close", "close", { body: { note }, ok: "PO ditutup." });
  };

  const columns = [
    ...(prices
      ? [
          {
            label: "Harga satuan",
            className: "w-40",
            render: (r, i) => (
              <>
                {!r.item_id ? (
                  <span className="text-slate-400">—</span>
                ) : rowPrice(r) == null ? (
                  <span className="font-medium text-amber-600">
                    Belum diisi Admin
                  </span>
                ) : (
                  formatMoney(rowPrice(r))
                )}
                {d.errors[`items.${i}.unit_price`] && (
                  <p className="mt-1 text-xs text-red-600">
                    {d.errors[`items.${i}.unit_price`][0]}
                  </p>
                )}
              </>
            ),
          },
          {
            label: "Subtotal",
            className: "text-right whitespace-nowrap",
            render: (r) =>
              formatMoney((Number(r.quantity) || 0) * (rowPrice(r) || 0)),
          },
        ]
      : []),
    ...(!isNew && !editing && doc.receipts?.length
      ? [
          {
            label: "Diterima",
            className: "text-right",
            render: (r) => formatQty(docLine(r.item_id)?.quantity_received),
          },
          {
            label: "Sisa / selisih",
            className: "text-right whitespace-nowrap",
            render: (r) => {
              const rem = docLine(r.item_id)?.remaining ?? 0;
              return rem > 0 ? (
                <span className="text-amber-600">kurang {formatQty(rem)}</span>
              ) : rem < 0 ? (
                <span className="link">lebih {formatQty(-rem)}</span>
              ) : (
                <span className="text-emerald-600">sesuai</span>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        back="/po"
        title={isNew ? "PO Baru" : `Purchase Order ${doc.number}`}
        subtitle={
          !isNew ? (
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge status={doc.status} label={doc.status_label} />{" "}
              {doc.vendor?.name} → Gudang {doc.warehouse?.name}
            </span>
          ) : (
            pr && `Berdasarkan ${pr.number} · Gudang ${pr.warehouse?.name}`
          )
        }
      >
        {!isNew && can.update && !editing && (
          <Button size="sm" onClick={d.startEdit} disabled={busy}>
            <Icon name="pencil" className="h-4 w-4" />
            Edit
          </Button>
        )}
        {!isNew && can.export && !editing && (
          <ExportButtons
            url={`/purchase-orders/${id}/export`}
            filename={doc.number}
            onError={onError}
          />
        )}
        {!isNew && can.delete && !editing && (
          <Button
            size="sm"
            variant="danger"
            onClick={() => d.remove()}
            disabled={busy}
          >
            <Icon name="trash" className="h-4 w-4" />
            Hapus
          </Button>
        )}
      </PageHeader>

      {!isNew && (
        <Card>
          <Stepper
            steps={STEPS}
            current={stepIndex[doc.status]}
            done={["received", "closed"].includes(doc.status)}
          />
          <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Dari PR">
              {doc.purchase_requisition && (
                <Link
                  className="link"
                  to={`/pr/${doc.purchase_requisition.id}`}
                >
                  {doc.purchase_requisition.number}
                </Link>
              )}
            </Info>
            <Info label="UR asal">
              {doc.user_request ? (
                <Link className="link" to={`/ur/${doc.user_request.id}`}>
                  {doc.user_request.number}
                </Link>
              ) : (
                "Estimasi"
              )}
            </Info>
            <Info label="Dibuat oleh">{doc.creator?.name}</Info>
            <Info label="Disetujui">
              {doc.approver
                ? `${doc.approver.name} · ${formatDateTime(doc.approved_at)}`
                : "-"}
            </Info>
            <Info label="Dikirim ke vendor">{formatDateTime(doc.sent_at)}</Info>
            <Info label="Estimasi tiba">{formatDate(doc.expected_date)}</Info>
            <Info label="Kontak vendor">
              {[doc.vendor?.contact_person, doc.vendor?.phone]
                .filter(Boolean)
                .join(" · ")}
            </Info>
            {prices && (
              <Info label="Total PO">
                <span className="font-semibold">{formatMoney(doc.total)}</span>
              </Info>
            )}
          </dl>
          {doc.status === "rejected" && (
            <div className="mt-3">
              <Alert>
                <b>Ditolak Finance</b>
                {doc.rejecter && ` oleh ${doc.rejecter.name}`} ·{" "}
                {formatDateTime(doc.rejected_at)}
                <span className="block">Alasan: {doc.rejection_note}</span>
                <span className="block text-xs">
                  PO ini dibatalkan dan hanya menjadi arsip (tetap bisa dicetak).
                </span>
              </Alert>
              {doc.replacement && (
                <Alert kind="info">
                  PO pengganti:{" "}
                  <Link className="link" to={`/po/${doc.replacement.id}`}>
                    {doc.replacement.number}
                  </Link>
                </Alert>
              )}
              {(can.create_replacement || can.return_pr) && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className="mr-auto text-sm text-slate-500">
                    Masalah di vendor / tanggal? Buat PO baru. Masalah di
                    jumlah / jenis barang? Kembalikan PR ke Logistic.
                  </span>
                  {can.return_pr && (
                    <Button variant="secondary" disabled={busy} onClick={returnPr}>
                      Kembalikan PR ke Logistic
                    </Button>
                  )}
                  {can.create_replacement && (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        navigate(
                          `/po/new?pr=${doc.purchase_requisition.id}&from=${doc.id}`,
                        )
                      }
                    >
                      Buat PO Baru dari PR ini
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
          {doc.status === "closed" && doc.closed_note && (
            <div className="mt-3">
              <Alert kind="info">Ditutup: {doc.closed_note}</Alert>
            </div>
          )}
        </Card>
      )}

      <RejectionHistory
        list={isNew ? pr?.rejected_purchase_orders : doc.previous_rejections}
        replacing={isNew}
      />

      <Card>
        <Alert kind={d.message?.kind}>{d.message?.text}</Alert>
        {(isNew || editing || prices) && (
          <div className="mb-5 grid gap-4 sm:grid-cols-4">
            <Field label="Vendor" error={d.errors.vendor_id?.[0]}>
              <select
                value={form.vendor_id}
                disabled={!editable}
                onChange={(e) =>
                  setForm({ ...form, vendor_id: e.target.value })
                }
                className={inputClass}
              >
                <option value="">— Pilih vendor —</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
                {doc?.vendor &&
                  !vendors.some((v) => v.id === doc.vendor.id) && (
                    <option value={doc.vendor.id}>{doc.vendor.name}</option>
                  )}
              </select>
              {editable && whId && vendors.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  Belum ada vendor untuk gudang ini. Tambahkan di{" "}
                  <Link
                    to={`/warehouses/${whId}?tab=vendor`}
                    className="underline"
                  >
                    menu Gudang → Vendor
                  </Link>
                  .
                </p>
              )}
            </Field>
            <Field label="Tanggal PO" error={d.errors.order_date?.[0]}>
              <DateInput
                value={form.order_date}
                disabled={!editable}
                onChange={(e) =>
                  setForm({ ...form, order_date: e.target.value })
                }
                className={inputClass}
              />
            </Field>
            <Field
              label="Estimasi tiba (opsional)"
              error={d.errors.expected_date?.[0]}
            >
              <DateInput
                min={form.order_date}
                value={form.expected_date}
                disabled={!editable}
                onChange={(e) =>
                  setForm({ ...form, expected_date: e.target.value })
                }
                className={inputClass}
              />
            </Field>
            <Field label="Catatan (opsional)">
              <input
                value={form.note}
                disabled={!editable}
                maxLength={1000}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
        )}
        {d.errors.purchase_requisition_id && (
          <Alert>{d.errors.purchase_requisition_id[0]}</Alert>
        )}
        {editable && (
          <Alert kind="info">
            Jenis barang dan jumlah mengikuti PR dan tidak dapat diubah oleh
            siapa pun. Harga satuan mengikuti harga master barang dari Admin
            dan tidak dapat diubah.
          </Alert>
        )}

        <LineItemsEditor
          items={items}
          rows={form.rows}
          setRows={(fn) =>
            setForm((f) => ({
              ...f,
              rows: typeof fn === "function" ? fn(f.rows) : fn,
            }))
          }
          editable={editable}
          lockItems
          errors={d.errors}
          qtyLabel="Jumlah"
          extraColumns={columns}
        />
        {prices && (
          <div className="mt-4 flex justify-end">
            <div className="flex items-baseline gap-4 rounded-xl bg-brand-50 px-5 py-3 ring-1 ring-inset ring-brand-100">
              <span className="text-sm font-medium text-brand-700">Total</span>
              <span className="text-xl font-bold tracking-tight text-brand-900 tabular-nums">
                {formatMoney(editable ? total : doc.total)}
              </span>
            </div>
          </div>
        )}

        {editable && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {isNew ? (
              <span className="mr-auto text-sm text-slate-500">
                Simpan sebagai draft dulu. Tombol kirim ke Finance muncul
                setelah data tersimpan.
              </span>
            ) : (
              d.dirty && (
                <span className="mr-auto text-sm text-amber-600">
                  Ada perubahan yang belum disimpan
                </span>
              )
            )}
            {!isNew && (
              <Button
                variant="secondary"
                onClick={d.cancelEdit}
                disabled={busy}
              >
                Batal
              </Button>
            )}
            <Button onClick={d.save} disabled={busy}>
              {d.busy === "save"
                ? "Menyimpan..."
                : isNew
                  ? "Simpan sebagai Draft"
                  : "Simpan Perubahan"}
            </Button>
          </div>
        )}

        {!editable &&
          !isNew &&
          (can.submit ||
            can.approve ||
            can.send ||
            can.receive ||
            can.close) && (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
              {can.submit && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    d.action("submit", "submit", {
                      confirm: {
                        title: "Kirim PO ke Finance?",
                        message:
                          "Finance akan memvalidasi dan menyetujui PO ini. Selama menunggu approval, PO tidak bisa diubah.",
                        icon: "mail",
                        confirmText: "Ya, kirim ke Finance",
                      },
                      ok: "PO terkirim ke Finance.",
                    })
                  }
                >
                  Kirim ke Finance untuk Approval
                </Button>
              )}
              {can.approve && (
                <>
                  <Button variant="danger" disabled={busy} onClick={reject}>
                    Tolak PO
                  </Button>
                  <Button
                    variant="success"
                    disabled={busy}
                    onClick={() =>
                      d.action("approve", "approve", {
                        confirm: {
                          title: "Setujui PO ini?",
                          message:
                            "Purchasing dan gudang akan diberi notifikasi, lalu PO bisa dikirim ke vendor.",
                          tone: "success",
                          icon: "checkCircle",
                          confirmText: "Ya, setujui",
                        },
                        ok: "PO disetujui.",
                      })
                    }
                  >
                    Setujui PO
                  </Button>
                </>
              )}
              {can.send && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    d.action("send", "send", {
                      confirm: {
                        title: "Tandai PO sudah dikirim ke vendor?",
                        message:
                          "Setelah ditandai, gudang bisa mencatat penerimaan barang dari vendor.",
                        icon: "mail",
                        confirmText: "Ya, sudah dikirim",
                      },
                      ok: "PO ditandai sudah dikirim ke vendor.",
                    })
                  }
                >
                  Tandai Sudah Dikirim ke Vendor
                </Button>
              )}
              {can.close && (
                <Button variant="secondary" disabled={busy} onClick={close}>
                  Tutup PO (Admin)
                </Button>
              )}
              {can.receive && (
                <Button
                  variant="success"
                  disabled={busy}
                  onClick={() => setReceiving(true)}
                >
                  Catat Penerimaan Barang
                </Button>
              )}
            </div>
          )}
      </Card>

      {!isNew && doc.receipts?.length > 0 && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Riwayat Penerimaan ({doc.receipts.length}x)
            </h2>
            <div className="flex gap-2">
              {can.export_receipts && (
                <ExportButtons
                  url={`/purchase-orders/${id}/receipts/export`}
                  filename={`penerimaan-${doc.number}`}
                  onError={onError}
                />
              )}
            </div>
          </div>
          <div className="space-y-4">
            {doc.receipts.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <Icon name="receipt" className="h-4 w-4 text-brand-600" />
                    {r.number}
                  </span>
                  <span>
                    Surat jalan: <b>{r.delivery_note_number}</b>
                  </span>
                  <span>Tanggal: {formatDate(r.received_date)}</span>
                  <span>Diterima: {r.receiver?.name}</span>
                  {r.note && <span>Catatan: {r.note}</span>}
                </div>
                <Table
                  columns={[
                    { label: "Barang", render: (l) => l.name },
                    { label: "Satuan", render: (l) => l.unit },
                    {
                      label: "Stok gudang sebelum",
                      className: "text-right text-slate-500",
                      render: (l) => formatQty(l.stock_before),
                    },
                    {
                      label: "Jumlah diterima",
                      className: "text-right text-emerald-700",
                      render: (l) => `+${formatQty(l.quantity_received)}`,
                    },
                    {
                      label: "Stok gudang sesudah",
                      className: "text-right font-semibold",
                      render: (l) => formatQty(l.stock_after),
                    },
                    { label: "Catatan", render: (l) => l.note || "-" },
                  ]}
                  rows={r.items}
                  empty="Tidak ada barang PO yang diterima; surat jalan ini hanya berisi kelebihan barang."
                />
              </div>
            ))}
          </div>
        </Card>
      )}

      {!isNew && doc.excess_deliveries?.length > 0 && (
        <ExcessSection list={doc.excess_deliveries} prices={prices} />
      )}

      {!isNew && prices && (
        <PaymentSection
          po={doc}
          onChanged={() =>
            d.run("reload", async () =>
              d.apply((await api.get(`/purchase-orders/${id}`)).data.data),
            )
          }
        />
      )}

      {!isNew && <Timeline logs={doc.logs} />}

      {receiving && (
        <ReceiveModal
          po={doc}
          onClose={() => setReceiving(false)}
          onDone={(data, excess) => {
            setReceiving(false);
            d.apply(data);
            d.setMessage(null);
            toast(
              [
                "Penerimaan barang tercatat.",
                data.status === "received"
                  ? "PO sudah diterima lengkap."
                  : "PO tetap terbuka untuk sisa barang.",
                excess?.accept &&
                  "Berita acara kelebihan barang dibuat: tanda tangani lalu kirim ke Admin.",
                excess?.hold &&
                  "Kelebihan yang tidak diterima dititipkan sampai diambil pengirim (berita acara titipan).",
                excess?.ret &&
                  "Kelebihan dibawa kembali pengirim.",
              ]
                .filter(Boolean)
                .join(" "),
            );
          }}
        />
      )}
    </div>
  );
}

/**
 * PO lain dari PR yang sama yang ditolak Finance, beserta catatannya. Saat membuat PO baru menjadi acuan perbaikan;
 * saat Finance memeriksa PO pengganti, untuk memastikan catatan sebelumnya sudah diperbaiki.
 */
function RejectionHistory({ list, replacing }) {
  if (!list?.length) return null;
  return (
    <Card>
      <Alert kind="warn">
        {replacing
          ? "PO sebelumnya dari PR ini ditolak Finance. Perbaiki sesuai catatan berikut sebelum mengirim PO baru."
          : "PO ini menggantikan PO yang sebelumnya ditolak Finance. Periksa apakah catatan berikut sudah diperbaiki."}
      </Alert>
      <ul className="space-y-2 text-sm">
        {list.map((r) => (
          <li key={r.id} className="rounded-lg border border-slate-200 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {r.can_view === false ? (
                <span className="font-semibold">{r.number}</span>
              ) : (
                <Link to={`/po/${r.id}`} className="link font-semibold">
                  {r.number}
                </Link>
              )}
              {r.vendor && <span className="text-slate-500">{r.vendor}</span>}
              <span className="text-slate-500">
                ditolak {r.rejecter || "Finance"} · {formatDateTime(r.rejected_at)}
              </span>
            </div>
            <p className="mt-1 text-slate-700">Alasan: {r.note || "-"}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Kelebihan barang dari vendor atas PO ini (dibawa kembali / berita acara / dititipkan). */
function ExcessSection({ list, prices }) {
  return (
    <Card>
      <div className="mb-3">
        <h2 className="text-base font-semibold text-slate-900">
          Kelebihan Barang dari Vendor ({list.length})
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Tidak dihitung sebagai jumlah diterima PO. Kelebihan yang disetujui
          Admin lewat berita acara menjadi tagihan baru untuk PO ini (lihat
          bagian Tagihan & Pembayaran).
        </p>
      </div>
      <Table
        rows={list}
        columns={[
          {
            label: "Nomor",
            render: (e) => (
              <Link
                to={`/excess/${e.id}`}
                className="link font-semibold whitespace-nowrap"
              >
                {e.number}
              </Link>
            ),
          },
          { label: "Surat jalan", render: (e) => e.delivery_note_number },
          { label: "Tgl datang", render: (e) => formatDate(e.received_date) },
          {
            label: "Barang",
            render: (e) =>
              e.items.map((l) => (
                <span key={l.id} className="block">
                  {l.name}: <b>{formatQty(l.quantity)}</b> {l.unit}
                </span>
              )),
          },
          ...(prices
            ? [
                {
                  label: "Nilai",
                  className: "text-right",
                  render: (e) => formatMoney(e.total),
                },
              ]
            : []),
          {
            label: "Status",
            render: (e) => (
              <StatusBadge status={e.status} label={e.status_label} />
            ),
          },
          {
            label: "",
            className: "text-right",
            render: (e) => (
              <Link to={`/excess/${e.id}`} className="link">
                Buka
              </Link>
            ),
          },
        ]}
      />
    </Card>
  );
}
