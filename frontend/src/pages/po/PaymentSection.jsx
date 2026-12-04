import { useEffect, useState } from 'react'
import { Icon } from '../../components/icons'
import { Alert, Button, Card, ExportButtons, Field, Modal, StatusBadge, Table, inputClass } from '../../components/ui'
import api from '../../lib/api'
import { errorMessage, formatDate, formatMoney, todayISO } from '../../lib/format'
import { toast } from '../../lib/toast'
import DateInput from '../../components/DateInput'
import { confirmDialog } from '../../lib/dialog'

const METHODS = { transfer: 'Transfer Bank', tunai: 'Tunai', lainnya: 'Lainnya' }

/**
 * Finance: cek data PO + surat jalan + penerimaan gudang, siapkan pembayaran (catat tagihan),
 * lalu lakukan pembayaran.
 * Satu PO bisa punya beberapa tagihan: tagihan awal PO + tagihan baru (dibuat otomatis saat Admin menyetujui
 * berita acara kelebihan barang). Di halaman PO semua tagihan tampil; ringkasan tagihan awal dihitung terpisah.
 * excess: dipakai di halaman berita acara kelebihan barang; po = dokumen berita acara.
 */
export default function PaymentSection({ po, onChanged, excess = false }) {
  const [modal, setModal] = useState(null) // { mode: 'prepare' | 'edit' | 'pay', payment? }
  const [message, setMessage] = useState(null)
  const s = po.summary || {}
  const diff = Math.round(((s.invoice_total || 0) - (s.received_value || 0)) * 100) / 100
  const regular = (po.payments || []).filter((p) => p.kind !== 'excess')
  const extra = (po.payments || []).filter((p) => p.kind === 'excess')
  const cards = excess
    ? [
        ['Nilai kelebihan barang', s.total],
        ['Total tagihan', s.invoice_total],
        ['Sudah dibayar', s.paid_total],
        ['Belum dibayar', Math.max(0, (s.total || 0) - (s.paid_total || 0))],
      ]
    : [
        ['Total PO', s.total],
        ['Nilai barang diterima', s.received_value],
        ['Tagihan awal PO', s.invoice_total],
        ['Sudah dibayar (tagihan awal)', s.paid_total],
        ...(extra.length
          ? [
              ['Tagihan kelebihan barang', s.excess_invoice_total],
              ['Sudah dibayar (kelebihan barang)', s.excess_paid_total],
            ]
          : []),
      ]

  const remove = async (p) => {
    const ok = await confirmDialog({
      title: 'Hapus data pembayaran?',
      message: 'Data tagihan yang sudah disiapkan akan dihapus.',
      details: [['No. pembayaran', p.number], ['No. tagihan', p.invoice_number], ['Nominal', formatMoney(p.invoice_amount)]],
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Ya, hapus',
    })
    if (!ok) return
    try {
      await api.delete(`/payments/${p.id}`)
      onChanged()
    } catch (err) {
      setMessage({ kind: 'error', text: errorMessage(err) })
    }
  }

  if (!po.can.pay && !po.payments?.length) return null

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Icon name="wallet" className="h-5 w-5 text-brand-600" />
          {excess ? 'Tagihan Kelebihan Barang' : 'Tagihan & Pembayaran ke Vendor'}
        </h2>
        {po.can.pay && (
          <Button size="sm" onClick={() => setModal({ mode: 'prepare' })}>
            <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
            {excess ? 'Tambah Tagihan' : 'Siapkan Pembayaran'}
          </Button>
        )}
      </div>
      <Alert kind={message?.kind}>{message?.text}</Alert>
      {excess ? (
        <p className="mb-4 text-sm text-slate-500">
          Tagihan dibuat otomatis saat Admin menyetujui berita acara, sebagai tagihan baru untuk {po.purchase_order?.number}, terpisah dari tagihan awal PO.
          No. tagihan awalnya diisi nomor berita acara; Finance bisa menggantinya dengan no. invoice vendor lewat Edit.
        </p>
      ) : (
        extra.length > 0 && (
          <p className="mb-4 text-sm text-slate-500">
            PO ini punya {extra.length} tagihan baru dari kelebihan barang yang disetujui Admin untuk disimpan di gudang, di luar tagihan awal PO.
          </p>
        )
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([l, v]) => (
          <div key={l} className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
            <div className="text-xs font-medium text-slate-500">{l}</div>
            <div className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums">{formatMoney(v || 0)}</div>
          </div>
        ))}
      </div>
      {(excess ? po.payments?.length > 0 : regular.length > 0) && Math.abs(diff) > 0.005 && (
        <Alert kind="warn">Total tagihan {diff > 0 ? 'lebih besar' : 'lebih kecil'} {formatMoney(Math.abs(diff))} dibanding {excess ? 'nilai kelebihan barang' : 'nilai barang yang diterima gudang (tagihan kelebihan barang tidak dihitung)'}. Cek kembali surat jalan & penerimaan.</Alert>
      )}

      <Table
        empty="Belum ada tagihan yang dicatat."
        rows={po.payments}
        columns={[
          { label: 'Nomor', render: (p) => <span className="font-medium whitespace-nowrap">{p.number}</span> },
          {
            label: 'Jenis',
            render: (p) => (
              <div className="min-w-48">
                <span className={`font-medium ${p.kind === 'excess' ? 'text-orange-700' : 'text-slate-700'}`}>{p.kind_label}</span>
                {p.description && <span className="block text-xs text-slate-500">{p.description}</span>}
              </div>
            ),
          },
          { label: 'No. tagihan', render: (p) => p.invoice_number },
          { label: 'Tgl tagihan', render: (p) => formatDate(p.invoice_date) },
          { label: 'Nominal', className: 'text-right', render: (p) => formatMoney(p.invoice_amount) },
          { label: 'Status', render: (p) => <StatusBadge status={p.status} label={p.status_label} /> },
          {
            label: 'Dibayar',
            render: (p) =>
              p.paid_date ? (
                <div>
                  <div className="whitespace-nowrap">{formatDate(p.paid_date)} · {p.method_label}{p.reference_number ? ` · ${p.reference_number}` : ''}</div>
                  <BankAccounts payment={p} />
                </div>
              ) : (
                '-'
              ),
          },
          {
            label: '',
            className: 'text-right whitespace-nowrap',
            render: (p) => (
              <div className="flex flex-wrap justify-end gap-2">
                {p.can.pay && <Button size="sm" variant="success" onClick={() => setModal({ mode: 'pay', payment: p })}>Lakukan Pembayaran</Button>}
                {p.can.update && <Button size="sm" variant="secondary" onClick={() => setModal({ mode: 'edit', payment: p })}>Edit</Button>}
                {p.can.delete && <Button size="sm" variant="danger" onClick={() => remove(p)}>Hapus</Button>}
                {p.can.export && <ExportButtons url={`/payments/${p.id}/export`} filename={p.number} onError={(t) => setMessage({ kind: 'error', text: t })} />}
              </div>
            ),
          },
        ]}
      />

      {modal && (
        <PaymentModal
          po={po}
          createUrl={excess ? `/excess-deliveries/${po.id}/payments` : `/purchase-orders/${po.id}/payments`}
          modal={modal}
          onClose={() => setModal(null)}
          onDone={(text) => {
            setModal(null)
            setMessage(null)
            toast(text)
            onChanged()
          }}
        />
      )}
    </Card>
  )
}

