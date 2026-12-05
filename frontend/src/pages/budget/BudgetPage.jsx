import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Card, ExportButtons, Field, Loading, Modal, PageHeader, Segmented, Table, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { confirmDialog } from '../../lib/dialog'
import { errorMessage, formatDateTime, formatMoney, formatMonth, thisMonth } from '../../lib/format'
import { useApi, useLocations } from '../../lib/hooks'
import { toast } from '../../lib/toast'

const TABS = [
  ['monthly', 'Budget Bulanan'],
  ['report', 'Rekap & Laporan'],
]

/**
 * Budget bulanan Kitchen per lapangan (Admin menetapkan; Purchasing/Finance melihat) dan rekap penggunaannya.
 * Kitchen tidak pernah melihat halaman ini maupun nominal budget.
 */
export default function BudgetPage() {
  const [tab, setTab] = useState('monthly')
  return (
    <div className="space-y-4">
      <PageHeader
        title="Budget Kitchen"
        subtitle="Budget bulanan per lapangan, UR di luar budget (additional budget), dan realisasi pembelian dari UR."
      />
      <Segmented options={TABS} value={tab} onChange={setTab} />
      {tab === 'monthly' ? <Monthly /> : <Report />}
    </div>
  )
}

function Stat({ label, value, tone = 'slate', hint }) {
  const color = { slate: 'text-slate-900', amber: 'text-amber-700', red: 'text-red-600', emerald: 'text-emerald-700' }[tone]
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

function UsageBar({ used, total }) {
  if (!total) return null
  const pct = Math.round((used / total) * 100)
  const tone = pct > 100 ? 'bg-red-500' : pct >= 85 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className="mt-1 flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs text-slate-500">{pct}%</span>
    </div>
  )
}

// ---------------------------------------------------------------------------

function Monthly() {
  const [month, setMonth] = useState(thisMonth())
  const { data, loading, error, reload } = useApi('/kitchen-budgets', { month })
  const [setting, setSetting] = useState(null) // baris lapangan yang sedang diatur
  const [history, setHistory] = useState(null)
  const res = data?.data
  const t = res?.totals

  return (
    <>
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <Field label="Bulan">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} className={inputClass} />
          </Field>
          <p className="pb-2 text-sm text-slate-500">
            Budget reguler berlaku tiap bulan sampai diubah. Nominal khusus hanya untuk satu bulan. Additional budget berasal dari UR di luar budget yang disetujui Admin dan hanya berlaku di bulan pengajuannya.
          </p>
        </div>
        <Alert>{error}</Alert>
        {t && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Budget reguler" value={formatMoney(t.regular)} />
            <Stat label="Additional budget" value={formatMoney(t.additional)} tone="amber" />
            <Stat label="Terpakai (estimasi UR)" value={formatMoney(t.used)} />
            <Stat label="Sisa" value={formatMoney(t.remaining)} tone={t.remaining < 0 ? 'red' : 'emerald'} />
            <Stat label="UR di luar budget" value={`${t.ur_unbudget} UR`} hint={`disetujui ${t.ur_approved} · ditolak ${t.ur_rejected} · menunggu ${t.ur_pending}`} />
          </div>
        )}
        <Table
          loading={loading && !res}
          rows={res?.rows}
          rowKey={(r) => r.field.id}
          empty="Belum ada lapangan."
          columns={[
            { label: 'Lapangan', render: (r) => <><span className="font-medium text-slate-900">{r.field.name}</span><span className="block text-xs text-slate-500">Gudang {r.field.warehouse || '-'}</span></> },
            {
              label: 'Budget bulan ini',
              className: 'whitespace-nowrap',
              render: (r) =>
                !r.regular_source ? <span className="text-amber-700">Belum ditetapkan</span> : (
                  <>
                    {formatMoney(r.regular)}
                    <span className="block text-xs text-slate-500">
                      {r.regular_source === 'override' ? 'Nominal khusus bulan ini' : `Reguler sejak ${formatMonth(r.regular_record?.month)}`}
                    </span>
                  </>
                ),
            },
            { label: 'Additional', className: 'text-right whitespace-nowrap', render: (r) => (r.additional ? <span className="text-amber-700">{formatMoney(r.additional)}</span> : '-') },
            { label: 'Total', className: 'text-right whitespace-nowrap font-medium', render: (r) => formatMoney(r.total) },
            { label: 'Terpakai', className: 'whitespace-nowrap', render: (r) => <>{formatMoney(r.used)}<UsageBar used={r.used} total={r.total} /></> },
            { label: 'Sisa', className: 'text-right whitespace-nowrap', render: (r) => <span className={r.remaining < 0 ? 'text-red-600' : 'text-emerald-700'}>{formatMoney(r.remaining)}</span> },
            { label: 'UR', className: 'whitespace-nowrap text-xs text-slate-600', render: (r) => <>{r.ur_total} diajukan{r.ur_unbudget > 0 && <span className="block">{r.ur_unbudget} di luar budget{r.ur_pending > 0 && `, ${r.ur_pending} menunggu`}</span>}</> },
            {
              label: '',
              className: 'text-right whitespace-nowrap',
              render: (r) => (
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setHistory(r)}>Riwayat</Button>
                  {res.can_manage && <Button size="sm" onClick={() => setSetting(r)}>Atur Budget</Button>}
                </div>
              ),
            },
          ]}
        />
      </Card>
      {setting && <SetBudgetModal row={setting} month={month} onClose={() => setSetting(null)} onSaved={() => { setSetting(null); reload() }} />}
      {history && <HistoryModal row={history} canManage={res?.can_manage} onClose={() => setHistory(null)} onChanged={reload} />}
    </>
  )
}

