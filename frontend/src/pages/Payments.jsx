import { Link, useSearchParams } from 'react-router-dom'
import DocList from '../components/DocList'
import { Segmented, StatusBadge } from '../components/ui'
import { formatDate, formatMoney } from '../lib/format'
import { BankAccounts } from './po/PaymentSection'

const TYPES = [
  ['', 'Semua'],
  ['po', 'Tagihan PO'],
  ['excess', 'Tagihan kelebihan barang'],
]

export default function Payments() {
  const [params, setParams] = useSearchParams()
  const type = ['po', 'excess'].includes(params.get('type')) ? params.get('type') : ''
  const setType = (v) => {
    const next = new URLSearchParams(params)
    if (v) next.set('type', v)
    else next.delete('type')
    setParams(next, { replace: true })
  }

  return (
    <DocList
      key={type || 'all'}
      title="Pembayaran ke Vendor"
      subtitle="Tagihan vendor per PO. Satu PO bisa punya beberapa tagihan: tagihan awal PO, ditambah tagihan baru untuk setiap kelebihan barang yang disetujui Admin."
      endpoint="/payments"
      searchPlaceholder="Cari no. tagihan / PO / berita acara / vendor..."
      statuses={[['prepared', 'Disiapkan'], ['paid', 'Dibayar']]}
      extraParams={type ? { type } : {}}
      intro={<Segmented className="mb-4" options={TYPES} value={type} onChange={setType} />}
      columns={[
        { label: 'Nomor', render: (p) => <span className="font-medium">{p.number}</span> },
        {
          label: 'PO',
          render: (p) =>
            p.excess_delivery ? (
              <div>
                <Link to={`/po/${p.purchase_order?.id}`} className="link whitespace-nowrap">{p.purchase_order?.number}</Link>
                <span className="block text-xs text-slate-500">
                  Tagihan kelebihan barang ·{' '}
                  <Link to={`/excess/${p.excess_delivery.id}`} className="link">{p.excess_delivery.number}</Link>
                </span>
              </div>
            ) : (
              <Link to={`/po/${p.purchase_order?.id}`} className="link">{p.purchase_order?.number}</Link>
            ),
        },
        { label: 'Vendor', render: (p) => p.vendor?.name },
        { label: 'No. tagihan', render: (p) => p.invoice_number },
        { label: 'Tgl tagihan', render: (p) => formatDate(p.invoice_date) },
        { label: 'Nominal', className: 'text-right', render: (p) => formatMoney(p.invoice_amount) },
        { label: 'Status', render: (p) => <StatusBadge status={p.status} label={p.status_label} /> },
        {
          label: 'Dibayar',
          render: (p) =>
            p.paid_date ? (
              <div>
                <div className="whitespace-nowrap">{formatDate(p.paid_date)} · {p.method_label}</div>
                <BankAccounts payment={p} />
              </div>
            ) : (
              '-'
            ),
        },
        { label: '', className: 'text-right', render: (p) => <Link to={`/po/${p.purchase_order?.id}`} className="link whitespace-nowrap">Buka PO</Link> },
      ]}
    />
  )
}
