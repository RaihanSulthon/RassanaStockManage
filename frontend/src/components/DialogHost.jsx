/*
 * Tampilan dialog standar (konfirmasi / isian / pemberitahuan) untuk seluruh aplikasi.
 * Dipasang sekali di main.jsx; dipanggil lewat lib/dialog.js (confirmDialog, promptDialog, alertDialog).
 * Memakai <dialog> bawaan (showModal): tampil di atas semua lapisan, fokus terkunci di dalam dialog,
 * Esc = batal, dan fokus kembali ke tombol pemicu setelah ditutup.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { subscribeDialog } from '../lib/dialog'
import { errorMessage } from '../lib/format'
import { Icon, Spinner } from './icons'
import { Button, inputClass } from './ui'

const TONES = {
  primary: { icon: 'info', badge: 'bg-brand-50 text-brand-600 ring-brand-50/60', button: 'primary' },
  danger: { icon: 'warning', badge: 'bg-red-50 text-red-600 ring-red-50/60', button: 'dangerSolid' },
  warning: { icon: 'warning', badge: 'bg-amber-50 text-amber-600 ring-amber-50/60', button: 'warning' },
  success: { icon: 'checkCircle', badge: 'bg-emerald-50 text-emerald-600 ring-emerald-50/60', button: 'success' },
}

const CLOSE_MS = 140

export default function DialogHost() {
  const [queue, setQueue] = useState([])

  useEffect(() => subscribeDialog((req) => setQueue((q) => [...q, req])), [])

  const current = queue[0]
  if (!current) return null
  return (
    <DialogView
      key={current.id}
      req={current}
      onDone={(result) => {
        current.resolve(result)
        setQueue((q) => q.slice(1))
      }}
    />
  )
}

function DialogView({ req, onDone }) {
  const {
    kind,
    title,
    message,
    details,
    tone: toneName = kind === 'alert' ? 'danger' : 'primary',
    icon,
    confirmText = kind === 'alert' ? 'Mengerti' : kind === 'prompt' ? 'Kirim' : 'Ya, lanjutkan',
    cancelText = 'Batal',
    onConfirm,
    // khusus prompt
    label,
    placeholder,
    defaultValue = '',
    required = true,
    maxLength = 1000,
    hint,
  } = req
  const tone = TONES[toneName] || TONES.primary
  const isPrompt = kind === 'prompt'
  const cancelResult = isPrompt ? null : kind === 'alert' ? undefined : false

  const dialogRef = useRef(null)
  const confirmRef = useRef(null)
  const cancelRef = useRef(null)
  const inputRef = useRef(null)
  const titleId = useId()
  const descId = useId()

  const [value, setValue] = useState(defaultValue)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const d = dialogRef.current
    if (!d.open) d.showModal()
    // Fokus awal: kolom isian; untuk aksi berbahaya tombol Batal (Enter tidak langsung menghapus)
    const target = isPrompt ? inputRef.current : toneName === 'danger' && kind === 'confirm' ? cancelRef.current : confirmRef.current
    target?.focus()
    return () => {
      if (d.open) d.close()
    }
  }, [isPrompt, toneName, kind])

  const finish = (result) => {
    if (closing) return
    setClosing(true)
    setTimeout(() => {
      // Tutup selagi masih di DOM supaya browser mengembalikan fokus ke tombol pemicu
      if (dialogRef.current?.open) dialogRef.current.close()
      onDone(result)
    }, CLOSE_MS)
  }

  const cancel = () => !busy && finish(cancelResult)

  const submit = async (e) => {
    e.preventDefault()
    if (busy || closing) return
    let result = kind === 'alert' ? undefined : true
    if (isPrompt) {
      result = value.trim()
      if (required && !result) {
        setError(`${label || 'Isian ini'} wajib diisi.`)
        inputRef.current?.focus()
        return
      }
    }
    if (onConfirm) {
      setBusy(true)
      setError('')
      try {
        await onConfirm(result)
      } catch (err) {
        setBusy(false)
        setError(errorMessage(err, err?.message || 'Terjadi kesalahan.'))
        return
      }
    }
    finish(result)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={message ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault() // Esc: tutup lewat animasi kita sendiri
        cancel()
      }}
      onClick={(e) => {
        // Klik di luar kartu (backdrop) = batal; tidak berlaku untuk isian agar teks tidak hilang
        if (e.target === dialogRef.current && !isPrompt) cancel()
      }}
      className={`m-auto w-[calc(100%-2rem)] max-w-md overflow-visible border-0 bg-transparent p-0 backdrop:bg-slate-900/50 backdrop:backdrop-blur-[2px] backdrop:transition-opacity backdrop:duration-150 ${
        closing ? 'backdrop:opacity-0' : 'backdrop:animate-fade-in'
      }`}
    >
      <form
        onSubmit={submit}
        className={`overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 shadow-slate-900/20 ring-slate-900/5 transition duration-150 ease-in ${
          closing ? 'translate-y-1 scale-[0.97] opacity-0' : 'animate-pop-in'
        }`}
      >
        <div className="flex gap-4 px-6 pt-6 pb-5">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-8 ${tone.badge}`}>
            <Icon name={icon || tone.icon} className="h-5.5 w-5.5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            {title && (
              <h2 id={titleId} className="text-base leading-6 font-semibold text-slate-900">
                {title}
              </h2>
            )}
            {message && (
              <div id={descId} className={`text-sm leading-relaxed whitespace-pre-line text-slate-600 ${title ? 'mt-1.5' : ''}`}>
                {message}
              </div>
            )}

            {details?.length > 0 && (
              <dl className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70 text-sm">
                {details.filter(Boolean).map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-4 px-3.5 py-2">
                    <dt className="shrink-0 text-slate-500">{k}</dt>
                    <dd className="min-w-0 text-right font-semibold break-words text-slate-800">{v}</dd>
                  </div>
                ))}
              </dl>
            )}

            {isPrompt && (
              <div className="mt-4">
                {label && (
                  <label htmlFor={`${titleId}-input`} className="mb-1.5 block text-sm font-medium text-slate-700">
                    {label} {!required && <span className="font-normal text-slate-400">(opsional)</span>}
                  </label>
                )}
                <textarea
                  ref={inputRef}
                  id={`${titleId}-input`}
                  rows={3}
                  value={value}
                  maxLength={maxLength}
                  placeholder={placeholder}
                  onChange={(e) => {
                    setValue(e.target.value)
                    if (error) setError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e)
                  }}
                  aria-invalid={!!error}
                  className={`${inputClass} resize-none ${error ? 'border-red-400' : ''}`}
                />
                <div className="mt-1 flex justify-between gap-2 text-xs text-slate-400">
                  <span>{hint || 'Ctrl + Enter untuk mengirim'}</span>
                  <span className="tabular-nums">
                    {value.length}/{maxLength}
                  </span>
                </div>
              </div>
            )}

            {error && (
              <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
                <Icon name="error" className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/80 px-6 py-3.5 sm:flex-row sm:justify-end">
          {kind !== 'alert' && (
            <Button ref={cancelRef} variant="secondary" onClick={cancel} disabled={busy}>
              {cancelText}
            </Button>
          )}
          <Button ref={confirmRef} type="submit" variant={tone.button} disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />}
            {confirmText}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
