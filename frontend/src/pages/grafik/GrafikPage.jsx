import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Card, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { RANGES } from '../../lib/chartTheme'
import { useApi } from '../../lib/hooks'
import { FieldSection, FinanceSection, OverviewSection, PurchasingSection, WarehouseSection } from './sections'

const TABS = {
  overview: { label: 'Ringkasan', Section: OverviewSection },
  field: { label: 'Lapangan', Section: FieldSection },
  warehouse: { label: 'Gudang', Section: WarehouseSection },
  purchasing: { label: 'Pembelian', Section: PurchasingSection },
  finance: { label: 'Keuangan', Section: FinanceSection },
}

// Tab per role (hak akses tetap dicek di backend).
const ROLE_TABS = {
  user: ['field'],
  operation1: ['field'],
  logistic: ['warehouse', 'field'],
  purchasing: ['purchasing', 'warehouse'],
  finance: ['finance', 'purchasing'],
  admin: ['overview', 'warehouse', 'field', 'purchasing', 'finance'],
}

export default function GrafikPage() {
  const { user } = useAuth()
  const tabs = ROLE_TABS[user.role] || ['field']
  const [sp, setSp] = useSearchParams()
  const tab = tabs.includes(sp.get('tab')) ? sp.get('tab') : tabs[0]
  const [range, setRange] = useState('30d')
  const [filters, setFilters] = useState({}) // per tab: { field_id, warehouse_id, item_id }

  const params = { range, ...(filters[tab] || {}) }
  const { data, loading, error } = useApi(`/grafik/${tab}`, params)
  const setFilter = (patch) => setFilters((f) => ({ ...f, [tab]: { ...(f[tab] || {}), ...patch } }))
  const { Section } = TABS[tab]
  // Data lama tetap tampil (redup) saat memuat ulang, tanpa lompatan tata letak.
  const ready = data && data.period?.range === range

  return (
    <div className="space-y-4">
      <PageHeader title="Grafik & Analitik" subtitle="Ringkasan visual dari data stok, pengiriman, pembelian, dan pembayaran." />

      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-1 border-b border-slate-300">
          {tabs.map((t) => (
            <button key={t} onClick={() => setSp({ tab: t }, { replace: true })}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
              {TABS[t].label}
            </button>
          ))}
        </div>
      )}

      {/* Satu baris filter untuk semua grafik di tab ini */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-3 shadow">
        <div className="flex rounded border border-slate-300 text-sm">
          {RANGES.map(([v, l, hint]) => (
            <button key={v} onClick={() => setRange(v)} title={`Dikelompokkan ${hint}`}
              className={`px-3 py-1.5 ${range === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {l}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500">{RANGES.find((r) => r[0] === range)?.[2]}</span>
        {data && <SectionFilters tab={tab} data={data} filters={filters[tab] || {}} setFilter={setFilter} />}
        {loading && <span className="ml-auto text-xs text-slate-400">Memuat...</span>}
      </div>

      {error && <Alert>{error}</Alert>}
      {!data && loading && <Card>Memuat grafik...</Card>}
      {data && (
        <div className={`transition-opacity ${loading || !ready ? 'opacity-60' : ''}`}>
          <Section data={data} role={user.role} />
        </div>
      )}
    </div>
  )
}

const selectClass = 'rounded border border-slate-300 px-2 py-1.5 text-sm'

function SectionFilters({ tab, data, filters, setFilter }) {
  const opts = data.options || []
  return (
    <>
      {tab === 'field' && opts.length > 1 && (
        <select className={selectClass} value={data.location?.id || ''} onChange={(e) => setFilter({ field_id: e.target.value })} aria-label="Lapangan">
          {opts.map((o) => <option key={o.id} value={o.id}>{o.name}{o.parent ? ` (Gudang ${o.parent})` : ''}{o.is_active ? '' : ' — nonaktif'}</option>)}
        </select>
      )}
      {tab === 'field' && opts.length === 1 && <span className="text-sm text-slate-600">Lapangan {data.location?.name}</span>}

      {tab === 'warehouse' && (
        <>
          {opts.length > 1 ? (
            <select className={selectClass} value={data.location?.id || ''} onChange={(e) => setFilter({ warehouse_id: e.target.value, item_id: undefined })} aria-label="Gudang">
              {opts.map((o) => <option key={o.id} value={o.id}>Gudang {o.name}{o.is_active ? '' : ' — nonaktif'}</option>)}
            </select>
          ) : (
            <span className="text-sm text-slate-600">Gudang {data.location?.name}</span>
          )}
          {data.items?.length > 0 && (
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              Barang (arus &amp; distribusi)
              <select className={selectClass} value={data.item?.id || ''} onChange={(e) => setFilter({ item_id: e.target.value })}>
                {data.items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
              </select>
            </label>
          )}
        </>
      )}

      {(tab === 'purchasing' || tab === 'finance') && (
        <select className={selectClass} value={filters.warehouse_id || ''} onChange={(e) => setFilter({ warehouse_id: e.target.value || undefined, item_id: undefined })} aria-label="Gudang">
          <option value="">Semua gudang</option>
          {opts.map((o) => <option key={o.id} value={o.id}>Gudang {o.name}</option>)}
        </select>
      )}
      {tab === 'purchasing' && data.items?.length > 0 && (
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          Barang (riwayat harga)
          <select className={selectClass} value={data.item_id || ''} onChange={(e) => setFilter({ item_id: e.target.value })}>
            {data.items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit}) · {i.warehouse}</option>)}
          </select>
        </label>
      )}
    </>
  )
}
