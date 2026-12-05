import { Link } from 'react-router-dom'
import { Icon } from '../components/icons'
import { Alert, Card, Loading, SectionTitle } from '../components/ui'
import { initials } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApi } from '../lib/hooks'

// Ringkasan tugas tiap role
const GUIDE = {
  user: [
    'Buat permintaan barang (UR) untuk lapangan, lalu kirim ke Logistic gudang.',
    'Saat kiriman dari gudang sampai, hitung barangnya lalu catat jumlah yang diterima di menu Penerimaan Barang.',
    'Catat pemakaian barang & bahan setiap hari di menu Pemakaian Harian.',
    'Pantau stok lapangan harian di menu Stok Lapangan.',
  ],
  operation1: [
    'Pantau status permintaan barang (UR) dari Kitchen di menu Status Permintaan (UR).',
    'Saat kiriman dari gudang sampai, hitung barangnya lalu catat jumlah yang diterima di menu Penerimaan Barang.',
    'Catat pemakaian barang & bahan setiap hari di menu Pemakaian Harian.',
    'Pantau stok lapangan di menu Stok Lapangan.',
  ],
  logistic: [
    'Lihat daftar barang & bahan gudang di menu Gudang. Penambahan dan perubahan barang dilakukan Admin.',
    'Saat barang vendor datang: cek dengan surat jalan & PO, lalu catat penerimaannya di menu PO (maksimal sebesar sisa PO; bila kurang, PO tetap terbuka).',
    'Kelebihan dari vendor: bila pengirim masih di lokasi, langsung dibawa kembali. Bila tidak, terima lewat berita acara (tanda tangan Anda lalu Admin; stok bertambah setelah disetujui), atau titipkan sampai diambil pengirim (berita acara titipan, tanda tangan Anda & pengirim).',
    'Evaluasi UR dari lapangan: kirim dari stok gudang, atau buat PR ke Purchasing.',
    'Kirim barang ke lapangan di menu Pengiriman ke Lapangan. Stok gudang langsung berkurang.',
    'Tindak lanjuti selisih kiriman (hilang / belum terkirim / tertinggal di perjalanan).',
    'Pantau stok gudang sebelum & sesudah setiap penerimaan dan pengiriman lewat rekap.',
  ],
  purchasing: [
    'Terima PR dan validasi dengan data stok gudang & lapangan.',
    'Buat PO ke vendor beserta harga, lalu kirim ke Finance untuk approval.',
    'Revisi PO jika diminta Finance. Setelah disetujui, kirim PO ke vendor.',
    'Kelola vendor. Harga barang diatur Admin.',
    'Pantau barang vendor yang kurang / lebih dari PO (info saja; diurus Logistic & Admin) di menu PO dan Kelebihan Barang.',
  ],
  finance: [
    'Validasi & verifikasi PO dari Purchasing: setujui atau minta revisi.',
    'Setelah barang diterima gudang, cek PO + surat jalan + data penerimaan.',
    'Siapkan pembayaran (catat tagihan vendor), lalu lakukan pembayaran.',
    'Pantau barang vendor yang kurang / lebih dari PO (info saja; diurus Logistic & Admin). Kelebihan barang yang disetujui Admin otomatis menjadi tagihan baru untuk PO-nya (satu PO bisa punya beberapa tagihan): periksa lalu bayar dari halaman PO atau menu Pembayaran.',
  ],
  admin: ['Buat gudang & lapangan di menu Gudang.', 'Kelola akun dan penugasan lokasi di Kelola User.', 'Kelola barang & bahan beserta harganya, dan ubah stok bila perlu (hanya Admin).', 'Tanda tangani (setujui) atau tolak berita acara kelebihan barang dari gudang.', 'Tutup PO bila mendesak (hanya Admin).', 'Pantau seluruh dokumen dan stok.'],
}

export default function Dashboard() {
  const { user } = useAuth()
  const { data, error } = useApi('/dashboard')
  const noLocation = ['logistic', 'operation1', 'user'].includes(user.role) && !user.locations?.length

  return (
    <div className="space-y-6">
      {/* Sambutan */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 via-brand-700 to-indigo-900 p-6 text-white shadow-lg shadow-brand-900/10 sm:p-8">
        <div className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-brand-400/20 blur-2xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-lg font-bold ring-1 ring-white/25 backdrop-blur">
            {initials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-brand-100">Selamat datang kembali</p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">Halo, {user.name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-brand-100">
              <span>
                Login sebagai <span className="rounded-full bg-white/15 px-2 py-0.5 font-semibold text-white ring-1 ring-white/20">{user.role_label}</span>
              </span>
              <span className="text-brand-200">({user.email})</span>
            </p>
            {user.locations?.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {user.locations.map((l) => (
                  <span key={l.id} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-white ring-1 ring-white/15">
                    <Icon name={l.type === 'warehouse' ? 'warehouse' : 'field'} className="h-3.5 w-3.5" />
                    {`${l.type === 'warehouse' ? 'Gudang' : 'Lapangan'} ${l.name}`}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {noLocation && <Alert kind="warn">Akun Anda belum ditugaskan ke {user.role === 'logistic' ? 'gudang' : 'lapangan'}. Minta Admin mengatur lokasi di Kelola User.</Alert>}
      <Alert>{error}</Alert>

      <section>
        <SectionTitle hint="Klik kartu untuk langsung membuka daftarnya.">Perlu tindakan</SectionTitle>
        {!data ? (
          <Card>
            <Loading />
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.tasks.map((t) => {
              const urgent = !t.info && t.count > 0
              return (
                <Link
                  key={t.label}
                  to={t.url}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                    urgent ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200/80 hover:border-brand-200'
                  }`}
                >
                  {urgent && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 to-orange-500" />}
                  <div className="flex items-start justify-between gap-3">
                    <div className={`text-3xl font-bold tracking-tight tabular-nums ${urgent ? 'text-amber-600' : 'text-slate-900'}`}>{t.count}</div>
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition ${
                        urgent ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-400 group-hover:bg-brand-50 group-hover:text-brand-600'
                      }`}
                    >
                      <Icon name={urgent ? 'warning' : 'arrowRight'} className="h-5 w-5" />
                    </span>
                  </div>
                  <div className="mt-3 text-sm leading-snug font-medium text-slate-600">{t.label}</div>
                  {urgent && <div className="mt-2 text-xs font-semibold text-amber-700">Perlu ditindaklanjuti →</div>}
                </Link>
              )
            })}
          </div>
        )}
      </section>

      <Card>
        <SectionTitle hint="Ringkasan alur kerja sesuai peran Anda.">Tugas Anda</SectionTitle>
        <ol className="grid gap-3 md:grid-cols-2">
          {(GUIDE[user.role] || []).map((g, i) => (
            <li key={g} className="flex gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white shadow-sm shadow-brand-600/30">
                {i + 1}
              </span>
              <span className="pt-0.5 text-sm leading-relaxed text-slate-600">{g}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
