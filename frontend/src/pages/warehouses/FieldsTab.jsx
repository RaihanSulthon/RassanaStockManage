import { useState } from 'react'
import { Icon } from '../../components/icons'
import { Button, Card, EmptyState, SearchInput, Segmented } from '../../components/ui'
import { useDebounced } from '../../lib/hooks'
import FieldCards from '../fields/FieldCards'
import LocationFormModal from './LocationFormModal'

/**
 * Lapangan di bawah satu gudang, berupa daftar kartu. Klik lapangan = buka detail stok lapangan itu.
 * Tambah lapangan hanya Admin; edit/hapus ada di halaman detail lapangan.
 */
export default function FieldsTab({ warehouse, fields, canManage, reload }) {
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim().toLowerCase(), 200)
  const [status, setStatus] = useState('active')
  const [creating, setCreating] = useState(false)

  const shown = fields.filter(
    (f) =>
      (status === 'all' || (status === 'active' ? f.is_active : !f.is_active)) &&
      (!q || f.name.toLowerCase().includes(q) || (f.address || '').toLowerCase().includes(q)),
  )

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {fields.length > 0 && (
          <>
            <SearchInput placeholder="Cari lapangan / alamat..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-72" />
            <Segmented options={[['active', 'Aktif'], ['inactive', 'Nonaktif'], ['all', 'Semua']]} value={status} onChange={setStatus} />
            <span className="text-sm font-medium text-slate-500">{fields.length} lapangan</span>
          </>
        )}
        {canManage && (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => setCreating(true)}
            disabled={!warehouse.is_active}
            title={!warehouse.is_active ? 'Aktifkan gudang terlebih dahulu' : undefined}
          >
            <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
            Lapangan
          </Button>
        )}
      </div>

      <p className="mb-4 text-sm text-slate-500">Pilih lapangan untuk melihat stok barang &amp; bahan di lapangan tersebut.</p>

      {fields.length === 0 ? (
        <EmptyState icon="field">
          Belum ada lapangan di gudang ini.
          {canManage && warehouse.is_active && (
            <>
              {' '}
              <button className="link" onClick={() => setCreating(true)}>Tambah lapangan pertama</button>.
            </>
          )}
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon="search">Tidak ada lapangan yang cocok.</EmptyState>
      ) : (
        <FieldCards fields={shown} linkTo={(f) => `/warehouses/${warehouse.id}/fields/${f.id}`} />
      )}

      {creating && (
        <LocationFormModal
          type="field"
          parentId={warehouse.id}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            setStatus('active')
            reload()
          }}
        />
      )}
    </Card>
  )
}
