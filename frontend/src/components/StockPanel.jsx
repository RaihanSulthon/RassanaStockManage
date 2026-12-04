import { useState } from 'react'
import { Link } from 'react-router-dom'
import StockChangeModal from './StockChangeModal'
import { Alert, Badge, Button, Card, ExportButtons, Field, Pager, Segmented, Table, Tabs, inputClass } from './ui'
import { Icon } from './icons'
import { formatDate, formatDateTime, formatQty, todayISO } from '../lib/format'
import { useApi } from '../lib/hooks'
import { PURPOSES, STORAGES } from '../lib/items'
import { toast } from '../lib/toast'
import DateInput from './DateInput'

const STATUS = {
  below_min: <Badge tone="red">Di bawah min</Badge>,
  above_max: <Badge tone="amber">Di atas max</Badge>,
  ok: <Badge tone="green">Aman</Badge>,
}

const REF_ROUTE = { usage: '/usage', transfer: '/transfers', goods_receipt: null, user_request: '/ur', excess_delivery: '/excess' }

/**
 * Saldo stok harian / mingguan / bulanan untuk SATU lokasi (gudang atau lapangan), mutasi, dan ubah stok manual.
 * canAdjust: tampilkan tombol "Ubah Stok" (aturan role ditentukan halaman pemanggil, dicek ulang di BE).
 */
