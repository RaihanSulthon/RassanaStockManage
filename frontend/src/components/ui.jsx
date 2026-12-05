/* Komponen UI kecil yang dipakai bersama di semua halaman. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { STATUS_STYLES, downloadFile, errorMessage, formatDateTime, initials } from '../lib/format'
import { validityMessage } from '../lib/validation'
import { Icon, Spinner } from './icons'

export function Card({ children, className = '' }) {
  return <div className={`rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[0.03] ${className}`}>{children}</div>
}

/** Judul bagian di dalam kartu. */
export function SectionTitle({ children, hint, className = '', action }) {
  return (
    <div className={`mb-4 flex flex-wrap items-start justify-between gap-2 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-slate-900">{children}</h2>
        {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, back, children }) {
  return (
    <div className="mb-6">
      {back && (
        <Link
          to={back}
          className="group mb-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 transition hover:text-brand-700"
        >
          <Icon name="chevronLeft" className="h-4 w-4 transition group-hover:-translate-x-0.5" strokeWidth={2} />
          Kembali
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <div className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-500">{subtitle}</div>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </div>
  )
}

const BTN_BASE =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-sm font-semibold transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none'

const BTN = {
  primary: 'bg-brand-600 text-white shadow-sm shadow-brand-600/20 hover:bg-brand-700 active:bg-brand-800',
  secondary: 'bg-white text-slate-700 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100',
  danger: 'bg-white text-red-600 shadow-sm ring-1 ring-inset ring-red-200 hover:bg-red-50 hover:ring-red-300 active:bg-red-100',
  success: 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 active:bg-emerald-800',
  dangerSolid: 'bg-red-600 text-white shadow-sm shadow-red-600/20 hover:bg-red-700 active:bg-red-800',
  warning: 'bg-amber-500 text-white shadow-sm shadow-amber-500/20 hover:bg-amber-600 active:bg-amber-700',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
}

const BTN_SIZE = { sm: 'px-3 py-1.5', md: 'px-4 py-2' }

export function Button({ variant = 'primary', className = '', size = 'md', ...props }) {
  return <button type="button" className={`${BTN_BASE} ${BTN_SIZE[size] || BTN_SIZE.md} ${BTN[variant]} ${className}`} {...props} />
}

export function LinkButton({ variant = 'primary', className = '', size = 'md', ...props }) {
  return <Link className={`${BTN_BASE} ${BTN_SIZE[size] || BTN_SIZE.md} ${BTN[variant]} ${className}`} {...props} />
}

export function StatusBadge({ status, label }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 ring-slate-500/20'
      }`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" aria-hidden="true" />
      {label || status}
    </span>
  )
}

/** Label kecil netral (mis. "Nonaktif"). */
export function Badge({ children, tone = 'slate', className = '' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600 ring-slate-500/15',
    brand: 'bg-brand-50 text-brand-700 ring-brand-600/15',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
    red: 'bg-red-50 text-red-700 ring-red-600/15',
  }
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-xs font-semibold ring-1 ring-inset ${tones[tone] || tones.slate} ${className}`}>
      {children}
    </span>
  )
}

const ALERT = {
  error: { box: 'border-red-200 bg-red-50 text-red-800', icon: 'error', iconColor: 'text-red-500' },
  ok: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: 'checkCircle', iconColor: 'text-emerald-500' },
  warn: { box: 'border-amber-200 bg-amber-50 text-amber-900', icon: 'warning', iconColor: 'text-amber-500' },
  info: { box: 'border-sky-200 bg-sky-50 text-sky-900', icon: 'info', iconColor: 'text-sky-500' },
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null
  const s = ALERT[kind] || ALERT.error
  return (
    <div className={`mb-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${s.box}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon name={s.icon} className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${s.iconColor}`} strokeWidth={2} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/**
 * Label + isian + pesan error.
 * error: pesan dari server (422). Selain itu, validasi bawaan form (required, minLength, type="email",
 * min/max, dll.) otomatis ditampilkan di sini dalam bahasa Indonesia, menggantikan gelembung browser,
 * dan ikut diperbarui saat pengguna mengetik (lihat lib/validation.js & ValidationHost).
 */
export function Field({ label, error, children, className = '' }) {
  const [clientError, setClientError] = useState('')
  const recheck = (e) => {
    if (clientError && e.target.validity) setClientError(validityMessage(e.target))
  }
  const shown = clientError || error
  return (
    <div
      className={className}
      data-field=""
      onInvalidCapture={(e) => {
        e.preventDefault()
        setClientError(validityMessage(e.target))
      }}
      onInputCapture={recheck}
      onChangeCapture={recheck}
    >
      {label && <label className={`mb-1.5 block text-sm font-medium transition-colors ${shown ? 'text-red-700' : 'text-slate-700'}`}>{label}</label>}
      {children}
      {shown && (
        <p className="mt-1.5 flex animate-fade-in items-start gap-1.5 text-xs font-medium text-red-600" role={clientError ? 'alert' : undefined}>
          <Icon name="error" className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          {shown}
        </p>
      )}
    </div>
  )
}

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-xs disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-700 disabled:shadow-none'

/** Kolom isian kecil (di dalam tabel). */
export const inputSmClass = 'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 shadow-xs'

/** Pilihan kecil untuk baris filter. */
export const selectSmClass = 'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-xs'

/** Kolom pencarian dengan ikon kaca pembesar. Semua props diteruskan ke <input>. */
export function SearchInput({ className = '', ...props }) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={2} />
      <input type="search" className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-800 shadow-xs" {...props} />
    </div>
  )
}

/**
 * Pilihan bergaya tombol bersebelahan.
 * options = [[value, label, title?]]
 */
export function Segmented({ options, value, onChange, size = 'md', className = '', full = false }) {
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'
  return (
    <div className={`${full ? 'flex' : 'inline-flex'} max-w-full overflow-x-auto rounded-lg bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200/70 ${className}`}>
      {options.map(([v, l, title]) => (
        <button
          key={v}
          type="button"
          title={title}
          onClick={() => onChange(v)}
          className={`${full ? 'flex-1' : ''} whitespace-nowrap rounded-md font-medium transition ${pad} ${
            value === v ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

/** Tab bergaris bawah. tabs = [[value, label]] */
export function Tabs({ tabs, value, onChange, className = '' }) {
  return (
    <div className={`flex gap-1 overflow-x-auto border-b border-slate-200 ${className}`}>
      {tabs.map(([v, l]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
            value === v ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

export function Loading({ text = 'Memuat...', className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-2.5 py-10 text-sm text-slate-500 ${className}`}>
      <Spinner className="h-5 w-5 text-brand-600" />
      {text}
    </div>
  )
}

export function EmptyState({ icon = 'inbox', children, hint, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center px-4 py-10 text-center ${className}`}>
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <div className="text-sm text-slate-600">{children}</div>
      {hint && <div className="mt-1 max-w-md text-xs text-slate-400">{hint}</div>}
    </div>
  )
}

export function Info({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium wrap-break-word text-slate-800">{children || '-'}</dd>
    </div>
  )
}

const MODAL_WIDTH = { md: 'max-w-md', lg: 'max-w-3xl', xl: 'max-w-4xl', '2xl': 'max-w-5xl' }

/**
 * Modal standar.
 * size: 'md' (default) | 'lg' | 'xl' | '2xl'  (wide = 'xl', dipertahankan untuk pemakaian lama)
 * subtitle / icon: keterangan kecil & ikon di kepala modal (opsional)
 * footer: tombol aksi yang selalu terlihat di bawah; isi modal di-scroll di dalamnya.
 *         Tombol submit di footer bisa menunjuk form lewat atribut form="id-form".
 */
export function Modal({ title, subtitle, icon, onClose, children, footer, wide = false, size }) {
  const width = MODAL_WIDTH[size || (wide ? 'xl' : 'md')] || MODAL_WIDTH.md
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-start justify-center overflow-y-auto bg-slate-900/50 px-4 py-6 backdrop-blur-[2px] sm:py-12">
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${width} animate-pop-in rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/5 ${
          footer ? 'flex max-h-[calc(100dvh-3rem)] flex-col sm:max-h-[calc(100dvh-6rem)]' : ''
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {icon && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <Icon name={icon} className="h-5 w-5" strokeWidth={1.9} />
              </span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900">{title}</h2>
              {subtitle && <p className="mt-0.5 truncate text-sm text-slate-500">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup"
          >
            <Icon name="x" className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>
        <div className={`px-6 py-5 ${footer ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/80 px-6 py-3.5">{footer}</div>
        )}
      </div>
    </div>
  )
}

export function Pager({ meta, page, setPage }) {
  if (!meta) return null
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm text-slate-500">
      <span>
        Halaman <b className="font-semibold text-slate-700">{meta.current_page}</b> dari <b className="font-semibold text-slate-700">{meta.last_page}</b> ·{' '}
        {meta.total ?? 0} data
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="chevronLeft" className="h-4 w-4" strokeWidth={2} />
          Sebelumnya
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= meta.last_page} onClick={() => setPage(page + 1)}>
          Berikutnya
          <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2} />
        </Button>
      </div>
    </div>
  )
}

/* Kelas tabel bersama (dipakai juga oleh tabel buatan sendiri di beberapa halaman). */
export const thClass = 'whitespace-nowrap bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500 first:rounded-l-lg last:rounded-r-lg'
export const tdClass = 'whitespace-nowrap px-3 py-3 md:whitespace-normal'

/** Tabel sederhana: columns = [{ label, render(row), className }] */
export function Table({ columns, rows, loading, empty = 'Tidak ada data.', rowKey = (r) => r.id }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i} className={`${thClass} ${c.className || ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-slate-700">
          {loading ? (
            <tr>
              <td colSpan={columns.length}>
                <Loading />
              </td>
            </tr>
          ) : !rows?.length ? (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState>{empty}</EmptyState>
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={rowKey(r)} className="border-b border-slate-100 align-top transition-colors last:border-0 hover:bg-slate-50/70">
                {columns.map((c, i) => (
                  <td key={i} className={`${tdClass} ${c.className || ''}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Tombol Generate PDF & Excel. url tanpa format, mis. "/purchase-orders/1/export" */
export function ExportButtons({ url, filename, disabled, onError, label = '' }) {
  const [busy, setBusy] = useState('')
  const run = async (format) => {
    setBusy(format)
    try {
      const sep = url.includes('?') ? url.indexOf('?') : -1
      const full = sep === -1 ? `${url}/${format}` : `${url.slice(0, sep)}/${format}${url.slice(sep)}`
      await downloadFile(full, `${filename}.${format === 'pdf' ? 'pdf' : 'xlsx'}`)
    } catch (err) {
      onError?.(errorMessage(err, 'Gagal membuat file.'))
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      <Button variant="secondary" size="sm" disabled={disabled || !!busy} onClick={() => run('pdf')}>
        {busy === 'pdf' ? <Spinner className="h-4 w-4" /> : <Icon name="pdf" className="h-4 w-4 text-red-500" />}
        {busy === 'pdf' ? 'Membuat PDF...' : `Generate PDF${label}`}
      </Button>
      <Button variant="secondary" size="sm" disabled={disabled || !!busy} onClick={() => run('excel')}>
        {busy === 'excel' ? <Spinner className="h-4 w-4" /> : <Icon name="sheet" className="h-4 w-4 text-emerald-600" />}
        {busy === 'excel' ? 'Membuat Excel...' : `Generate Excel${label}`}
      </Button>
    </>
  )
}

const LOG_TEXT = {
  created: 'membuat dokumen',
  edited: 'mengubah isi',
  submitted: 'mengirim dokumen',
  resubmitted: 'mengirim ulang setelah revisi',
  returned_to_logistic: 'mengembalikan PR ke Logistic untuk direvisi',
  submitted_unbudget: 'mengirim UR di luar budget ke Admin',
  budget_approved: 'menyetujui UR di luar budget (diteruskan ke Logistic)',
  budget_rejected: 'menolak UR di luar budget',
  po_rejected: 'mencatat PO dari PR ini ditolak Finance',
  processed: 'memproses ke dokumen berikutnya',
  approved: 'menyetujui PO',
  rejected: 'menolak PO (PO dibatalkan)',
  sent_to_vendor: 'mengirim PO ke vendor',
  received: 'mencatat penerimaan barang',
  closed: 'menutup PO',
  sent: 'mengirim barang',
  transfer_sent: 'mengirim barang ke lapangan',
  shortage_resolved: 'menindaklanjuti selisih kiriman',
  received_late: 'mencatat penerimaan barang susulan',
  cancelled: 'membatalkan',
  prepared: 'menyiapkan pembayaran',
  payment_prepared: 'menyiapkan pembayaran',
  paid: 'melakukan pembayaran',
  payment_deleted: 'menghapus data pembayaran',
  po_deleted: 'menghapus PO',
  ba_signed: 'menandatangani berita acara & mengirim ke Admin',
  ba_declined: 'membatalkan berita acara (kelebihan tidak diterima, dititipkan)',
  ba_approved: 'menandatangani & menyetujui berita acara (stok gudang bertambah)',
  ba_rejected: 'menolak berita acara',
  picked_up: 'menyerahkan barang titipan ke pengirim (berita acara titipan ditandatangani)',
  excess_approved: 'menyetujui berita acara kelebihan barang',
  excess_signed: 'mengajukan berita acara kelebihan barang ke Admin',
  excess_declined: 'tidak menerima kelebihan barang',
  excess_rejected: 'menolak berita acara kelebihan barang',
  excess_picked_up: 'mencatat barang titipan sudah diambil pengirim',
}

function logDetail(l) {
  const d = l.detail || {}
  const lines = []
  if (d.changes) lines.push(...d.changes)
  if (d.diffs?.length) lines.push(...d.diffs.map((x) => `Selisih: ${x}`))
  if (d.sender) lines.push(`Pengirim: ${d.sender}`)
  if (d.note) lines.push(`Catatan: ${d.note}`)
  if (d.receipt) lines.push(`${d.receipt} · Surat jalan ${d.delivery_note}`)
  if (d.invoice) lines.push(`Tagihan ${d.invoice}${d.method ? ` · ${d.method}` : ''}`)
  if (d.from_account) lines.push(`Dari rekening ${d.from_account}`)
  if (d.to_account) lines.push(`Ke rekening ${d.to_account}`)
  if (d.pr) lines.push(`→ ${d.pr}`)
  if (d.po) lines.push(`→ ${d.po}`)
  if (d.transfer) lines.push(`→ ${d.transfer}`)
  if (d.from) lines.push(`dari ${d.from}`)
  return lines
}

export function Timeline({ logs }) {
  if (!logs?.length) return null
  const list = [...logs].reverse()
  return (
    <Card>
      <SectionTitle>Riwayat</SectionTitle>
      <ul className="text-sm">
        {list.map((l, idx) => (
          <li key={l.id} className="relative flex gap-3 pb-5 last:pb-0">
            {idx < list.length - 1 && <span className="absolute top-8 bottom-0 left-4 w-px bg-slate-200" aria-hidden="true" />}
            <span
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-4 ring-white ${
                idx === 0 ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {initials(l.user?.name)}
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <div className="text-slate-700">
                <span className="font-semibold text-slate-900">{l.user?.name || 'Pengguna dihapus'}</span>
                {l.user_role && <span className="text-slate-400"> ({l.user_role})</span>} {LOG_TEXT[l.action] || l.action}
              </div>
              {logDetail(l).length > 0 && (
                <ul className="mt-1.5 space-y-0.5 rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
                  {logDetail(l).map((c, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-slate-300">•</span>
                      <span className="min-w-0">{c}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                <Icon name="clock" className="h-3.5 w-3.5" />
                {formatDateTime(l.created_at)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Langkah alur dokumen. steps = [{ key, label }], current = index */
export function Stepper({ steps, current, done = false }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-3 text-xs">
      {steps.map((s, i) => {
        const complete = done || i < current
        const active = i === current && !done
        return (
          <li key={s} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                complete
                  ? 'bg-emerald-500 text-white'
                  : active
                    ? 'bg-brand-600 text-white ring-4 ring-brand-100'
                    : 'bg-white text-slate-400 ring-1 ring-inset ring-slate-300'
              }`}
            >
              {complete ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={active ? 'font-semibold text-slate-900' : complete ? 'font-medium text-slate-600' : 'text-slate-400'}>{s}</span>
            {i < steps.length - 1 && <span className={`h-px w-5 sm:w-8 ${complete ? 'bg-emerald-300' : 'bg-slate-200'}`} aria-hidden="true" />}
          </li>
        )
      })}
    </ol>
  )
}
