import { BarList, ChartCard, MiniTrend, PointLine, StackedBarList, StatTile, StatusText, TimeColumns } from '../../components/charts'
import { ORDINAL, OTHER, SERIES, STATUS, bucketTitle, compact, days, hours, num, rpCompact } from '../../lib/chartTheme'
import { formatDate, formatMoney, formatQty } from '../../lib/format'

// ===========================================================================
// Lapangan (Kitchen, Operation, Logistic, Admin)
// ===========================================================================

const COVER = [
  { max: 3, color: STATUS.critical, icon: '●', label: 'Segera habis' },
  { max: 7, color: STATUS.warning, icon: '▲', label: 'Menipis' },
  { max: Infinity, color: STATUS.good, icon: '✓', label: 'Aman' },
]
const coverStatus = (d) => (d === null ? null : COVER.find((c) => d < c.max))

// Per jenis: satu baris mewakili beberapa brand; tampilkan brand-nya sebagai keterangan.
const brandNote = (r) => (r.brands?.length ? `${r.brands.length} brand: ${r.brands.join(', ')}` : '')
const brandColumn = (byJenis) => (byJenis ? [{ label: 'Brand', render: (r) => r.brands?.join(', ') || '-' }] : [])

export function FieldSection({ data }) {
  const { cover, usage, receipts, ur, period } = data
  const byJenis = data.group === 'jenis'
  const unit = period.unit
  const shown = cover.slice(0, 12)
  const totalComplete = receipts.reduce((s, r) => s + r.complete, 0)
  const totalShort = receipts.reduce((s, r) => s + r.short, 0)
  const lines = totalComplete + totalShort
  const urMax = Math.max(...ur.stages.map((s) => s.count), 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        className="lg:col-span-2"
        title="Stok cukup untuk berapa hari"
        subtitle={`Sisa stok lapangan ÷ rata-rata pemakaian 7 hari terakhir${byJenis ? ', semua brand dijumlahkan' : ''}. Barang yang segera habis sebaiknya segera dimintakan lewat UR.`}
        empty={cover.length === 0}
        emptyText="Belum ada stok atau pemakaian di lapangan ini."
        legend={[...COVER.map((c) => ({ label: `${c.label} (${c.max === 3 ? '< 3' : c.max === 7 ? '3–7' : '≥ 7'} hari)`, color: c.color })), { label: 'Tidak dipakai 7 hari terakhir', color: '#cbd5e1' }]}
        table={{
          columns: [
            { label: 'Barang', render: (r) => r.name },
            ...brandColumn(byJenis),
            { label: 'Sisa', right: true, render: (r) => `${formatQty(r.balance)} ${r.unit}` },
            { label: 'Rata-rata/hari', right: true, render: (r) => `${num(r.avg_daily, 2)} ${r.unit}` },
            { label: 'Cukup untuk', right: true, render: (r) => (r.days === null ? 'Tidak dipakai' : days(r.days)) },
          ],
          rows: cover,
        }}
      >
        <BarList
          max={30}
          rows={shown.map((r) => {
            const st = coverStatus(r.days)
            return {
              key: r.item_id,
              label: r.name,
              sub: [byJenis && brandNote(r), `Sisa ${formatQty(r.balance)} ${r.unit} · pakai ±${num(r.avg_daily, 2)}/hari`].filter(Boolean).join(' · '),
              value: r.days === null ? 0 : Math.min(r.days, 30),
              display: r.days === null ? '-' : r.days >= 30 ? '30+ hari' : days(r.days),
              color: st?.color || '#cbd5e1',
              note: st ? <StatusText color={st.color} icon={st.icon}>{st.label}</StatusText> : <span className="text-slate-400">Tidak dipakai</span>,
            }
          })}
        />
        {cover.length > shown.length && <p className="mt-2 text-xs text-slate-500">Menampilkan 12 dari {cover.length} barang. Buka tampilan Tabel untuk semuanya.</p>}
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title={`Tren pemakaian — 5 ${byJenis ? 'jenis' : 'barang'} terbanyak`}
        subtitle={`Tiap ${byJenis ? 'jenis (semua brand dijumlahkan)' : 'barang'} punya grafik sendiri karena satuannya berbeda.`}
        empty={usage.length === 0}
        emptyText="Belum ada pemakaian pada periode ini."
        table={{
          columns: [
            { label: 'Barang', render: (r) => r.name },
            ...brandColumn(byJenis),
            { label: 'Total dipakai', right: true, render: (r) => `${formatQty(r.total)} ${r.unit}` },
          ],
          rows: usage,
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {usage.map((u) => (
            <div key={u.item_id}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium text-slate-700">{u.name}</span>
                <span className="shrink-0 text-xs text-slate-500">total {formatQty(u.total)} {u.unit}</span>
              </div>
              {byJenis && <div className="-mt-0.5 mb-1 truncate text-xs text-slate-400">{brandNote(u)}</div>}
              <MiniTrend points={u.points} unit={unit} color={SERIES[0]} valueLabel={`Dipakai (${u.unit})`} />
            </div>
          ))}
        </div>
      </ChartCard>

      <ChartCard
        title="Penerimaan barang dari gudang"
        subtitle={lines ? `${num((totalComplete / lines) * 100, 0)}% baris barang diterima lengkap (${totalComplete} dari ${lines}).` : 'Jumlah baris barang yang diterima lengkap vs kurang.'}
        empty={lines === 0}
        emptyText="Belum ada kiriman yang diterima pada periode ini."
        legend={[{ label: 'Lengkap', color: STATUS.good }, { label: 'Kurang saat diterima', color: STATUS.serious }]}
        table={{
          columns: [
            { label: 'Periode', render: (r) => bucketTitle(r.bucket, unit) },
            { label: 'Lengkap', right: true, render: (r) => r.complete },
            { label: 'Kurang', right: true, render: (r) => r.short },
          ],
          rows: receipts.filter((r) => r.complete || r.short),
        }}
      >
        <TimeColumns data={receipts} unit={unit} stacked format={(v) => num(v, 0)}
          series={[{ key: 'complete', name: 'Lengkap', color: STATUS.good }, { key: 'short', name: 'Kurang saat diterima', color: STATUS.serious }]} />
      </ChartCard>

      <ChartCard
        title="Permintaan barang (UR) per tahap"
        subtitle={`UR yang dikirim pada periode ini: ${ur.total}. Rata-rata sampai barang diterima lapangan: ${ur.lead_days === null ? '-' : days(ur.lead_days)}${ur.lead_count ? ` (${ur.lead_count} UR selesai)` : ''}.`}
        empty={ur.total === 0}
        emptyText="Belum ada UR yang dikirim pada periode ini."
        table={{ columns: [{ label: 'Tahap', render: (r) => r.label }, { label: 'Jumlah UR', right: true, render: (r) => r.count }], rows: ur.stages }}
      >
        <BarList max={urMax} labelWidth="sm:w-56"
          rows={ur.stages.map((s) => ({ key: s.key, label: s.label, value: s.count, display: `${s.count} UR`, color: SERIES[0] }))} />
      </ChartCard>
    </div>
  )
}

// ===========================================================================
// Gudang (Logistic, Admin, Purchasing) — tanpa harga
// ===========================================================================

const LIMIT = {
  below: { color: STATUS.critical, icon: '●', label: 'Di bawah min' },
  above: { color: STATUS.warning, icon: '▲', label: 'Di atas max' },
  ok: { color: SERIES[0], icon: '✓', label: 'Normal' },
}

function LimitRows({ rows }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const scale = Math.max(r.max ?? 0, r.min ?? 0, r.balance, 1) * 1.15
        const pct = (v) => `${Math.min(100, (v / scale) * 100)}%`
        const st = LIMIT[r.status]
        const lo = r.min ?? 0
        const hi = r.max ?? scale
        return (
          <li key={r.item_id} className="flex flex-col gap-1 rounded px-1 py-0.5 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-3"
            title={`${r.name}: ${formatQty(r.balance)} ${r.unit} · min ${r.min ?? '-'} · max ${r.max ?? '-'}`}>
            <div className="min-w-0 text-sm sm:w-48 sm:shrink-0">
              <div className="truncate text-slate-700">{r.name}</div>
              <div className="truncate text-xs text-slate-400">min {r.min === null ? '-' : formatQty(r.min)} · max {r.max === null ? '-' : formatQty(r.max)} {r.unit}</div>
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="relative h-4 min-w-0 flex-1">
                {/* pita rentang min–max */}
                <div className="absolute inset-y-0 rounded-sm border border-slate-300 bg-slate-100" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />
                {r.balance > 0 && <div className="absolute top-0.5 left-0 h-3 rounded-r-sm" style={{ width: pct(r.balance), background: st.color }} />}
              </div>
              <div className="w-24 shrink-0 text-right text-sm tabular-nums text-slate-800">{formatQty(r.balance)} {r.unit}</div>
            </div>
            <div className="sm:w-28 sm:shrink-0"><StatusText color={st.color} icon={st.icon}>{st.label}</StatusText></div>
          </li>
        )
      })}
    </ul>
  )
}

