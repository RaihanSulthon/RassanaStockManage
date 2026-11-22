import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Card, Info, Loading, PageHeader, SectionTitle, Table, Timeline } from '../../components/ui'
import { Icon } from '../../components/icons'
import api from '../../lib/api'
import { errorMessage, formatDateLong, formatDateTime, formatQty } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { toast } from '../../lib/toast'

/** Detail satu Pemakaian Harian yang sudah tersimpan. */
export default function UsageDetail() {
  const { id } = useParams()
  const { data, loading, error, reload } = useApi(`/usages/${id}`)
  const u = data?.data
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  if (loading && !u) return <Card><Loading /></Card>
  if (!u) return <Card><Alert>{error}</Alert><Link to="/usage" className="link">← Kembali</Link></Card>

  const cancel = async () => {
    if (!window.confirm(`Batalkan pemakaian ${u.number}? Saldo akan dikembalikan.`)) return
    setBusy(true)
    setMessage(null)
    try {
      await api.post(`/usages/${u.id}/cancel`)
      toast(`${u.number} dibatalkan.`)
      reload()
    } catch (err) {
      setMessage({ kind: 'error', text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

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
      >
        {!u.cancelled_at && u.can?.cancel && (
          <Button size="sm" variant="danger" onClick={cancel} disabled={busy}>
            {busy ? 'Membatalkan...' : 'Batalkan Pemakaian'}
          </Button>
        )}
      </PageHeader>

      <Alert kind={message?.kind}>{message?.text}</Alert>
      {u.cancelled_at && (
        <Alert kind="warn">
          Pemakaian ini sudah dibatalkan{u.canceller ? ` oleh ${u.canceller.name}` : ''} pada {formatDateTime(u.cancelled_at)}. Saldo lapangan sudah dikembalikan.
        </Alert>
      )}

      {!u.cancelled_at && u.can?.cancel && u.cancel_until && (
        <Alert kind="info">
          Pemakaian ini masih bisa dibatalkan sampai <b className="font-semibold">{formatDateTime(u.cancel_until)}</b> (24 jam setelah dicatat). Setelah itu tombol Batalkan tidak tersedia lagi.
        </Alert>
      )}

      <Card>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Hari & tanggal pemakaian">{formatDateLong(u.usage_date)}</Info>
          <Info label="Lapangan">{u.location?.name}</Info>
          <Info label="Dicatat oleh">{u.creator?.name}</Info>
          <Info label="Dicatat pada">{formatDateTime(u.created_at)}</Info>
          {u.note && <Info label="Catatan">{u.note}</Info>}
          {!u.cancelled_at && u.cancel_until && <Info label="Batas pembatalan">{formatDateTime(u.cancel_until)}</Info>}
        </dl>
      </Card>

      <Card>
        <SectionTitle hint={`${u.items.length} barang & bahan yang dipakai.`}>Barang yang dipakai</SectionTitle>
        <Table
          rows={u.items}
          columns={[
            { label: 'Barang', render: (l) => <span className="font-medium text-slate-900">{l.name}</span> },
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
