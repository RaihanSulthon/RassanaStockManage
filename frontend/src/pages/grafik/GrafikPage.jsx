import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Spinner } from '../../components/icons'
import { Alert, Card, Loading, PageHeader, Segmented, Tabs, selectSmClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { RANGES } from '../../lib/chartTheme'
import { useApi } from '../../lib/hooks'
import { PURPOSES } from '../../lib/items'
import { FieldSection, FinanceSection, OverviewSection, PurchasingSection, WarehouseSection } from './sections'

const TABS = {
  overview: { label: 'Ringkasan', Section: OverviewSection },
  field: { label: 'Lapangan', Section: FieldSection },
  warehouse: { label: 'Gudang', Section: WarehouseSection },
  purchasing: { label: 'Pembelian', Section: PurchasingSection },
  finance: { label: 'Keuangan', Section: FinanceSection },
}

// Tab yang grafiknya per barang, sehingga bisa dilihat per brand atau per jenis.
const GROUP_TABS = ['field', 'warehouse', 'purchasing']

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
  const [group, setGroup] = useState('brand') // brand | jenis — berlaku untuk semua tab yang grafiknya per barang
  const [filters, setFilters] = useState({}) // per tab: { field_id, warehouse_id, item_id }
  const [purpose, setPurpose] = useState('') // peruntukan bahan; berlaku di tab yang grafiknya per barang
  const hasGroup = GROUP_TABS.includes(tab)

  const params = { range, ...(hasGroup ? { group, purpose: purpose || undefined } : {}), ...(filters[tab] || {}) }
  const { data, loading, error } = useApi(`/grafik/${tab}`, params)
  const setFilter = (patch) => setFilters((f) => ({ ...f, [tab]: { ...(f[tab] || {}), ...patch } }))
  // Pilihan barang per brand (id) tidak berlaku di tampilan per jenis (kunci jenis), jadi dikosongkan.
  const changeGroup = (g) => {
    setGroup(g)
    setFilters((f) => Object.fromEntries(Object.entries(f).map(([t, v]) => [t, { ...v, item_id: undefined }])))
  }
  const { Section } = TABS[tab]
  // Data lama tetap tampil (redup) saat memuat ulang, tanpa lompatan tata letak.
  // Section membaca data.group (bukan state), jadi data lama tetap dirender sesuai bentuknya.
  const ready = data && data.period?.range === range && (!hasGroup || data.group === group)

  return (
    <div className="space-y-4">
      <PageHeader title="Grafik & Analitik" subtitle="Ringkasan visual dari data stok, pengiriman, pembelian, dan pembayaran." />

      {tabs.length > 1 && <Tabs tabs={tabs.map((t) => [t, TABS[t].label])} value={tab} onChange={(t) => setSp({ tab: t }, { replace: true })} />}

      {/* Satu baris filter untuk semua grafik di tab ini */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm shadow-slate-900/[0.03]">
        <Segmented options={RANGES.map(([v, l, hint]) => [v, l, `Dikelompokkan ${hint}`])} value={range} onChange={setRange} />
        <span className="rounded-md bg-slate-50 px-2 py-1 text-xs font-medium text-slate-500">{RANGES.find((r) => r[0] === range)?.[2]}</span>
        {hasGroup && (
          <Segmented
            options={[['brand', 'Per brand', 'Tiap brand ditampilkan terpisah'], ['jenis', 'Per jenis', 'Semua brand dengan nama barang yang sama dijumlahkan']]}
            value={group}
            onChange={changeGroup}
          />
        )}
        {hasGroup && (
          <select
            className={selectClass}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            aria-label="Peruntukan"
            title="Hanya bahan dengan peruntukan ini yang dihitung (barang tidak ikut)"
          >
            <option value="">Semua peruntukan</option>
            {PURPOSES.map(([v, l]) => <option key={v} value={v}>Bahan {l}</option>)}
          </select>
        )}
        {data && <SectionFilters tab={tab} data={data} filters={filters[tab] || {}} setFilter={setFilter} />}
        {loading && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Spinner className="h-3.5 w-3.5 text-brand-600" />
            Memuat...
          </span>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      {!data && loading && (
        <Card>
          <Loading text="Memuat grafik..." />
        </Card>
      )}
      {data && (
        <div className={`transition-opacity ${loading || !ready ? 'opacity-60' : ''}`}>
          <Section data={data} role={user.role} />
        </div>
      )}
    </div>
  )
}

const selectClass = selectSmClass

function SectionFilters({ tab, data, filters, setFilter }) {
  const opts = data.options || []
  return (
    <>
      {tab === 'field' && opts.length > 1 && (
        <select className={selectClass} value={data.location?.id || ''} onChange={(e) => setFilter({ field_id: e.target.value })} aria-label="Lapangan">
          {opts.map((o) => <option key={o.id} value={o.id}>{o.name}{o.parent ? ` (Gudang ${o.parent})` : ''}{o.is_active ? '' : ' — nonaktif'}</option>)}
        </select>
      )}
      {tab === 'field' && opts.length === 1 && <span className="text-sm font-medium text-slate-700">Lapangan {data.location?.name}</span>}

      {tab === 'warehouse' && (
        <>
          {opts.length > 1 ? (
            <select className={selectClass} value={data.location?.id || ''} onChange={(e) => setFilter({ warehouse_id: e.target.value, item_id: undefined })} aria-label="Gudang">
              {opts.map((o) => <option key={o.id} value={o.id}>Gudang {o.name}{o.is_active ? '' : ' — nonaktif'}</option>)}
            </select>
          ) : (
            <span className="text-sm font-medium text-slate-700">Gudang {data.location?.name}</span>
          )}
          {data.items?.length > 0 && (
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              {data.group === 'jenis' ? 'Jenis' : 'Barang'} (arus &amp; distribusi)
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
          {data.group === 'jenis' ? 'Jenis' : 'Barang'} (riwayat harga)
          <select className={selectClass} value={data.item_id || ''} onChange={(e) => setFilter({ item_id: e.target.value })}>
            {data.items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit}) · {i.warehouse}</option>)}
          </select>
        </label>
      )}
    </>
  )
}
