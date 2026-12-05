import api from './api'

export const formatQty = (n) =>
  n === null || n === undefined || n === '' ? '-' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n))

export const formatMoney = (n) =>
  n === null || n === undefined || n === ''
    ? '-'
    : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(Number(n))

export const formatDate = (d) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'

export const formatDateTime = (d) =>
  d
    ? new Date(d).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-'

// Bulan "YYYY-MM" -> "Desember 2026"
export const formatMonth = (ym) =>
  ym ? new Date(`${ym}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : '-'

// Bulan lokal sekarang (YYYY-MM)
export const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Tanggal lokal hari ini (YYYY-MM-DD), bukan UTC
export const todayISO = () => {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const errorMessage = (err, fallback = 'Terjadi kesalahan.') => {
  const errors = err?.response?.data?.errors
  if (errors) return Object.values(errors)[0]?.[0] || fallback
  return err?.response?.data?.message || fallback
}

// Unduh PDF/Excel dengan token Bearer lalu simpan sebagai file
export async function downloadFile(url, filename) {
  let res
  try {
    res = await api.get(url, { responseType: 'blob' })
  } catch (err) {
    // Error dari server datang sebagai blob JSON
    if (err.response?.data instanceof Blob) {
      try {
        const json = JSON.parse(await err.response.data.text())
        err.response.data = json
      } catch {
        // abaikan
      }
    }
    throw err
  }
  const href = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}

export const STATUS_STYLES = {
  draft: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  submitted: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  processed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  pending_approval: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  revision: 'bg-red-50 text-red-700 ring-red-600/20',
  rejected: 'bg-red-50 text-red-700 ring-red-600/20',
  pending_budget: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  approved: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  sent: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  partially_received: 'bg-orange-50 text-orange-700 ring-orange-600/25',
  received: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  discrepancy: 'bg-red-50 text-red-700 ring-red-600/20',
  closed: 'bg-slate-100 text-slate-600 ring-slate-500/25',
  prepared: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  cancelled: 'bg-red-50 text-red-700 ring-red-600/20',
  // kelebihan barang vendor
  pending_signature: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  returned: 'bg-slate-100 text-slate-600 ring-slate-500/25',
  held: 'bg-orange-50 text-orange-700 ring-orange-600/25',
  picked_up: 'bg-slate-100 text-slate-600 ring-slate-500/25',
  // progres UR
  processing: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  ordered: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  arrived_partial: 'bg-orange-50 text-orange-700 ring-orange-600/25',
  arrived: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  shipping: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  done: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
}

/** Filter progres UR (urutan sesuai alur). */
export const UR_PROGRESS = [
  ['pending_budget', 'Menunggu persetujuan Admin (di luar budget)'],
  ['rejected', 'Ditolak Admin'],
  ['submitted', 'Menunggu Logistic'],
  ['processing', 'Diproses (PR dibuat)'],
  ['ordered', 'Dipesan ke vendor'],
  ['arrived_partial', 'Sebagian barang sampai di gudang'],
  ['arrived', 'Barang sudah sampai di gudang'],
  ['shipping', 'Dalam pengiriman ke lapangan'],
  ['discrepancy', 'Ada selisih kiriman'],
  ['done', 'Selesai'],
]

export const UNITS = [
  'kg', 'gram', 'liter', 'ml', 'pcs', 'buah', 'butir', 'pack', 'bungkus', 'sachet', 'ikat', 'lembar',
  'karung', 'dus', 'box', 'botol', 'kaleng', 'jerigen', 'tabung', 'tray', 'rak', 'porsi', 'set',
]

export const PERIODS = { harian: 'Harian', mingguan: 'Mingguan', bulanan: 'Bulanan' }

/** Inisial nama untuk avatar (maks. 2 huruf). */
export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?'

/** Tanggal lengkap dengan nama hari, mis. "Sabtu, 22 November 2026". */
export const formatDateLong = (d) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '-'

/** Tanggal lokal N hari lalu (YYYY-MM-DD). */
export const daysAgoISO = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
