import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Icon, Spinner } from './icons'

/**
 * <ProtectedRoute />                       -> wajib login
 * <ProtectedRoute roles={['admin']} />     -> wajib login + role tertentu
 * <ProtectedRoute roles={[...]} redirectTo="/x" /> -> role lain diarahkan ke /x (bukan 403)
 *
 * Ini hanya UX. Keamanan sebenarnya tetap ditegakkan di BE.
 */
export default function ProtectedRoute({ roles, redirectTo }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-sm text-slate-500">
        <Spinner className="h-7 w-7 text-brand-600" />
        Memuat...
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (roles && !roles.includes(user.role)) {
    if (redirectTo) return <Navigate to={redirectTo} replace />
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500">
          <Icon name="lock" className="h-7 w-7" />
        </span>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">403</h1>
        <p className="mt-2 text-sm text-slate-600">Anda tidak memiliki akses ke halaman ini.</p>
      </div>
    )
  }

  return <Outlet />
}