export default function StockPanel({ location, canAdjust = false }) {
  const [period, setPeriod] = useState('harian')
  const [date, setDate] = useState(todayISO())
  const [range, setRange] = useState({ from: todayISO(), to: todayISO() })
  const [category, setCategory] = useState('')
  const [storage, setStorage] = useState('')
  const [purpose, setPurpose] = useState('')
  const [tab, setTab] = useState('saldo')
  const [group, setGroup] = useState('brand') // brand | jenis
  const [page, setPage] = useState(1)
  const [adjusting, setAdjusting] = useState(false)
  const [message, setMessage] = useState(null)

  // Penyimpanan & peruntukan hanya dimiliki bahan: memilihnya otomatis mengubah jenis ke Bahan,
  // dan memilih jenis Semua/Barang mengosongkannya (keduanya nonaktif saat jenis Barang).
  const changeCategory = (v) => {
    setCategory(v)
    if (v !== 'bahan') {
      setStorage('')
      setPurpose('')
    }
  }
  const changeBahanFilter = (setter) => (e) => {
    setter(e.target.value)
    if (e.target.value) setCategory('bahan')
  }

  const loc = location?.id || ''
  const params = { location_id: loc, period, date, ...(period === 'custom' ? range : {}) }
  // Filter jenis/penyimpanan/peruntukan disaring di backend, jadi PDF/Excel ikut tersaring.
  const reportParams = { ...params, group, category, storage, purpose }
  const report = useApi(loc ? '/stock/report' : null, reportParams)
  const movements = useApi(loc && tab === 'mutasi' ? '/stock/movements' : null, { ...params, page })
  // Saat ganti tampilan, data lama (bentuk baris berbeda) jangan dirender sampai data baru datang.
  const rows = report.data?.group === group ? report.data.data : []
  const isWarehouse = location?.type === 'warehouse'
  const qs = new URLSearchParams(Object.entries(reportParams).filter(([, v]) => v)).toString()
  const attrColumns = [
    { label: 'Penyimpanan', render: (r) => r.storage_label || <span className="text-slate-400">-</span> },
    { label: 'Peruntukan', render: (r) => r.purpose_label || <span className="text-slate-400">-</span> },
  ]

  return (
    <div className="space-y-4">
      <Card>
        {loc && (
          <div className="mb-4 flex flex-wrap items-center justify-end gap-2 border-b border-slate-100 pb-4">
            <span className="mr-auto flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Icon name="box" className="h-5 w-5 text-brand-600" />
              Laporan Stok
            </span>
            <ExportButtons url={`/stock/report/export?${qs}`} filename={`saldo-stok-${location?.name || loc}-${report.data?.from || date}`} onError={(t) => setMessage({ kind: 'error', text: t })} />
            {canAdjust && location?.is_active !== false && (
              <Button size="sm" variant="warning" onClick={() => setAdjusting(true)}>
                <Icon name="pencil" className="h-4 w-4" strokeWidth={2} />
                Ubah Stok
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Periode">
            <Segmented
              options={[['harian', 'Harian'], ['mingguan', 'Mingguan'], ['bulanan', 'Bulanan'], ['custom', 'Rentang']]}
              value={period}
              onChange={(v) => (setPeriod(v), setPage(1))}
            />
          </Field>
          {period === 'custom' ? (
            <>
              <Field label="Dari"><DateInput value={range.from} max={range.to || undefined} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputClass} /></Field>
              <Field label="Sampai"><DateInput value={range.to} min={range.from || undefined} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputClass} /></Field>
            </>
          ) : (
            <Field label="Tanggal acuan"><DateInput value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} className={inputClass} /></Field>
          )}
          <Field label="Jenis">
            <select value={category} onChange={(e) => changeCategory(e.target.value)} className={inputClass}>
              <option value="">Semua</option>
              <option value="bahan">Bahan</option>
              <option value="barang">Barang</option>
            </select>
          </Field>
          <Field label="Penyimpanan">
            <select value={storage} onChange={changeBahanFilter(setStorage)} disabled={category === 'barang'} title={category === 'barang' ? 'Hanya untuk bahan' : undefined} className={inputClass}>
              <option value="">{category === 'barang' ? 'Khusus bahan' : 'Semua'}</option>
              {STORAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Peruntukan">
            <select value={purpose} onChange={changeBahanFilter(setPurpose)} disabled={category === 'barang'} title={category === 'barang' ? 'Hanya untuk bahan' : undefined} className={inputClass}>
              <option value="">{category === 'barang' ? 'Khusus bahan' : 'Semua'}</option>
              {PURPOSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        {report.data && (
          <p className="mt-4 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
            <Icon name={isWarehouse ? 'warehouse' : 'field'} className="h-4 w-4 text-slate-400" />
            {isWarehouse ? 'Gudang' : 'Lapangan'} <b className="font-semibold text-slate-700">{report.data.location.name}</b>
            {report.data.location.parent && ` · di bawah Gudang ${report.data.location.parent.name}`} · {formatDate(report.data.from)}
            {report.data.from !== report.data.to && ` s/d ${formatDate(report.data.to)}`}
          </p>
        )}
      </Card>

      <Card>
        <Alert kind={message?.kind}>{message?.text}</Alert>
        <Alert>{report.error}</Alert>
        <Tabs className="mb-4" tabs={[['saldo', 'Saldo per barang'], ['mutasi', 'Mutasi (riwayat keluar-masuk)']]} value={tab} onChange={setTab} />

        {tab === 'saldo' && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Segmented options={[['brand', 'Per brand'], ['jenis', 'Per jenis']]} value={group} onChange={setGroup} />
            <span className="text-xs text-slate-500">
              {group === 'jenis' ? 'Semua brand dengan nama barang yang sama dijumlahkan.' : 'Tiap brand ditampilkan terpisah, dengan min/max masing-masing.'}
            </span>
          </div>
        )}

        {tab === 'saldo' && group === 'jenis' ? (
          <Table
            loading={report.loading}
            rowKey={(r) => r.key}
            rows={rows}
            empty="Belum ada barang atau stok di lokasi ini pada periode tersebut."
            columns={[
              {
                label: 'Barang',
                render: (r) => (
                  <>
                    <span className="font-medium text-slate-800">{r.name}</span>
                    <span className="block text-xs text-slate-500">{r.brand_count} brand{r.brands.length ? `: ${r.brands.join(', ')}` : ''}</span>
                  </>
                ),
              },
              { label: 'Jenis', render: (r) => (r.category === 'bahan' ? 'Bahan' : 'Barang') },
              ...attrColumns,
              { label: 'Satuan', render: (r) => r.unit },
              { label: 'Saldo awal', className: 'text-right', render: (r) => formatQty(r.opening) },
              { label: 'Masuk', className: 'text-right text-emerald-700', render: (r) => (r.in ? `+${formatQty(r.in)}` : '-') },
              { label: 'Keluar', className: 'text-right text-red-600', render: (r) => (r.out ? `-${formatQty(r.out)}` : '-') },
              { label: 'Saldo akhir', className: 'text-right font-semibold text-slate-900', render: (r) => formatQty(r.closing) },
              ...(isWarehouse
                ? [{
                    label: 'Status brand',
                    render: (r) =>
                      r.below_min || r.above_max ? (
                        <div className="flex flex-wrap gap-1">
                          {r.below_min > 0 && <Badge tone="red">{r.below_min} di bawah min</Badge>}
                          {r.above_max > 0 && <Badge tone="amber">{r.above_max} di atas max</Badge>}
                        </div>
                      ) : (
                        <Badge tone="green">Semua aman</Badge>
                      ),
                  }]
                : []),
            ]}
          />
        ) : tab === 'saldo' ? (
          <Table
            loading={report.loading}
            rowKey={(r) => r.item_id}
            rows={rows}
            empty="Belum ada barang atau stok di lokasi ini pada periode tersebut."
            columns={[
              { label: 'Barang', render: (r) => <span className="font-medium text-slate-800">{r.name}</span> },
              { label: 'Jenis', render: (r) => (r.category === 'bahan' ? 'Bahan' : 'Barang') },
              ...attrColumns,
              { label: 'Satuan', render: (r) => r.unit },
              { label: 'Saldo awal', className: 'text-right', render: (r) => formatQty(r.opening) },
              { label: 'Masuk', className: 'text-right text-emerald-700', render: (r) => (r.in ? `+${formatQty(r.in)}` : '-') },
              { label: 'Keluar', className: 'text-right text-red-600', render: (r) => (r.out ? `-${formatQty(r.out)}` : '-') },
              { label: 'Saldo akhir', className: 'text-right font-semibold text-slate-900', render: (r) => formatQty(r.closing) },
              ...(isWarehouse
                ? [
                    { label: 'Min / Max', className: 'text-right text-slate-500 whitespace-nowrap', render: (r) => `${formatQty(r.min_stock)} / ${formatQty(r.max_stock)}` },
                    { label: 'Status', render: (r) => STATUS[r.status] },
                  ]
                : []),
            ]}
          />
        ) : (
          <>
            <Table
              loading={movements.loading}
              rows={movements.data?.data}
              empty="Tidak ada mutasi pada periode ini."
              columns={[
                { label: 'Tanggal', render: (m) => formatDate(m.date) },
                { label: 'Barang', render: (m) => m.item?.name },
                { label: 'Jenis mutasi', render: (m) => m.type_label },
                { label: 'Jumlah', className: 'text-right', render: (m) => <span className={`font-medium ${m.quantity > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{m.quantity > 0 ? '+' : ''}{formatQty(m.quantity)} {m.item?.unit}</span> },
                { label: 'Saldo setelah', className: 'text-right', render: (m) => formatQty(m.balance_after) },
                {
                  label: 'Referensi',
                  render: (m) =>
                    m.reference_number ? (REF_ROUTE[m.reference_type] ? <Link className="link" to={`${REF_ROUTE[m.reference_type]}/${m.reference_id}`}>{m.reference_number}</Link> : m.reference_number) : '-',
                },
                { label: 'Oleh', render: (m) => m.user?.name || '-' },
                { label: 'Catatan', render: (m) => <span className="text-slate-500">{m.note || '-'}</span> },
                { label: 'Dicatat', render: (m) => <span className="text-xs text-slate-400">{formatDateTime(m.created_at)}</span> },
              ]}
            />
            <Pager meta={movements.data?.meta} page={page} setPage={setPage} />
          </>
        )}
      </Card>

      {adjusting && (
        <StockChangeModal
          location={location}
          onClose={() => setAdjusting(false)}
          onDone={(text) => {
            setAdjusting(false)
            setMessage(null)
            toast(text)
            report.reload()
            movements.reload()
          }}
        />
      )}
    </div>
  )
}
