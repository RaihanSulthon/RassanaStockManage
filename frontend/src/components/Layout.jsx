import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import NotificationBell from './NotificationBell'
import Toaster from './Toaster'
import { Icon } from './icons'
import { initials } from '../lib/format'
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

// Ikon per menu (hanya tampilan)
const MENU_ICON = {
  '/': 'home',
  '/grafik': 'chart',
  '/fields': 'field',
  '/transfers': 'truck',
  '/usage': 'clipboard',
  '/ur': 'inbox',
  '/warehouses': 'warehouse',
  '/receipts': 'receipt',
  '/pr': 'document',
  '/po': 'cart',
  '/payments': 'wallet',
  '/users': 'users',
}

const linkClass = ({ isActive }) =>
  `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-md shadow-brand-600/30">
        <Icon name="box" className="h-5 w-5" strokeWidth={2} />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-bold tracking-tight text-slate-900">Stock Management</span>
        <span className="block text-[11px] font-medium text-slate-400">Sistem Inventori</span>
      </span>
    </Link>
  )
}

function SideNav({ menu, user }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-5">
        <Brand />
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
        <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Menu</div>
        {menu.map(([to, label]) =>
          to === '-' ? (
            <div key={label} className="px-3 pt-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {label}
            </div>
          ) : (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
              {({ isActive }) => (
                <>
                  <Icon
                    name={MENU_ICON[to] || 'document'}
                    className={`h-5 w-5 shrink-0 transition ${isActive ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600'}`}
                  />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ),
        )}
      </nav>
      {user.locations?.length > 0 && (
        <div className="shrink-0 border-t border-slate-100 p-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Icon name="pin" className="h-3.5 w-3.5" strokeWidth={2} />
              Lokasi Anda
            </div>
            <ul className="space-y-1 text-xs text-slate-600">
              {user.locations.map((l) => (
                <li key={l.id} className="flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${l.type === 'warehouse' ? 'bg-brand-500' : 'bg-emerald-500'}`} />
                  <span className="truncate">
                    {l.type === 'warehouse' ? 'Gudang' : 'Lapangan'} {l.name}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const menu = MENU[user.role] || MENU.user

  const [confirming, setConfirming] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  // Menu samping (mobile) disimpan bersama alamat saat dibuka, jadi otomatis tertutup saat pindah halaman.
  const [drawerAt, setDrawerAt] = useState(null)
  const drawer = drawerAt === location.pathname
  const setDrawer = (open) => setDrawerAt(open ? location.pathname : null)

  const closeConfirm = () => !loggingOut && setConfirming(false)

  // Esc menutup modal konfirmasi
  useEffect(() => {
    if (!confirming) return
    const onKey = (e) => e.key === 'Escape' && closeConfirm()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Esc menutup menu samping (mobile)
  useEffect(() => {
    if (!drawer) return
    const onKey = (e) => e.key === 'Escape' && setDrawerAt(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])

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

  // Judul bagian aktif untuk bilah atas
  const current = menu
    .filter(([to]) => to !== '-' && (to === '/' ? location.pathname === '/' : location.pathname === to || location.pathname.startsWith(`${to}/`)))
    .sort((a, b) => b[0].length - a[0].length)[0]

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <SideNav menu={menu} user={user} />
      </aside>

      {/* Sidebar mobile (drawer) */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50 backdrop-blur-[2px]" onClick={() => setDrawer(false)} />
          <aside className="relative h-full w-72 max-w-[85vw] animate-slide-in bg-white shadow-2xl">
            <button
              onClick={() => setDrawer(false)}
              className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Tutup menu"
            >
              <Icon name="x" className="h-5 w-5" strokeWidth={2} />
            </button>
            <SideNav menu={menu} user={user} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        {/* Bilah atas */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <button
                onClick={() => setDrawer(true)}
                className="-ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
                aria-label="Buka menu"
              >
                <Icon name="menu" className="h-5 w-5" strokeWidth={2} />
              </button>
              <div className="lg:hidden">
                <Link to="/" className="text-[15px] font-bold tracking-tight text-slate-900">
                  Stock Management
                </Link>
              </div>
              {current && (
                <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
                  <Icon name={MENU_ICON[current[0]] || 'document'} className="h-4.5 w-4.5 shrink-0 text-slate-400" />
                  <span className="truncate font-medium text-slate-600">{current[1]}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <NotificationBell />
              <div className="hidden h-8 w-px bg-slate-200 sm:block" />
              <div className="hidden items-center gap-2.5 sm:flex">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-brand-200 text-xs font-bold text-brand-700 ring-2 ring-white">
                  {initials(user.name)}
                </span>
                <span className="hidden leading-tight md:block">
                  <span className="block max-w-40 truncate text-sm font-semibold text-slate-800">{user.name}</span>
                  <span className="block text-xs font-medium text-slate-500">{user.role_label}</span>
                </span>
              </div>
              <button
                onClick={() => setConfirming(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                title="Logout"
              >
                <Icon name="logout" className="h-5 w-5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>

      {confirming && (
        <Modal title="Keluar dari aplikasi?" onClose={closeConfirm}>
          <div className="flex gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
              <Icon name="logout" className="h-5 w-5" />
            </span>
            <p className="text-sm leading-relaxed text-slate-600">
              Anda akan keluar dari akun <span className="font-semibold text-slate-800">{user.name}</span> ({user.role_label}).
              Data yang belum disimpan di halaman ini akan hilang.
            </p>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" onClick={closeConfirm} disabled={loggingOut} autoFocus>
              Batal
            </Button>
            <Button variant="dangerSolid" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? 'Keluar...' : 'Ya, Logout'}
            </Button>
          </div>
        </Modal>
      )}

      <Toaster />
    </div>
  )
}
