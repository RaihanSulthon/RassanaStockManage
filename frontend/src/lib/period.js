/** Periode filter tanggal (Harian / Mingguan / Bulanan / Rentang) yang dipakai daftar dokumen & cetak rekap. */
export const PERIODS = [
  ['all', 'Semua'],
  ['harian', 'Harian'],
  ['mingguan', 'Mingguan'],
  ['bulanan', 'Bulanan'],
  ['custom', 'Rentang'],
]

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Rentang tanggal sebuah periode (minggu: Senin–Minggu, sama seperti laporan stok). */
export function periodRange(period, ref, custom) {
  const d = new Date(`${ref}T00:00:00`)
  if (period === 'harian') return [ref, ref]
  if (period === 'mingguan') {
    const start = new Date(d)
    start.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    return [iso(start), iso(end)]
  }
  if (period === 'bulanan') return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(new Date(d.getFullYear(), d.getMonth() + 1, 0))]
  if (period === 'custom') return [custom.from, custom.to]
  return ['', '']
}
