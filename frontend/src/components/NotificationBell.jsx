import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import { formatDateTime } from '../lib/format'
import { Icon } from './icons'

export default function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState({ unread_count: 0, data: [] })
  const navigate = useNavigate()
  const ref = useRef(null)

  const load = useCallback(() => {
    api
      .get('/notifications')
      .then((res) => setData(res.data))
      .catch(() => {})
  }, [])

  // Muat saat dibuka halaman, lalu cek berkala tiap 60 detik
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const openItem = async (n) => {
    setOpen(false)
    if (!n.read_at) await api.post(`/notifications/${n.id}/read`).catch(() => {})
    load()
    if (n.url) navigate(n.url)
  }

  const readAll = async () => {
    await api.post('/notifications/read-all').catch(() => {})
    load()
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => {
          setOpen((o) => !o)
          if (!open) load()
        }}
        className={`relative rounded-lg p-2 transition ${open ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
        aria-label="Notifikasi"
        title="Notifikasi"
      >
        <Icon name="bell" className="h-5 w-5" />
        {data.unread_count > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4.5 rounded-full bg-red-500 px-1 text-center text-[10px] leading-4.5 font-bold text-white ring-2 ring-white">
            {data.unread_count > 99 ? '99+' : data.unread_count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-96 max-w-[calc(100vw-2rem)] origin-top-right animate-pop-in overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              Notifikasi
              {data.unread_count > 0 && (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">{data.unread_count} baru</span>
              )}
            </span>
            {data.unread_count > 0 && (
              <button onClick={readAll} className="text-xs link">
                Tandai semua dibaca
              </button>
            )}
          </div>
          <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto">
            {data.data.length === 0 ? (
              <li className="flex flex-col items-center px-4 py-10 text-center">
                <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Icon name="bell" className="h-5 w-5" />
                </span>
                <span className="text-sm text-slate-500">Belum ada notifikasi.</span>
              </li>
            ) : (
              data.data.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => openItem(n)}
                    className={`flex w-full gap-3 px-4 py-3 text-left text-sm transition hover:bg-slate-50 ${n.read_at ? '' : 'bg-brand-50/50'}`}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-brand-500'}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block ${n.read_at ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>{n.title}</span>
                      <span className="mt-0.5 block text-slate-600">{n.message}</span>
                      <span className="mt-1 block text-xs text-slate-400">{formatDateTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
