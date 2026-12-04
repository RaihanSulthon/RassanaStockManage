import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import StockPanel from '../../components/StockPanel'
import { Icon } from '../../components/icons'
import { Alert, Badge, Button, Loading, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import api from '../../lib/api'
import { errorMessage } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { canAdjustStock } from '../../lib/roles'
import { toast } from '../../lib/toast'
import ForceDeleteModal from '../warehouses/ForceDeleteModal'
import LocationFormModal from '../warehouses/LocationFormModal'
import { confirmDialog } from '../../lib/dialog'

/**
 * Detail stok satu lapangan. Dua jalur masuk:
 *  - /warehouses/:warehouseId/fields/:fieldId  → dari tab Lapangan di detail gudang (Admin/Purchasing/Finance/Logistic).
 *  - /fields/:fieldId                          → dari menu "Stok Lapangan" (User/Operation1).
 * Ubah stok lapangan: hanya Admin. Bagi role lain stok lapangan berubah otomatis lewat
 * terima kiriman gudang (+) dan pemakaian harian (-).
 * Stok lapangan hanya BERTAMBAH lewat kiriman gudang (tidak ada "Tambah Stok" di sini).
 */
export default function FieldDetail() {
  const { warehouseId, fieldId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const isAdmin = user.role === 'admin'
  const canAdjust = canAdjustStock(user.role)

  const { data, loading, error, reload } = useApi('/locations', { all: 1 })
  const all = useMemo(() => data?.data || [], [data])
  const [editing, setEditing] = useState(false)
  const [forceDeleting, setForceDeleting] = useState(false)
  const [pageError, setPageError] = useState('')

  const field = all.find((l) => l.id === Number(fieldId) && l.type === 'field' && (!warehouseId || l.parent_id === Number(warehouseId)))
  const warehouses = all.filter((l) => l.type === 'warehouse')
  const fieldCount = all.filter((l) => l.type === 'field').length
  const back = warehouseId ? `/warehouses/${warehouseId}?tab=lapangan` : fieldCount > 1 ? '/fields' : undefined

  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Hapus lapangan?',
      message: <>Lapangan <b className="font-semibold text-slate-800">{field.name}</b> akan dihapus. Tindakan ini tidak bisa dibatalkan.</>,
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Ya, hapus lapangan',
    })
    if (!ok) return
    setPageError('')
    try {
      await api.delete(`/locations/${field.id}`)
      toast(`Lapangan "${field.name}" dihapus.`)
      navigate(`/warehouses/${field.parent_id}?tab=lapangan`)
    } catch (err) {
      setPageError(errorMessage(err))
    }
  }

  if (loading && !data) return <Loading />
  if (!field) {
    return (
      <div>
        <PageHeader title="Lapangan" back={warehouseId ? `/warehouses/${warehouseId}?tab=lapangan` : '/fields'} />
        <Alert>{error || 'Lapangan tidak ditemukan atau Anda tidak punya akses.'}</Alert>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        back={back}
        title={
          <>
            Lapangan {field.name}
            {!field.is_active && <Badge className="ml-2">Nonaktif</Badge>}
          </>
        }
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Icon name="pin" className="h-4 w-4 shrink-0 text-slate-400" />
            {field.parent && <>di bawah <b className="font-semibold text-slate-700">Gudang {field.parent.name}</b> · </>}
            {field.address || 'Alamat belum diisi'}
          </span>
        }
      >
        {isAdmin && (
          <>
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              <Icon name="pencil" className="h-4 w-4" />
              Edit Lapangan
            </Button>
            <Button size="sm" variant="danger" onClick={remove}>
              <Icon name="trash" className="h-4 w-4" />
              Hapus Lapangan
            </Button>
            <Button size="sm" variant="dangerSolid" onClick={() => setForceDeleting(true)} title="Hapus lapangan beserta semua stok, UR, pengiriman, dan pemakaiannya">
              <Icon name="trash" className="h-4 w-4" />
              Hapus Paksa
            </Button>
          </>
        )}
      </PageHeader>

      <Alert>{pageError}</Alert>

      <StockPanel key={field.id} location={field} canAdjust={canAdjust} />

      {editing && (
        <LocationFormModal
          type="field"
          row={field}
          warehouses={warehouses}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false)
            reload()
            // Jika dipindah ke gudang lain, ikuti URL gudang barunya.
            if (warehouseId && saved?.parent_id && saved.parent_id !== Number(warehouseId)) {
              navigate(`/warehouses/${saved.parent_id}/fields/${saved.id}`, { replace: true })
            }
          }}
        />
      )}

      {forceDeleting && (
        <ForceDeleteModal
          location={field}
          onClose={() => setForceDeleting(false)}
          onDeleted={() => {
            toast(`Lapangan "${field.name}" dan semua datanya dihapus.`)
            navigate(`/warehouses/${field.parent_id}?tab=lapangan`)
          }}
        />
      )}
    </div>
  )
}
