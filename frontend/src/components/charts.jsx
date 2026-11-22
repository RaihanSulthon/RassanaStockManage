import { useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_TEXT, GRID, SURFACE, bucketLabel, bucketTitle, compact } from '../lib/chartTheme'

/**
 * Komponen grafik bersama. Aturan: batang tipis (<= 24px, ujung data membulat 4px),
 * garis 2px, grid tipis solid, teks memakai warna teks (bukan warna seri),
 * legenda untuk >= 2 seri, dan setiap grafik punya tampilan Tabel.
 */

// ---------------------------------------------------------------------------
// Kartu, legenda, angka ringkas
// ---------------------------------------------------------------------------

export function ChartCard({ title, subtitle, legend, table, empty, emptyText = 'Belum ada data pada periode ini.', className = '', children }) {
  const [view, setView] = useState('chart')
  const showTable = view === 'table' && table

  return (
    <section className={`rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[0.03] ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
        {table && !empty && (
          <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-xs ring-1 ring-inset ring-slate-200/70" role="tablist" aria-label="Tampilan">
            {[['chart', 'Grafik'], ['table', 'Tabel']].map(([v, l]) => (
              <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${view === v ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'}`}>
                {l}
              </button>
            ))}
          </div>
        )}
      </div>
      {empty ? (
        <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-slate-400">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true"><path d="M3 3v18h18" /><path d="M7.5 15.75v-4.5" /><path d="M12 15.75V7.5" /><path d="M16.5 15.75v-6.75" /></svg>
          </span>
          {emptyText}
        </div>
      ) : showTable ? (
        <DataTable {...table} />
      ) : (
        <>
          {legend && <Legend items={legend} />}
          {children}
        </>
      )}
    </section>
  )
}

export function Legend({ items }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.kind === 'line' ? (
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: it.color }} />
          ) : it.kind === 'band' ? (
            <span className="inline-block h-2.5 w-4 rounded-sm border border-slate-300 bg-slate-100" />
          ) : (
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  )
}

