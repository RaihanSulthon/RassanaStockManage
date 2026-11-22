import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Alert, Card, EmptyState, Loading, PageHeader, SearchInput, Segmented } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useApi, useDebounced } from '../../lib/hooks'
import FieldCards from './FieldCards'

/**
 * Menu "Stok Lapangan" untuk User & Operation1: langsung daftar lapangan yang ditugaskan
 * (Operation1 bisa memegang beberapa lapangan). Satu lapangan → langsung ke detailnya.
 */
export default function FieldList() {
  const { user } = useAuth()
  const { data, loading, error } = useApi('/locations', { all: 1 })
  const fields = useMemo(() => (data?.data || []).filter((l) => l.type === 'field'), [data])
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim().toLowerCase(), 200)
  const [status, setStatus] = useState('active')

  if (data && fields.length === 1) return <Navigate to={`/fields/${fields[0].id}`} replace />

  const shown = fields.filter(
    (f) =>
      (status === 'all' || (status === 'active' ? f.is_active : !f.is_active)) &&
      (!q || [f.name, f.address, f.parent?.name].some((v) => (v || '').toLowerCase().includes(q))),
  )

  return (
    <div>
      <PageHeader title="Stok Lapangan" subtitle="Pilih lapangan untuk melihat dan mengelola stok barang & bahannya." />
      <Card>
        {fields.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <SearchInput
              placeholder={user.role === 'operation1' ? 'Cari lapangan / gudang / alamat...' : 'Cari lapangan / alamat...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-72"
            />
            <Segmented options={[['active', 'Aktif'], ['inactive', 'Nonaktif'], ['all', 'Semua']]} value={status} onChange={setStatus} />
            <span className="text-sm font-medium text-slate-500 sm:ml-auto">{fields.length} lapangan</span>
          </div>
        )}

        <Alert>{error}</Alert>

        {loading && !data ? (
          <Loading />
        ) : fields.length === 0 ? (
          <EmptyState icon="field">Akun Anda belum ditugaskan ke lapangan mana pun. Hubungi Admin.</EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState icon="search">Tidak ada lapangan yang cocok.</EmptyState>
        ) : (
          <FieldCards fields={shown} linkTo={(f) => `/fields/${f.id}`} showWarehouse={user.role === 'operation1'} />
        )}
      </Card>
    </div>
  )
}
