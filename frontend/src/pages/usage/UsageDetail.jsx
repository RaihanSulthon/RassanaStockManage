import { Link, useParams } from 'react-router-dom'
import { Alert, Badge, Card, Info, Loading, PageHeader, SectionTitle, Table, Timeline } from '../../components/ui'
import { Icon } from '../../components/icons'
import { formatDateLong, formatDateTime, formatQty } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { bahanInfo } from '../../lib/items'

/**
 * Detail satu Pemakaian Harian yang sudah tersimpan. Pemakaian tidak bisa dibatalkan;
 * status "Dibatalkan" hanya untuk pemakaian lama yang dibatalkan sebelum fitur itu dihapus.
 */
export default function UsageDetail() {
  const { id } = useParams()
  const { data, loading, error } = useApi(`/usages/${id}`)
  const u = data?.data

  if (loading && !u) return <Card><Loading /></Card>
  if (!u) return <Card><Alert>{error}</Alert><Link to="/usage" className="link">← Kembali</Link></Card>

  return (
    <div className="space-y-6">
      <PageHeader
        back="/usage"
        title={`Pemakaian ${u.number}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {u.cancelled_at ? <Badge tone="red">Dibatalkan</Badge> : <Badge tone="green">Tercatat</Badge>}
            <span className="inline-flex items-center gap-1">
              <Icon name="field" className="h-4 w-4 text-slate-400" />
              {u.location?.name}
            </span>
          </span>
        }
      />

      {u.cancelled_at && (
        <Alert kind="warn">
          Pemakaian ini sudah dibatalkan{u.canceller ? ` oleh ${u.canceller.name}` : ''} pada {formatDateTime(u.cancelled_at)}. Saldo lapangan sudah dikembalikan.
        </Alert>
      )}

      <Card>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Hari & tanggal pemakaian">{formatDateLong(u.usage_date)}</Info>
          <Info label="Lapangan">{u.location?.name}</Info>
          <Info label="Dicatat oleh">{u.creator?.name}</Info>
          <Info label="Dicatat pada">{formatDateTime(u.created_at)}</Info>
          {u.note && <Info label="Catatan">{u.note}</Info>}
        </dl>
      </Card>

      <Card>
        <SectionTitle hint={`${u.items.length} barang & bahan yang dipakai.`}>Barang yang dipakai</SectionTitle>
        <Table
          rows={u.items}
          columns={[
            { label: 'Barang', render: (l) => <><span className="font-medium text-slate-900">{l.name}</span>{bahanInfo(l) && <span className="block text-xs text-slate-500">{bahanInfo(l)}</span>}</> },
            { label: 'Jenis', render: (l) => (l.category ? <Badge tone={l.category === 'bahan' ? 'amber' : 'brand'}>{l.category === 'bahan' ? 'Bahan' : 'Barang'}</Badge> : '-') },
            { label: 'Satuan', render: (l) => l.unit },
            { label: 'Jumlah dipakai', className: 'text-right font-semibold text-slate-900', render: (l) => formatQty(l.quantity) },
            { label: 'Catatan', render: (l) => <span className="text-slate-500">{l.note || '-'}</span> },
          ]}
        />
      </Card>

      <Timeline logs={u.logs} />
    </div>
  )
}
