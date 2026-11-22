import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Alert, Badge, Card, EmptyState, LinkButton, PageHeader, Pager, Table } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { formatDate, formatDateTime, formatQty } from '../../lib/format'
import { useApi } from '../../lib/hooks'

/** Riwayat Pemakaian Harian + tombol untuk mencatat pemakaian baru (User / Operation di lapangan). */
export default function UsageList() {
  const { user } = useAuth()
  const canCreate = ['user', 'operation1'].includes(user.role)
  const hasField = (user.locations || []).some((l) => l.type === 'field')
  const [page, setPage] = useState(1)
  const list = useApi('/usages', { page })

  const addButton = canCreate && hasField && (
    <LinkButton to="/usage/new">
      <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
      Catat Pemakaian Harian
    </LinkButton>
  )

  return (
    <div>
      <PageHeader
        title="Pemakaian Harian"
        subtitle={canCreate ? 'Riwayat barang & bahan yang terpakai di lapangan. Klik "Catat Pemakaian Harian" untuk menambah pemakaian baru. Pemakaian bisa dibatalkan lewat "Lihat Detail" maksimal 24 jam setelah dicatat.' : 'Riwayat pemakaian di lapangan.'}
      >
        {addButton}
      </PageHeader>

      {canCreate && !hasField && <Alert kind="warn">Akun Anda belum ditugaskan ke lapangan. Hubungi Admin.</Alert>}

      <Card>
        <h2 className="mb-4 text-base font-semibold text-slate-900">Riwayat pemakaian</h2>
        {list.error && <Alert>Riwayat gagal dimuat: {list.error}</Alert>}

        {!list.loading && !list.error && list.data?.data?.length === 0 ? (
          <EmptyState icon="clipboard" hint={canCreate && hasField ? 'Pemakaian yang sudah dikonfirmasi akan muncul di sini.' : undefined}>
            Belum ada pemakaian.
            {addButton && <div className="mt-4 flex justify-center">{addButton}</div>}
          </EmptyState>
        ) : (
          <Table
            loading={list.loading}
            rows={list.data?.data}
            empty={list.error ? '-' : 'Belum ada pemakaian.'}
            columns={[
              {
                label: 'Nomor',
                render: (u) => (
                  <Link to={`/usage/${u.id}`} className="link font-semibold whitespace-nowrap">
                    {u.number}
                  </Link>
                ),
              },
              { label: 'Tanggal', render: (u) => <span className="whitespace-nowrap">{formatDate(u.usage_date)}</span> },
              { label: 'Lapangan', render: (u) => u.location?.name },
              {
                label: 'Barang',
                render: (u) => (
                  <span className="text-slate-600">
                    <span className="font-medium text-slate-800">{u.items.length} barang</span>
                    <span className="block max-w-xs truncate text-xs text-slate-500" title={u.items.map((i) => `${i.name}: ${formatQty(i.quantity)} ${i.unit}`).join(', ')}>
                      {u.items.map((i) => `${i.name} ${formatQty(i.quantity)} ${i.unit}`).join(' · ')}
                    </span>
                  </span>
                ),
              },
              {
                label: 'Dicatat',
                render: (u) => (
                  <span className="block text-xs whitespace-nowrap text-slate-500">
                    <span className="block font-medium text-slate-700">{u.creator?.name}</span>
                    {formatDateTime(u.created_at)}
                  </span>
                ),
              },
              { label: 'Status', render: (u) => (u.cancelled_at ? <Badge tone="red">Dibatalkan</Badge> : <Badge tone="green">Tercatat</Badge>) },
              {
                label: '',
                className: 'text-right',
                render: (u) => (
                  <LinkButton to={`/usage/${u.id}`} variant="secondary" size="sm">
                    <Icon name="eye" className="h-4 w-4" />
                    Lihat Detail
                  </LinkButton>
                ),
              },
            ]}
          />
        )}
        <Pager meta={list.data?.meta} page={page} setPage={setPage} />
      </Card>
    </div>
  )
}
