import { Link, useNavigate, useParams } from 'react-router-dom'
import LineItemsEditor, { newLine } from '../../components/LineItemsEditor'
import { Alert, Button, Card, ExportButtons, Field, Info, Loading, PageHeader, StatusBadge, Stepper, Timeline, inputClass } from '../../components/ui'
import { Icon } from '../../components/icons'
import { useAuth } from '../../context/AuthContext'
import { formatDate, formatDateTime, formatMoney, formatMonth, formatQty, todayISO } from '../../lib/format'
import { isFieldRole, isPrivileged } from '../../lib/roles'
import api from '../../lib/api'
import { confirmDialog, promptDialog } from '../../lib/dialog'
import { toast } from '../../lib/toast'
import { useApi, useItems } from '../../lib/hooks'
import { bahanInfo } from '../../lib/items'
import { useDocument } from '../../lib/useDocument'
import DateInput from '../../components/DateInput'

const emptyForm = () => ({ field_id: '', needed_date: '', note: '', rows: [newLine()] })
const toForm = (d) => ({
  field_id: d.field?.id || '',
  needed_date: d.needed_date || '',
  note: d.note || '',
  rows: d.items.map((i) => newLine({ item_id: i.item_id, quantity: String(i.quantity), note: i.note || '', name: i.name, unit: i.unit, info: bahanInfo(i) })),
})
const toPayload = (f) => ({
  field_id: f.field_id || null,
  needed_date: f.needed_date || null,
  note: f.note || null,
  items: f.rows.filter((r) => r.item_id || r.quantity !== '').map((r) => ({ item_id: r.item_id, quantity: r.quantity, note: r.note || null })),
})

// Lewat PR (barang dipesan ke vendor dulu) atau langsung dari stok gudang.
const STEPS_PR = ['Kitchen membuat UR', 'Logistic mengevaluasi', 'Dibuatkan PR', 'Dipesan ke vendor', 'Barang sampai di gudang', 'Dikirim ke lapangan', 'Diterima lapangan']
const STEP_PR = { draft: 0, submitted: 1, processing: 3, ordered: 4, arrived_partial: 4, arrived: 5, shipping: 6, discrepancy: 6, done: 7 }
const STEPS_DIRECT = ['Kitchen membuat UR', 'Logistic mengevaluasi', 'Dikirim ke lapangan', 'Diterima lapangan']
const STEP_DIRECT = { draft: 0, submitted: 1, shipping: 3, discrepancy: 3, done: 4 }

const PROGRESS_NOTE = {
  pending_budget: ['warn', 'Permintaan ini melebihi budget bulanan lapangan dan sedang menunggu persetujuan tambahan anggaran dari Admin. Setelah disetujui, UR diteruskan ke Logistic.'],
  rejected: ['error', 'UR di luar budget ini ditolak Admin dan tidak diproses. Buat UR baru bila masih dibutuhkan.'],
  submitted: ['info', 'UR sedang dievaluasi Logistic gudang.'],
  processing: ['info', 'Logistic sudah membuatkan PR. Barang sedang diproses untuk dipesan ke vendor.'],
  ordered: ['info', 'Barang sudah dipesan ke vendor dan sedang menunggu kedatangan di gudang.'],
  arrived_partial: ['warn', 'Sebagian barang sudah sampai di gudang, sisanya masih ditunggu dari vendor. Logistic akan mengirim ke lapangan.'],
  arrived: ['ok', 'Barang sudah sampai di gudang. Menunggu Logistic mengirim ke lapangan.'],
  shipping: ['info', 'Barang sedang dikirim ke lapangan. Catat jumlah yang diterima di menu Penerimaan Barang saat barang datang.'],
  discrepancy: ['warn', 'Barang sudah diterima lapangan tetapi ada selisih. Logistic sedang menindaklanjuti.'],
  done: ['ok', 'Barang sudah diterima lapangan.'],
}

