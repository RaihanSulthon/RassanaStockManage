import { useState } from 'react'
import { Spinner } from '../../components/icons'
import { Alert, Button, Field, Loading, Modal, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { errorMessage } from '../../lib/format'
import { useApi } from '../../lib/hooks'

const LABELS = [
  ['fields', 'Lapangan'],
  ['items', 'Barang & bahan'],
  ['stock_balances', 'Saldo stok'],
  ['stock_movements', 'Mutasi stok (riwayat keluar-masuk)'],
  ['user_requests', 'UR'],
  ['purchase_requisitions', 'PR'],
  ['purchase_orders', 'PO'],
  ['goods_receipts', 'Penerimaan vendor'],
  ['excess_deliveries', 'Kelebihan barang vendor (berita acara)'],
  ['payments', 'Pembayaran'],
  ['transfers', 'Pengiriman lapangan'],
  ['usages', 'Pemakaian harian'],
]

/**
 * Hapus paksa gudang / lapangan (khusus Admin). Menampilkan jumlah data yang ikut terhapus
 * dan meminta Admin mengetik nama lokasi persis sebelum tombol hapus aktif.
 */
export default function ForceDeleteModal({ location, onClose, onDeleted }) {
  const isWarehouse = location.type === 'warehouse'
  const kind = isWarehouse ? 'gudang' : 'lapangan'
  const preview = useApi(`/locations/${location.id}/force-delete`)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const counts = preview.data?.data
  const rows = counts ? LABELS.filter(([k]) => counts[k] > 0) : []
  const matches = confirmName.trim() === location.name

  const submit = async (e) => {
    e.preventDefault()
    if (!matches) return
    setBusy(true)
    setError('')
    try {
      await api.delete(`/locations/${location.id}/force`, { data: { confirm_name: confirmName.trim() } })
      onDeleted()
    } catch (err) {
      setError(errorMessage(err, `Gagal menghapus ${kind}.`))
      setBusy(false)
    }
  }

  return (
    <Modal title={`Hapus paksa ${kind} "${location.name}"`} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Alert>{error}</Alert>
        <Alert kind="warn">
          <b>Tindakan ini permanen dan tidak bisa dibatalkan.</b> {isWarehouse ? 'Gudang' : 'Lapangan'} ini akan dihapus bersama semua
          data di bawahnya. Kalau hanya ingin berhenti memakainya, lebih aman <b>nonaktifkan</b> lewat tombol Edit.
          {!isWarehouse && ' PR, PO, dan penerimaan di gudang induk tetap disimpan.'}
        </Alert>

        {preview.loading ? (
          <Loading />
        ) : preview.error ? (
          <Alert>Gagal memuat ringkasan: {preview.error}</Alert>
        ) : (
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">Data yang ikut terhapus:</p>
            {rows.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada data lain yang terhubung.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                {rows.map(([k, label]) => (
                  <li key={k} className="flex justify-between px-3 py-1.5 text-sm">
                    <span className="text-slate-600">{label}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">{counts[k]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Field label={<>Ketik <b className="font-semibold text-slate-900">{location.name}</b> untuk konfirmasi</>}>
          <input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} className={inputClass} autoFocus autoComplete="off" />
        </Field>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" variant="dangerSolid" disabled={!matches || busy || preview.loading}>
            {busy && <Spinner className="h-4 w-4" />}
            {busy ? 'Menghapus...' : `Hapus paksa ${kind}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
