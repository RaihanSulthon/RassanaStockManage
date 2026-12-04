import { useEffect, useRef, useState } from 'react'
import { Button } from './ui'
import { Icon } from './icons'

const W = 600
const H = 200
const MAX_UPLOAD = 5 * 1024 * 1024

/**
 * Tanda tangan: digambar di layar (mouse / jari / stylus) atau unggah gambar PNG/JPG.
 * Hasil selalu JPEG berlatar putih 600x200 (data URL) lewat onChange; null bila kosong.
 * JPEG dipakai karena PDF (dompdf) bisa menyematkannya tanpa ekstensi PHP GD.
 */
export default function SignaturePad({ onChange, disabled = false, error }) {
  const canvas = useRef(null)
  const file = useRef(null)
  const drawing = useRef(false)
  const last = useRef(null)
  const [empty, setEmpty] = useState(true)
  const [uploadError, setUploadError] = useState('')

  const paper = () => {
    const g = canvas.current.getContext('2d')
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, W, H)
    return g
  }

  useEffect(() => {
    paper()
  }, [])

  const emit = () => {
    setEmpty(false)
    onChange(canvas.current.toDataURL('image/jpeg', 0.9))
  }

  const clear = () => {
    paper()
    setEmpty(true)
    setUploadError('')
    onChange(null)
  }

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height }
  }

  const stroke = (from, to) => {
    const g = canvas.current.getContext('2d')
    g.strokeStyle = '#0f172a'
    g.lineWidth = 3
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(from.x, from.y)
    g.lineTo(to.x, to.y)
    g.stroke()
  }

  const down = (e) => {
    if (disabled) return
    e.preventDefault()
    canvas.current.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = point(e)
    stroke(last.current, { x: last.current.x + 0.1, y: last.current.y + 0.1 })
  }
  const move = (e) => {
    if (!drawing.current) return
    const p = point(e)
    stroke(last.current, p)
    last.current = p
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    emit()
  }

  const upload = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!['image/png', 'image/jpeg'].includes(f.type)) return setUploadError('Unggah gambar PNG atau JPG.')
    if (f.size > MAX_UPLOAD) return setUploadError('Ukuran gambar maksimal 5 MB.')
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
      // Gambar dimuat utuh (tidak terpotong) di tengah kotak, dengan sedikit jarak tepi.
      const g = paper()
      const scale = Math.min((W - 20) / img.width, (H - 20) / img.height)
      const w = img.width * scale
      const h = img.height * scale
      g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
      URL.revokeObjectURL(url)
      setUploadError('')
      emit()
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setUploadError('Gambar tidak bisa dibaca.')
    }
    img.src = url
  }

  return (
    <div>
      <div className={`relative overflow-hidden rounded-xl border-2 border-dashed bg-white ${error || uploadError ? 'border-red-300' : 'border-slate-300'}`}>
        <canvas
          ref={canvas}
          width={W}
          height={H}
          className={`block aspect-[3/1] w-full touch-none ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Area tanda tangan"
        />
        {empty && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            Tanda tangan di sini, atau unggah gambar tanda tangan
          </span>
        )}
        <span className="pointer-events-none absolute inset-x-8 bottom-8 border-b border-slate-200" />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input ref={file} type="file" accept="image/png,image/jpeg" className="hidden" onChange={upload} />
        <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => file.current.click()}>
          <Icon name="download" className="h-4 w-4 rotate-180" />
          Unggah gambar
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={disabled || empty} onClick={clear}>
          <Icon name="x" className="h-4 w-4" />
          Hapus
        </Button>
        <span className="text-xs text-slate-500">PNG/JPG, maks. 5 MB. Latar transparan otomatis menjadi putih.</span>
      </div>
      {(uploadError || error) && <p className="mt-1 text-xs text-red-600">{uploadError || error}</p>}
    </div>
  )
}
