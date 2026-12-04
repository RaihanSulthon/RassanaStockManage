import { useState } from 'react'
import DateInput from '../../components/DateInput'
import { PERIODS, periodRange } from '../../lib/period'
import { Alert, ExportButtons, Field, Modal, Segmented, inputClass } from '../../components/ui'
import { formatDate, todayISO } from '../../lib/format'

/**
 * Cetak PO terbuka: PO yang barangnya belum diterima lengkap (Dikirim ke Vendor / Diterima Sebagian).
 * Angka yang dicetak = sisa (dipesan - sudah diterima). Periode mengikuti tanggal PO.
 */
export default function OpenPoModal({ onClose }) {
  const [period, setPeriod] = useState('harian')
  const [ref, setRef] = useState(todayISO())
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const [from, to] = periodRange(period, ref, custom)
  const qs = new URLSearchParams(Object.entries({ date_from: from, date_to: to, search: search.trim() }).filter(([, v]) => v)).toString()
  const label = !from && !to ? 'Semua tanggal PO' : from === to ? formatDate(from) : `${from ? formatDate(from) : '...'} s/d ${to ? formatDate(to) : '...'}`

  return (
    <Modal title="Cetak PO Terbuka" subtitle="PO yang barangnya belum diterima lengkap dari vendor" icon="pdf" onClose={onClose} size="lg">
      <Alert>{error}</Alert>
      <div className="space-y-4">
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Periode (tanggal PO)</span>
          <Segmented options={PERIODS} value={period} onChange={setPeriod} />
        </div>
        {['harian', 'mingguan', 'bulanan'].includes(period) && (
          <Field label="Tanggal acuan">
            <DateInput value={ref} max={todayISO()} onChange={(e) => setRef(e.target.value || todayISO())} className={inputClass} />
          </Field>
        )}
        {period === 'custom' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Dari">
              <DateInput value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Sampai">
              <DateInput value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className={inputClass} />
            </Field>
          </div>
        )}
        <Field label="Nomor PO / vendor (opsional)">
          <input value={search} onChange={(e) => setSearch(e.target.value)} className={inputClass} maxLength={100} />
        </Field>
        <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
          Periode: <b>{label}</b>. Yang tercetak hanya barang yang masih kurang, dengan jumlah <b>sisa = dipesan − sudah diterima</b>. PO yang sudah diterima lengkap atau ditutup Admin tidak ikut.
        </p>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
        <ExportButtons url={`/purchase-orders/open/export${qs ? `?${qs}` : ''}`} filename={`po-terbuka-${from || 'semua'}-${to || 'semua'}`} onError={setError} />
      </div>
    </Modal>
  )
}
