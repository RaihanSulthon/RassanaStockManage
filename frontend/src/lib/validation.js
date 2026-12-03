/**
 * Pesan validasi form (bahasa Indonesia) dari atribut HTML: required, minLength, maxLength,
 * type="email", min/max, step, pattern. Dipakai oleh <Field> dan <ValidationHost> sebagai
 * pengganti gelembung peringatan bawaan browser.
 *
 * Pesan khusus untuk satu kolom bisa diberikan lewat atribut:
 *   data-error-required="Nama vendor wajib diisi."   (saat kosong)
 *   title="Hanya huruf dan angka"                     (saat pattern tidak cocok)
 */
const num = (v) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 6 }).format(Number(v))

const formatBound = (el, v) => {
  if (el.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return new Date(`${v}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  }
  return el.type === 'number' || el.type === 'range' ? num(v) : v
}

export function validityMessage(el) {
  const v = el?.validity
  if (!v || v.valid) return ''

  if (v.valueMissing) {
    if (el.dataset?.errorRequired) return el.dataset.errorRequired
    if (el.type === 'checkbox') return 'Centang kotak ini untuk melanjutkan.'
    if (el.type === 'radio' || el.tagName === 'SELECT') return 'Silakan pilih salah satu.'
    if (el.type === 'file') return 'Pilih file terlebih dahulu.'
    return 'Kolom ini wajib diisi.'
  }
  if (v.typeMismatch) {
    if (el.type === 'email') return 'Format email belum benar. Contoh: nama@perusahaan.com'
    if (el.type === 'url') return 'Format alamat web belum benar. Contoh: https://contoh.com'
    return 'Format isian belum benar.'
  }
  if (v.badInput) return el.type === 'number' ? 'Masukkan angka yang valid.' : 'Isian belum valid.'
  if (v.tooShort) return `Minimal ${el.minLength} karakter. Saat ini baru ${el.value.length} karakter.`
  if (v.tooLong) return `Maksimal ${el.maxLength} karakter. Saat ini ${el.value.length} karakter.`
  if (v.rangeUnderflow) return el.type === 'date' ? `Tanggal paling awal ${formatBound(el, el.min)}.` : `Nilai minimal ${formatBound(el, el.min)}.`
  if (v.rangeOverflow) return el.type === 'date' ? `Tanggal paling akhir ${formatBound(el, el.max)}.` : `Nilai maksimal ${formatBound(el, el.max)}.`
  if (v.stepMismatch) return Number(el.step) === 1 ? 'Masukkan bilangan bulat (tanpa koma).' : `Nilai harus kelipatan ${num(el.step)}.`
  if (v.patternMismatch) return el.title || 'Format isian belum sesuai.'
  if (v.customError) return el.validationMessage
  return 'Isian belum valid.'
}