export default function UrDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const d = useDocument({ id, endpoint: '/user-requests', route: '/ur', emptyForm, toForm, toPayload })
  const { doc, form, setForm, editing, isNew } = d
  const fields = (user.locations || []).filter((l) => l.type === 'field')

  // Saldo lapangan & gudang untuk bahan pertimbangan
  const locId = doc?.field?.id || form.field_id || (fields.length === 1 ? fields[0].id : null)
  const items = useItems(locId) // barang milik gudang induk lapangan
  const fieldStock = useApi(locId ? '/stock/balances' : null, { location_id: locId }).data?.data || {}
  const whId = user.role === 'logistic' ? doc?.warehouse?.id : null // stok gudang hanya untuk Logistic
  const whStock = useApi(whId ? '/stock/balances' : null, { location_id: whId }).data?.data || {}
  // Cek budget sebelum dikirim (Kitchen hanya mendapat status dalam / di luar budget, tanpa angka).
  const checkSig = doc?.can?.submit && !editing ? doc.items.map((i) => `${i.item_id}:${i.quantity}`).join(',') : null
  const budgetCheck = useApi(checkSig !== null ? `/user-requests/${id}/budget-check` : null, { sig: checkSig })

  if (d.loading) return <Card><Loading /></Card>
  if (!isNew && !doc) return <Card><Alert>{d.message?.text}</Alert><Link to="/ur" className="link">← Kembali</Link></Card>

  const can = doc?.can || {}
  const editable = isNew || (can.update && editing)
  const busy = d.busy !== ''
  const showMoney = isPrivileged(user.role) && doc?.estimated_total != null
  const overBudget = budgetCheck.data?.data?.within === false

  const submit = async () => {
    const ok = await confirmDialog(
      overBudget
        ? {
            title: 'Kirim sebagai UR di luar budget?',
            message: 'Permintaan ini melebihi sisa budget bulanan lapangan. UR akan dikirim ke Admin untuk diperiksa dan disetujui tambahan anggarannya. Setelah disetujui, UR diteruskan ke Logistic. Setelah dikirim, UR tidak bisa diubah lagi.',
            tone: 'warning',
            icon: 'warning',
            confirmText: 'Ya, kirim ke Admin',
          }
        : { title: 'Kirim UR ke Logistic?', message: 'Logistic gudang akan memproses permintaan ini. Setelah dikirim, UR tidak bisa diubah lagi.', icon: 'mail', confirmText: 'Ya, kirim' },
    )
    if (!ok) return
    d.run('submit', async () => {
      const res = await api.post(`/user-requests/${id}/submit`, { confirm_unbudget: overBudget })
      d.apply(res.data.data)
      toast(res.data.data.status === 'pending_budget' ? 'UR terkirim ke Admin untuk persetujuan budget.' : 'UR terkirim ke Logistic.')
    })
  }

  const approveBudget = async () => {
    const note = await promptDialog({
      title: 'Setujui UR di luar budget?',
      message: `Tambahan anggaran ${formatMoney(doc.budget?.shortfall)} dicatat untuk bulan ini saja (tidak menambah budget reguler), lalu UR diteruskan ke Logistic.`,
      label: 'Catatan (opsional)',
      required: false,
      tone: 'success',
      icon: 'checkCircle',
      confirmText: 'Setujui',
    })
    if (note === null) return
    d.action('approve_budget', 'approve-budget', { body: { note: note || null }, ok: 'UR disetujui dan diteruskan ke Logistic.' })
  }
  const rejectBudget = async () => {
    const note = await promptDialog({
      title: 'Tolak UR di luar budget?',
      message: 'UR tidak diproses dan tersimpan sebagai riwayat. Kitchen diberi tahu alasannya.',
      label: 'Alasan ditolak',
      tone: 'danger',
      icon: 'x',
      confirmText: 'Tolak',
    })
    if (note === null) return
    d.action('reject_budget', 'reject-budget', { body: { note }, ok: 'UR ditolak.' })
  }

  return (
    <div className="space-y-4">
      <PageHeader
        back="/ur"
        title={isNew ? 'UR Baru' : `User Request ${doc.number}`}
        subtitle={!isNew && (
          <span className="flex items-center gap-2">
            <StatusBadge status={doc.progress} label={doc.progress_label} />
            {doc.is_unbudget && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/25">Di luar budget</span>}
            {doc.field?.name} → Gudang {doc.warehouse?.name}
          </span>
        )}
      >
        {!isNew && can.update && !editing && <Button size="sm" onClick={d.startEdit} disabled={busy}><Icon name="pencil" className="h-4 w-4" />Edit</Button>}
        {!isNew && can.export && !editing && <ExportButtons url={`/user-requests/${id}/export`} filename={doc.number} onError={(t) => d.setMessage({ kind: 'error', text: t })} />}
        {!isNew && can.delete && !editing && <Button size="sm" variant="danger" onClick={() => d.remove()} disabled={busy}><Icon name="trash" className="h-4 w-4" />Hapus</Button>}
      </PageHeader>

      {!isNew && (
        <Card>
          {(() => {
            const viaPr = !!doc.purchase_requisition
            const steps = viaPr ? STEPS_PR : STEPS_DIRECT
            const current = (viaPr ? STEP_PR : STEP_DIRECT)[doc.progress] ?? 1
            if (!doc.is_unbudget) return <Stepper steps={steps} current={current} done={current >= steps.length} />
            // UR di luar budget: ada langkah persetujuan Admin sebelum ke Logistic.
            const withAdmin = [steps[0], 'Persetujuan Admin (di luar budget)', ...steps.slice(1)]
            const cur = ['pending_budget', 'rejected'].includes(doc.progress) ? 1 : current + 1
            return <Stepper steps={withAdmin} current={cur} done={cur >= withAdmin.length} />
          })()}
          <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Dibuat oleh">{doc.creator?.name}</Info>
            <Info label="Dikirim">{formatDateTime(doc.submitted_at)}</Info>
            <Info label="Dibutuhkan tanggal">{formatDate(doc.needed_date)}</Info>
            <Info label="PR">
              {!doc.purchase_requisition ? '-'
                : isFieldRole(user.role) ? doc.purchase_requisition.number
                  : <Link className="link" to={`/pr/${doc.purchase_requisition.id}`}>{doc.purchase_requisition.number}</Link>}
            </Info>
            {doc.budget_month && <Info label="Budget">{doc.is_unbudget ? 'Di luar budget' : 'Dalam budget'}</Info>}
            {doc.budget_review && (
              <Info label={doc.budget_review.approved ? 'Disetujui Admin' : 'Ditolak Admin'}>
                {doc.budget_review.user?.name} · {formatDateTime(doc.budget_review.at)}
                {doc.budget_review.note && <span className="block text-slate-600">{doc.budget_review.note}</span>}
              </Info>
            )}
            {showMoney && <Info label="Estimasi nilai (harga master)">{formatMoney(doc.estimated_total)}</Info>}
            {showMoney && doc.is_unbudget && (
              <Info label="Additional budget">
                {doc.additional_budget != null ? formatMoney(doc.additional_budget) : <span className="text-amber-700">diminta {formatMoney(doc.requested_additional)}</span>}
              </Info>
            )}
          </dl>
          {doc.transfers?.length > 0 && (
            <div className="mt-3 text-sm text-slate-600">
              Pengiriman barang:{' '}
              {doc.transfers.map((t) => (
                <Link key={t.id} to={`/transfers/${t.id}`} className="mr-2 link">{t.number} ({t.status_label})</Link>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card>
        <Alert kind={d.message?.kind}>{d.message?.text}</Alert>
        {!isNew && PROGRESS_NOTE[doc.progress] && <Alert kind={PROGRESS_NOTE[doc.progress][0]}>{PROGRESS_NOTE[doc.progress][1]}</Alert>}
        {can.submit && !editing && (
          budgetCheck.error ? <Alert>{budgetCheck.error}</Alert>
            : budgetCheck.data?.data?.within === true ? <Alert kind="ok">Permintaan ini masih dalam budget bulan ini.</Alert>
              : overBudget ? <Alert kind="warn">Permintaan ini melebihi sisa budget bulan ini. Anda tetap bisa mengirimnya sebagai UR di luar budget: Admin akan memeriksa dan memutuskan tambahan anggarannya. Atau kurangi jumlah barang lewat Edit.</Alert>
                : null
        )}

        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          {isNew && fields.length > 1 && (
            <Field label="Lapangan" error={d.errors.field_id?.[0]}>
              <select value={form.field_id} onChange={(e) => setForm({ ...form, field_id: e.target.value })} className={inputClass}>
                <option value="">— Pilih —</option>
                {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Dibutuhkan tanggal (opsional)" error={d.errors.needed_date?.[0]}>
            <DateInput min={todayISO()} value={form.needed_date} disabled={!editable} onChange={(e) => setForm({ ...form, needed_date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Catatan (opsional)" className="sm:col-span-2">
            <input value={form.note} disabled={!editable} maxLength={1000} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} />
          </Field>
        </div>
        {d.errors.field_id && !(isNew && fields.length > 1) && <Alert>{d.errors.field_id[0]}</Alert>}

        <LineItemsEditor
          items={items}
          rows={form.rows}
          setRows={(fn) => setForm((f) => ({ ...f, rows: typeof fn === 'function' ? fn(f.rows) : fn }))}
          editable={editable}
          errors={d.errors}
          qtyLabel="Jumlah diminta"
          extraColumns={[
            ...(showMoney && !editable
              ? [
                  { label: 'Harga satuan', className: 'text-right', render: (r) => formatMoney(doc.items.find((i) => i.item_id === Number(r.item_id))?.unit_price) },
                  { label: 'Estimasi', className: 'text-right', render: (r) => formatMoney((Number(r.quantity) || 0) * (doc.items.find((i) => i.item_id === Number(r.item_id))?.unit_price || 0)) },
                ]
              : []),
            { label: 'Saldo lapangan', className: 'text-right', render: (r) => <span className="text-slate-500">{r.item_id ? formatQty(fieldStock[r.item_id] ?? 0) : '-'}</span> },
            ...(whId ? [{ label: 'Stok gudang', className: 'text-right', render: (r) => <span className="text-slate-500">{formatQty(whStock[r.item_id] ?? 0)}</span> }] : []),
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

        {!editable && !isNew && (can.submit || can.create_pr || can.transfer) && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {can.submit && (
              <>
                <span className="mr-auto text-sm text-slate-500">Pastikan data sudah benar. Klik Edit di atas jika masih perlu diubah.</span>
                <Button disabled={busy || budgetCheck.loading} onClick={submit}>
                  {d.busy === 'submit' ? 'Mengirim...' : overBudget ? 'Kirim ke Admin (Di Luar Budget)' : 'Kirim ke Logistic'}
                </Button>
              </>
            )}
            {can.transfer && <Button variant="secondary" onClick={() => navigate(`/transfers/new?ur=${doc.id}`)}>Kirim Barang ke Lapangan</Button>}
            {can.create_pr && <Button onClick={() => navigate(`/pr/new?ur=${doc.id}`)}>Buat PR dari UR ini</Button>}
          </div>
        )}
      </Card>

      {!isNew && can.approve_budget && doc.budget && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">Persetujuan UR di luar budget</h2>
          <p className="mb-4 text-sm text-slate-500">
            Posisi budget {doc.field?.name} bulan {formatMonth(doc.budget.month)}. Bila disetujui, tambahan anggaran sebesar kekurangan dicatat hanya untuk bulan ini, lalu UR diteruskan ke Logistic.
          </p>
          <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Info label={doc.budget.regular_source === 'override' ? 'Budget bulan ini (khusus)' : 'Budget reguler'}>{doc.budget.configured ? formatMoney(doc.budget.regular) : <span className="text-amber-700">Belum ditetapkan</span>}</Info>
            <Info label="Additional bulan ini">{formatMoney(doc.budget.additional)}</Info>
            <Info label="Terpakai">{formatMoney(doc.budget.used)}</Info>
            <Info label="Sisa budget">{formatMoney(doc.budget.remaining)}</Info>
            <Info label="Estimasi UR ini">{formatMoney(doc.estimated_total)}</Info>
            <Info label="Additional yang dicatat"><span className="font-semibold text-amber-700">{formatMoney(doc.budget.shortfall)}</span></Info>
          </dl>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            <Button variant="danger" disabled={busy} onClick={rejectBudget}>Tolak</Button>
            <Button variant="success" disabled={busy} onClick={approveBudget}>Setujui & Teruskan ke Logistic</Button>
          </div>
        </Card>
      )}

      {!isNew && <Timeline logs={doc.logs} />}
    </div>
  )
}
