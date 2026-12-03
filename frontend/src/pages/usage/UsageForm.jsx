import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import LineItemsEditor, { newLine } from '../../components/LineItemsEditor'
import { Icon } from '../../components/icons'
import { Alert, Badge, Button, Card, Field, LinkButton, PageHeader, Stepper, inputClass, tdClass, thClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import api from '../../lib/api'
import { daysAgoISO, errorMessage, formatDateLong, formatQty, todayISO } from '../../lib/format'
import { useApi, useItems } from '../../lib/hooks'
import { toast } from '../../lib/toast'
import DateInput from '../../components/DateInput'

const STEPS = ['Isi data pemakaian', 'Periksa & konfirmasi']

/**
 * Catat Pemakaian Harian, 2 langkah:
 *  1. isi tanggal + barang & bahan yang dipakai,
 *  2. periksa ringkasan. "Ubah Data" kembali ke langkah 1 dengan isian tetap utuh;
 *     data baru tersimpan (dan saldo lapangan berkurang) setelah "Konfirmasi & Simpan".
 */
export default function UsageForm() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const fields = (user.locations || []).filter((l) => l.type === 'field')

  const [step, setStep] = useState(0) // 0 = isi, 1 = periksa
  const [fieldId, setFieldId] = useState(fields[0]?.id || '')
  const items = useItems(fieldId) // barang milik gudang induk lapangan
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [rows, setRows] = useState([newLine()])
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  const balances = useApi(fieldId ? '/stock/balances' : null, { location_id: fieldId })
  const stock = balances.data?.data || {}
  const byId = Object.fromEntries(items.map((i) => [i.id, i]))
  const field = fields.find((f) => f.id === Number(fieldId))

  // Baris yang diisi (baris kosong diabaikan), beserta indeks aslinya di form
  const filled = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.item_id || r.quantity !== '')

  /** Cek isian sebelum masuk ke halaman periksa. Pesan memakai indeks baris form. */
  const validate = () => {
    const e = {}
    if (!date) e.usage_date = ['Isi tanggal pemakaian.']
    else if (date > todayISO()) e.usage_date = ['Tanggal pemakaian tidak boleh di masa depan.']
    else if (date < daysAgoISO(7)) e.usage_date = ['Pemakaian hanya bisa dicatat maksimal 7 hari ke belakang.']
    if (fields.length > 1 && !fieldId) e.location_id = ['Pilih lapangan.']
    if (!filled.length) e.items = ['Isi minimal satu barang yang dipakai.']
    filled.forEach(({ r, i }) => {
      if (!r.item_id) e[`items.${i}.item_id`] = ['Pilih barang.']
      const q = Number(r.quantity)
      if (r.quantity === '' || !Number.isFinite(q) || q <= 0) e[`items.${i}.quantity`] = ['Jumlah harus lebih dari 0.']
      else if (r.item_id && q > Number(stock[r.item_id] ?? 0)) e[`items.${i}.quantity`] = [`Melebihi saldo (${formatQty(stock[r.item_id] ?? 0)}).`]
    })
    return e
  }

  const toReview = () => {
    setMessage(null)
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) {
      setMessage({ kind: 'error', text: 'Masih ada isian yang belum benar. Periksa kolom bertanda merah.' })
      return
    }
    setStep(1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const backToEdit = () => {
    setStep(0)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const submit = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await api.post('/usages', {
        location_id: fieldId || null,
        usage_date: date,
        note: note || null,
        items: filled.map(({ r }) => ({ item_id: r.item_id, quantity: r.quantity, note: r.note || null })),
      })
      toast('Pemakaian tersimpan. Saldo lapangan sudah diperbarui.')
      navigate('/usage')
    } catch (err) {
      if (err.response?.status === 422) {
        // Indeks dari server = urutan baris yang diisi; kembalikan ke indeks baris di form
        const mapped = {}
        Object.entries(err.response.data.errors || {}).forEach(([k, v]) => {
          const m = k.match(/^items\.(\d+)\.(.+)$/)
          mapped[m && filled[m[1]] ? `items.${filled[m[1]].i}.${m[2]}` : k] = v
        })
        setErrors(mapped)
        setStep(0)
      }
      setMessage({ kind: 'error', text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  if (!fields.length) {
    return (
      <div>
        <PageHeader back="/usage" title="Catat Pemakaian Harian" />
        <Alert kind="warn">Akun Anda belum ditugaskan ke lapangan. Hubungi Admin.</Alert>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back="/usage"
        title="Catat Pemakaian Harian"
        subtitle={step === 0 ? 'Isi barang & bahan yang terpakai di lapangan pada tanggal tersebut.' : 'Periksa kembali data di bawah. Data belum tersimpan sampai Anda menekan "Konfirmasi & Simpan".'}
      />

      <Card>
        <Stepper steps={STEPS} current={step} />
      </Card>

      {step === 0 ? (
        <Card>
          <Alert kind={message?.kind}>{message?.text}</Alert>
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            {fields.length > 1 && (
              <Field label="Lapangan" error={errors.location_id?.[0]}>
                <select value={fieldId} onChange={(e) => setFieldId(e.target.value)} className={inputClass}>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Tanggal pemakaian" error={errors.usage_date?.[0]}>
              <DateInput min={daysAgoISO(7)} max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
              {date && !errors.usage_date && <p className="mt-1.5 text-xs text-slate-500">{formatDateLong(date)}</p>}
            </Field>
            <Field label="Catatan (opsional)" className={fields.length > 1 ? '' : 'sm:col-span-2'}>
              <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} maxLength={1000} placeholder="mis. menu makan siang 300 porsi" />
            </Field>
          </div>

          <LineItemsEditor
            items={items}
            rows={rows}
            setRows={setRows}
            editable
            errors={errors}
            qtyLabel="Jumlah dipakai"
            extraColumns={[
              { label: 'Saldo saat ini', className: 'text-right', render: (r) => (r.item_id ? formatQty(stock[r.item_id] ?? 0) : '-') },
              {
                label: 'Sisa setelah',
                className: 'text-right',
                render: (r) => {
                  if (!r.item_id) return '-'
                  const after = (stock[r.item_id] ?? 0) - Number(r.quantity || 0)
                  return <span className={after < 0 ? 'font-semibold text-red-600' : ''}>{formatQty(after)}</span>
                },
              },
            ]}
          />

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <span className="mr-auto text-sm text-slate-500">
              <b className="font-semibold text-slate-900">{filled.length}</b> barang diisi
            </span>
            <LinkButton to="/usage" variant="secondary">
              Batal
            </LinkButton>
            <Button onClick={toReview}>
              Lanjut: Periksa Data
              <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2} />
            </Button>
          </div>
        </Card>
      ) : (
        <Card>
          <Alert kind={message?.kind}>{message?.text}</Alert>
          <Alert kind="info">Pastikan semua barang & jumlahnya sudah sesuai. Setelah dikonfirmasi, saldo lapangan langsung berkurang dan pemakaian tidak bisa dibatalkan.</Alert>

          <dl className="mb-5 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-medium text-slate-500">Lapangan</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{field?.name || '-'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Hari & tanggal pemakaian</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{formatDateLong(date)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Jumlah barang</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{filled.length} barang</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Catatan</dt>
              <dd className="mt-0.5 text-sm font-medium wrap-break-word text-slate-800">{note || '-'}</dd>
            </div>
          </dl>

          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className={`${thClass} w-10`}>#</th>
                  <th className={thClass}>Barang</th>
                  <th className={thClass}>Jenis</th>
                  <th className={thClass}>Satuan</th>
                  <th className={`${thClass} text-right`}>Saldo saat ini</th>
                  <th className={`${thClass} text-right`}>Jumlah dipakai</th>
                  <th className={`${thClass} text-right`}>Sisa setelah</th>
                  <th className={thClass}>Catatan</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {filled.map(({ r }, n) => {
                  const it = byId[r.item_id]
                  const before = Number(stock[r.item_id] ?? 0)
                  return (
                    <tr key={r.key} className="border-b border-slate-100 last:border-0">
                      <td className={`${tdClass} text-xs text-slate-400`}>{n + 1}</td>
                      <td className={`${tdClass} font-medium text-slate-900`}>{it?.name || '-'}</td>
                      <td className={tdClass}>{it ? <Badge tone={it.category === 'bahan' ? 'amber' : 'brand'}>{it.category === 'bahan' ? 'Bahan' : 'Barang'}</Badge> : '-'}</td>
                      <td className={`${tdClass} text-slate-500`}>{it?.unit || '-'}</td>
                      <td className={`${tdClass} text-right text-slate-500`}>{formatQty(before)}</td>
                      <td className={`${tdClass} text-right font-semibold text-red-600`}>-{formatQty(r.quantity)}</td>
                      <td className={`${tdClass} text-right font-semibold text-slate-900`}>{formatQty(before - Number(r.quantity || 0))}</td>
                      <td className={`${tdClass} text-slate-500`}>{r.note || '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <span className="mr-auto text-sm text-slate-500">Ada yang salah? Klik "Ubah Data" — isian Anda tidak akan hilang.</span>
            <Button variant="secondary" onClick={backToEdit} disabled={busy}>
              <Icon name="pencil" className="h-4 w-4" />
              Ubah Data
            </Button>
            <Button variant="success" onClick={submit} disabled={busy}>
              <Icon name="check" className="h-4 w-4" strokeWidth={2.5} />
              {busy ? 'Menyimpan...' : 'Konfirmasi & Simpan'}
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}