function VendorPunctuality({ vendors }) {
  return (
    <StackedBarList
      rows={vendors.map((v) => ({
        key: v.vendor_id,
        label: v.name,
        sub: [
          `${v.po_count} PO`,
          v.avg_days_late ? `telat rata-rata ${num(v.avg_days_late, 1)} hari` : null,
          v.late_open ? `${v.late_open} lewat estimasi & belum datang` : null,
        ].filter(Boolean).join(' · '),
        display: v.on_time_pct === null ? 'Belum diukur' : `${v.on_time_pct}% tepat`,
        parts: [
          { key: 'on', label: 'Tepat waktu', value: v.on_time, color: STATUS.good },
          { key: 'late', label: 'Terlambat', value: v.late, color: STATUS.serious },
          { key: 'open', label: 'Lewat estimasi, belum datang', value: v.late_open, color: STATUS.critical },
        ],
      }))}
    />
  )
}

const vendorLegend = [
  { label: 'Tepat waktu', color: STATUS.good },
  { label: 'Terlambat', color: STATUS.serious },
  { label: 'Lewat estimasi, belum datang', color: STATUS.critical },
]

/** Per jenis: tiap baris = total stok satu jenis, batangnya komposisi per brand (100%), diwarnai status min/max brand itu. */
function JenisStockCard({ rows }) {
  const below = rows.filter((r) => r.below).length
  return (
    <ChartCard
      className="lg:col-span-2"
      title="Stok gudang per jenis"
      subtitle={`Total stok semua brand per jenis barang. Batang menunjukkan komposisi per brand; warnanya status min/max masing-masing brand. ${below} jenis punya brand di bawah minimal.`}
      empty={rows.length === 0}
      emptyText="Belum ada barang aktif di gudang ini."
      legend={[{ label: 'Brand di bawah min', color: LIMIT.below.color }, { label: 'Brand di atas max', color: LIMIT.above.color }, { label: 'Brand normal', color: LIMIT.ok.color }]}
      table={{
        columns: [
          { label: 'Jenis', render: (r) => r.name },
          { label: 'Brand', render: (r) => r.parts.map((p) => `${p.brand} ${formatQty(p.balance)}${p.status === 'ok' ? '' : ` (${LIMIT[p.status].label.toLowerCase()})`}`).join(', ') },
          { label: 'Total stok', right: true, render: (r) => `${formatQty(r.balance)} ${r.unit}` },
          { label: 'Di bawah min', right: true, render: (r) => r.below || '-' },
          { label: 'Di atas max', right: true, render: (r) => r.above || '-' },
        ],
        rows,
      }}
    >
      <StackedBarList
        max={100}
        rows={rows.map((r) => ({
          key: r.key,
          label: r.name,
          sub: [`${r.brand_count} brand`, r.below && `${r.below} di bawah min`, r.above && `${r.above} di atas max`].filter(Boolean).join(' · '),
          display: `${formatQty(r.balance)} ${r.unit}`,
          parts: r.parts.map((p) => ({
            key: p.item_id,
            label: p.brand,
            value: r.balance > 0 ? (p.balance / r.balance) * 100 : 0,
            display: `${formatQty(p.balance)} ${r.unit}${p.status === 'ok' ? '' : ` · ${LIMIT[p.status].label.toLowerCase()}`}`,
            color: LIMIT[p.status].color,
          })),
        }))}
      />
    </ChartCard>
  )
}

