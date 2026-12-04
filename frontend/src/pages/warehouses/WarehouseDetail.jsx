import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import StockPanel from '../../components/StockPanel'
import { Icon } from '../../components/icons'
import { Alert, Badge, Button, Loading, PageHeader, Tabs } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import api from '../../lib/api'
import { errorMessage } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { canAdjustStock, isPrivileged } from '../../lib/roles'
import { toast } from '../../lib/toast'
import FieldsTab from './FieldsTab'
import ForceDeleteModal from './ForceDeleteModal'
import ItemsTab from './ItemsTab'
import LocationFormModal from './LocationFormModal'
import VendorsTab from './VendorsTab'
import { confirmDialog } from '../../lib/dialog'

/**
 * Satu gudang: stok gudang ini saja, barang & harga, vendor, dan daftar lapangan.
 * Stok lapangan dibuka lewat tab Lapangan → halaman detail lapangan.
 * Ubah stok gudang manual: hanya Admin/Purchasing/Finance. Bagi Logistic, stok gudang berubah otomatis
 * lewat penerimaan barang vendor (+) dan pengiriman ke lapangan (-).
 * Operation1/User tidak bisa membuka halaman ini.
 */
export default function WarehouseDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const isAdmin = user.role === 'admin'
  const privileged = isPrivileged(user.role)

  const { data, loading, error, reload } = useApi('/locations', { all: 1 })
  const all = useMemo(() => data?.data || [], [data])
  const [editing, setEditing] = useState(false)
  const [forceDeleting, setForceDeleting] = useState(false)
  const [pageError, setPageError] = useState('')

  const warehouse = all.find((l) => l.id === Number(id) && l.type === 'warehouse')
  const warehouses = all.filter((l) => l.type === 'warehouse')
  const fields = all.filter((l) => l.type === 'field' && l.parent_id === Number(id))

  const tabs = [
    ['stok', 'Stok'],
    ['barang', `Barang & Bahan${warehouse ? ` (${warehouse.items_count ?? 0})` : ''}`],
    ...(privileged ? [['vendor', `Vendor${warehouse ? ` (${warehouse.vendors_count ?? 0})` : ''}`]] : []),
    ['lapangan', `Lapangan (${fields.length})`],
  ]
  const tab = tabs.some(([v]) => v === params.get('tab')) ? params.get('tab') : 'stok'
  const setTab = (v) => setParams(v === 'stok' ? {} : { tab: v }, { replace: true })

  const removeWarehouse = async () => {
    const ok = await confirmDialog({
      title: 'Hapus gudang?',
      message: <>Gudang <b className="font-semibold text-slate-800">{warehouse.name}</b> akan dihapus. Tindakan ini tidak bisa dibatalkan.</>,
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Ya, hapus gudang',
    })
    if (!ok) return
    setPageError('')
    try {
      await api.delete(`/locations/${warehouse.id}`)
      toast(`Gudang "${warehouse.name}" dihapus.`)
      navigate('/warehouses')
    } catch (err) {
      setPageError(errorMessage(err))
    }
  }

  if (loading && !data) return <Loading />
  if (!warehouse) {
    return (
      <div>
        <PageHeader title="Gudang" back="/warehouses" />
        <Alert>{error || 'Gudang tidak ditemukan atau Anda tidak punya akses.'}</Alert>
      </div>
    )
  }

  const deletable = fields.length === 0 && !warehouse.items_count

  return (
    <div className="space-y-4">
      <PageHeader
        back={privileged || warehouses.length > 1 ? '/warehouses' : undefined}
        title={
          <>
            Gudang {warehouse.name}
            {!warehouse.is_active && <Badge className="ml-2">Nonaktif</Badge>}
          </>
        }
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <Icon name="pin" className="h-4 w-4 shrink-0 text-slate-400" />
            {warehouse.address || 'Alamat belum diisi'}
          </span>
        }
      >
        {isAdmin && (
          <>
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              <Icon name="pencil" className="h-4 w-4" />
              Edit Gudang
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={removeWarehouse}
              disabled={!deletable}
              title={deletable ? undefined : 'Gudang yang sudah punya barang atau lapangan tidak bisa dihapus. Nonaktifkan saja.'}
            >
              <Icon name="trash" className="h-4 w-4" />
              Hapus Gudang
            </Button>
            <Button size="sm" variant="dangerSolid" onClick={() => setForceDeleting(true)} title="Hapus gudang beserta semua lapangan, barang, stok, dan dokumennya">
              <Icon name="trash" className="h-4 w-4" />
              Hapus Paksa
            </Button>
          </>
        )}
      </PageHeader>

      <Alert>{pageError}</Alert>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'stok' && <StockPanel key={warehouse.id} location={warehouse} canAdjust={canAdjustStock(user.role)} />}
      {tab === 'barang' && <ItemsTab warehouse={warehouse} onChanged={reload} />}
      {tab === 'vendor' && privileged && <VendorsTab warehouse={warehouse} onChanged={reload} />}
      {tab === 'lapangan' && <FieldsTab warehouse={warehouse} fields={fields} canManage={isAdmin} reload={reload} />}

      {editing && (
        <LocationFormModal
          type="warehouse"
          row={warehouse}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
          }}
        />
      )}

      {forceDeleting && (
        <ForceDeleteModal
          location={warehouse}
          onClose={() => setForceDeleting(false)}
          onDeleted={() => {
            toast(`Gudang "${warehouse.name}" dan semua datanya dihapus.`)
            navigate('/warehouses')
          }}
        />
      )}
    </div>
  )
}
