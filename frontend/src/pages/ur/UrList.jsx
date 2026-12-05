import { Link } from 'react-router-dom'
import DocList from '../../components/DocList'
import { LinkButton, StatusBadge } from '../../components/ui'
import { Icon } from '../../components/icons'
import { useAuth } from '../../context/AuthContext'
import { UR_PROGRESS, formatDate, formatDateTime } from '../../lib/format'
import { isFieldRole } from '../../lib/roles'

export default function UrList() {
  const { user } = useAuth()
  const isOp = user.role === 'user' // pembuat UR (Kitchen)
  const isField = isFieldRole(user.role) // Kitchen & Operation1: PR tidak bisa dibuka

  return (
    <DocList
      title={isOp ? 'User Request (UR)' : isField ? 'Status Permintaan (UR)' : 'UR Masuk'}
      subtitle={
        isOp
          ? 'Permintaan barang dari lapangan ke Logistic gudang. Status berubah otomatis sampai barang diterima lapangan.'
          : isField
            ? 'Pantau permintaan barang dari Kitchen di lapangan Anda: sudah dipesan, sudah sampai di gudang, atau sedang dikirim.'
            : 'Permintaan barang dari lapangan. Evaluasi lalu kirim dari stok gudang atau buatkan PR.'
      }
      endpoint="/user-requests"
      statuses={[...(isOp ? [['draft', 'Draft']] : []), ...UR_PROGRESS]}
      actions={isOp && <LinkButton to="/ur/new"><Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />Buat UR</LinkButton>}
      columns={[
        { label: 'Nomor', render: (r) => <Link to={`/ur/${r.id}`} className="link font-semibold whitespace-nowrap">{r.number}</Link> },
        { label: 'Lapangan', render: (r) => r.field?.name },
        { label: 'Gudang', render: (r) => r.warehouse?.name },
        { label: 'Dibuat oleh', render: (r) => r.creator?.name },
        { label: 'Dikirim', render: (r) => formatDateTime(r.submitted_at) },
        { label: 'Dibutuhkan', render: (r) => formatDate(r.needed_date) },
        { label: 'Item', render: (r) => r.items_count },
        {
          label: 'Status',
          render: (r) => (
            <>
              <StatusBadge status={r.progress} label={r.progress_label} />
              {r.is_unbudget && <span className="mt-1 block text-xs text-amber-700">Di luar budget</span>}
            </>
          ),
        },
        {
          label: 'PR',
          render: (r) =>
            !r.purchase_requisition ? '-'
              : isField ? r.purchase_requisition.number
                : <Link to={`/pr/${r.purchase_requisition.id}`} className="link">{r.purchase_requisition.number}</Link>,
        },
        { label: '', className: 'text-right', render: (r) => <Link to={`/ur/${r.id}`} className="link">Buka</Link> },
      ]}
    />
  )
}