export function WarehouseSection({ data }) {
  const { limits, limits_missing, flow, distribution, shortages, vendors, item, period } = data
  const byJenis = data.group === 'jenis'
  const unit = period.unit
  const below = limits.filter((l) => l.status === 'below').length
  const above = limits.filter((l) => l.status === 'above').length
  const flowIn = flow.reduce((s, r) => s + r.in, 0)
  const flowOut = flow.reduce((s, r) => s + r.out, 0)
  const shortTotal = shortages.reduce((s, r) => s + r.count, 0)
  const itemName = item ? `${item.name} (${item.unit})${byJenis && item.brands?.length > 1 ? ` · ${item.brands.length} brand` : ''}` : '-'

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {byJenis ? <JenisStockCard rows={data.jenis_stock || []} /> : (
      <ChartCard
        className="lg:col-span-2"
        title="Stok gudang vs batas minimal & maksimal"
        subtitle={`${below} barang di bawah minimal (perlu PR), ${above} di atas maksimal.${limits_missing ? ` ${limits_missing} barang belum punya batas min/max.` : ''}`}
        empty={limits.length === 0}
        emptyText="Belum ada barang dengan batas min/max. Purchasing bisa mengaturnya di menu Gudang → Barang."
        legend={[...Object.values(LIMIT).map((s) => ({ label: s.label, color: s.color })), { label: 'Rentang min–max', kind: 'band' }]}
        table={{
          columns: [
            { label: 'Barang', render: (r) => r.name },
            { label: 'Stok', right: true, render: (r) => `${formatQty(r.balance)} ${r.unit}` },
            { label: 'Min', right: true, render: (r) => (r.min === null ? '-' : formatQty(r.min)) },
            { label: 'Max', right: true, render: (r) => (r.max === null ? '-' : formatQty(r.max)) },
            { label: 'Status', render: (r) => LIMIT[r.status].label },
          ],
          rows: limits,
        }}
      >
        <LimitRows rows={limits} />
      </ChartCard>
      )}

      <ChartCard
        title={`Barang masuk vs keluar — ${itemName}`}
        subtitle={`Masuk dari vendor (+ selisih kembali) ${formatQty(flowIn)}, keluar ke lapangan ${formatQty(flowOut)} ${item?.unit || ''}${byJenis ? ', semua brand dijumlahkan' : ''}. Ganti ${byJenis ? 'jenis' : 'barang'} di filter atas.`}
        empty={!item || flowIn + flowOut === 0}
        emptyText="Tidak ada barang masuk/keluar untuk barang ini pada periode ini."
        legend={[{ label: 'Masuk', color: SERIES[0] }, { label: 'Keluar ke lapangan', color: SERIES[1] }]}
        table={{
          columns: [
            { label: 'Periode', render: (r) => bucketTitle(r.bucket, unit) },
            { label: 'Masuk', right: true, render: (r) => formatQty(r.in) },
            { label: 'Keluar', right: true, render: (r) => formatQty(r.out) },
          ],
          rows: flow.filter((r) => r.in || r.out),
        }}
      >
        <TimeColumns data={flow} unit={unit} series={[{ key: 'in', name: 'Masuk', color: SERIES[0] }, { key: 'out', name: 'Keluar ke lapangan', color: SERIES[1] }]} />
      </ChartCard>

      <ChartCard
        title={`Distribusi ke lapangan — ${itemName}`}
        subtitle={`Jumlah yang dikirim ke tiap lapangan pada periode ini${byJenis ? ' (semua brand dijumlahkan)' : ''}.`}
        empty={distribution.length === 0}
        emptyText="Barang ini belum dikirim ke lapangan pada periode ini."
        table={{
          columns: [
            { label: 'Lapangan', render: (r) => r.name },
            { label: 'Dikirim', right: true, render: (r) => `${formatQty(r.sent)} ${item?.unit || ''}` },
            { label: 'Pengiriman', right: true, render: (r) => r.transfers },
          ],
          rows: distribution,
        }}
      >
        <BarList rows={distribution.map((d) => ({ key: d.id, label: d.name, sub: `${d.transfers} pengiriman`, value: d.sent, display: `${formatQty(d.sent)} ${item?.unit || ''}`, color: SERIES[0] }))} />
      </ChartCard>

      <ChartCard
        title="Selisih kiriman ke lapangan"
        subtitle={`${shortTotal} baris barang diterima kurang dari yang dikirim, dikelompokkan menurut tindak lanjutnya.`}
        empty={shortTotal === 0}
        emptyText="Tidak ada selisih kiriman pada periode ini."
        table={{ columns: [{ label: 'Status', render: (r) => r.label }, { label: 'Baris barang', right: true, render: (r) => r.count }], rows: shortages }}
      >
        <BarList labelWidth="sm:w-52" rows={shortages.map((s) => ({ key: s.key, label: s.label, value: s.count, display: `${s.count} baris`, color: SERIES[0] }))} />
      </ChartCard>

      <ChartCard
        title="Ketepatan waktu vendor"
        subtitle="Kedatangan pertama dibanding estimasi tiba di PO (PO yang dipesan pada periode ini)."
        empty={vendors.length === 0}
        emptyText="Belum ada PO terkirim ke vendor pada periode ini."
        legend={vendorLegend}
        table={{
          columns: [
            { label: 'Vendor', render: (r) => r.name },
            { label: 'PO', right: true, render: (r) => r.po_count },
            { label: 'Tepat', right: true, render: (r) => r.on_time },
            { label: 'Terlambat', right: true, render: (r) => r.late },
            { label: 'Lewat estimasi', right: true, render: (r) => r.late_open },
            { label: 'Rata-rata telat', right: true, render: (r) => (r.avg_days_late ? `${num(r.avg_days_late)} hari` : '-') },
          ],
          rows: vendors,
        }}
      >
        <VendorPunctuality vendors={vendors} />
      </ChartCard>
    </div>
  )
}

