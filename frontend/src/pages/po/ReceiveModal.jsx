import { useState } from 'react'
import { Alert, Button, Field, Modal, Segmented, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { errorMessage, formatQty, todayISO } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { bahanInfo } from '../../lib/items'
import DateInput from '../../components/DateInput'
import { confirmDialog } from '../../lib/dialog'

const EPS = 0.0005
const num = (v) => Number(v || 0)
const cellInput = 'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-xs'
const th = 'bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg'

// Hanya dipakai bila pengirim tidak berada di lokasi.
const EXCESS_ACTIONS = {
  accept: 'Diterima gudang (berita acara ke Admin)',
  hold: 'Tidak diterima (dititipkan sampai diambil pengirim)',
}

const SENDER_OPTIONS = [
  ['yes', 'Ya, masih di lokasi'],
  ['no', 'Tidak, sudah pergi'],
]

/**
 * Logistic: terima barang & surat jalan dari vendor (bisa bertahap).
 * - "Diterima" maksimal sebesar sisa PO; bila kurang, PO tetap terbuka untuk sisanya.
 * - Kelebihan dari vendor dicatat terpisah, sesuai keberadaan pengirim:
 *   masih di lokasi -> langsung dibawa kembali pengirim (tanpa berita acara);
 *   tidak di lokasi -> diterima gudang (berita acara Gudang & Admin, stok bertambah setelah Admin approve)
 *   atau tidak diterima (berita acara titipan, ditandatangani Gudang & Pengirim saat diambil; stok tetap).
 */
export default function ReceiveModal({ po, onClose, onDone }) {
  const remainingOf = (i) => Math.max(0, num(i.remaining))
  const [form, setForm] = useState({
    delivery_note_number: '',
    received_date: todayISO(),
    note: '',
    sender_present: '', // 'yes' | 'no', wajib dipilih bila ada kelebihan
    // Default: sisa yang belum diterima
    lines: Object.fromEntries(po.items.map((i) => [i.id, { qty: String(remainingOf(i)), excess: '', action: '', note: '' }])),
  })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stock = useApi(po.warehouse?.id ? '/stock/balances' : null, { location_id: po.warehouse?.id }).data?.data || {}

  const setLine = (id, patch) => setForm((f) => ({ ...f, lines: { ...f.lines, [id]: { ...f.lines[id], ...patch } } }))
  // Jumlah melebihi sisa PO: pindahkan lebihnya ke kolom Kelebihan.
  const moveToExcess = (i) => {
    const l = form.lines[i.id]
    const extra = num(l.qty) - remainingOf(i)
    setLine(i.id, { qty: String(remainingOf(i)), excess: String(Math.round((num(l.excess) + extra) * 1000) / 1000) })
  }

  const anyExcess = po.items.some((i) => num(form.lines[i.id].excess) > 0)
  const senderPresent = form.sender_present === 'yes'

  const submit = async () => {
    const lines = po.items.map((i) => {
      const l = form.lines[i.id]
      return {
        purchase_order_item_id: i.id,
        quantity_received: l.qty === '' ? 0 : l.qty,
        excess_quantity: num(l.excess) > 0 ? l.excess : null,
        excess_action: num(l.excess) > 0 && !senderPresent ? l.action || null : null,
        note: l.note || null,
      }
    })
    const short = po.items.filter((i) => num(form.lines[i.id].qty) + EPS < remainingOf(i))
    const excess = po.items.filter((i) => num(form.lines[i.id].excess) > 0)
    const ret = senderPresent ? excess : []
    const accept = senderPresent ? [] : excess.filter((i) => form.lines[i.id].action === 'accept')
    const hold = senderPresent ? [] : excess.filter((i) => form.lines[i.id].action === 'hold')
    const names = (list) => list.map((i) => i.name).join(', ')

    const ok = await confirmDialog({
      title: 'Simpan penerimaan barang?',
      message: short.length || excess.length
        ? 'Jumlah yang diterima tidak sama persis dengan sisa PO. Periksa ringkasan di bawah.'
        : 'Stok gudang akan bertambah sesuai jumlah yang diterima.',
      details: [
        short.length > 0 && ['Kurang dari PO', `${names(short)} (PO tetap terbuka untuk sisanya)`],
        ret.length > 0 && ['Kelebihan dibawa kembali', `${names(ret)} → pengirim di lokasi, langsung dibawa kembali (tanpa berita acara), stok tidak berubah`],
        accept.length > 0 && ['Kelebihan diterima', `${names(accept)} → dibuat berita acara, stok bertambah setelah Admin menyetujui`],
        hold.length > 0 && ['Kelebihan dititipkan', `${names(hold)} → berita acara titipan, ditandatangani gudang & pengirim saat diambil; stok tidak berubah`],
      ].filter(Boolean),
      tone: short.length || excess.length ? 'warning' : 'primary',
      icon: 'inbox',
      confirmText: 'Ya, simpan',
    })
    if (!ok) return
    setBusy(true)
    setErrors({})
    setError('')
    try {
      const res = await api.post(`/purchase-orders/${po.id}/receipts`, {
        delivery_note_number: form.delivery_note_number,
        received_date: form.received_date,
        note: form.note,
        sender_present: anyExcess && form.sender_present ? senderPresent : null,
        items: lines,
      })
      onDone(res.data.data, { accept: accept.length > 0, hold: hold.length > 0, ret: ret.length > 0 })
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const err = (idx, k) => errors[`items.${idx}.${k}`]?.[0]

  return (
    <Modal title={`Terima Barang · ${po.number}`} onClose={onClose} size="2xl">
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

      <div className="mb-3 space-y-1 text-sm text-slate-500">
        <p>Cek barang sesuai surat jalan & PO. Isi jumlah aktual yang diterima, <b>maksimal sebesar sisa PO</b> (0 jika belum datang). Bila kurang, PO tetap terbuka untuk sisanya.</p>
        <p>Bila vendor mengirim lebih, isi lebihnya di kolom <b>Kelebihan</b>. Bila pengirim masih di lokasi, kelebihannya langsung dibawa kembali. Bila pengirim sudah pergi, pilih per barang: diterima gudang (berita acara, tanda tangan Logistic & Admin) atau tidak diterima (berita acara titipan, tanda tangan Gudang & Pengirim saat diambil).</p>
      </div>
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className={th}>Barang</th>
              <th className={`${th} text-right`}>Dipesan</th>
              <th className={`${th} text-right`}>Sudah diterima</th>
              <th className={`${th} text-right`}>Sisa</th>
              <th className={`${th} text-right`}>Stok gudang sekarang</th>
              <th className={`${th} w-32`}>Diterima sekarang</th>
              <th className={`${th} w-56`}>Kelebihan</th>
              <th className={`${th} text-right`}>Stok sesudah</th>
              <th className={th}>Catatan</th>
            </tr>
          </thead>
          <tbody>
            {po.items.map((i, idx) => {
              const l = form.lines[i.id]
              const rem = remainingOf(i)
              const qty = num(l.qty)
              const over = qty - rem
              const short = rem - qty
              const before = Number(stock[i.item_id] ?? 0)
              const hasExcess = num(l.excess) > 0
              return (
                <tr key={i.id} className="border-b border-slate-100 align-top last:border-0">
                  <td className="px-3 py-2.5 font-medium text-slate-900">{i.name} <span className="font-normal text-slate-400">({i.unit})</span>{bahanInfo(i) && <span className="block text-xs font-normal text-slate-500">{bahanInfo(i)}</span>}</td>
                  <td className="px-3 py-2.5 text-right">{formatQty(i.quantity)}</td>
                  <td className="px-3 py-2.5 text-right">{formatQty(i.quantity_received)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatQty(rem)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-500">{formatQty(before)}</td>
                  <td className="px-3 py-2.5">
                    <input type="number" min="0" max={rem} step="any" value={l.qty} onChange={(e) => setLine(i.id, { qty: e.target.value })} className={`${cellInput} ${over > EPS ? 'border-red-400' : ''}`} />
                    {short > EPS && <p className="mt-1 text-xs text-amber-600">Masih kurang {formatQty(short)}</p>}
                    {over > EPS && (
                      <p className="mt-1 text-xs text-red-600">
                        Maksimal {formatQty(rem)} (sisa PO).{' '}
                        <button type="button" className="font-semibold underline" onClick={() => moveToExcess(i)}>Pindahkan {formatQty(over)} ke Kelebihan</button>
                      </p>
                    )}
                    {err(idx, 'quantity_received') && <p className="mt-1 text-xs text-red-600">{err(idx, 'quantity_received')}</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    <input type="number" min="0" step="any" placeholder="0" value={l.excess} onChange={(e) => setLine(i.id, { excess: e.target.value })} className={cellInput} />
                    {hasExcess && senderPresent && <p className="mt-1.5 text-xs text-slate-500">Dibawa kembali pengirim</p>}
                    {hasExcess && form.sender_present === 'no' && (
                      <select value={l.action} onChange={(e) => setLine(i.id, { action: e.target.value })} className={`${cellInput} mt-1.5 ${err(idx, 'excess_action') ? 'border-red-400' : ''}`}>
                        <option value="">— Pilih tindakan —</option>
                        {Object.entries(EXCESS_ACTIONS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      </select>
                    )}
                    {hasExcess && short > EPS && <p className="mt-1 text-xs text-amber-600">Kelebihan hanya bisa dicatat bila "Diterima sekarang" = sisa PO.</p>}
                    {err(idx, 'excess_quantity') && <p className="mt-1 text-xs text-red-600">{err(idx, 'excess_quantity')}</p>}
                    {err(idx, 'excess_action') && <p className="mt-1 text-xs text-red-600">{err(idx, 'excess_action')}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                    {formatQty(before + Math.min(qty, rem))}
                    {hasExcess && form.sender_present === 'no' && l.action === 'accept' && <span className="block text-xs font-normal text-slate-500">+{formatQty(l.excess)} setelah BA disetujui</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <input value={l.note} onChange={(e) => setLine(i.id, { note: e.target.value })} className={cellInput} maxLength={255} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {errors.items && <p className="mt-2 text-sm text-red-600">{errors.items[0]}</p>}

      {anyExcess && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <span className="mb-2 block text-sm font-medium text-slate-800">Ada kelebihan barang. Apakah pengirim masih berada di lokasi?</span>
          <Segmented options={SENDER_OPTIONS} value={form.sender_present} onChange={(v) => setForm({ ...form, sender_present: v })} />
          <p className="mt-2 text-xs text-slate-600">
            {form.sender_present === 'yes'
              ? 'Kelebihan barang langsung dibawa kembali oleh pengirim. Tidak perlu berita acara; Admin, Purchasing & Finance diberi tahu.'
              : form.sender_present === 'no'
                ? 'Pilih tindakan per barang di kolom Kelebihan: diterima gudang (berita acara ke Admin) atau dititipkan sampai diambil pengirim (berita acara titipan).'
                : 'Pilih salah satu untuk menentukan penanganan kelebihan barang.'}
          </p>
          {errors.sender_present && <p className="mt-1 text-xs text-red-600">{errors.sender_present[0]}</p>}
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button variant="success" onClick={submit} disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan Penerimaan'}</Button>
      </div>
    </Modal>
  )
}
