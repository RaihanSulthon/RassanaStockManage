import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import SignaturePad from '../../components/SignaturePad'
import DateInput from '../../components/DateInput'
import { Alert, Button, Card, ExportButtons, Field, Info, Loading, PageHeader, StatusBadge, Table, Timeline, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { promptDialog } from '../../lib/dialog'
import { formatDate, formatDateTime, formatMoney, formatQty, todayISO } from '../../lib/format'
import { bahanInfo } from '../../lib/items'
import { useDocument } from '../../lib/useDocument'
import { useAuth } from '../../context/AuthContext'
import PaymentSection from '../po/PaymentSection'

const NONE = () => ({})

/** Penjelasan singkat per status (apa yang terjadi & siapa berikutnya). */
function statusHint(e) {
  const po = e.purchase_order?.number
  return {
    pending_signature: { kind: 'warn', text: 'Kelebihan barang belum masuk stok. Logistic gudang menandatangani berita acara, lalu mengirimkannya ke Admin untuk ditandatangani (approval).' },
    pending_approval: { kind: 'warn', text: 'Menunggu tanda tangan Admin. Setelah Admin menyetujui, stok gudang bertambah otomatis dan tagihan baru untuk PO ini dibuat untuk Finance.' },
    approved: { kind: 'ok', text: `Kelebihan barang sudah masuk stok gudang. Nilainya menjadi tagihan baru untuk ${po} (terpisah dari tagihan awal PO), dibayar Finance.` },
    returned: { kind: 'info', text: 'Pengirim masih berada di lokasi saat barang datang, jadi kelebihan barang langsung dibawa kembali. Tidak perlu berita acara dan stok gudang tidak berubah.' },
    held: { kind: 'warn', text: 'Pengirim tidak berada di lokasi dan kelebihan barang tidak diterima gudang (tidak masuk stok). Barang dititipkan di gudang sampai diambil pengirim; saat diambil, berita acara titipan ditandatangani pihak gudang dan pengirim.' },
    picked_up: { kind: 'info', text: 'Barang titipan sudah diambil pengirim dan berita acara titipan sudah ditandatangani pihak gudang & pengirim. Stok gudang tidak berubah.' },
  }[e.status]
}

export default function ExcessDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const d = useDocument({ id, endpoint: '/excess-deliveries', route: '/excess', emptyForm: NONE, toForm: NONE, toPayload: NONE })
  const { doc: e, loading, busy, message, errors } = d
  const [signature, setSignature] = useState(null)
  const [note, setNote] = useState('')
  const [pickup, setPickup] = useState({ picked_up_date: todayISO(), pickup_note: '', sender_name: '' })
  const [senderSignature, setSenderSignature] = useState(null)
  const [exportError, setExportError] = useState('')

  if (loading && !e) return <Card><Loading /></Card>
  if (!e) return <Card><Alert kind={message?.kind}>{message?.text}</Alert><Link to="/excess" className="link">← Kembali</Link></Card>

  const can = e.can || {}
  const prices = can.view_prices
  const approved = e.status === 'approved'
  const isBa = ['pending_signature', 'pending_approval', 'approved'].includes(e.status)
  const isTitipan = ['held', 'picked_up'].includes(e.status)
  const hint = statusHint(e)
  const reload = () => d.run('reload', async () => d.apply((await api.get(`/excess-deliveries/${id}`)).data.data))

  const sign = () =>
    d.action('sign', 'sign', {
      body: { signature, note: note || null },
      confirm: {
        title: 'Kirim berita acara ke Admin?',
        message: 'Berita acara ditandatangani pihak gudang dan dikirim ke Admin. Stok gudang baru bertambah setelah Admin menandatangani (approve).',
        icon: 'mail',
        confirmText: 'Ya, tanda tangani & kirim',
      },
      ok: 'Berita acara terkirim ke Admin.',
    })

  const decline = async () => {
    const text = await promptDialog({
      title: 'Kelebihan barang tidak diterima?',
      message: 'Berita acara penerimaan dibatalkan. Kelebihan barang dititipkan di gudang sampai diambil pengirim (berita acara titipan) dan tidak masuk stok.',
      label: 'Alasan tidak diterima',
      placeholder: 'mis. gudang penuh / barang tidak dibutuhkan',
      tone: 'warning',
      confirmText: 'Ya, tidak diterima',
    })
    if (text === null) return
    d.action('decline', 'decline', { body: { note: text }, ok: 'Kelebihan barang dititipkan sampai diambil pengirim.' })
  }

  const approve = () =>
    d.action('approve', 'approve', {
      body: { signature },
      confirm: {
        title: 'Tanda tangani & setujui berita acara?',
        message: `Stok gudang ${e.warehouse?.name} langsung bertambah sesuai rincian, dan tagihan baru untuk ${e.purchase_order?.number} dibuat (terpisah dari tagihan awal PO).`,
        details: e.items.map((l) => [l.name, `+${formatQty(l.quantity)} ${l.unit}`]),
        tone: 'success',
        icon: 'checkCircle',
        confirmText: 'Ya, setujui',
      },
      ok: 'Berita acara disetujui. Stok gudang sudah bertambah.',
    })

  const reject = async () => {
    const text = await promptDialog({
      title: 'Tolak berita acara?',
      message: 'Kelebihan barang tidak diterima: dititipkan di gudang sampai diambil pengirim (berita acara titipan) dan stok tidak berubah.',
      label: 'Alasan ditolak',
      placeholder: 'mis. tidak ada kebutuhan tambahan untuk barang ini',
      tone: 'danger',
      confirmText: 'Tolak',
    })
    if (text === null) return
    d.action('reject', 'reject', { body: { note: text }, ok: 'Berita acara ditolak. Kelebihan barang dititipkan sampai diambil pengirim.' })
  }

  const markPickedUp = () =>
    d.action('pickup', 'pickup', {
      body: {
        picked_up_date: pickup.picked_up_date,
        pickup_note: pickup.pickup_note || null,
        sender_name: pickup.sender_name,
        signature,
        sender_signature: senderSignature,
      },
      confirm: {
        title: 'Serahkan barang titipan ke pengirim?',
        message: 'Berita acara titipan ditandatangani pihak gudang dan pengirim. Admin, Purchasing & Finance diberi tahu.',
        details: [['Tanggal diambil', formatDate(pickup.picked_up_date)], ['Pengirim', pickup.sender_name]],
        icon: 'truck',
        confirmText: 'Ya, sudah diambil',
      },
      ok: 'Barang titipan sudah diambil pengirim.',
    })

  return (
    <div className="space-y-4">
      <PageHeader
        back="/excess"
        title={`${isBa || isTitipan ? 'Berita Acara' : 'Kelebihan Barang'} ${e.number}`}
        subtitle={`Gudang ${e.warehouse?.name} · dari ${e.vendor?.name || 'vendor'} · ${e.purchase_order?.number}`}
      >
        {can.export && <ExportButtons url={`/excess-deliveries/${e.id}/export`} filename={`berita-acara-${e.number}`} onError={setExportError} />}
      </PageHeader>
      <Alert>{exportError}</Alert>
      <Alert kind={message?.kind}>{message?.text}</Alert>
      {hint && <Alert kind={hint.kind}>{hint.text}</Alert>}
      {user.role === 'admin' && ['returned', 'held', 'picked_up'].includes(e.status) && (
        <Alert kind="info">Info saja: kelebihan barang yang tidak diterima gudang diurus oleh Logistic gudang bersama pengirim, tanpa perlu tindakan Admin.</Alert>
      )}
      {['purchasing', 'finance'].includes(user.role) && (
        <Alert kind="info">
          Info saja: kelebihan barang diurus oleh Logistic gudang dan Admin. Anda mendapat notifikasi setiap ada perkembangan, tanpa perlu tindakan
          {user.role === 'finance' ? ', kecuali membayar tagihan barunya setelah berita acara disetujui Admin.' : '.'}
        </Alert>
      )}

      <Card>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Status"><StatusBadge status={e.status} label={e.status_label} /></Info>
          <Info label="Dari PO">{e.purchase_order ? <Link className="link" to={`/po/${e.purchase_order.id}`}>{e.purchase_order.number}</Link> : '-'}</Info>
          <Info label="Surat jalan">{e.delivery_note_number}</Info>
          <Info label="Tanggal barang datang">{formatDate(e.received_date)}</Info>
          <Info label="Penerimaan">{e.goods_receipt ? <Link className="link" to={`/receipts/${e.goods_receipt.id}`}>{e.goods_receipt.number}</Link> : '-'}</Info>
          <Info label="Dicatat oleh">{e.creator?.name}</Info>
          {prices && <Info label={approved ? 'Nilai tagihan' : 'Nilai (harga PO)'}>{formatMoney(e.total)}</Info>}
          {prices && approved && <Info label="Status bayar">{e.debt_status_label}</Info>}
          {e.note && <Info label="Catatan">{e.note}</Info>}
          {e.rejection && <Info label="Ditolak Admin">{e.rejection.user?.name} · {formatDateTime(e.rejection.at)}<span className="block text-slate-600">{e.rejection.note}</span></Info>}
          {e.pickup && <Info label="Diambil pengirim">{formatDate(e.pickup.date)}{e.pickup.sender_name && ` · ${e.pickup.sender_name}`} · diserahkan {e.pickup.user?.name}{e.pickup.note && <span className="block text-slate-600">{e.pickup.note}</span>}</Info>}
        </dl>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-slate-900">Rincian kelebihan barang</h2>
        <Table
          rows={e.items}
          columns={[
            { label: 'Barang', render: (l) => <><span className="font-medium">{l.name}</span>{bahanInfo(l) && <span className="block text-xs text-slate-500">{bahanInfo(l)}</span>}</> },
            { label: 'Satuan', render: (l) => l.unit },
            { label: 'Jumlah kelebihan', className: 'text-right font-semibold', render: (l) => formatQty(l.quantity) },
            ...(approved
              ? [
                  { label: 'Stok gudang sebelum', className: 'text-right text-slate-500', render: (l) => formatQty(l.stock_before) },
                  { label: 'Stok gudang sesudah', className: 'text-right font-semibold', render: (l) => formatQty(l.stock_after) },
                ]
              : []),
            ...(prices
              ? [
                  { label: 'Harga satuan PO', className: 'text-right', render: (l) => formatMoney(l.unit_price) },
                  { label: 'Nilai', className: 'text-right', render: (l) => formatMoney(l.subtotal) },
                ]
              : []),
            { label: 'Catatan', render: (l) => l.note || '-' },
          ]}
        />
      </Card>

      {isBa && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">Tanda tangan berita acara</h2>
          <p className="mb-4 text-sm text-slate-500">Pihak gudang (Logistic) menandatangani lebih dulu, lalu Admin menandatangani sebagai persetujuan.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <SignatureBox title="Pihak Gudang (Logistic)" sig={e.logistic_signature} />
            <SignatureBox title="Menyetujui (Admin)" sig={e.admin_signature} />
          </div>
        </Card>
      )}

      {isTitipan && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">Tanda tangan berita acara titipan</h2>
          <p className="mb-4 text-sm text-slate-500">Ditandatangani pihak gudang (Logistic) dan pengirim saat pengirim mengambil barang titipannya.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <SignatureBox title="Pihak Gudang (Logistic)" dateOnly sig={e.pickup && { image: e.pickup.signature, user: e.pickup.user, role: 'Logistic', signed_at: e.pickup.date }} />
            <SignatureBox title="Pengirim" dateOnly sig={e.pickup && { image: e.pickup.sender_signature, user: { name: e.pickup.sender_name }, role: 'Pengirim', signed_at: e.pickup.date }} />
          </div>
        </Card>
      )}

      {(can.sign || can.approve) && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">{can.sign ? 'Tanda tangan pihak gudang' : 'Tanda tangan Admin (approval)'}</h2>
          <p className="mb-4 text-sm text-slate-500">
            {can.sign
              ? 'Periksa rincian di atas. Bila perlu, cetak berita acara lewat tombol Generate PDF. Tanda tangani di kotak berikut (atau unggah gambar), lalu kirim ke Admin.'
              : 'Periksa rincian dan tanda tangan pihak gudang. Tanda tangani untuk menyetujui: stok gudang langsung bertambah dan tagihan baru untuk PO ini dibuat untuk Finance.'}
          </p>
          <SignaturePad onChange={setSignature} disabled={!!busy} error={errors.signature?.[0]} />
          {can.sign && (
            <Field label="Catatan untuk Admin (opsional)" className="mt-4">
              <textarea rows={2} value={note} onChange={(ev) => setNote(ev.target.value)} className={inputClass} maxLength={1000} />
            </Field>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            {can.decline && <Button variant="secondary" disabled={!!busy} onClick={decline}>Tidak Diterima (Dititipkan sampai Diambil Pengirim)</Button>}
            {can.reject && <Button variant="danger" disabled={!!busy} onClick={reject}>Tolak</Button>}
            {can.sign && <Button disabled={!!busy || !signature} onClick={sign}>{busy === 'sign' ? 'Mengirim...' : 'Tanda Tangani & Kirim ke Admin'}</Button>}
            {can.approve && <Button variant="success" disabled={!!busy || !signature} onClick={approve}>{busy === 'approve' ? 'Menyimpan...' : 'Tanda Tangani & Setujui'}</Button>}
          </div>
        </Card>
      )}

      {can.pickup && (
        <Card>
          <h2 className="mb-1 text-base font-semibold text-slate-900">Pengirim mengambil barang titipan</h2>
          <p className="mb-4 text-sm text-slate-500">Isi saat pengirim datang mengambil kelebihan barang. Pihak gudang dan pengirim menandatangani berita acara titipan di bawah (gambar di layar atau unggah gambar).</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tanggal diambil" error={errors.picked_up_date?.[0]}>
              <DateInput min={e.received_date} max={todayISO()} value={pickup.picked_up_date} onChange={(ev) => setPickup({ ...pickup, picked_up_date: ev.target.value })} className={inputClass} />
            </Field>
            <Field label="Nama pengirim" error={errors.sender_name?.[0]}>
              <input value={pickup.sender_name} onChange={(ev) => setPickup({ ...pickup, sender_name: ev.target.value })} className={inputClass} maxLength={100} placeholder="mis. Budi (sopir vendor)" />
            </Field>
            <Field label="Catatan (opsional)" error={errors.pickup_note?.[0]}>
              <input value={pickup.pickup_note} onChange={(ev) => setPickup({ ...pickup, pickup_note: ev.target.value })} className={inputClass} maxLength={1000} placeholder="mis. plat nomor kendaraan" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-700">Tanda tangan pihak gudang</span>
              <SignaturePad onChange={setSignature} disabled={!!busy} error={errors.signature?.[0]} />
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-700">Tanda tangan pengirim</span>
              <SignaturePad onChange={setSenderSignature} disabled={!!busy} error={errors.sender_signature?.[0]} />
            </div>
          </div>
          <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
            <Button disabled={!!busy || !pickup.picked_up_date || !pickup.sender_name.trim() || !signature || !senderSignature} onClick={markPickedUp}>
              {busy === 'pickup' ? 'Menyimpan...' : 'Tanda Tangani & Serahkan ke Pengirim'}
            </Button>
          </div>
        </Card>
      )}

      {prices && approved && <PaymentSection po={e} excess onChanged={reload} />}

      <Timeline logs={e.logs} />
    </div>
  )
}

function SignatureBox({ title, sig, dateOnly = false }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4 text-center">
      <div className="text-sm font-semibold text-slate-700">{title}</div>
      <div className="my-3 flex h-24 items-center justify-center">
        {sig?.image ? (
          <img src={sig.image} alt={`Tanda tangan ${sig.user?.name || ''}`} className="max-h-24 max-w-full object-contain" />
        ) : (
          <span className="text-sm text-slate-400">Belum ditandatangani</span>
        )}
      </div>
      <div className="border-t border-slate-300 pt-2 text-sm font-medium text-slate-900">{sig?.user?.name || '(.......................)'}</div>
      {sig && <div className="text-xs text-slate-500">{sig.role} · {dateOnly ? formatDate(sig.signed_at) : formatDateTime(sig.signed_at)}</div>}
    </div>
  )
}