// ===========================================================================
// Pembelian (Purchasing, Finance, Admin)
// ===========================================================================

const stackSeries = (series) => series.map((s, i) => ({ key: s.key, name: s.name, color: s.key === 'other' ? OTHER : SERIES[i] }))

function Meter({ label, pct, color }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-20 shrink-0 text-slate-500">{label}</span>
      <div className="h-2 flex-1 rounded-full bg-slate-100">
        {pct !== null && <div className="h-2 rounded-full" style={{ width: `${pct}%`, background: color }} />}
      </div>
      <span className="w-12 shrink-0 text-right tabular-nums text-slate-800">{pct === null ? '-' : `${pct}%`}</span>
    </div>
  )
}

export function PurchasingSection({ data }) {
  const { spend, prices, items, item_id, vendors, pipeline, period } = data
  const byJenis = data.group === 'jenis'
  const unit = period.unit
  const series = stackSeries(spend.series)
  const item = items.find((i) => i.id === item_id)
  const pricePoints = prices.map((p, i) => ({
    x: i,
    label: formatDate(p.date).replace(/\s\d{4}$/, ''),
    title: `${formatDate(p.date)} · ${p.number}`,
    value: p.price,
    detail: [
      { label: 'Harga satuan', value: formatMoney(p.price) },
      ...(byJenis ? [{ label: 'Brand', value: p.brand || '-' }] : []),
      { label: 'Vendor', value: p.vendor },
    ],
  }))
  const first = prices[0]?.price
  const last = prices[prices.length - 1]?.price
  // Per jenis, PO pertama & terakhir bisa beda brand, jadi persentase naik/turun tidak bermakna.
  const change = !byJenis && first && last && prices.length > 1 ? ((last - first) / first) * 100 : null
  const priceBrands = [...new Set(prices.map((p) => p.brand).filter(Boolean))]
  const stageMax = Math.max(...pipeline.stages.map((s) => s.count), 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-4">
        <StatTile label="Total pembelian (PO disetujui)" value={rpCompact(spend.total)} hint={formatMoney(spend.total)} />
        {pipeline.durations.map((d) => (
          <StatTile key={d.label} label={d.label} value={d.days === null ? '-' : days(d.days)} hint={d.count ? `rata-rata dari ${d.count} PO` : 'belum ada data'} />
        )).slice(0, 3)}
      </div>

      <ChartCard
        className="lg:col-span-2"
        title="Nilai pembelian per periode"
        subtitle="Total PO yang sudah disetujui Finance, menurut tanggal PO, dipecah per vendor (4 terbesar + lainnya)."
        empty={spend.total === 0}
        emptyText="Belum ada PO yang disetujui pada periode ini."
        legend={series.map((s) => ({ label: s.name, color: s.color }))}
        table={{
          columns: [
            { label: 'Periode', render: (r) => bucketTitle(r.bucket, unit) },
            ...series.map((s) => ({ label: s.name, right: true, render: (r) => formatMoney(r[s.key] || 0) })),
          ],
          rows: spend.points.filter((p) => series.some((s) => p[s.key])),
        }}
      >
        <TimeColumns data={spend.points} unit={unit} stacked series={series} format={compact} height={260} />
      </ChartCard>

      <ChartCard
        title={`Riwayat harga — ${item ? `${item.name} (${item.unit})` : '-'}`}
        subtitle={
          byJenis
            ? `Harga satuan per PO untuk semua brand jenis ini${priceBrands.length ? ` (${priceBrands.join(', ')})` : ''}. Arahkan kursor ke titik untuk melihat brand-nya.`
            : change === null ? 'Harga satuan per PO. Pilih barang di filter atas.' : `Harga ${change > 0 ? 'naik' : change < 0 ? 'turun' : 'tetap'} ${num(Math.abs(change), 1)}% dari PO pertama ke terakhir pada periode ini.`
        }
        empty={prices.length === 0}
        emptyText={`Belum ada PO untuk ${byJenis ? 'jenis' : 'barang'} ini pada periode ini.`}
        table={{
          columns: [
            { label: 'Tanggal', render: (r) => formatDate(r.date) },
            { label: 'PO', render: (r) => r.number },
            ...(byJenis ? [{ label: 'Brand', render: (r) => r.brand || '-' }] : []),
            { label: 'Vendor', render: (r) => r.vendor },
            { label: 'Harga', right: true, render: (r) => formatMoney(r.price) },
          ],
          rows: prices,
        }}
      >
        <PointLine points={pricePoints} color={SERIES[0]} format={rpCompact} />
      </ChartCard>

      <ChartCard
        title="Kinerja vendor"
        subtitle="Tepat waktu: kedatangan pertama ≤ estimasi tiba. Kelengkapan: jumlah diterima ÷ dipesan (PO yang sudah selesai)."
        empty={vendors.length === 0}
        emptyText="Belum ada PO terkirim ke vendor pada periode ini."
        table={{
          columns: [
            { label: 'Vendor', render: (r) => r.name },
            { label: 'PO', right: true, render: (r) => r.po_count },
            { label: 'Tepat waktu', right: true, render: (r) => (r.on_time_pct === null ? '-' : `${r.on_time_pct}%`) },
            { label: 'Kelengkapan', right: true, render: (r) => (r.complete_pct === null ? '-' : `${r.complete_pct}%`) },
            { label: 'Rata-rata telat', right: true, render: (r) => (r.avg_days_late ? `${num(r.avg_days_late)} hari` : '-') },
          ],
          rows: vendors,
        }}
      >
        <ul className="space-y-3">
          {vendors.map((v) => (
            <li key={v.vendor_id} className="rounded px-1 py-0.5 hover:bg-slate-50">
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate text-slate-700">{v.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{v.po_count} PO{v.late_open ? ` · ${v.late_open} lewat estimasi` : ''}</span>
              </div>
              <Meter label="Tepat waktu" pct={v.on_time_pct} color={SERIES[0]} />
              <Meter label="Kelengkapan" pct={v.complete_pct} color={SERIES[0]} />
            </li>
          ))}
        </ul>
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Alur PR → PO saat ini"
        subtitle={`Jumlah dokumen yang sedang berada di tiap tahap. ${pipeline.durations[3]?.days !== null && pipeline.durations[3]?.days !== undefined ? `Vendor rata-rata mengirim ${days(pipeline.durations[3].days)} setelah PO dikirim.` : ''}`}
        empty={stageMax === 0}
        emptyText="Tidak ada PR/PO yang sedang berjalan."
        table={{ columns: [{ label: 'Tahap', render: (r) => r.label }, { label: 'Jumlah', right: true, render: (r) => r.count }], rows: pipeline.stages }}
      >
        <BarList max={stageMax} labelWidth="sm:w-56" rows={pipeline.stages.map((s) => ({ key: s.key, label: s.label, value: s.count, display: `${s.count} dokumen`, color: SERIES[0] }))} />
      </ChartCard>
    </div>
  )
}

