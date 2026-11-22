/**
 * Tema grafik. Warna kategori dipakai berurutan (tidak diputar ulang) dan sudah divalidasi
 * aman untuk buta warna (palet referensi dataviz, mode terang, latar putih).
 * Slot 3–5 kontrasnya < 3:1 di latar putih, jadi tiap grafik wajib punya legenda + tampilan tabel.
 */
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4']
export const OTHER = '#a3a7ae' // "Lainnya" (netral, bukan warna seri)

// Status: hanya untuk arti baik/buruk, selalu disertai label teks.
export const STATUS = { good: '#0ca30c', warning: '#fab219', serious: '#ec835a', critical: '#d03b3b' }

// Urutan (ordinal) satu warna, terang -> gelap.
export const ORDINAL = ['#86b6ef', '#2a78d6', '#184f95']

export const GRID = '#e2e8f0'
export const AXIS_TEXT = '#64748b'
export const SURFACE = '#ffffff'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const parse = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Label sumbu untuk kunci periode (tanggal awal hari/minggu/bulan). */
export function bucketLabel(iso, unit) {
  if (!iso) return ''
  const d = parse(iso)
  if (unit === 'month') return `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** Label lengkap untuk tooltip. */
export function bucketTitle(iso, unit) {
  if (!iso) return ''
  const d = parse(iso)
  if (unit === 'month') return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
  if (unit === 'week') {
    const end = new Date(d)
    end.setDate(d.getDate() + 6)
    return `Minggu ${d.getDate()} ${MONTHS[d.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`
  }
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

const nf = (digits) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits })

/** Angka ringkas: 1.284 · 12,9 rb · 4,2 jt · 1,1 M. */
export function compact(n) {
  const v = Number(n) || 0
  const a = Math.abs(v)
  if (a >= 1e9) return `${nf(1).format(v / 1e9)} M`
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} jt`
  if (a >= 1e4) return `${nf(1).format(v / 1e3)} rb`
  return nf(a < 10 ? 2 : 1).format(v)
}

export const rpCompact = (n) => `Rp ${compact(n)}`

export const num = (n, digits = 1) => nf(digits).format(Number(n) || 0)

/** Durasi dalam hari: "0,5 hari" / "3 hari"; di bawah 1 hari ditampilkan jam. */
export function days(n) {
  if (n === null || n === undefined) return '-'
  if (n < 1) return `${num(n * 24, 0)} jam`
  return `${num(n, 1)} hari`
}

export function hours(n) {
  if (n === null || n === undefined) return '-'
  if (n >= 48) return `${num(n / 24, 1)} hari`
  return `${num(n, 1)} jam`
}

export const RANGES = [
  ['30d', '30 hari', 'per hari'],
  ['90d', '90 hari', 'per minggu'],
  ['12m', '12 bulan', 'per bulan'],
]
