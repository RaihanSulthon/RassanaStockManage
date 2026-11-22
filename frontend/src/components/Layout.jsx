import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import NotificationBell from './NotificationBell'
import Toaster from './Toaster'
import { Button, Modal } from './ui'

// Menu per role, mengikuti tugas di activity diagram
const MENU = {
  user: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/fields', 'Stok Lapangan'],
    ['/transfers', 'Penerimaan Barang'],
    ['/usage', 'Pemakaian Harian'],
    ['/ur', 'Status Permintaan (UR)'],
  ],
  operation1: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/fields', 'Stok Lapangan'],
    ['/transfers', 'Penerimaan Barang'],
    ['/usage', 'Pemakaian Harian'],
    ['/ur', 'User Request (UR)'],
  ],
  logistic: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/warehouses', 'Gudang'],
    ['/receipts', 'Penerimaan Vendor'],
    ['/transfers', 'Pengiriman ke Lapangan'],
    ['/ur', 'UR Masuk'],
    ['/pr', 'Purchasing Requisition (PR)'],
    ['/po', 'PO (Barang Datang)'],
  ],
  purchasing: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/warehouses', 'Gudang'],
    ['/pr', 'PR Masuk'],
    ['/po', 'Purchase Order (PO)'],
    ['/receipts', 'Penerimaan Vendor'],
    ['/transfers', 'Pengiriman Lapangan'],
    ['/payments', 'Pembayaran'],
  ],
  finance: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/warehouses', 'Gudang'],
    ['/po', 'Approval PO'],
    ['/receipts', 'Penerimaan Vendor'],
    ['/transfers', 'Pengiriman Lapangan'],
    ['/payments', 'Pembayaran'],
  ],
  admin: [
    ['/', 'Dashboard'],
    ['/grafik', 'Grafik & Analitik'],
    ['/warehouses', 'Gudang'],
    ['/usage', 'Pemakaian Harian'],
    ['/ur', 'UR'],
    ['/pr', 'PR'],
    ['/po', 'PO'],
    ['/receipts', 'Penerimaan Vendor'],
    ['/transfers', 'Pengiriman Lapangan'],
    ['/payments', 'Pembayaran'],
    ['-', 'Pengaturan'],
    ['/users', 'Kelola User'],
  ],
}

const linkClass = ({ isActive }) =>
  `block whitespace-nowrap rounded px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
  }`

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const menu = MENU[user.role] || MENU.user

  const [confirming, setConfirming] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const closeConfirm = () => !loggingOut && setConfirming(false)

  // Esc menutup modal konfirmasi
  useEffect(() => {
    if (!confirming) return
    const onKey = (e) => e.key === 'Escape' && closeConfirm()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
      setConfirming(false)
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-20 border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="text-lg font-bold text-slate-800">
            Stock Management
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <NotificationBell />
            <span className="hidden text-slate-700 sm:inline">
              {user.name}{' '}
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">{user.role_label}</span>
            </span>
            <button
              onClick={() => setConfirming(true)}
              className="rounded border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {confirming && (
        <Modal title="Keluar dari aplikasi?" onClose={closeConfirm}>
          <p className="text-sm text-slate-600">
            Anda akan keluar dari akun <span className="font-semibold text-slate-800">{user.name}</span> ({user.role_label}).
            Data yang belum disimpan di halaman ini akan hilang.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeConfirm} disabled={loggingOut} autoFocus>
              Batal
            </Button>
            <Button variant="danger" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? 'Keluar...' : 'Ya, Logout'}
            </Button>
          </div>
        </Modal>
      )}

      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 md:flex-row md:gap-6 md:py-6">
        <nav className="flex gap-1 overflow-x-auto md:w-56 md:shrink-0 md:flex-col md:overflow-visible">
          {menu.map(([to, label]) =>
            to === '-' ? (
              <div key={label} className="hidden px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400 md:block">
                {label}
              </div>
            ) : (
              <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
                {label}
              </NavLink>
            ),
          )}
          {user.locations?.length > 0 && (
            <div className="hidden px-3 pt-4 text-xs text-slate-500 md:block">
              <div className="font-semibold uppercase tracking-wide text-slate-400">Lokasi Anda</div>
              {user.locations.map((l) => (
                <div key={l.id} className="mt-1">
                  {l.type === 'warehouse' ? 'Gudang' : 'Lapangan'} {l.name}
                </div>
              ))}
            </div>
          )}
        </nav>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  )
}
