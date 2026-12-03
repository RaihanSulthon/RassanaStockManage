import { formatQty } from '../lib/format'
import { bahanInfo } from '../lib/items'
import { Icon } from './icons'
import { inputSmClass, thClass } from './ui'

let seq = 0
// eslint-disable-next-line react-refresh/only-export-components
export const newLine = (data = {}) => ({ key: ++seq, item_id: '', quantity: '', note: '', ...data })

/**
 * Tabel baris barang (pilih barang dari master + jumlah + catatan).
 * extraColumns: [{ label, render: (row, index, item) => node, className }]
 * lockItems: barang & jumlah tidak bisa diubah (tanpa tambah/hapus baris), kolom lain tetap mengikuti editable.
 */
export default function LineItemsEditor({
  items,
  rows,
  setRows,
  editable,
  errors = {},
  qtyField = 'quantity',
  qtyLabel = 'Jumlah',
  extraColumns = [],
  showNote = true,
  lockItems = false,
}) {
  const editItems = editable && !lockItems
  const byId = Object.fromEntries(items.map((i) => [i.id, i]))
  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const remove = (key) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [newLine()]))
  const err = (i, f) => errors[`items.${i}.${f}`]?.[0]
  const used = new Set(rows.map((r) => Number(r.item_id)))

  const groups = ['bahan', 'barang'].map((cat) => ({ cat, list: items.filter((i) => i.category === cat) }))

  return (
    <div>
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className={`${thClass} w-10`}>#</th>
              <th className={`${thClass} min-w-52`}>Barang</th>
              <th className={`${thClass} w-20`}>Satuan</th>
              {extraColumns.map((c, i) => (
                <th key={i} className={`${thClass} ${c.className || ''}`}>
                  {c.label}
                </th>
              ))}
              <th className={`${thClass} w-36`}>{qtyLabel}</th>
              {showNote && <th className={`${thClass} min-w-40`}>Catatan</th>}
              {editItems && <th className={`${thClass} w-10`} />}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const item = byId[r.item_id]
              return (
                <tr key={r.key} className="border-b border-slate-100 align-middle last:border-0">
                  <td className="px-3 py-2.5 text-xs font-medium text-slate-400">{i + 1}</td>
                  <td className="px-3 py-2.5">
                    {editItems ? (
                      <select
                        value={r.item_id}
                        onChange={(e) => update(r.key, { item_id: e.target.value ? Number(e.target.value) : '' })}
                        className={inputSmClass}
                      >
                        <option value="">— Pilih barang —</option>
                        {groups.map((g) =>
                          g.list.length ? (
                            <optgroup key={g.cat} label={g.cat === 'bahan' ? 'Bahan' : 'Barang'}>
                              {g.list.map((it) => (
                                <option key={it.id} value={it.id} disabled={used.has(it.id) && Number(r.item_id) !== it.id}>
                                  {it.label || it.name}
                                  {bahanInfo(it) ? ` — ${bahanInfo(it)}` : ''}
                                </option>
                              ))}
                            </optgroup>
                          ) : null,
                        )}
                      </select>
                    ) : (
                      <span className="font-medium text-slate-800">{r.name || item?.label || item?.name}</span>
                    )}
                    {/* Penyimpanan · sifat · peruntukan (hanya bahan) */}
                    {(r.info || bahanInfo(item)) && <p className="mt-0.5 text-xs text-slate-500">{r.info || bahanInfo(item)}</p>}
                    {err(i, 'item_id') && <p className="mt-1 text-xs font-medium text-red-600">{err(i, 'item_id')}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500">{r.unit || item?.unit || '-'}</td>
                  {extraColumns.map((c, ci) => (
                    <td key={ci} className={`px-3 py-2.5 ${c.className || ''}`}>
                      {c.render(r, i, item)}
                    </td>
                  ))}
                  <td className="px-3 py-2.5">
                    {editItems ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={r[qtyField]}
                        onChange={(e) => update(r.key, { [qtyField]: e.target.value })}
                        className={inputSmClass}
                      />
                    ) : (
                      <span className="font-semibold text-slate-900">{formatQty(r[qtyField])}</span>
                    )}
                    {err(i, qtyField) && <p className="mt-1 text-xs font-medium text-red-600">{err(i, qtyField)}</p>}
                  </td>
                  {showNote && (
                    <td className="px-3 py-2.5">
                      {editable ? (
                        <input
                          value={r.note || ''}
                          maxLength={255}
                          onChange={(e) => update(r.key, { note: e.target.value })}
                          className={inputSmClass}
                        />
                      ) : (
                        <span className="text-slate-600">{r.note || '-'}</span>
                      )}
                    </td>
                  )}
                  {editItems && (
                    <td className="px-1 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => remove(r.key)}
                        title="Hapus baris"
                        aria-label="Hapus baris"
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                      >
                        <Icon name="trash" className="h-4.5 w-4.5" />
                      </button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {errors.items && <p className="mt-2 text-sm font-medium text-red-600">{errors.items[0]}</p>}
      {editItems && (
        <button
          type="button"
          onClick={() => setRows((rs) => [...rs, newLine()])}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-brand-300 bg-brand-50/50 px-3 py-1.5 text-sm font-semibold text-brand-700 transition hover:border-brand-400 hover:bg-brand-50"
        >
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
          Tambah baris
        </button>
      )}
    </div>
  )
}
