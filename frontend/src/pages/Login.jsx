import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Icon, Spinner } from '../components/icons'
import { useAuth } from '../context/AuthContext'

const YEAR = new Date().getFullYear()

const FEATURES = [
  ['warehouse', 'Stok gudang & lapangan tercatat real-time'],
  ['document', 'Alur UR → PR → PO → penerimaan dalam satu tempat'],
  ['chart', 'Grafik & rekap siap unduh PDF / Excel'],
]

export default function Login() {
  const { user, login, getLastUserId } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  // Kembali ke halaman sebelumnya hanya untuk akun yang sama (mis. sesi habis lalu login ulang)
  // atau saat belum ada akun yang login di tab ini (mis. membuka link dari notifikasi).
  // Akun berbeda selalu mulai dari Dashboard.
  const from = location.state?.from?.pathname
  const previousId = getLastUserId()
  const redirectFor = (u) => (from && (previousId === null || previousId === u.id) ? from : '/')

  if (user) return <Navigate to={redirectFor(user)} replace />

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const u = await login(email, password)
      navigate(redirectFor(u), { replace: true })
    } catch (err) {
      const status = err.response?.status
      if (status === 429) setError('Terlalu banyak percobaan. Coba lagi beberapa saat.')
      else if (status === 422) setError(err.response.data.errors?.email?.[0] || 'Data tidak valid.')
      else setError('Tidak dapat terhubung ke server.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      {/* Panel merek (desktop) */}
      <div className="relative hidden w-[46%] overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-brand-400/30 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '24px 24px' }}
        />

        <div className="relative flex items-center gap-3 text-white">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <Icon name="box" className="h-6 w-6" strokeWidth={2} />
          </span>
          <span className="text-lg font-bold tracking-tight">Stock Management</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-bold tracking-tight text-white">Kelola stok dengan rapi, dari gudang sampai lapangan.</h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-brand-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/20">
                  <Icon name={icon} className="h-5 w-5" />
                </span>
                <span className="text-sm font-medium">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-brand-200">© {YEAR} Stock Management</p>
      </div>

      {/* Form */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:bg-white">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/30">
              <Icon name="box" className="h-6 w-6" strokeWidth={2} />
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900">Stock Management</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-900/5 lg:border-0 lg:p-0 lg:shadow-none">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Login</h1>
              <p className="mt-1 text-sm text-slate-500">Masuk ke akun Stock Management Anda.</p>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
                <Icon name="error" className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-500" strokeWidth={2} />
                {error}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="email">
                Email
              </label>
              <div className="relative">
                <Icon name="mail" className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@perusahaan.com"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-11 text-sm text-slate-800 shadow-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Icon name="lock" className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-11 pl-11 text-sm text-slate-800 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-600/25 transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-60"
            >
              {submitting && <Spinner className="h-4 w-4" />}
              {submitting ? 'Masuk...' : 'Masuk'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
