import { useState } from 'react'
import { Alert, Button, Field, Modal, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { errorMessage, formatQty, todayISO } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { bahanInfo } from '../../lib/items'
import DateInput from '../../components/DateInput'
import { confirmDialog } from '../../lib/dialog'

/** Logistic: terima barang & surat jalan dari vendor (bisa bertahap). Jumlah diisi sesuai barang aktual; stok gudang sebelum/sesudah ikut ditampilkan. */
export default function ReceiveModal({ po, onClose, onDone }) {
  const [form, setForm] = useState({
    delivery_note_number: '',
    received_date: todayISO(),
    note: '',
    // Default: sisa yang belum diterima
    lines: Object.fromEntries(po.items.map((i) => [i.id, { qty: String(Math.max(0, i.remaining)), note: '' }])),
  })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stock = useApi(po.warehouse?.id ? '/stock/balances' : null, { location_id: po.warehouse?.id }).data?.data || {}

  const setLine = (id, patch) => setForm((f) => ({ ...f, lines: { ...f.lines, [id]: { ...f.lines[id], ...patch } } }))

  const submit = async () => {
    const lines = po.items.map((i) => ({ purchase_order_item_id: i.id, quantity_received: form.lines[i.id].qty === '' ? 0 : form.lines[i.id].qty, note: form.lines[i.id].note || null }))
    const diffs = po.items.filter((i) => Number(form.lines[i.id].qty || 0) !== Math.max(0, i.remaining))
    const ok = await confirmDialog(
      diffs.length
        ? {
            title: 'Jumlah berbeda dari sisa PO',
            message: `Ada ${diffs.length} barang yang jumlah diterimanya berbeda dari sisa PO. Selisih akan tercatat di riwayat.`,
            tone: 'warning',
            confirmText: 'Tetap simpan',
          }
        : {
            title: 'Simpan penerimaan barang?',
            message: 'Stok gudang akan bertambah sesuai jumlah yang diterima.',
            icon: 'inbox',
            confirmText: 'Ya, simpan',
          },
    )
    if (!ok) return
    setBusy(true)
    setErrors({})
    setError('')
    try {
      const res = await api.post(`/purchase-orders/${po.id}/receipts`, { ...form, items: lines })
      onDone(res.data.data)
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Terima Barang · ${po.number}`} onClose={onClose} wide>
      <Alert>{error}</Alert>
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Field label="No. surat jalan" error={errors.delivery_note_number?.[0]}>
          <input value={form.delivery_note_number} onChange={(e) => setForm({ ...form, delivery_note_number: e.target.value })} className={inputClass} maxLength={100} />
        </Field>
        <Field label="Tanggal terima" error={errors.received_date?.[0]}>
          <DateInput max={todayISO()} value={form.received_date} onChange={(e) => setForm({ ...form, received_date: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Catatan (opsional)">
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputClass} maxLength={1000} />
        </Field>
      </div>

      <p className="mb-3 text-sm text-slate-500">Cek barang sesuai surat jalan & PO. Isi jumlah aktual yang diterima (0 jika belum datang).</p>
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg">Barang</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg text-right">Dipesan</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg text-right">Sudah diterima</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg text-right">Sisa</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg text-right">Stok gudang sekarang</th>
              <th className="w-32 py-2 pr-2">Diterima sekarang</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg text-right">Stok sesudah</th>
              <th className="bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg">Catatan</th>
            </tr>
          </thead>
          <tbody>
            {po.items.map((i, idx) => {
              const after = Number(i.remaining) - Number(form.lines[i.id].qty || 0)
              const before = Number(stock[i.item_id] ?? 0)
              return (
                <tr key={i.id} className="border-b border-slate-100 align-top last:border-0">
                  <td className="px-3 py-2.5 font-medium text-slate-900">{i.name} <span className="font-normal text-slate-400">({i.unit})</span>{bahanInfo(i) && <span className="block text-xs font-normal text-slate-500">{bahanInfo(i)}</span>}</td>
                  <td className="px-3 py-2.5 text-right">{formatQty(i.quantity)}</td>
                  <td className="px-3 py-2.5 text-right">{formatQty(i.quantity_received)}</td>
                  <td className="px-3 py-2.5 text-right">{formatQty(Math.max(0, i.remaining))}</td>
                  <td className="px-3 py-2.5 text-right text-slate-500">{formatQty(before)}</td>
                  <td className="px-3 py-2.5">
                    <input type="number" min="0" step="any" value={form.lines[i.id].qty} onChange={(e) => setLine(i.id, { qty: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-xs" />
                    {after > 0.0005 && <p className="mt-1 text-xs text-amber-600">Masih kurang {formatQty(after)}</p>}
                    {after < -0.0005 && <p className="mt-1 text-xs text-blue-600">Lebih {formatQty(-after)}</p>}
                    {errors[`items.${idx}.quantity_received`] && <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.quantity_received`][0]}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{formatQty(before + Number(form.lines[i.id].qty || 0))}</td>
                  <td className="px-3 py-2.5">
                    <input value={form.lines[i.id].note} onChange={(e) => setLine(i.id, { note: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-xs" maxLength={255} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {errors.items && <p className="mt-2 text-sm text-red-600">{errors.items[0]}</p>}

      <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button variant="success" onClick={submit} disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan Penerimaan'}</Button>
      </div>
    </Modal>
  )
}