function SetBudgetModal({ row, month, onClose, onSaved }) {
  const [form, setForm] = useState({ type: 'regular', month, amount: row.regular_source === 'regular' ? String(row.regular) : '', note: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setErrors({})
    setError('')
    try {
      await api.post('/kitchen-budgets', { field_id: row.field.id, ...form, note: form.note || null })
      toast(form.type === 'regular'
        ? `Budget reguler ${row.field.name} berlaku mulai ${formatMonth(form.month)}.`
        : `Budget khusus ${row.field.name} untuk ${formatMonth(form.month)} disimpan.`)
      onSaved()
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Atur Budget · ${row.field.name}`} subtitle={`Gudang ${row.field.warehouse || '-'}`} icon="tag" onClose={onClose}>
      <Alert>{error}</Alert>
      <div className="space-y-4">
        <Segmented
          full
          options={[['regular', 'Budget reguler'], ['override', 'Khusus satu bulan']]}
          value={form.type}
          onChange={(v) => setForm({ ...form, type: v })}
        />
        <p className="text-sm text-slate-500">
          {form.type === 'regular'
            ? 'Berlaku mulai bulan yang dipilih dan seterusnya, sampai budget reguler diubah lagi.'
            : 'Hanya berlaku untuk bulan yang dipilih, menggantikan budget reguler di bulan itu.'}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={form.type === 'regular' ? 'Berlaku mulai bulan' : 'Untuk bulan'} error={errors.month?.[0]}>
            <input type="month" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Nominal budget (Rp)" error={errors.amount?.[0]}>
            <input type="number" min="0" step="any" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputClass} />
          </Field>
        </div>
        {form.amount !== '' && <p className="text-sm text-slate-600">= <b>{formatMoney(form.amount)}</b> per bulan</p>}
        <Field label="Catatan (opsional)">
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} maxLength={1000} />
        </Field>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button onClick={save} disabled={busy || form.amount === '' || !form.month}>{busy ? 'Menyimpan...' : 'Simpan'}</Button>
      </div>
    </Modal>
  )
}

function HistoryModal({ row, canManage, onClose, onChanged }) {
  const { data, loading, error, reload } = useApi('/kitchen-budgets/history', { field_id: row.field.id })
  const [err, setErr] = useState('')

  const remove = async (b) => {
    const ok = await confirmDialog({
      title: 'Hapus penetapan budget ini?',
      message: 'Gunakan hanya untuk mengoreksi salah input. Budget bulan terkait akan dihitung ulang dari penetapan lain.',
      details: [['Jenis', b.type === 'regular' ? 'Reguler' : 'Khusus satu bulan'], ['Bulan', formatMonth(b.month)], ['Nominal', formatMoney(b.amount)]],
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Hapus',
    })
    if (!ok) return
    try {
      await api.delete(`/kitchen-budgets/${b.id}`)
      reload()
      onChanged()
    } catch (e) {
      setErr(errorMessage(e))
    }
  }

  return (
    <Modal title={`Riwayat Budget · ${row.field.name}`} icon="clock" onClose={onClose} size="lg">
      <Alert>{error || err}</Alert>
      {loading && !data ? <Loading /> : (
        <Table
          rows={data?.data}
          empty="Belum pernah ditetapkan."
          columns={[
            { label: 'Ditetapkan', className: 'whitespace-nowrap', render: (b) => <>{formatDateTime(b.created_at)}<span className="block text-xs text-slate-500">{b.set_by?.name}</span></> },
            { label: 'Jenis', render: (b) => (b.type === 'regular' ? `Reguler, mulai ${formatMonth(b.month)}` : `Khusus ${formatMonth(b.month)}`) },
            { label: 'Nominal', className: 'text-right whitespace-nowrap', render: (b) => formatMoney(b.amount) },
            { label: 'Catatan', render: (b) => b.note || '-' },
            ...(canManage ? [{ label: '', className: 'text-right', render: (b) => <Button size="sm" variant="danger" onClick={() => remove(b)}>Hapus</Button> }] : []),
          ]}
        />
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------------------

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function Report() {
  const [range, setRange] = useState({ from: shiftMonth(thisMonth(), -5), to: thisMonth(), field_id: '' })
  const [exportError, setExportError] = useState('')
  const fields = useLocations().filter((l) => l.type === 'field')
  const params = Object.fromEntries(Object.entries(range).filter(([, v]) => v))
  const { data, loading, error } = useApi('/kitchen-budgets/report', params)
  const res = data?.data
  const t = res?.totals
  // Baris tanpa budget & tanpa UR tidak perlu ditampilkan.
  const rows = (res?.rows || []).filter((r) => r.regular_source || r.ur_total > 0)
  const qs = new URLSearchParams(params).toString()

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Dari bulan">
            <input type="month" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Sampai bulan">
            <input type="month" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Lapangan">
            <select value={range.field_id} onChange={(e) => setRange({ ...range, field_id: e.target.value })} className={inputClass}>
              <option value="">Semua lapangan</option>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </Field>
          <div className="ml-auto flex flex-wrap gap-2">
            <ExportButtons url={`/kitchen-budgets/report/export?${qs}`} filename={`rekap-budget-${range.from}-${range.to}`} onError={setExportError} />
          </div>
        </div>
        <div className="mt-3"><Alert>{error || exportError}</Alert></div>
      </Card>

      {loading && !res ? <Card><Loading /></Card> : t && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Budget reguler" value={formatMoney(t.regular)} />
            <Stat label="Additional budget" value={formatMoney(t.additional)} tone="amber" hint="Dari UR di luar budget yang disetujui" />
            <Stat label="Terpakai (estimasi UR)" value={formatMoney(t.used)} hint={`dari total ${formatMoney(t.total)}`} />
            <Stat label="Sisa" value={formatMoney(t.remaining)} tone={t.remaining < 0 ? 'red' : 'emerald'} />
            <Stat label="UR diajukan" value={`${t.ur_total} UR`} hint={`dalam budget ${t.ur_within} · di luar budget ${t.ur_unbudget}`} />
            <Stat label="UR di luar budget" value={`${t.ur_approved} disetujui`} hint={`ditolak ${t.ur_rejected} · menunggu ${t.ur_pending}`} />
            <Stat label="Realisasi pembelian (nilai PO)" value={formatMoney(t.po_value)} hint="PO yang sudah disetujui Finance dari UR" />
            <Stat label="Barang diterima gudang" value={formatMoney(t.received_value)} tone="emerald" />
          </div>

          <Card>
            <h2 className="mb-3 text-base font-semibold text-slate-900">Rekap per bulan & lapangan</h2>
            <Table
              rows={rows}
              rowKey={(r) => `${r.month}-${r.field.id}`}
              empty="Tidak ada budget maupun UR pada periode ini."
              columns={[
                { label: 'Bulan', className: 'whitespace-nowrap', render: (r) => formatMonth(r.month) },
                { label: 'Lapangan', render: (r) => r.field.name },
                { label: 'Reguler', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.regular) },
                { label: 'Additional', className: 'text-right whitespace-nowrap', render: (r) => (r.additional ? <span className="text-amber-700">{formatMoney(r.additional)}</span> : '-') },
                { label: 'Terpakai', className: 'whitespace-nowrap', render: (r) => <>{formatMoney(r.used)}<UsageBar used={r.used} total={r.total} /></> },
                { label: 'Sisa', className: 'text-right whitespace-nowrap', render: (r) => <span className={r.remaining < 0 ? 'text-red-600' : ''}>{formatMoney(r.remaining)}</span> },
                { label: 'UR', className: 'text-xs whitespace-nowrap text-slate-600', render: (r) => <>{r.ur_total} diajukan<span className="block">luar budget {r.ur_unbudget}: ✓{r.ur_approved} ✗{r.ur_rejected}{r.ur_pending > 0 && ` ⏳${r.ur_pending}`}</span></> },
                { label: 'Nilai PO', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.po_value) },
                { label: 'Diterima', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.received_value) },
              ]}
            />
          </Card>

          <Card>
            <h2 className="mb-3 text-base font-semibold text-slate-900">Riwayat UR ({res.requests.length})</h2>
            <Table
              rows={res.requests}
              empty="Belum ada UR yang dikirim pada periode ini."
              columns={[
                { label: 'Nomor', render: (r) => <Link to={`/ur/${r.id}`} className="link font-semibold whitespace-nowrap">{r.number}</Link> },
                { label: 'Bulan', className: 'whitespace-nowrap', render: (r) => formatMonth(r.budget_month) },
                { label: 'Lapangan', render: (r) => r.field },
                { label: 'Dikirim', className: 'whitespace-nowrap', render: (r) => formatDateTime(r.submitted_at) },
                { label: 'Budget', render: (r) => (r.is_unbudget ? <span className="text-amber-700">Di luar budget</span> : 'Dalam budget') },
                { label: 'Status', render: (r) => r.status_label },
                { label: 'Estimasi', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.estimated_total) },
                { label: 'Additional', className: 'text-right whitespace-nowrap', render: (r) => (r.additional_budget ? formatMoney(r.additional_budget) : '-') },
                { label: 'PO', render: (r) => r.po_number || '-' },
                { label: 'Nilai PO', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.po_value) },
                { label: 'Diterima', className: 'text-right whitespace-nowrap', render: (r) => formatMoney(r.received_value) },
              ]}
            />
          </Card>
        </>
      )}
    </>
  )
}
