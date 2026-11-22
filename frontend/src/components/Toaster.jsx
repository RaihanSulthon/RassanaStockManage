import { useEffect, useState } from 'react'
import { subscribeToast } from '../lib/toast'
import { Icon } from './icons'

const STYLE = {
  ok: { icon: 'checkCircle', color: 'text-emerald-500', bar: 'bg-emerald-500' },
  warn: { icon: 'warning', color: 'text-amber-500', bar: 'bg-amber-500' },
  error: { icon: 'error', color: 'text-red-500', bar: 'bg-red-500' },
}

/** Tempat munculnya toast (pojok kanan bawah). Dipasang sekali di Layout. */
export default function Toaster() {
  const [items, setItems] = useState([])

  useEffect(
    () =>
      subscribeToast((item) => {
        setItems((list) => [...list.slice(-2), item]) // maksimal 3 sekaligus
        setTimeout(() => setItems((list) => list.filter((i) => i.id !== item.id)), item.duration)
      }),
    [],
  )

  const close = (id) => setItems((list) => list.filter((i) => i.id !== id))

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {items.map((t) => {
        const s = STYLE[t.kind] || STYLE.ok
        return (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto relative flex animate-toast-in items-start gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white py-3 pr-3 pl-4 text-sm text-slate-700 shadow-xl shadow-slate-900/10"
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${s.bar}`} />
            <Icon name={s.icon} className={`mt-px h-5 w-5 shrink-0 ${s.color}`} strokeWidth={2} />
            <span className="flex-1 leading-relaxed">{t.text}</span>
            <button onClick={() => close(t.id)} className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Tutup">
              <Icon name="x" className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