export function DataTable({ columns, rows }) {
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10">
          <tr>
            {columns.map((c) => <th key={c.label} className={`bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
              {columns.map((c) => <td key={c.label} className={`px-3 py-2 text-slate-700 ${c.right ? 'text-right' : ''}`}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function StatTile({ label, value, hint, tone }) {
  const toneClass = { critical: 'text-red-700', warning: 'text-amber-700', good: 'text-emerald-700' }[tone] || 'text-slate-900'
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-900/[0.03]">
      <div className="text-sm font-medium text-slate-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-bold tracking-tight tabular-nums ${toneClass}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

/** Label status = ikon + teks (warna tidak pernah sendirian). */
export function StatusText({ color, icon, children }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-slate-600">
      <span aria-hidden style={{ color }}>{icon}</span>
      {children}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Batang horizontal (HTML) — daftar berperingkat, nilai di ujung batang
// ---------------------------------------------------------------------------

/**
 * rows: [{ key, label, sub?, value, display, color, note? }]
 * Batang tumbuh dari kiri; ujung data membulat 4px; tebal 12px.
 */
export function BarList({ rows, max, labelWidth = 'sm:w-48' }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0)
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="group flex flex-col gap-1 rounded px-1 py-0.5 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-3" title={r.title}>
          <div className={`min-w-0 text-sm sm:shrink-0 ${labelWidth}`}>
            <div className="truncate text-slate-700">{r.label}</div>
            {r.sub && <div className="truncate text-xs text-slate-400">{r.sub}</div>}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="h-3 min-w-0 flex-1">
              {r.value > 0 && (
                <div className="h-3 rounded-r-sm" style={{ width: `${Math.max(1, (r.value / (top || 1)) * 100)}%`, background: r.color }} />
              )}
            </div>
            <div className="w-28 shrink-0 text-right text-sm tabular-nums text-slate-800">{r.display}</div>
          </div>
          {r.note && <div className="text-xs sm:w-36 sm:shrink-0">{r.note}</div>}
        </li>
      ))}
    </ul>
  )
}

/**
 * Batang bertumpuk horizontal (HTML) dengan celah 2px antar bagian.
 * rows: [{ key, label, sub?, parts: [{ key, value, color, label }], display }]
 */
export function StackedBarList({ rows, max }) {
  const top = max ?? Math.max(...rows.map((r) => r.parts.reduce((s, p) => s + p.value, 0)), 0)
  return (
    <ul className="space-y-2">
      {rows.map((r) => {
        const total = r.parts.reduce((s, p) => s + p.value, 0)
        const visible = r.parts.filter((p) => p.value > 0)
        return (
          <li key={r.key} className="flex flex-col gap-1 rounded px-1 py-0.5 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-3"
            title={r.parts.map((p) => `${p.label}: ${p.display ?? p.value}`).join(' · ')}>
            <div className="min-w-0 text-sm sm:w-48 sm:shrink-0">
              <div className="truncate text-slate-700">{r.label}</div>
              {r.sub && <div className="truncate text-xs text-slate-400">{r.sub}</div>}
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="flex h-3 min-w-0 flex-1 gap-0.5">
                <div className="flex h-3 gap-0.5" style={{ width: `${(total / (top || 1)) * 100}%` }}>
                  {visible.map((p, i) => (
                    <div key={p.key} className={`h-3 ${i === visible.length - 1 ? 'rounded-r-sm' : ''}`}
                      style={{ flexGrow: p.value, flexBasis: 0, background: p.color, minWidth: 2 }} />
                  ))}
                </div>
              </div>
              <div className="w-28 shrink-0 text-right text-sm tabular-nums text-slate-800">{r.display}</div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// Grafik waktu (Recharts)
// ---------------------------------------------------------------------------

function TipBox({ title, rows }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-xl shadow-slate-900/10 backdrop-blur">
      <div className="mb-1 font-semibold text-slate-800">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600">
            {r.color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="font-medium tabular-nums text-slate-900">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

const axisProps = { tick: { fill: AXIS_TEXT, fontSize: 11 }, axisLine: false, tickLine: false }

/**
 * Kolom per periode. series: [{ key, name, color }]. stacked = bertumpuk, selain itu berdampingan.
 * Tinggi kontainer sudah termasuk pita sumbu-x.
 */
export function TimeColumns({ data, unit, series, stacked = false, format = compact, height = 240, showTotal = stacked && series.length > 1 }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="bucket" tickFormatter={(v) => bucketLabel(v, unit)} {...axisProps} minTickGap={12} />
          <YAxis tickFormatter={format} {...axisProps} width={64} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: '#f1f5f9' }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <TipBox
                  title={bucketTitle(label, unit)}
                  rows={[
                    ...series.map((s) => ({ label: s.name, color: s.color, value: format(payload[0].payload[s.key] ?? 0) })),
                    ...(showTotal ? [{ label: 'Total', value: format(series.reduce((t, s) => t + (payload[0].payload[s.key] || 0), 0)) }] : []),
                  ]}
                />
              ) : null
            }
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={24} stackId={stacked ? 'a' : undefined}
              stroke={SURFACE} strokeWidth={stacked ? 1 : 0}
              radius={!stacked || i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Grafik area kecil satu seri (small multiple), skala sendiri per barang. */
export function MiniTrend({ points, unit, color, format = compact, valueLabel, height = 120 }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="bucket" tickFormatter={(v) => bucketLabel(v, unit)} {...axisProps} minTickGap={24} />
          <YAxis tickFormatter={format} {...axisProps} width={40} allowDecimals={false} />
          <Tooltip
            cursor={{ stroke: '#94a3b8', strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TipBox title={bucketTitle(label, unit)} rows={[{ label: valueLabel, value: format(payload[0].value) }]} /> : null
            }
          />
          <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1}
            activeDot={{ r: 4, stroke: SURFACE, strokeWidth: 2, fill: color }} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Garis dengan titik (data jarang, mis. harga per PO). points: [{ x: index, label, title, value, detail }] */
export function PointLine({ points, color, format = compact, height = 240 }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="x" tickFormatter={(v) => points[v]?.label ?? ''} {...axisProps} minTickGap={16} />
          <YAxis tickFormatter={format} {...axisProps} width={72} domain={['auto', 'auto']} />
          <Tooltip
            cursor={{ stroke: '#94a3b8', strokeWidth: 1 }}
            content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload
              return p ? <TipBox title={p.title} rows={p.detail} /> : null
            }}
          />
          <Line type="linear" dataKey="value" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            dot={{ r: 4, stroke: SURFACE, strokeWidth: 2, fill: color }} activeDot={{ r: 5, stroke: SURFACE, strokeWidth: 2, fill: color }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