// ===========================================================================
// Keuangan (Finance, Admin)
// ===========================================================================

function DivergingRows({ rows }) {
  const top = Math.max(...rows.map((r) => Math.abs(r.diff)), 1)
  return (
    <ul className="space-y-2">
      {rows.map((r) => {
        const w = `${(Math.abs(r.diff) / top) * 50}%`
        const over = r.diff > 0
        return (
          <li key={r.id} className="flex flex-col gap-1 rounded px-1 py-0.5 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-3"
            title={`Tagihan ${formatMoney(r.invoiced)} · barang diterima ${formatMoney(r.received)}`}>
            <div className="min-w-0 text-sm sm:w-40 sm:shrink-0">
              <div className="truncate text-slate-700">{r.number}</div>
              <div className="truncate text-xs text-slate-400">{r.vendor}</div>
            </div>
            <div className="relative h-3 min-w-0 flex-1">
              <div className="absolute inset-y-[-3px] left-1/2 w-px bg-slate-300" />
              <div className={`absolute top-0 h-3 ${over ? 'left-1/2 rounded-r-sm' : 'right-1/2 rounded-l-sm'}`}
                style={{ width: w, background: over ? SERIES[1] : SERIES[0] }} />
            </div>
            <div className="w-32 shrink-0 text-right text-sm tabular-nums text-slate-800">{over ? '+' : '−'}{formatMoney(Math.abs(r.diff))}</div>
          </li>
        )
      })}
    </ul>
  )
}

