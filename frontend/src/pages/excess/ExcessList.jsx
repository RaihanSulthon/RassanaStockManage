import { Link, useSearchParams } from 'react-router-dom'
import DocList from '../../components/DocList'
import { Segmented, StatusBadge } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { formatDate, formatMoney } from '../../lib/format'
import { isPrivileged } from '../../lib/roles'

const STATUSES = [
  ['pending_signature', 'Menunggu Tanda Tangan Gudang'],
  ['pending_approval', 'Menunggu Approval Admin'],
  ['approved', 'Disetujui (Masuk Stok)'],
  ['returned', 'Dibawa Kembali Pengirim'],
  ['held', 'Dititipkan, Menunggu Diambil Pengirim'],
  ['picked_up', 'Sudah Diambil Pengirim'],
]

const DEBT_STYLE = { unpaid: 'text-red-600', partial: 'text-amber-600', paid: 'text-emerald-700' }

/**
 * Kelebihan barang dari vendor (dicatat Logistic saat penerimaan PO).
 * Mode "Hutang" (Admin/Purchasing/Finance): berita acara yang disetujui = tagihan baru PO asalnya (terpisah dari tagihan awal PO),
 * disaring per tanggal approval (bulan hutang).
 */
export default function ExcessList() {
  const { user } = useAuth()
  const prices = isPrivileged(user.role)
  const [params, setParams] = useSearchParams()
  const debt = prices && params.get('debt') === '1'

  const setMode = (v) => {
    const next = new URLSearchParams(params)
    next.delete('status')
    if (v === 'debt') next.set('debt', '1')
    else next.delete('debt')
    setParams(next, { replace: true })
  }

  const number = (r) => <Link to={`/excess/${r.id}`} className="link font-semibold whitespace-nowrap">{r.number}</Link>
  const po = (r) => (r.purchase_order ? <Link to={`/po/${r.purchase_order.id}`} className="link whitespace-nowrap">{r.purchase_order.number}</Link> : '-')
  const open = { label: '', className: 'text-right', render: (r) => <Link to={`/excess/${r.id}`} className="link">Buka</Link> }

  const columns = debt
    ? [
        { label: 'Nomor', render: number },
        { label: 'Tgl disetujui', render: (r) => formatDate(r.approved_at) },
        { label: 'Dari PO', render: po },
        { label: 'Vendor', render: (r) => r.vendor?.name || '-' },
        { label: 'Gudang', render: (r) => r.warehouse?.name },
        { label: 'Nilai hutang', className: 'text-right', render: (r) => formatMoney(r.total) },
        { label: 'Sudah dibayar', className: 'text-right', render: (r) => formatMoney(r.paid_total) },
        { label: 'Status bayar', render: (r) => <span className={`font-medium ${DEBT_STYLE[r.debt_status] || ''}`}>{r.debt_status_label}</span> },
        open,
      ]
    : [
        { label: 'Nomor', render: number },
        { label: 'Tgl datang', render: (r) => formatDate(r.received_date) },
        { label: 'Gudang', render: (r) => r.warehouse?.name },
        { label: 'Dari PO', render: po },
        { label: 'Vendor', render: (r) => r.vendor?.name || '-' },
        { label: 'Surat jalan', render: (r) => r.delivery_note_number },
        { label: 'Item', render: (r) => r.items_count },
        ...(prices ? [{ label: 'Nilai', className: 'text-right', render: (r) => formatMoney(r.total) }] : []),
        { label: 'Status', render: (r) => <StatusBadge status={r.status} label={r.status_label} /> },
        open,
      ]

  return (
    <DocList
      key={debt ? 'debt' : 'all'}
      title="Kelebihan Barang dari Vendor"
      subtitle={
        debt
          ? 'Kelebihan barang yang disetujui Admin lewat berita acara. Nilainya menjadi tagihan baru untuk PO asalnya (hutang di bulan disetujui), terpisah dari tagihan awal PO.'
          : 'Kelebihan kiriman vendor di atas jumlah PO. Pengirim di lokasi: langsung dibawa kembali. Pengirim tidak di lokasi: diterima lewat berita acara (tanda tangan Logistic & Admin), atau dititipkan sampai diambil pengirim (berita acara titipan, tanda tangan Gudang & Pengirim).'
      }
      endpoint="/excess-deliveries"
      statuses={debt ? [] : STATUSES}
      extraParams={debt ? { debt: 1 } : {}}
      searchPlaceholder="Cari nomor / PO / surat jalan / vendor / barang..."
      periodFilter
      recap={{ url: '/excess-deliveries/export', filename: debt ? 'rekap-hutang-kelebihan-barang' : 'rekap-kelebihan-barang' }}
      intro={
        prices && (
          <Segmented
            className="mb-4"
            options={[
              ['all', 'Semua kelebihan barang'],
              ['debt', 'Hutang kelebihan barang'],
            ]}
            value={debt ? 'debt' : 'all'}
            onChange={setMode}
          />
        )
      }
      columns={columns}
    />
  )
}
