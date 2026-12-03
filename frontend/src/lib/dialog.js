/**
 * Dialog standar aplikasi (pengganti window.confirm / window.prompt / window.alert).
 * Semua fungsi mengembalikan Promise, jadi cukup di-`await`:
 *
 *   import { confirmDialog, promptDialog, alertDialog } from '../lib/dialog'
 *
 *   if (!(await confirmDialog({ title: 'Hapus user?', message: '...', tone: 'danger', confirmText: 'Ya, hapus' }))) return
 *   const note = await promptDialog({ title: 'Minta revisi', label: 'Catatan revisi' })   // string, atau null jika batal
 *   await alertDialog({ title: 'Gagal', message: '...' })
 *
 * Opsi umum:
 *   title        judul singkat berbentuk pertanyaan/aksi
 *   message      penjelasan (string atau elemen React)
 *   details      ringkasan data [[label, nilai], ...] yang tampil dalam kotak
 *   tone         'primary' | 'danger' | 'warning' | 'success' (warna ikon & tombol utama)
 *   icon         nama ikon dari components/icons (default mengikuti tone)
 *   confirmText  teks tombol utama, cancelText teks tombol batal
 *   onConfirm    fungsi async opsional: dialog tetap terbuka dengan spinner sampai selesai;
 *                bila gagal, pesan error tampil di dialog dan pengguna bisa mencoba lagi
 * Khusus prompt: label, placeholder, defaultValue, required (default true), maxLength, hint
 *
 * Tampilan dipasang sekali lewat <DialogHost /> di main.jsx.
 */
let listener = null
let seq = 0

function open(kind, opts) {
  const options = typeof opts === 'string' ? { message: opts } : opts || {}
  if (!listener) {
    // Cadangan bila host belum terpasang (seharusnya tidak terjadi)
    const text = [options.title, typeof options.message === 'string' ? options.message : ''].filter(Boolean).join('\n\n')
    if (kind === 'prompt') return Promise.resolve(window.prompt(text, options.defaultValue || ''))
    if (kind === 'alert') return Promise.resolve(window.alert(text))
    return Promise.resolve(window.confirm(text))
  }
  return new Promise((resolve) => listener({ id: ++seq, kind, ...options, resolve }))
}

/** @returns {Promise<boolean>} */
export const confirmDialog = (opts) => open('confirm', opts)

/** @returns {Promise<string|null>} teks yang diisi (sudah di-trim), atau null jika dibatalkan */
export const promptDialog = (opts) => open('prompt', opts)

/** @returns {Promise<void>} */
export const alertDialog = (opts) => open('alert', opts)

export function subscribeDialog(fn) {
  listener = fn
  return () => {
    if (listener === fn) listener = null
  }
}
