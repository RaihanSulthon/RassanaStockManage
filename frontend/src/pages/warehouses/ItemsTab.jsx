import { useState } from 'react'
import { Icon, Spinner } from '../../components/icons'
import { Alert, Badge, Button, Card, EmptyState, Field, Modal, SearchInput, Segmented, Table, inputClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import api from '../../lib/api'
import { UNITS, errorMessage, formatMoney, formatQty } from '../../lib/format'
import { useApi, useDebounced } from '../../lib/hooks'
import { NATURES, PURPOSES, STORAGES } from '../../lib/items'
import { canManageWarehouse, isPrivileged } from '../../lib/roles'
import { toast } from '../../lib/toast'
import { confirmDialog } from '../../lib/dialog'
import Combobox from '../../components/Combobox'

const emptyForm = (category) => ({
  category, name: '', brand: '', origin: 'lokal', storage: '', nature: '', purpose: '', unit: '',
  initial_stock: '', min_stock: '', max_stock: '', price: '', note: '', is_active: true,
})
// Nama & brand dibandingkan tanpa membedakan huruf besar/kecil dan spasi berlebih (sama seperti di backend).
const norm = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase()

// Quantity (stok awal) hanya saat menambah; setelah itu stok diubah lewat tab Stok → Ubah Stok.
const toForm = (r) => ({
  category: r.category, name: r.name, brand: r.brand || '', origin: r.origin || '',
  storage: r.storage || '', nature: r.nature || '', purpose: r.purpose || '', unit: r.unit,
  min_stock: r.min_stock ?? '', max_stock: r.max_stock ?? '', price: r.price ?? '', note: r.note || '', is_active: r.is_active,
})

/** Label isian wajib diberi tanda bintang. */
const req = (label) => (
  <>
    {label} <span className="text-red-500">*</span>
  </>
)

// Keterangan singkat pilihan di form, supaya mudah dipahami pengguna baru.
const CATEGORY_OPTIONS = [
  ['bahan', 'Bahan', 'Bahan baku makanan & minuman, mis. beras, minyak, sayur.', 'leaf'],
  ['barang', 'Barang', 'Perlengkapan non-bahan, mis. kotak makan, sabun, alat masak.', 'box'],
]
const STORAGE_HINTS = { chiller: 'Didinginkan', frozen: 'Dibekukan', dry: 'Kering, suhu ruang', umum: 'Tanpa perlakuan khusus' }
const PURPOSE_HINTS = { dapur: 'Masak & makanan', housekeeping: 'Kebersihan', laundry: 'Cuci linen & pakaian' }
const QUICK_UNITS = ['kg', 'gram', 'liter', 'pcs', 'pack', 'dus']

/** Satu bagian form: judul & keterangan di kiri, isian di kanan (bertumpuk di layar kecil). */
function FormSection({ icon, title, hint, children }) {
  return (
    <section className="grid gap-x-8 gap-y-4 border-t border-slate-100 py-6 first:border-t-0 first:pt-1 last:pb-1 md:grid-cols-[12rem_minmax(0,1fr)]">
      <div>
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Icon name={icon} className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        </div>
        {hint && <p className="mt-2 text-xs leading-relaxed text-slate-500">{hint}</p>}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  )
}

/**
 * Pilihan berbentuk kartu. options = [[value, label, keterangan?, ikon?]]
 * Memakai radio asli (disembunyikan) di dalam label, jadi: tombol panah keyboard bekerja,
 * dan `required` ikut validasi form (pesan "Silakan pilih salah satu." tampil di Field).
 */
function ChoiceCards({ name, options, value, onChange, cols = 'sm:grid-cols-2', size = 'md', label, required = false }) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid grid-cols-2 gap-2 ${cols}`}>
      {options.map(([v, l, hint, icon]) => {
        const on = value === v
        return (
          <label
            key={v}
            className={`relative flex cursor-pointer items-start gap-3 rounded-xl border text-left transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500 ${
              size === 'lg' ? 'p-3.5' : 'px-3 py-2.5'
            } ${
              on
                ? 'border-brand-500 bg-brand-50/70 ring-1 ring-brand-500'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 has-data-invalid:border-red-300 has-data-invalid:bg-red-50/40'
            }`}
          >
            <input type="radio" name={name} value={v} checked={on} required={required} onChange={() => onChange(v)} className="sr-only" />
            {icon && (
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                <Icon name={icon} className="h-4.5 w-4.5" strokeWidth={1.9} />
              </span>
            )}
            <span className="min-w-0 flex-1 pr-5">
              <span className={`block text-sm font-semibold ${on ? 'text-brand-800' : 'text-slate-800'}`}>{l}</span>
              {hint && <span className={`mt-0.5 block text-xs leading-snug ${on ? 'text-brand-700/80' : 'text-slate-500'}`}>{hint}</span>}
            </span>
            <span
              className={`absolute top-2.5 right-2.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border transition ${
                on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white'
              }`}
              aria-hidden="true"
            >
              {on && <Icon name="check" className="h-3 w-3" strokeWidth={3} />}
            </span>
          </label>
        )
      })}
    </div>
  )
}

/** Isian angka dengan awalan/akhiran (mis. "Rp" atau satuan). */
function AddonInput({ prefix, suffix, className = '', ...props }) {
  return (
    <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs transition focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-500/20 has-data-invalid:border-red-400 has-data-invalid:bg-red-50/40">
      {prefix && <span className="border-r border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-500 select-none">{prefix}</span>}
      <input
        {...props}
        className={`min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm text-slate-800 shadow-none [appearance:textfield] focus:shadow-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`}
      />
      {suffix && <span className="max-w-28 truncate px-3 text-sm text-slate-400 select-none">{suffix}</span>}
    </div>
  )
}

/** Sakelar aktif/nonaktif dengan keterangan. */
function Switch({ checked, onChange, label, hint }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 text-left transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

/**
 * Barang & bahan milik gudang ini, dengan min/max dan harga acuan khusus gudang ini.
 * Form menyesuaikan jenis: Bahan punya isian tambahan Penyimpanan, Sifat, dan Peruntukan.
 * Kelola: Admin/Purchasing/Finance (dengan harga) dan Logistic gudang ini (tanpa harga).
 */
export default function ItemsTab({ warehouse, onChanged }) {
  const { user } = useAuth()
  const canManage = canManageWarehouse(user.role)
  const canPrice = isPrivileged(user.role)
  // Stok awal hanya diisi Admin/Purchasing/Finance. Logistic menambah barang dengan stok 0;
  // stok gudang lalu bertambah lewat penerimaan vendor dan berkurang lewat pengiriman ke lapangan.
  const canSetStock = isPrivileged(user.role)
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim())
  const [category, setCategory] = useState('')
  const [storage, setStorage] = useState('')
  const [purpose, setPurpose] = useState('')
  const { data, loading, error, reload } = useApi('/items', {
    location_id: warehouse.id, all: 1, search: q || undefined, category: category || undefined,
    storage: storage || undefined, purpose: purpose || undefined,
  })
  const stock = useApi('/stock/balances', { location_id: warehouse.id }).data?.data || {}
  // Semua barang gudang ini (tanpa filter) untuk saran nama/brand dan aturan satu satuan per jenis.
  const allItems = useApi('/items', { location_id: warehouse.id, all: 1 })
  const all = allItems.data?.data || []

  const [modal, setModal] = useState(null) // { id|null }
  const [form, setForm] = useState(emptyForm('bahan'))
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [pageError, setPageError] = useState('')
  const filtered = !!(q || category || storage || purpose)

  // Penyimpanan & peruntukan hanya dimiliki bahan, jadi ketiga filter saling terkait:
  // - memilih penyimpanan/peruntukan otomatis mengubah jenis menjadi Bahan
  // - memilih Semua/Barang mengosongkan penyimpanan & peruntukan (filter itu disembunyikan saat Barang)
  const changeCategory = (v) => {
    setCategory(v)
    if (v !== 'bahan') {
      setStorage('')
      setPurpose('')
    }
  }
  const changeBahanFilter = (setter) => (e) => {
    setter(e.target.value)
    if (e.target.value) setCategory('bahan')
  }
  const resetFilters = () => {
    setSearch('')
    changeCategory('')
  }
  const filterSelect = (active) =>
    `w-full rounded-lg border px-3 py-2 text-sm shadow-xs sm:w-auto sm:min-w-44 ${
      active ? 'border-brand-300 bg-brand-50 font-medium text-brand-700' : 'border-slate-300 bg-white text-slate-700'
    }`

  const open = (row) => {
    setForm(row ? toForm(row) : emptyForm(category || 'bahan'))
    setErrors({})
    setModal({ id: row?.id || null })
  }

  const save = async () => {
    setBusy(true)
    setErrors({})
    try {
      const payload = { ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v])), warehouse_id: warehouse.id }
      if (!canPrice) delete payload.price // harga diatur Purchasing/Finance/Admin
      if (modal.id || !canSetStock) delete payload.initial_stock
      if (form.category !== 'bahan') payload.storage = payload.nature = payload.purpose = null
      if (modal.id) await api.put(`/items/${modal.id}`, payload)
      else await api.post('/items', payload)
      toast(modal.id ? 'Perubahan tersimpan.' : `"${form.name}" ditambahkan ke Gudang ${warehouse.name}.`)
      setModal(null)
      reload()
      allItems.reload()
      onChanged?.()
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      else setErrors({ general: [errorMessage(err)] })
    } finally {
      setBusy(false)
    }
  }

  const remove = async (row) => {
    const ok = await confirmDialog({
      title: 'Hapus barang?',
      message: <><b className="font-semibold text-slate-800">{row.label}</b> akan dihapus dari Gudang {warehouse.name}.</>,
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Ya, hapus',
    })
    if (!ok) return
    setPageError('')
    try {
      await api.delete(`/items/${row.id}`)
      toast(`"${row.label}" dihapus.`)
      reload()
      allItems.reload()
      onChanged?.()
    } catch (err) {
      setPageError(errorMessage(err))
    }
  }

  const rows = data?.data || []
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const isBahan = form.category === 'bahan'
  const noun = isBahan ? 'Bahan' : 'Barang'

  // Barang lain dengan nama (jenis) yang sama: satuan harus mengikuti supaya total per jenis bisa dijumlahkan.
  const others = all.filter((i) => i.id !== modal?.id)
  const findSibling = (name) => (norm(name) ? others.find((i) => norm(i.name) === norm(name)) : undefined)
  const sibling = modal ? findSibling(form.name) : undefined
  const siblingBrands = sibling ? others.filter((i) => norm(i.name) === norm(form.name)).map((i) => i.brand).filter(Boolean) : []
  const setName = (e) => {
    const name = e.target.value
    const sib = findSibling(name)
    setForm((f) => ({ ...f, name, ...(sib ? { unit: sib.unit } : {}) }))
  }

  const pick = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const unit = form.unit.trim()
  const numberInput = (key, props = {}) => (
    <AddonInput type="number" min="0" step="any" inputMode="decimal" value={form[key]} onChange={set(key)} suffix={unit || undefined} {...props} />
  )
  // Peringatan langsung (backend tetap memvalidasi): max harus >= min
  const minMaxWarning =
    form.min_stock !== '' && form.max_stock !== '' && Number(form.max_stock) < Number(form.min_stock) ? 'Stok maksimal harus lebih besar atau sama dengan stok minimal.' : ''

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Cari barang..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-72" />
        <Segmented options={[['', 'Semua'], ['bahan', 'Bahan'], ['barang', 'Barang']]} value={category} onChange={changeCategory} />
        {category !== 'barang' && (
          <>
            <select value={storage} onChange={changeBahanFilter(setStorage)} className={filterSelect(storage)} aria-label="Penyimpanan bahan">
              <option value="">Semua penyimpanan</option>
              {STORAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={purpose} onChange={changeBahanFilter(setPurpose)} className={filterSelect(purpose)} aria-label="Peruntukan bahan">
              <option value="">Semua peruntukan</option>
              {PURPOSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </>
        )}
        {filtered && (
          <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 text-sm link">
            <Icon name="x" className="h-4 w-4" strokeWidth={2} />
            Reset filter
          </button>
        )}
        {canManage && (
          <Button size="sm" className="ml-auto" onClick={() => open(null)}>
            <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
            Barang / Bahan
          </Button>
        )}
      </div>

      <Alert>{error || pageError}</Alert>
      {canManage && !loading && rows.length === 0 && !filtered ? (
        <EmptyState
          icon="box"
          hint={canSetStock ? 'Quantity (stok saat ini) langsung diisi saat menambahkan barang atau bahan.' : 'Barang baru dimulai dengan stok 0. Stok bertambah saat barang dari vendor diterima.'}
        >
          Gudang ini belum punya barang atau bahan.{' '}
          <button className="link" onClick={() => open(null)}>Tambah yang pertama</button>.
        </EmptyState>
      ) : (
        <Table
          loading={loading}
          rows={rows}
          empty="Tidak ada barang yang cocok."
          columns={[
            {
              label: 'Nama',
              render: (r) => (
                <>
                  <span className={`font-medium ${r.is_active ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{r.name}</span>
                  {r.brand && <span className="block text-xs text-slate-500">{r.brand}</span>}
                  {r.missing?.length > 0 && (
                    <span className="block text-xs font-medium text-amber-600" title={`Belum diisi: ${r.missing.join(', ')}`}>
                      Data belum lengkap ({r.missing.length})
                    </span>
                  )}
                </>
              ),
            },
            { label: 'Jenis', render: (r) => <Badge tone={r.category === 'bahan' ? 'amber' : 'brand'}>{r.category_label}</Badge> },
            {
              label: 'Penyimpanan / Peruntukan',
              render: (r) =>
                r.category === 'bahan' ? (
                  <span className="text-sm text-slate-700">
                    {r.storage_label || <span className="text-amber-600">-</span>}
                    <span className="block text-xs text-slate-500">{[r.nature_label, r.purpose_label].filter(Boolean).join(' · ') || '-'}</span>
                  </span>
                ) : (
                  <span className="text-slate-400">-</span>
                ),
            },
            { label: 'Asal', render: (r) => r.origin_label || <span className="text-slate-400">-</span> },
            { label: 'Satuan', render: (r) => r.unit },
            { label: 'Stok gudang', className: 'text-right font-semibold text-slate-900', render: (r) => formatQty(stock[r.id] ?? 0) },
            { label: 'Min / Max', className: 'text-right whitespace-nowrap text-slate-500', render: (r) => `${formatQty(r.min_stock)} / ${formatQty(r.max_stock)}` },
            ...(canPrice
              ? [{ label: 'Harga satuan', className: 'text-right whitespace-nowrap', render: (r) => (r.price == null ? <span className="font-medium text-amber-600">Belum diisi</span> : formatMoney(r.price)) }]
              : []),
            { label: 'Status', render: (r) => (r.is_active ? <Badge tone="green">Aktif</Badge> : <Badge>Nonaktif</Badge>) },
            ...(canManage
              ? [{
                  label: '',
                  className: 'text-right whitespace-nowrap',
                  render: (r) => (
                    <>
                      <button onClick={() => open(r)} className="mr-3 inline-flex items-center gap-1 link">
                        <Icon name="pencil" className="h-4 w-4" />
                        Edit
                      </button>
                      <button onClick={() => remove(r)} className="inline-flex items-center gap-1 link-danger">
                        <Icon name="trash" className="h-4 w-4" />
                        Hapus
                      </button>
                    </>
                  ),
                }]
              : []),
          ]}
        />
      )}

      {modal && (
        <Modal
          size="2xl"
          icon={isBahan ? 'leaf' : 'box'}
          title={`${modal.id ? 'Edit' : 'Tambah'} ${noun}`}
          subtitle={`Gudang ${warehouse.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <span className="mr-auto text-xs text-slate-500">
                <span className="text-red-500">*</span> wajib diisi
              </span>
              <Button variant="secondary" onClick={() => setModal(null)}>
                Batal
              </Button>
              <Button type="submit" form="item-form" disabled={busy}>
                {busy ? <Spinner className="h-4 w-4" /> : <Icon name="check" className="h-4 w-4" strokeWidth={2.5} />}
                {busy ? 'Menyimpan...' : modal.id ? 'Simpan Perubahan' : `Simpan ${noun}`}
              </Button>
            </>
          }
        >
          <Alert>{errors.general?.[0]}</Alert>
          <form
            id="item-form"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <FormSection icon="box" title="Jenis" hint="Bahan punya isian tambahan: penyimpanan, sifat, dan peruntukan.">
              <Field error={errors.category?.[0]}>
                <ChoiceCards name="item-category" label="Jenis" size="lg" options={CATEGORY_OPTIONS} value={form.category} onChange={pick('category')} />
              </Field>
            </FormSection>

            <FormSection icon="tag" title="Identitas" hint="Nama yang sama dengan brand berbeda dihitung sebagai satu jenis di laporan.">
              <Field label={req(`Nama ${noun.toLowerCase()}`)} error={errors.name?.[0]}>
                <Combobox
                  autoFocus
                  required
                  caption={`${noun} yang sudah ada di gudang ini`}
                  options={others.filter((i) => i.category === form.category).map((i) => i.name)}
                  value={form.name}
                  maxLength={150}
                  onChange={setName}
                  placeholder={isBahan ? 'mis. Beras' : 'mis. Kotak Makan'}
                  className={inputClass}
                />
                {sibling && (
                  <p
                    className={`mt-2 flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs ${
                      sibling.category === form.category ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 font-medium text-amber-800'
                    }`}
                  >
                    <Icon name={sibling.category === form.category ? 'info' : 'warning'} className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    {sibling.category === form.category
                      ? `Sudah ada${siblingBrands.length ? ` dengan brand ${siblingBrands.join(', ')}` : ''}. Satuan mengikuti: ${sibling.unit}.`
                      : `"${sibling.name}" di gudang ini tercatat sebagai ${sibling.category_label}. Ganti Jenis di atas.`}
                  </p>
                )}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={req('Nama brand')} error={errors.brand?.[0]}>
                  <Combobox
                    required
                    caption="Brand yang sudah dipakai"
                    options={['Tanpa merek', ...others.map((i) => i.brand)]}
                    value={form.brand}
                    maxLength={100}
                    onChange={set('brand')}
                    placeholder='mis. Bango, atau "Tanpa merek"'
                    className={inputClass}
                  />
                </Field>
                <Field label={req('Asal barang')} error={errors.origin?.[0]}>
                  <ChoiceCards name="item-origin" required label="Asal barang" options={[['lokal', 'Lokal'], ['impor', 'Impor']]} value={form.origin} onChange={pick('origin')} />
                </Field>
              </div>
            </FormSection>

            {isBahan && (
              <FormSection icon="leaf" title="Karakteristik bahan" hint="Dipakai untuk filter dan laporan stok per penyimpanan & peruntukan.">
                <Field label={req('Penyimpanan')} error={errors.storage?.[0]}>
                  <ChoiceCards name="item-storage" required label="Penyimpanan" cols="sm:grid-cols-4" options={STORAGES.map(([v, l]) => [v, l, STORAGE_HINTS[v]])} value={form.storage} onChange={pick('storage')} />
                </Field>
                <Field label={req('Sifat bahan')} error={errors.nature?.[0]}>
                  <ChoiceCards name="item-nature" required label="Sifat bahan" cols="grid-cols-3" options={NATURES} value={form.nature} onChange={pick('nature')} />
                </Field>
                <Field label={req('Peruntukan')} error={errors.purpose?.[0]}>
                  <ChoiceCards name="item-purpose" required label="Peruntukan" cols="sm:grid-cols-3" options={PURPOSES.map(([v, l]) => [v, l, PURPOSE_HINTS[v]])} value={form.purpose} onChange={pick('purpose')} />
                </Field>
              </FormSection>
            )}

            <FormSection icon="chart" title="Satuan & stok" hint="Stok minimal & maksimal menjadi acuan saat Logistic membuat PR.">
              <Field label={req('Satuan')} error={errors.unit?.[0]}>
                <Combobox required caption="Satuan" options={UNITS} value={form.unit} maxLength={30} onChange={set('unit')} disabled={!!sibling} placeholder="kg, liter, pcs..." className={inputClass} />
                {!sibling && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400">Sering dipakai:</span>
                    {QUICK_UNITS.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => pick('unit')(u)}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                          unit === u ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                )}
              </Field>

              {!modal.id &&
                (canSetStock ? (
                  <Field label={req('Stok saat ini')} error={errors.initial_stock?.[0]}>
                    {numberInput('initial_stock', { placeholder: '0', required: true })}
                    <p className="mt-1.5 text-xs text-slate-500">Jumlah yang ada di gudang sekarang (isi 0 bila belum ada). Dicatat sebagai mutasi &quot;Saldo awal&quot;.</p>
                  </Field>
                ) : (
                  <p className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2.5 text-xs leading-relaxed text-sky-800">
                    <Icon name="info" className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
                    Stok awal {noun.toLowerCase()} ini 0. Stok gudang bertambah otomatis saat barang dari vendor diterima, dan berkurang saat dikirim ke lapangan.
                  </p>
                ))}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={req('Stok minimal')} error={errors.min_stock?.[0]}>
                  {numberInput('min_stock', { placeholder: '0', required: true })}
                </Field>
                <Field label={req('Stok maksimal')} error={errors.max_stock?.[0] || minMaxWarning}>
                  {numberInput('max_stock', { placeholder: '0', required: true })}
                </Field>
              </div>
            </FormSection>

            {canPrice && (
              <FormSection icon="wallet" title="Harga" hint="Harga acuan khusus gudang ini. Hanya terlihat oleh Purchasing, Finance, dan Admin.">
                <Field label={req('Harga satuan')} error={errors.price?.[0]}>
                  <AddonInput
                    prefix="Rp"
                    suffix={unit ? `/ ${unit}` : undefined}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    required
                    value={form.price}
                    onChange={set('price')}
                    placeholder="0"
                  />
                  {form.price !== '' && Number(form.price) > 0 && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      {formatMoney(form.price)}
                      {unit ? ` per ${unit}` : ''}
                    </p>
                  )}
                </Field>
              </FormSection>
            )}

            <FormSection icon="pencil" title="Status & catatan">
              <Switch
                checked={form.is_active}
                onChange={pick('is_active')}
                label={form.is_active ? 'Aktif' : 'Nonaktif'}
                hint={form.is_active ? 'Bisa dipilih di dokumen baru (UR, PR, PO, pengiriman).' : 'Tidak muncul di dokumen baru; data lama tetap tersimpan.'}
              />
              <Field label="Catatan (opsional)" error={errors.note?.[0]}>
                <textarea rows={2} value={form.note} maxLength={255} onChange={set('note')} placeholder="mis. simpan di rak atas" className={`${inputClass} resize-none`} />
              </Field>
            </FormSection>
          </form>
        </Modal>
      )}
    </Card>
  )
}
