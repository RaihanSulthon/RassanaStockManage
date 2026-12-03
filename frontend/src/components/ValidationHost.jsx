/*
 * Pengganti gelembung peringatan validasi bawaan browser, untuk seluruh aplikasi.
 * Dipasang sekali di main.jsx. Saat form dikirim dan ada isian yang tidak valid:
 *  - gelembung bawaan browser ditekan (preventDefault), termasuk tooltip "Please fill out this field"
 *    yang dimunculkan Chrome saat kursor berada di atas kolom wajib yang masih kosong
 *  - kolom yang salah diberi tanda merah (atribut data-invalid, gaya di index.css)
 *  - kolom pertama yang salah difokuskan & di-scroll ke tengah layar
 *  - pesannya: kolom di dalam <Field> menampilkan pesan di bawah kolom (lihat Field di ui.jsx);
 *    kolom di luar <Field> mendapat label pesan mengambang di bawah kolom (komponen ini)
 * Tanda & pesan hilang otomatis begitu isiannya diperbaiki.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { validityMessage } from '../lib/validation'
import { Icon } from './icons'

const isInField = (el) => !!el.closest('[data-field]')

export default function ValidationHost() {
  const [bubble, setBubble] = useState(null) // { el, text }
  const popRef = useRef(null)
  const pending = useRef(false)

  const place = useCallback(() => {
    const pop = popRef.current
    const el = bubble?.el
    if (!pop || !el?.isConnected) return
    const r = el.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    pop.style.top = `${r.bottom + 8}px`
    pop.style.left = `${Math.max(8, Math.min(r.left + 8, vw - pop.offsetWidth - 8))}px`
  }, [bubble])

  // Tangkap event "invalid" dari semua form (event ini tidak bubble, jadi pakai capture)
  useEffect(() => {
    const onInvalid = (e) => {
      const el = e.target
      if (!(el instanceof HTMLElement) || !el.validity) return
      e.preventDefault()
      el.setAttribute('data-invalid', '')
      if (pending.current) return
      pending.current = true
      // Semua event invalid satu kali submit dikirim berurutan; setelahnya, fokus ke kolom pertama
      setTimeout(() => {
        pending.current = false
        const scope = el.form || document
        const first = [...scope.querySelectorAll('[data-invalid]')].find((x) => x.validity && !x.validity.valid)
        if (!first) return
        first.focus({ preventScroll: true })
        first.scrollIntoView({ block: 'center', behavior: 'smooth' })
        setBubble(isInField(first) ? null : { el: first, text: validityMessage(first) })
      }, 0)
    }
    // Begitu diperbaiki: hapus tanda merah; perbarui/sembunyikan label pesan
    const onEdit = (e) => {
      const el = e.target
      if (!(el instanceof HTMLElement) || !el.hasAttribute('data-invalid')) return
      if (el.validity?.valid) {
        el.removeAttribute('data-invalid')
        // Grup radio: satu pilihan membuat seluruh grup valid
        if (el.type === 'radio' && el.name) {
          ;(el.form || document).querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`).forEach((r) => r.removeAttribute('data-invalid'))
        }
      }
      setBubble((b) => (b?.el === el ? (el.validity.valid ? null : { el, text: validityMessage(el) }) : b))
    }
    // Chrome menampilkan pesan validasi bawaan sebagai tooltip saat hover bila kolom tidak punya title.
    // title kosong mematikannya (title yang sudah diisi pengembang tidak diubah).
    const onHover = (e) => {
      const el = e.target
      if (el instanceof HTMLElement && el.matches('input, select, textarea') && !el.hasAttribute('title')) el.setAttribute('title', '')
    }
    window.addEventListener('invalid', onInvalid, true)
    window.addEventListener('input', onEdit, true)
    window.addEventListener('change', onEdit, true)
    window.addEventListener('pointerover', onHover, true)
    return () => {
      window.removeEventListener('pointerover', onHover, true)
      window.removeEventListener('invalid', onInvalid, true)
      window.removeEventListener('input', onEdit, true)
      window.removeEventListener('change', onEdit, true)
    }
  }, [])

  // Label pesan: tampil di top layer, ikut posisi kolom saat scroll, hilang saat kolom ditinggalkan
  useEffect(() => {
    if (!bubble) return
    const pop = popRef.current
    if (pop && !pop.matches(':popover-open')) pop.showPopover?.()
    place()
    const hide = () => setBubble(null)
    const timer = setTimeout(hide, 6000)
    bubble.el.addEventListener('blur', hide)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      clearTimeout(timer)
      bubble.el.removeEventListener('blur', hide)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [bubble, place])

  if (!bubble) return null
  return createPortal(
    <div
      ref={popRef}
      popover="manual"
      role="alert"
      className="pointer-events-none fixed inset-auto m-0 max-w-xs animate-pop-in overflow-visible border-0 bg-transparent p-0"
    >
      <span className="absolute -top-1 left-4 h-2.5 w-2.5 rotate-45 rounded-xs bg-red-600" aria-hidden="true" />
      <span className="relative flex items-start gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs leading-relaxed font-medium text-white shadow-lg shadow-red-900/20">
        <Icon name="error" className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
        {bubble.text}
      </span>
    </div>,
    document.body,
  )
}
