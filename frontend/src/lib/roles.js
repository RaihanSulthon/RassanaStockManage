export const ROLES = {
  ADMIN: 'admin',
  PURCHASING: 'purchasing',
  FINANCE: 'finance',
  LOGISTIC: 'logistic',
  OPERATION1: 'operation1',
  USER: 'user',
}

export const ROLE_LABELS = {
  admin: 'Admin',
  purchasing: 'Purchasing',
  finance: 'Finance',
  logistic: 'Logistic',
  operation1: 'Operation',
  user: 'Kitchen',
}

// Hanya Admin yang mengelola akun (mirror aturan di BE)
export const MANAGEABLE_ROLES = {
  admin: ['admin', 'purchasing', 'finance', 'logistic', 'operation1', 'user'],
  purchasing: [],
  logistic: [],
  finance: [],
  operation1: [],
  user: [],
}

// Role yang melihat semua lokasi dan harga
export const isPrivileged = (role) => ['admin', 'purchasing', 'finance'].includes(role)

// Role lapangan: tidak pernah melihat stok gudang
export const isFieldRole = (role) => ['operation1', 'user'].includes(role)

// Kelola master barang & bahan (tambah/ubah/hapus, harga, stok awal): hanya Admin (dicek ulang di BE).
// Role lain hanya melihat; Purchasing/Finance tetap MELIHAT harga (lihat isPrivileged).
export const canManageItems = (role) => role === 'admin'

// Kontrol stok sepenuhnya di Admin: Ubah Stok (gudang & lapangan) dan isi stok awal barang baru.
// Role lain, stok berubah otomatis lewat penerimaan vendor, pengiriman, terima kiriman, dan pemakaian harian.
export const canAdjustStock = (role) => role === 'admin'
