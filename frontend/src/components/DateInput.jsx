/*
 * Pemilih tanggal bergaya aplikasi, pengganti <input type="date">.
 * API-nya dibuat sama dengan input bawaan supaya bisa langsung ditukar:
 *   value  : 'YYYY-MM-DD' atau ''
 *   onChange(e) : e.target.value berisi 'YYYY-MM-DD' atau '' (dihapus)
 *   min / max / disabled / className
 * Panel kalender memakai Popover API (top layer), jadi tidak terpotong modal/kartu,
 * otomatis tertutup saat klik di luar atau tekan Esc, dan fokus kembali ke tombol.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { todayISO } from '../lib/format'
import { Icon } from './icons'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] // minggu dimulai Senin
const WEEKDAYS_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] // indeks Date#getDay()

const POP_W = 296 // lebar panel (px), dipakai untuk posisi
const POP_H = 372 // perkiraan tinggi panel (px), dipakai untuk memutuskan buka ke atas/bawah
const GAP = 6

const pad = (n) => String(n).padStart(2, '0')
const toISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const isISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const fromISO = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (iso, n) => {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
/** Geser bulan; tanggal disesuaikan bila bulan tujuan lebih pendek (31 Jan + 1 → 28/29 Feb). */
const addMonths = (iso, n) => {
  const d = fromISO(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return toISO(d)
}
const clamp = (iso, min, max) => (min && iso < min ? min : max && iso > max ? max : iso)

/** "Kam, 3 Des 2026" */
const formatLabel = (iso) => {
  const d = fromISO(iso)
  return `${WEEKDAYS_FULL[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`
}
const formatFull = (iso) => {
  const d = fromISO(iso)
  return `${WEEKDAYS_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** 42 tanggal (6 minggu) untuk bulan yang memuat `iso`, dimulai hari Senin. */
const monthGrid = (iso) => {
  const first = fromISO(iso.slice(0, 8) + '01')
  const offset = (first.getDay() + 6) % 7 // Senin = 0
  first.setDate(1 - offset)
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(first)
    d.setDate(first.getDate() + i)
    return toISO(d)
  })
}

export default function DateInput({
  value = '',
  onChange,
  min,
  max,
  disabled = false,
  required = false,
  className = '',
  placeholder = 'Pilih tanggal',
  name,
  id,
  'aria-label': ariaLabel,
}) {
  const popId = useId()
  const triggerRef = useRef(null)
  const popRef = useRef(null)
  const gridRef = useRef(null)
  const focusAfterRender = useRef(false)

  const selected = isISO(value) ? value : ''
  const today = todayISO()
  const initialCursor = () => clamp(selected || today, min, max)

  const [open, setOpen] = useState(false)
  const [view, setView] = useState('days') // 'days' | 'months'
  const [cursor, setCursor] = useState(initialCursor) // tanggal yang sedang disorot/fokus

  const outOfRange = useCallback((iso) => (min && iso < min) || (max && iso > max), [min, max])

  // Letakkan panel tepat di bawah tombol (atau di atas bila ruang bawah tidak cukup)
  const place = useCallback(() => {
    const pop = popRef.current
    const btn = triggerRef.current
    if (!pop || !btn) return
    const r = btn.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    const left = Math.max(8, Math.min(r.left, vw - POP_W - 8))
    const below = vh - r.bottom
    pop.style.left = `${left}px`
    if (below < POP_H + GAP && r.top > below) {
      pop.style.top = 'auto'
      pop.style.bottom = `${vh - r.top + GAP}px`
    } else {
      pop.style.bottom = 'auto'
      pop.style.top = `${r.bottom + GAP}px`
    }
  }, [])

  // Sinkronkan state dengan buka/tutup popover (termasuk tutup karena klik di luar / Esc)
  useEffect(() => {
    const pop = popRef.current
    if (!pop) return
    const onBefore = (e) => {
      if (e.newState === 'open') {
        place()
        flushSync(() => {
          setCursor(initialCursor())
          setView('days')
          setOpen(true)
        })
      }
    }
    const onToggle = (e) => {
      if (e.newState === 'open') {
        gridRef.current?.querySelector('[data-cursor="true"]')?.focus({ preventScroll: true })
      } else {
        setOpen(false)
      }
    }
    pop.addEventListener('beforetoggle', onBefore)
    pop.addEventListener('toggle', onToggle)
    return () => {
      pop.removeEventListener('beforetoggle', onBefore)
      pop.removeEventListener('toggle', onToggle)
    }
  })

  // Ikuti posisi tombol saat halaman/modal di-scroll atau ukuran jendela berubah
  useEffect(() => {
    if (!open) return
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  // Pindahkan fokus ke tanggal yang disorot setelah navigasi keyboard
  useEffect(() => {
    if (!focusAfterRender.current) return
    focusAfterRender.current = false
    gridRef.current?.querySelector('[data-cursor="true"]')?.focus({ preventScroll: true })
  }, [cursor])

  const close = () => popRef.current?.hidePopover()

  const pick = (iso) => {
    if (iso && outOfRange(iso)) return
    onChange?.({ target: { value: iso, name }, currentTarget: { value: iso, name } })
    close()
  }

  const onGridKeyDown = (e) => {
    const moves = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(cursor, e.shiftKey ? 12 : 1),
      Home: () => addDays(cursor, -((fromISO(cursor).getDay() + 6) % 7)),
      End: () => addDays(cursor, 6 - ((fromISO(cursor).getDay() + 6) % 7)),
    }
    if (!moves[e.key]) return
    e.preventDefault()
    focusAfterRender.current = true
    setCursor(moves[e.key]())
  }

  const cursorDate = fromISO(cursor)
  const viewYear = cursorDate.getFullYear()
  const viewMonth = cursorDate.getMonth()
  const monthStart = `${viewYear}-${pad(viewMonth + 1)}-01`
  const monthEnd = toISO(new Date(viewYear, viewMonth + 1, 0))
  const canPrev = view === 'days' ? !min || monthStart > min : !min || `${viewYear}-01-01` > min
  const canNext = view === 'days' ? !max || monthEnd < max : !max || `${viewYear}-12-31` < max
  const step = (dir) => setCursor(clamp(addMonths(cursor, view === 'days' ? dir : dir * 12), min, max))

  const navBtn =
    'flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-30'

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        name={name}
        disabled={disabled}
        popoverTarget={popId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel || (selected ? formatFull(selected) : placeholder)}
        title={selected ? formatFull(selected) : undefined}
        className={`${className} inline-flex min-w-40 items-center gap-2 text-left transition focus:outline-none focus-visible:border-brand-500 focus-visible:ring-3 focus-visible:ring-brand-500/20 aria-expanded:border-brand-500 aria-expanded:ring-3 aria-expanded:ring-brand-500/20 disabled:cursor-not-allowed`}
      >
        <Icon name="calendar" className={`h-4 w-4 shrink-0 ${open ? 'text-brand-500' : 'text-slate-400'}`} strokeWidth={1.9} />
        <span className={`min-w-0 flex-1 truncate ${selected ? '' : 'text-slate-400'}`}>{selected ? formatLabel(selected) : placeholder}</span>
        <Icon name="chevronDown" className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180 text-brand-500' : ''}`} strokeWidth={2.25} />
      </button>

      {createPortal(
        <div
          ref={popRef}
          id={popId}
          popover="auto"
          role="dialog"
          aria-label="Pilih tanggal"
          style={{ width: POP_W }}
          className="fixed inset-auto m-0 animate-pop-in overflow-visible rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-[0_16px_40px_-12px_rgb(15_23_42/0.25),0_4px_10px_-6px_rgb(15_23_42/0.1)]"
        >
          {/* Kepala: bulan & tahun + navigasi */}
          <div className="mb-2 flex items-center justify-between gap-1">
            <button type="button" className={navBtn} onClick={() => step(-1)} disabled={!canPrev} aria-label={view === 'days' ? 'Bulan sebelumnya' : 'Tahun sebelumnya'}>
              <Icon name="chevronLeft" className="h-4 w-4" strokeWidth={2.25} />
            </button>
            <button
              type="button"
              onClick={() => setView(view === 'days' ? 'months' : 'days')}
              className="group inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-500"
              aria-label={view === 'days' ? 'Pilih bulan dan tahun' : 'Kembali ke tanggal'}
            >
              {view === 'days' ? `${MONTHS[viewMonth]} ${viewYear}` : viewYear}
              <Icon name="chevronDown" className={`h-3.5 w-3.5 text-slate-400 transition-transform group-hover:text-slate-600 ${view === 'months' ? 'rotate-180' : ''}`} strokeWidth={2.5} />
            </button>
            <button type="button" className={navBtn} onClick={() => step(1)} disabled={!canNext} aria-label={view === 'days' ? 'Bulan berikutnya' : 'Tahun berikutnya'}>
              <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2.25} />
            </button>
          </div>

          {view === 'days' ? (
            <div ref={gridRef} role="grid" aria-label={`${MONTHS[viewMonth]} ${viewYear}`} onKeyDown={onGridKeyDown}>
              <div role="row" className="mb-1 grid grid-cols-7">
                {WEEKDAYS.map((w, i) => (
                  <div key={w} role="columnheader" className={`py-1 text-center text-[11px] font-semibold tracking-wide uppercase ${i === 6 ? 'text-rose-400' : 'text-slate-400'}`}>
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5">
                {monthGrid(cursor).map((iso, i) => {
                  const inMonth = iso.slice(0, 7) === cursor.slice(0, 7)
                  const isSel = iso === selected
                  const isToday = iso === today
                  const isCursor = iso === cursor
                  const off = outOfRange(iso)
                  const sunday = i % 7 === 6
                  let tone
                  if (isSel) tone = 'bg-brand-600 font-semibold text-white shadow-sm shadow-brand-600/30 hover:bg-brand-700'
                  else if (off) tone = 'cursor-not-allowed text-slate-300'
                  else if (!inMonth) tone = 'text-slate-300 hover:bg-slate-50 hover:text-slate-500'
                  else if (isToday) tone = 'bg-brand-50 font-semibold text-brand-700 hover:bg-brand-100'
                  else tone = `${sunday ? 'text-rose-500' : 'text-slate-700'} hover:bg-slate-100 hover:text-slate-900`
                  return (
                    <div key={iso} role="gridcell" aria-selected={isSel} className="flex justify-center">
                      <button
                        type="button"
                        tabIndex={isCursor ? 0 : -1}
                        data-cursor={isCursor}
                        aria-disabled={off || undefined}
                        aria-current={isToday ? 'date' : undefined}
                        aria-label={formatFull(iso)}
                        onClick={() => pick(iso)}
                        onFocus={() => !isCursor && setCursor(iso)}
                        className={`relative flex h-9 w-9 items-center justify-center rounded-full text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500 ${tone}`}
                      >
                        {Number(iso.slice(8))}
                        {isToday && !isSel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-brand-500" aria-hidden="true" />}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {MONTHS_SHORT.map((m, i) => {
                const start = `${viewYear}-${pad(i + 1)}-01`
                const end = toISO(new Date(viewYear, i + 1, 0))
                const off = (min && end < min) || (max && start > max)
                const isSel = selected && selected.slice(0, 7) === start.slice(0, 7)
                const isCur = i === viewMonth
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={off}
                    onClick={() => {
                      setCursor(clamp(addMonths(cursor, i - viewMonth), min, max))
                      setView('days')
                    }}
                    className={`rounded-lg py-2.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:text-slate-300 ${
                      isSel
                        ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/30 hover:bg-brand-700'
                        : isCur
                          ? 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                          : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          )}

          {/* Kaki: pintasan */}
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => pick(today)}
              disabled={outOfRange(today)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand-600 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
              Hari ini
            </button>
            {selected && !required && (
              <button
                type="button"
                onClick={() => pick('')}
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                Hapus
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