export function FinanceSection({ data }) {
  const { aging, unpaid_total, paid, mismatch, mismatch_total, compare_total, approval, period } = data
  const unit = period.unit
  const series = stackSeries(paid.series)
  const agingMax = Math.max(...aging.map((a) => a.amount), 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-4">
        <StatTile label="Tagihan belum dibayar" value={rpCompact(unpaid_total)} hint={formatMoney(unpaid_total)} tone={unpaid_total > 0 ? 'warning' : undefined} />
        <StatTile label="Dibayar pada periode ini" value={rpCompact(paid.total)} hint={formatMoney(paid.total)} />
        <StatTile label="PO menunggu approval" value={approval.pending} hint={approval.oldest_days !== null ? `paling lama menunggu ${days(approval.oldest_days)}` : 'tidak ada yang menunggu'} tone={approval.pending ? 'warning' : undefined} />
        <StatTile label="Rata-rata lama approval" value={hours(approval.avg_hours)} hint={approval.count ? `dari ${approval.count} PO disetujui` : 'belum ada data'} />
      </div>

      <ChartCard
        title="Tagihan belum dibayar menurut umur"
        subtitle="Dihitung dari tanggal invoice sampai hari ini. Semakin lama, semakin perlu diprioritaskan."
        empty={unpaid_total === 0}
        emptyText="Tidak ada tagihan yang belum dibayar."
        legend={aging.map((a, i) => ({ label: a.label, color: ORDINAL[i] }))}
        table={{
          columns: [
            { label: 'Umur', render: (r) => r.label },
            { label: 'Tagihan', right: true, render: (r) => r.count },
            { label: 'Nilai', right: true, render: (r) => formatMoney(r.amount) },
          ],
          rows: aging,
        }}
      >
        <BarList max={agingMax} rows={aging.map((a, i) => ({ key: a.key, label: a.label, sub: `${a.count} tagihan`, value: a.amount, display: rpCompact(a.amount), color: ORDINAL[i], title: formatMoney(a.amount) }))} />
      </ChartCard>

      <ChartCard
        title="Tagihan vs nilai barang yang diterima"
        subtitle={`${mismatch_total} dari ${compare_total} PO bertagihan punya selisih. Ditampilkan 10 terbesar.`}
        empty={mismatch.length === 0}
        emptyText={compare_total ? 'Semua tagihan sesuai dengan nilai barang yang diterima.' : 'Belum ada tagihan pada periode ini.'}
        legend={[{ label: 'Tagihan lebih besar dari barang diterima', color: SERIES[1] }, { label: 'Tagihan lebih kecil', color: SERIES[0] }]}
        table={{
          columns: [
            { label: 'PO', render: (r) => r.number },
            { label: 'Vendor', render: (r) => r.vendor },
            { label: 'Tagihan', right: true, render: (r) => formatMoney(r.invoiced) },
            { label: 'Barang diterima', right: true, render: (r) => formatMoney(r.received) },
            { label: 'Selisih', right: true, render: (r) => formatMoney(r.diff) },
          ],
          rows: mismatch,
        }}
      >
        <DivergingRows rows={mismatch} />
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Pembayaran per periode"
        subtitle="Tagihan yang sudah dibayar, menurut tanggal bayar, dipecah per vendor (4 terbesar + lainnya)."
        empty={paid.total === 0}
        emptyText="Belum ada pembayaran pada periode ini."
        legend={series.map((s) => ({ label: s.name, color: s.color }))}
        table={{
          columns: [
            { label: 'Periode', render: (r) => bucketTitle(r.bucket, unit) },
            ...series.map((s) => ({ label: s.name, right: true, render: (r) => formatMoney(r[s.key] || 0) })),
          ],
          rows: paid.points.filter((p) => series.some((s) => p[s.key])),
        }}
      >
        <TimeColumns data={paid.points} unit={unit} stacked series={series} height={260} />
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Rata-rata lama approval PO"
        subtitle="Dari PO diajukan Purchasing sampai disetujui Finance, menurut tanggal disetujui."
        empty={approval.count === 0}
        emptyText="Belum ada PO yang disetujui pada periode ini."
        table={{
          columns: [
            { label: 'Periode', render: (r) => bucketTitle(r.bucket, unit) },
            { label: 'PO disetujui', right: true, render: (r) => r.count },
            { label: 'Rata-rata', right: true, render: (r) => hours(r.hours) },
          ],
          rows: approval.points.filter((p) => p.count),
        }}
      >
        <TimeColumns data={approval.points} unit={unit} series={[{ key: 'hours', name: 'Rata-rata lama approval (jam)', color: SERIES[0] }]} format={(v) => num(v, 0)} />
      </ChartCard>
    </div>
  )
}