/** Rekening sumber → tujuan dari pembayaran transfer bank (kosong bila bukan transfer / data lama). */
export function BankAccounts({ payment: p, className = '' }) {
  if (!p.source_account_number && !p.destination_account_number) return null
  return (
    <dl className={`mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs text-slate-500 ${className}`}>
      {p.source_account_number && (
        <>
          <dt>Dari</dt>
          <dd className="text-slate-700">
            {p.source_bank} <span className="font-medium tabular-nums">{p.source_account_number}</span>
          </dd>
        </>
      )}
      {p.destination_account_number && (
        <>
          <dt>Ke</dt>
          <dd className="text-slate-700">
            {p.destination_bank} <span className="font-medium tabular-nums">{p.destination_account_number}</span>
            {p.destination_account_name && <span className="block">a.n. {p.destination_account_name}</span>}
          </dd>
        </>
      )}
    </dl>
  )
}

const BANK_KEYS = ['source_bank', 'source_account_number', 'destination_bank', 'destination_account_number', 'destination_account_name']

function PaymentModal({ po, createUrl, modal, onClose, onDone }) {
  const p = modal.payment
  const paying = modal.mode === 'pay'
  const [form, setForm] = useState(
    paying
      ? {
          method: 'transfer',
          paid_date: todayISO(),
          reference_number: '',
          ...Object.fromEntries(BANK_KEYS.map((k) => [k, ''])),
          note: p.note || '',
        }
      : {
          invoice_number: p?.invoice_number || '',
          invoice_date: p?.invoice_date || todayISO(),
          invoice_amount: p?.invoice_amount ?? Math.max(0, (po.summary?.received_value || 0) - (po.summary?.invoice_total || 0)),
          note: p?.note || '',
        },
  )
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Isi otomatis rekening dari transfer sebelumnya (sumber: perusahaan, tujuan: vendor PO ini). Isian user tidak ditimpa.
  useEffect(() => {
    if (!paying) return
    let cancelled = false
    api
      .get(`/payments/${p.id}/bank-defaults`)
      .then((res) => {
        if (cancelled) return
        const d = res.data?.data || {}
        setForm((f) => ({ ...f, ...Object.fromEntries(BANK_KEYS.filter((k) => d[k] && !f[k]).map((k) => [k, d[k]])) }))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [paying, p?.id])

  const set = (k) => (ev) => setForm((f) => ({ ...f, [k]: ev.target.value }))
  const isTransfer = paying && form.method === 'transfer'

  const submit = async () => {
    if (paying) {
      const ok = await confirmDialog({
        title: 'Konfirmasi pembayaran',
        message: 'Pastikan data di bawah sudah benar. Setelah dibayar, data pembayaran tidak bisa diubah lagi.',
        details: [
          ['No. tagihan', p.invoice_number],
          ['Nominal', formatMoney(p.invoice_amount)],
          ['Metode', METHODS[form.method] || form.method],
          ['Tanggal bayar', formatDate(form.paid_date)],
          isTransfer && form.destination_account_number && [
            'Tujuan',
            `${form.destination_bank} ${form.destination_account_number}${form.destination_account_name ? ` a.n. ${form.destination_account_name}` : ''}`,
          ],
        ],
        tone: 'success',
        icon: 'wallet',
        confirmText: 'Ya, bayar sekarang',
      })
      if (!ok) return
    }
    setBusy(true)
    setErrors({})
    setError('')
    try {
      if (paying) await api.post(`/payments/${p.id}/pay`, form)
      else if (p) await api.put(`/payments/${p.id}`, form)
      else await api.post(createUrl, form)
      onDone(paying ? 'Pembayaran tercatat.' : 'Pembayaran disiapkan.')
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const e = (k) => errors[k]?.[0]

  return (
    <Modal title={paying ? `Lakukan Pembayaran · ${p.invoice_number}` : p ? 'Edit Tagihan' : 'Siapkan Pembayaran'} onClose={onClose}>
      <Alert>{error}</Alert>
      <div className="space-y-4">
        {paying ? (
          <>
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3 text-sm ring-1 ring-inset ring-emerald-100">
              <span className="font-medium text-emerald-700">Nominal</span>
              <b className="text-lg font-bold text-emerald-900 tabular-nums">{formatMoney(p.invoice_amount)}</b>
            </div>
            <Field label="Metode" error={e('method')}>
              <select value={form.method} onChange={(ev) => setForm({ ...form, method: ev.target.value })} className={inputClass}>
                {Object.entries(METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Tanggal bayar" error={e('paid_date')}>
              <DateInput max={todayISO()} value={form.paid_date} onChange={(ev) => setForm({ ...form, paid_date: ev.target.value })} className={inputClass} />
            </Field>
            {isTransfer && (
              <>
                <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <legend className="px-1 text-sm font-semibold text-slate-800">Rekening sumber (perusahaan)</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Nama bank" error={e('source_bank')}>
                      <input value={form.source_bank} onChange={set('source_bank')} className={inputClass} maxLength={100} placeholder="mis. BCA" />
                    </Field>
                    <Field label="No. rekening" error={e('source_account_number')}>
                      <input value={form.source_account_number} onChange={set('source_account_number')} className={inputClass} maxLength={50} inputMode="numeric" />
                    </Field>
                  </div>
                </fieldset>
                <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <legend className="px-1 text-sm font-semibold text-slate-800">Rekening tujuan (vendor)</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Nama bank" error={e('destination_bank')}>
                      <input value={form.destination_bank} onChange={set('destination_bank')} className={inputClass} maxLength={100} placeholder="mis. Mandiri" />
                    </Field>
                    <Field label="No. rekening" error={e('destination_account_number')}>
                      <input value={form.destination_account_number} onChange={set('destination_account_number')} className={inputClass} maxLength={50} inputMode="numeric" />
                    </Field>
                  </div>
                  <Field label="Nama penerima" error={e('destination_account_name')}>
                    <input value={form.destination_account_name} onChange={set('destination_account_name')} className={inputClass} maxLength={150} placeholder={po.vendor?.name ? `mis. ${po.vendor.name}` : undefined} />
                  </Field>
                </fieldset>
              </>
            )}
            <Field label="No. referensi (opsional)" error={e('reference_number')}>
              <input value={form.reference_number} onChange={(ev) => setForm({ ...form, reference_number: ev.target.value })} className={inputClass} maxLength={100} />
            </Field>
          </>
        ) : (
          <>
            <Field label="No. tagihan vendor" error={e('invoice_number')}>
              <input value={form.invoice_number} onChange={(ev) => setForm({ ...form, invoice_number: ev.target.value })} className={inputClass} maxLength={100} />
            </Field>
            <Field label="Tanggal tagihan" error={e('invoice_date')}>
              <DateInput max={todayISO()} value={form.invoice_date} onChange={(ev) => setForm({ ...form, invoice_date: ev.target.value })} className={inputClass} />
            </Field>
            <Field label="Nominal tagihan (Rp)" error={e('invoice_amount')}>
              <input type="number" min="0" step="any" value={form.invoice_amount} onChange={(ev) => setForm({ ...form, invoice_amount: ev.target.value })} className={inputClass} />
            </Field>
          </>
        )}
        <Field label="Catatan (opsional)">
          <textarea rows={2} value={form.note} onChange={(ev) => setForm({ ...form, note: ev.target.value })} className={inputClass} maxLength={1000} />
        </Field>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button variant={paying ? 'success' : 'primary'} onClick={submit} disabled={busy}>{busy ? 'Menyimpan...' : paying ? 'Bayar' : 'Simpan'}</Button>
      </div>
    </Modal>
  )
}
