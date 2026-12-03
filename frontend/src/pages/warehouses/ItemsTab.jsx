import { useState } from 'react'
import { Icon } from '../../components/icons'
import { Alert, Badge, Button, Card, EmptyState, Field, Modal, SearchInput, Segmented, Table, inputClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import api from '../../lib/api'
import { UNITS, errorMessage, formatMoney, formatQty } from '../../lib/format'
import { useApi, useDebounced } from '../../lib/hooks'
import { NATURES, PURPOSES, STORAGES } from '../../lib/items'
import { canManageWarehouse, isPrivileged } from '../../lib/roles'
import { toast } from '../../lib/toast'
import { confirmDialog } from '../../lib/dialog'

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

/**
 * Barang & bahan milik gudang ini, dengan min/max dan harga acuan khusus gudang ini.
 * Form menyesuaikan jenis: Bahan punya isian tambahan Penyimpanan, Sifat, dan Peruntukan.
 * Kelola: Admin/Purchasing/Finance (dengan harga) dan Logistic gudang ini (tanpa harga).
 */
export default function ItemsTab({ warehouse, onChanged }) {
  const { user } = useAuth()
  const canManage = canManageWarehouse(user.role)
  const canPrice = isPrivileged(user.role)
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
      if (modal.id) delete payload.initial_stock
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
  const uniq = (list) => [...new Map(list.filter(Boolean).map((v) => [norm(v), v])).values()]

  const select = (key, options, placeholder) => (
    <select value={form[key]} onChange={set(key)} className={inputClass}>
      <option value="">{placeholder}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
  const numberInput = (key, placeholder) => (
    <input type="number" min="0" step="any" value={form[key]} onChange={set(key)} placeholder={placeholder} className={inputClass} />
  )
  const unitSuffix = form.unit.trim() ? ` (${form.unit.trim()})` : ''

  // Isian yang urutannya berbeda antara Barang dan Bahan.
  const quantityField = !modal?.id && (
    <Field label={req(`Quantity${unitSuffix}`)} error={errors.initial_stock?.[0]}>
      {numberInput('initial_stock', '0')}
    </Field>
  )
  const priceField = canPrice && (
    <Field label={req('Harga satuan (Rp)')} error={errors.price?.[0]}>
      {numberInput('price')}
    </Field>
  )
  const minMax = (
    <div className="grid grid-cols-2 gap-3">
      <Field label={req(`Stok minimal${unitSuffix}`)} error={errors.min_stock?.[0]}>{numberInput('min_stock')}</Field>
      <Field label={req(`Stok maksimal${unitSuffix}`)} error={errors.max_stock?.[0]}>{numberInput('max_stock')}</Field>
    </div>
  )
  const unitField = (
    <Field label={req('Satuan')} error={errors.unit?.[0]}>
      <input list="units" value={form.unit} maxLength={30} onChange={set('unit')} disabled={!!sibling} placeholder="kg, liter, pcs..." className={inputClass} />
    </Field>
  )
  const pair = (a, b) => (a && b ? <div className="grid grid-cols-2 gap-3">{a}{b}</div> : a || b)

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
        <EmptyState icon="box" hint="Quantity (stok saat ini) langsung diisi saat menambahkan barang atau bahan.">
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
        <Modal title={`${modal.id ? 'Edit' : 'Tambah'} ${noun} · Gudang ${warehouse.name}`} onClose={() => setModal(null)}>
          <Alert>{errors.general?.[0]}</Alert>
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          <datalist id="item-names">{uniq(others.filter((i) => i.category === form.category).map((i) => i.name)).map((n) => <option key={n} value={n} />)}</datalist>
          <datalist id="item-brands">{uniq(['Tanpa merek', ...others.map((i) => i.brand)]).map((b) => <option key={b} value={b} />)}</datalist>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <Field label="Jenis" error={errors.category?.[0]}>
              <Segmented options={[['bahan', 'Bahan'], ['barang', 'Barang']]} value={form.category} onChange={(v) => setForm({ ...form, category: v })} />
            </Field>

            <Field label={req(`Nama ${noun.toLowerCase()}`)} error={errors.name?.[0]}>
              <input autoFocus list="item-names" value={form.name} maxLength={150} onChange={setName} placeholder={isBahan ? 'mis. Beras' : 'mis. Kotak Makan'} className={inputClass} />
              {sibling && (
                <p className={`mt-1.5 text-xs ${sibling.category === form.category ? 'text-slate-500' : 'font-medium text-amber-600'}`}>
                  {sibling.category === form.category
                    ? `Sudah ada${siblingBrands.length ? ` dengan brand ${siblingBrands.join(', ')}` : ''}. Satuan mengikuti: ${sibling.unit}.`
                    : `"${sibling.name}" di gudang ini tercatat sebagai ${sibling.category_label}. Ganti Jenis di atas.`}
                </p>
              )}
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={req('Nama brand')} error={errors.brand?.[0]}>
                <input list="item-brands" value={form.brand} maxLength={100} onChange={set('brand')} placeholder='mis. Bango, atau "Tanpa merek"' className={inputClass} />
              </Field>
              <Field label={req('Asal barang')} error={errors.origin?.[0]}>
                {select('origin', [['lokal', 'Lokal'], ['impor', 'Impor']], 'Pilih asal...')}
              </Field>
            </div>

            {isBahan ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={req('Penyimpanan')} error={errors.storage?.[0]}>{select('storage', STORAGES, 'Pilih penyimpanan...')}</Field>
                  <Field label={req('Sifat bahan')} error={errors.nature?.[0]}>{select('nature', NATURES, 'Pilih sifat...')}</Field>
                  <Field label={req('Peruntukan')} error={errors.purpose?.[0]}>{select('purpose', PURPOSES, 'Pilih peruntukan...')}</Field>
                  {unitField}
                </div>
                {pair(quantityField, priceField)}
                {minMax}
              </>
            ) : (
              <>
                {pair(unitField, quantityField)}
                {minMax}
                {priceField}
              </>
            )}
            {!modal.id ? (
              <p className="-mt-2 text-xs text-slate-500">Quantity = jumlah yang ada di gudang sekarang (isi 0 bila belum ada). Dicatat sebagai mutasi &quot;Saldo awal&quot;; perubahan berikutnya lewat tab Stok → Ubah Stok.</p>
            ) : null}

            <Field label="Catatan (opsional)" error={errors.note?.[0]}>
              <input value={form.note} maxLength={255} onChange={set('note')} className={inputClass} />
            </Field>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
              <input type="checkbox" checked={form.is_active} onChange={set('is_active')} />
              Aktif (bisa dipilih di dokumen baru)
            </label>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button variant="secondary" onClick={() => setModal(null)}>Batal</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  )
}