// ===========================================================================
// Ringkasan (Admin)
// ===========================================================================

export function OverviewSection({ data }) {
  const { tiles, inventory, usage } = data
  const unpriced = inventory.reduce((s, r) => s + r.unpriced, 0)
  const usageMax = Math.max(...usage.map((u) => u.amount), 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-3">
        <StatTile label="Nilai persediaan (semua lokasi)" value={rpCompact(tiles.inventory_value)} hint={formatMoney(tiles.inventory_value)} />
        <StatTile label="Pembelian pada periode ini" value={rpCompact(tiles.spend)} hint="PO yang sudah disetujui" />
        <StatTile label="Tagihan belum dibayar" value={rpCompact(tiles.unpaid)} hint={formatMoney(tiles.unpaid)} tone={tiles.unpaid > 0 ? 'warning' : undefined} />
        <StatTile label="UR masih berjalan" value={tiles.ur_active} hint="belum diterima lapangan" />
        <StatTile label="Selisih kiriman terbuka" value={tiles.shortage_open} hint="belum ditindaklanjuti / tertinggal" tone={tiles.shortage_open ? 'critical' : undefined} />
        <StatTile label="Barang di bawah minimal" value={tiles.below_min} hint="di semua gudang" tone={tiles.below_min ? 'critical' : undefined} />
      </div>

      <ChartCard
        title="Nilai persediaan per gudang"
        subtitle={`Jumlah stok × harga acuan barang, di gudang dan di lapangan-lapangannya.${unpriced ? ` ${unpriced} barang bersaldo belum punya harga (tidak terhitung).` : ''}`}
        empty={inventory.every((r) => r.warehouse + r.fields === 0)}
        emptyText="Belum ada stok bernilai."
        legend={[{ label: 'Di gudang', color: SERIES[0] }, { label: 'Di lapangan', color: SERIES[1] }]}
        table={{
          columns: [
            { label: 'Gudang', render: (r) => r.name },
            { label: 'Di gudang', right: true, render: (r) => formatMoney(r.warehouse) },
            { label: 'Di lapangan', right: true, render: (r) => formatMoney(r.fields) },
            { label: 'Total', right: true, render: (r) => formatMoney(r.warehouse + r.fields) },
          ],
          rows: inventory,
        }}
      >
        <StackedBarList
          rows={inventory.map((r) => ({
            key: r.id,
            label: r.name,
            display: rpCompact(r.warehouse + r.fields),
            parts: [
              { key: 'wh', label: 'Di gudang', value: r.warehouse, display: formatMoney(r.warehouse), color: SERIES[0] },
              { key: 'f', label: 'Di lapangan', value: r.fields, display: formatMoney(r.fields), color: SERIES[1] },
            ],
          }))}
        />
      </ChartCard>

      <ChartCard
        title="Pemakaian per lapangan"
        subtitle="Nilai barang yang dipakai (jumlah × harga acuan) pada periode ini, supaya barang beda satuan bisa dibandingkan."
        empty={usageMax <= 0}
        emptyText="Belum ada pemakaian pada periode ini."
        table={{
          columns: [
            { label: 'Lapangan', render: (r) => r.name },
            { label: 'Gudang', render: (r) => r.warehouse || '-' },
            { label: 'Hari tercatat', right: true, render: (r) => r.days },
            { label: 'Nilai pemakaian', right: true, render: (r) => formatMoney(r.amount) },
          ],
          rows: usage,
        }}
      >
        <BarList max={usageMax} rows={usage.map((u) => ({ key: u.id, label: u.name, sub: `Gudang ${u.warehouse || '-'} · ${u.days} hari tercatat`, value: u.amount, display: rpCompact(u.amount), color: SERIES[0], title: formatMoney(u.amount) }))} />
      </ChartCard>
    </div>
  )
}
