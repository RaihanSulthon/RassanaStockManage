/*
 * Kolom isian bebas dengan daftar saran bergaya aplikasi (pengganti <input list> + <datalist>).
 * Pengguna tetap boleh mengetik nilai baru; saran disaring saat mengetik.
 *
 *   <Combobox value={form.brand} onChange={set('brand')} options={['Bango', 'Tanpa merek']} className={inputClass} required />
 *
 * onChange dipanggil dengan bentuk event yang sama seperti <input> (e.target.value), baik saat
 * mengetik maupun saat memilih saran. Props lain (required, maxLength, placeholder, disabled, ...)
 * diteruskan ke <input>, jadi validasi form tetap bekerja.
 * Daftar saran tampil di top layer (Popover API) sehingga tidak terpotong modal yang di-scroll.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'

const norm = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase()
const MAX_H = 256 // tinggi maksimal daftar (px)

/** Tebalkan bagian teks yang cocok dengan ketikan. */
function Highlight({ text, query }) {
  const i = query ? text.toLowerCase().indexOf(query) : -1
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-semibold text-slate-900">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  )
}

export default function Combobox({ value = '', onChange, options = [], caption, className = '', disabled, ...inputProps }) {
  const listId = useId()
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const query = norm(value)
  const uniq = useMemo(() => [...new Map(options.filter(Boolean).map((o) => [norm(o), o])).values()], [options])
  // Isian kosong atau sudah persis sama dengan salah satu saran: tampilkan semua saran
  const filtering = !!query && !uniq.some((o) => norm(o) === query)
  const items = useMemo(() => {
    if (!filtering) return uniq
    const hits = uniq.filter((o) => norm(o).includes(query))
    // Yang diawali ketikan tampil lebih dulu
    return [...hits.filter((o) => norm(o).startsWith(query)), ...hits.filter((o) => !norm(o).startsWith(query))]
  }, [uniq, filtering, query])
  const show = open && !disabled && items.length > 0

  const notify = useRef(false)
  const emit = (v) => {
    notify.current = true
    onChange?.({ target: { value: v, type: 'text' }, currentTarget: { value: v } })
  }
  // Setelah saran dipilih (nilai sudah ter-render), kirim event "input" supaya pesan validasi
  // di <Field> / ValidationHost ikut diperbarui seperti saat mengetik.
  useEffect(() => {
    if (!notify.current) return
    notify.current = false
    inputRef.current?.dispatchEvent(new Event('input', { bubbles: true }))
  }, [value])

  const place = useCallback(() => {
    const list = listRef.current
    const input = inputRef.current
    if (!list || !input) return
    const r = input.getBoundingClientRect()
    const below = window.innerHeight - r.bottom
    list.style.left = `${r.left}px`
    list.style.width = `${r.width}px`
    if (below < Math.min(MAX_H, list.scrollHeight) + 12 && r.top > below) {
      list.style.top = 'auto'
      list.style.bottom = `${window.innerHeight - r.top + 6}px`
    } else {
      list.style.bottom = 'auto'
      list.style.top = `${r.bottom + 6}px`
    }
  }, [])

  // Buka/tutup daftar di top layer, lalu letakkan tepat di bawah (atau di atas) kolom
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (show) {
      if (!list.matches(':popover-open')) list.showPopover?.()
      place()
    } else if (list.matches(':popover-open')) {
      list.hidePopover?.()
    }
  }, [show, items.length, place])

  useEffect(() => {
    if (!show) return
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [show, place])

  // Saran yang disorot keyboard selalu terlihat
  useEffect(() => {
    if (active >= 0) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const choose = (v) => {
    emit(v)
    setOpen(false)
    setActive(-1)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && show && active >= 0) {
      e.preventDefault() // pilih saran, jangan kirim form
      choose(items[active])
    } else if (e.key === 'Escape' && show) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        {...inputProps}
        ref={inputRef}
        value={value}
        disabled={disabled}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          onChange?.(e)
          setOpen(true)
          setActive(-1)
        }}
        onMouseDown={(e) => {
          setOpen(true)
          inputProps.onMouseDown?.(e)
        }}
        onBlur={(e) => {
          setOpen(false)
          setActive(-1)
          inputProps.onBlur?.(e)
        }}
        onKeyDown={onKeyDown}
        className={`${className} pr-9`}
      />
      {options.length > 0 && !disabled && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Tampilkan pilihan"
          onMouseDown={(e) => {
            e.preventDefault() // fokus tetap di kolom isian
            inputRef.current?.focus()
            setOpen((o) => !o)
          }}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 transition hover:text-slate-600"
        >
          <Icon name="chevronDown" className={`h-4 w-4 transition-transform duration-200 ${show ? 'rotate-180 text-brand-500' : ''}`} strokeWidth={2.25} />
        </button>
      )}

      {createPortal(
        <div
          ref={listRef}
          id={listId}
          popover="manual"
          role="listbox"
          style={{ maxHeight: MAX_H }}
          className="fixed inset-auto m-0 animate-fade-in overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-slate-800 shadow-[0_12px_32px_-8px_rgb(15_23_42/0.18),0_4px_8px_-4px_rgb(15_23_42/0.08)]"
        >
          {caption && <div className="px-3 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">{caption}</div>}
          {items.map((o, i) => {
            const selected = norm(o) === query
            return (
              <div
                key={o}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={selected}
                onMouseDown={(e) => {
                  e.preventDefault() // jangan sampai kolom kehilangan fokus sebelum nilai dipilih
                  choose(o)
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                  selected ? 'bg-brand-50 font-semibold text-brand-700' : i === active ? 'bg-slate-100 text-slate-900' : 'text-slate-700'
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{filtering ? <Highlight text={o} query={query} /> : o}</span>
                {selected && <Icon name="check" className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={2.5} />}
              </div>
            )
          })}
        </div>,
        document.body,
      )}
    </div>
  )
}
