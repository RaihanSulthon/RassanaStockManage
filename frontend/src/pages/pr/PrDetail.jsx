import { useEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import LineItemsEditor, { newLine } from '../../components/LineItemsEditor'
import { Alert, Button, Card, ExportButtons, Field, Info, Loading, PageHeader, StatusBadge, Stepper, Timeline, inputClass } from '../../components/ui'
import { Icon } from '../../components/icons'
import { useAuth } from '../../context/AuthContext'
import { PERIODS, formatDateTime, formatQty, todayISO } from '../../lib/format'
import { useApi, useItems } from '../../lib/hooks'
import { bahanInfo } from '../../lib/items'
import { useDocument } from '../../lib/useDocument'
import { promptDialog } from '../../lib/dialog'
import DateInput from '../../components/DateInput'

const emptyForm = () => ({ warehouse_id: '', period: 'mingguan', needed_date: '', note: '', rows: [newLine()] })
const toForm = (d) => ({
  warehouse_id: d.warehouse?.id || '',
  period: d.period,
  needed_date: d.needed_date || '',
  note: d.note || '',
  rows: d.items.map((i) => newLine({ item_id: i.item_id, quantity: String(i.quantity), note: i.note || '', name: i.name, unit: i.unit, info: bahanInfo(i) })),
})
const toPayload = (f) => ({
  warehouse_id: f.warehouse_id || null,
  period: f.period,
  needed_date: f.needed_date || null,
  note: f.note || null,
  items: f.rows.filter((r) => r.item_id || r.quantity !== '').map((r) => ({ item_id: r.item_id, quantity: r.quantity, note: r.note || null })),
})

const STEPS = ['Logistic membuat PR', 'Purchasing memvalidasi', 'Dibuatkan PO']
const stepIndex = { draft: 0, revision: 0, submitted: 1, processed: 2 }

/** Status stok terhadap min/max setelah barang PR datang. */
function MinMaxHint({ stock, qty, min, max }) {
  const after = Number(stock || 0) + Number(qty || 0)
  if (min == null && max == null) return <span className="text-slate-400">-</span>
  if (max != null && after > max) return <span className="text-amber-600">Melebihi max ({formatQty(after)})</span>
  if (min != null && after < min) return <span className="text-red-600">Masih di bawah min ({formatQty(after)})</span>
  return <span className="text-emerald-600">Sesuai ({formatQty(after)})</span>
}

export default function PrDetail() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const urId = params.get('ur')
  const { user } = useAuth()
  const navigate = useNavigate()
  const warehouses = (user.locations || []).filter((l) => l.type === 'warehouse')

  const d = useDocument({
    id, endpoint: '/purchase-requisitions', route: '/pr', emptyForm, toForm, toPayload,
    createExtra: urId ? { user_request_id: Number(urId) } : undefined,
  })
  const { doc, form, setForm, editing, isNew } = d

  // PR dari UR: isi otomatis barang & jumlah dari UR
  const ur = useApi(isNew && urId ? `/user-requests/${urId}` : null).data?.data
  useEffect(() => {
    if (!ur) return
    setForm((f) => ({
      ...f,
      warehouse_id: ur.warehouse?.id || '',
      note: f.note || `Berdasarkan ${ur.number}`,
      rows: ur.items.map((i) => newLine({ item_id: i.item_id, quantity: String(i.quantity), note: i.note || '' })),
    }))
  }, [ur, setForm])

  const whId = doc?.warehouse?.id || form.warehouse_id || (warehouses.length === 1 ? warehouses[0].id : null)
  const whStock = useApi(whId ? '/stock/balances' : null, { location_id: whId }).data?.data || {}
  const items = useItems(whId)
  const byId = Object.fromEntries(items.map((i) => [i.id, i]))

  if (d.loading) return <Card><Loading /></Card>
  if (!isNew && !doc) return <Card><Alert>{d.message?.text}</Alert><Link to="/pr" className="link">← Kembali</Link></Card>

  const can = doc?.can || {}
  const editable = isNew || (can.update && editing)
  const busy = d.busy !== ''
  const docLine = (itemId) => doc?.items?.find((i) => i.item_id === Number(itemId))
  const isRevision = doc?.status === 'revision'
  const rejected = doc?.rejected_purchase_orders || []

  const sendBack = async () => {
    const latest = rejected[0]
    const note = await promptDialog({
      title: `Kembalikan ${doc.number} ke Logistic?`,
      message: 'Logistic akan merevisi PR (jumlah / jenis barang) lalu mengirimkannya kembali kepada Anda untuk dibuatkan PO baru.',
      label: 'Hal yang perlu direvisi Logistic',
      defaultValue: latest?.note ? `Ditolak Finance (${latest.number}): ${latest.note}` : '',
      tone: 'warning',
      icon: 'pencil',
      confirmText: 'Kembalikan ke Logistic',
    })
    if (note === null) return
    d.action('return', 'return', { body: { note }, ok: 'PR dikembalikan ke Logistic untuk direvisi.' })
  }

  const stockOf = (r) => (editable ? whStock[r.item_id] ?? 0 : docLine(r.item_id)?.warehouse_stock ?? whStock[r.item_id] ?? 0)

  return (
    <div className="space-y-4">
      <PageHeader
        back="/pr"
        title={isNew ? 'PR Baru' : `Purchasing Requisition ${doc.number}`}
        subtitle={!isNew ? (
          <span className="flex items-center gap-2"><StatusBadge status={doc.status} label={doc.status_label} /> Gudang {doc.warehouse?.name} · {doc.period_label}</span>
        ) : ur ? `Berdasarkan ${ur.number} dari ${ur.field?.name}` : 'Estimasi kebutuhan gudang (tanpa UR)'}
      >
        {!isNew && can.update && !editing && <Button size="sm" onClick={d.startEdit} disabled={busy}><Icon name="pencil" className="h-4 w-4" />Edit</Button>}
        {!isNew && can.export && !editing && <ExportButtons url={`/purchase-requisitions/${id}/export`} filename={doc.number} onError={(t) => d.setMessage({ kind: 'error', text: t })} />}
        {!isNew && can.delete && !editing && <Button size="sm" variant="danger" onClick={() => d.remove()} disabled={busy}><Icon name="trash" className="h-4 w-4" />Hapus</Button>}
      </PageHeader>

      {!isNew && (
        <Card>
          <Stepper steps={STEPS} current={stepIndex[doc.status]} done={doc.status === 'processed'} />
          <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Dibuat oleh">{doc.creator?.name}</Info>
            <Info label="Dikirim">{formatDateTime(doc.submitted_at)}</Info>
            <Info label="Dari UR">{doc.user_request ? <Link className="link" to={`/ur/${doc.user_request.id}`}>{doc.user_request.number}</Link> : 'Estimasi'}</Info>
            <Info label="PO">{doc.purchase_order ? <Link className="link" to={`/po/${doc.purchase_order.id}`}>{doc.purchase_order.number}</Link> : '-'}</Info>
          </dl>
          {isRevision && doc.revision_note && (
            <div className="mt-4">
              <Alert kind="warn">
                <b>Dikembalikan Purchasing untuk direvisi</b>{doc.returner && ` oleh ${doc.returner.name}`} · {formatDateTime(doc.returned_at)}
                <span className="block">{doc.revision_note}</span>
                {can.update && <span className="block text-xs">Klik Edit untuk memperbaiki jumlah / jenis barang, simpan, lalu kirim ulang ke Purchasing.</span>}
              </Alert>
            </div>
          )}
        </Card>
      )}

      {!isNew && rejected.length > 0 && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">PO dari PR ini yang ditolak Finance ({rejected.length})</h2>
          <p className="mb-3 text-sm text-slate-500">Catatan Finance menjadi acuan revisi PR dan pembuatan PO baru.</p>
          <ul className="space-y-2 text-sm">
            {rejected.map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-200 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {r.can_view ? <Link to={`/po/${r.id}`} className="link font-semibold">{r.number}</Link> : <span className="font-semibold">{r.number}</span>}
                  {r.vendor && <span className="text-slate-500">{r.vendor}</span>}
                  <span className="text-slate-500">ditolak {r.rejecter || 'Finance'} · {formatDateTime(r.rejected_at)}</span>
                </div>
                <p className="mt-1 text-slate-700">Alasan: {r.note || '-'}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <Alert kind={d.message?.kind}>{d.message?.text}</Alert>
        <div className="mb-5 grid gap-4 sm:grid-cols-4">
          {isNew && !urId && warehouses.length > 1 && (
            <Field label="Gudang" error={d.errors.warehouse_id?.[0]}>
              <select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })} className={inputClass}>
                <option value="">— Pilih —</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Periode kebutuhan" error={d.errors.period?.[0]}>
            <select value={form.period} disabled={!editable} onChange={(e) => setForm({ ...form, period: e.target.value })} className={inputClass}>
              {Object.entries(PERIODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Dibutuhkan tanggal (opsional)" error={d.errors.needed_date?.[0]}>
            <DateInput min={todayISO()} value={form.needed_date} disabled={!editable} onChange={(e) => setForm({ ...form, needed_date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Catatan (opsional)" className="sm:col-span-2">
            <input value={form.note} disabled={!editable} maxLength={1000} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} />
          </Field>
        </div>
        {(d.errors.warehouse_id || d.errors.user_request_id) && <Alert>{(d.errors.warehouse_id || d.errors.user_request_id)[0]}</Alert>}

        {editable && <Alert kind="info">Acuan: stok gudang setelah barang datang sebaiknya di antara batas minimal dan maksimal (ditentukan Purchasing).</Alert>}

        <LineItemsEditor
          items={items}
          rows={form.rows}
          setRows={(fn) => setForm((f) => ({ ...f, rows: typeof fn === 'function' ? fn(f.rows) : fn }))}
          editable={editable}
          errors={d.errors}
          qtyLabel="Jumlah diminta"
          extraColumns={[
            { label: 'Stok gudang', className: 'text-right', render: (r) => (r.item_id ? formatQty(stockOf(r)) : '-') },
            ...(!isNew && doc.fields?.length
              ? doc.fields.map((f) => ({ label: `Saldo ${f.name}`, className: 'text-right text-slate-500', render: (r) => formatQty(docLine(r.item_id)?.field_stock?.[f.id] ?? 0) }))
              : []),
            { label: 'Min / Max', className: 'whitespace-nowrap text-slate-500', render: (r) => (r.item_id ? `${formatQty(byId[r.item_id]?.min_stock)} / ${formatQty(byId[r.item_id]?.max_stock)}` : '-') },
            {
              label: 'Saran',
              className: 'text-right',
              render: (r) => {
                const it = byId[r.item_id]
                if (!it || it.max_stock == null) return '-'
                const s = Math.max(0, it.max_stock - stockOf(r))
                return editable && s > 0 ? (
                  <button type="button" className="link" title="Isi jumlah = max - stok" onClick={() => setForm((f) => ({ ...f, rows: f.rows.map((x) => (x.key === r.key ? { ...x, quantity: String(s) } : x)) }))}>
                    {formatQty(s)}
                  </button>
                ) : formatQty(s)
              },
            },
            { label: 'Setelah datang', render: (r) => (r.item_id ? <MinMaxHint stock={stockOf(r)} qty={r.quantity} min={byId[r.item_id]?.min_stock} max={byId[r.item_id]?.max_stock} /> : '-') },
          ]}
        />

        {editable && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {isNew ? <span className="mr-auto text-sm text-slate-500">Simpan sebagai draft dulu. Tombol kirim muncul setelah data tersimpan.</span>
              : d.dirty && <span className="mr-auto text-sm text-amber-600">Ada perubahan yang belum disimpan</span>}
            {!isNew && <Button variant="secondary" onClick={d.cancelEdit} disabled={busy}>Batal</Button>}
            <Button onClick={d.save} disabled={busy}>{d.busy === 'save' ? 'Menyimpan...' : isNew ? 'Simpan sebagai Draft' : 'Simpan Perubahan'}</Button>
          </div>
        )}

        {!editable && !isNew && (can.submit || can.create_po || can.return) && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {can.submit && (
              <>
                <span className="mr-auto text-sm text-slate-500">Pastikan data sudah benar. Klik Edit di atas jika masih perlu diubah.</span>
                <Button disabled={busy} onClick={() => d.action('submit', 'submit', { confirm: { title: isRevision ? 'Kirim ulang PR ke Purchasing?' : 'Kirim PR ke Purchasing?', message: isRevision ? 'Purchasing akan membuat PO baru dari PR yang sudah direvisi.' : 'Setelah dikirim, PR tidak bisa diubah lagi.', icon: 'mail', confirmText: 'Ya, kirim' }, ok: 'PR terkirim ke Purchasing.' })}>
                  {d.busy === 'submit' ? 'Mengirim...' : isRevision ? 'Kirim Ulang ke Purchasing' : 'Kirim ke Purchasing'}
                </Button>
              </>
            )}
            {can.return && (
              <>
                {!can.submit && <span className="mr-auto text-sm text-slate-500">{rejected.length > 0 ? 'PO sebelumnya ditolak Finance. ' : ''}Jumlah / jenis barang perlu diperbaiki? Kembalikan PR ke Logistic.</span>}
                <Button variant="secondary" disabled={busy} onClick={sendBack}>Kembalikan ke Logistic</Button>
              </>
            )}
            {can.create_po && (
              <Button onClick={() => navigate(`/po/new?pr=${doc.id}${rejected[0]?.can_view ? `&from=${rejected[0].id}` : ''}`)}>
                {rejected.length > 0 ? 'Buat PO Baru dari PR ini' : 'Buat PO dari PR ini'}
              </Button>
            )}
          </div>
        )}
      </Card>

      {!isNew && <Timeline logs={doc.logs} />}
    </div>
  )
}
