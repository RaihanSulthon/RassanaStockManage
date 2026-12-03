import { useCallback, useEffect, useState } from 'react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { MANAGEABLE_ROLES, ROLE_LABELS } from '../lib/roles'
import { useLocations } from '../lib/hooks'
import { toast } from '../lib/toast'
import { initials } from '../lib/format'
import { Icon } from '../components/icons'
import { Alert, Button, Card, EmptyState, Field, Loading, Modal, PageHeader, SearchInput, inputClass, selectSmClass, thClass } from '../components/ui'
import { alertDialog, confirmDialog } from '../lib/dialog'

// Warna label role (hanya tampilan)
const ROLE_STYLE = {
  admin: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  purchasing: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  finance: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  logistic: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  operation1: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  user: 'bg-rose-50 text-rose-700 ring-rose-600/20',
}

const emptyForm = { name: '', email: '', password: '', role: 'user', location_ids: [] }

export default function Users() {
  const { user: me } = useAuth()
  const roleOptions = MANAGEABLE_ROLES[me.role]
  const allLocations = useLocations()

  const [users, setUsers] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('') // '' = semua role
  const [locationFilter, setLocationFilter] = useState('')
  const [roleCounts, setRoleCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  const [modal, setModal] = useState(null) // { mode: 'create' | 'edit', id? }
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  // Debounce pencarian
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setPageError('')
    try {
      const res = await api.get('/users', {
        params: { page, search: debouncedSearch, role: roleFilter || undefined, location_id: locationFilter || undefined },
      })
      setUsers(res.data.data)
      setMeta(res.data.meta)
      setRoleCounts(res.data.role_counts || {})
    } catch (err) {
      setPageError(err.response?.data?.message || 'Gagal memuat data user.')
    } finally {
      setLoading(false)
    }
  }, [page, debouncedSearch, roleFilter, locationFilter])

  const totalCount = Object.values(roleCounts).reduce((a, b) => a + b, 0)
  const warehouses = allLocations.filter((l) => l.type === 'warehouse')
  const changeRole = (r) => {
    setRoleFilter(r)
    setPage(1)
  }
  const resetFilters = () => {
    setSearch('')
    setRoleFilter('')
    setLocationFilter('')
    setPage(1)
  }
  const filtered = roleFilter || locationFilter || search

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const openCreate = () => {
    setForm({ ...emptyForm, role: 'user' })
    setErrors({})
    setModal({ mode: 'create' })
  }

  const openEdit = (u) => {
    setForm({ name: u.name, email: u.email, password: '', role: u.role, location_ids: (u.locations || []).map((l) => l.id) })
    setErrors({})
    setModal({ mode: 'edit', id: u.id })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      if (modal.mode === 'create') {
        await api.post('/users', form)
      } else {
        const payload = { ...form }
        if (!payload.password) delete payload.password
        await api.put(`/users/${modal.id}`, payload)
      }
      toast(modal.mode === 'create' ? 'User ditambahkan.' : 'Perubahan user tersimpan.')
      setModal(null)
      fetchUsers()
    } catch (err) {
      if (err.response?.status === 422) setErrors(err.response.data.errors || {})
      else setErrors({ general: [err.response?.data?.message || 'Terjadi kesalahan.'] })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (u) => {
    const ok = await confirmDialog({
      title: 'Hapus user?',
      message: <>Akun <b className="font-semibold text-slate-800">{u.name}</b> ({u.email}) akan dihapus dan tidak bisa login lagi.</>,
      tone: 'danger',
      icon: 'trash',
      confirmText: 'Ya, hapus user',
    })
    if (!ok) return
    try {
      await api.delete(`/users/${u.id}`)
      toast(`User "${u.name}" dihapus.`)
      fetchUsers()
    } catch (err) {
      alertDialog({
        title: 'User tidak bisa dihapus',
        message: err.response?.data?.errors?.role?.[0] || err.response?.data?.errors?.user?.[0] || err.response?.data?.message || 'Gagal menghapus user.',
      })
    }
  }

  const fieldError = (name) => errors[name]?.[0]

  return (
    <div>
      <PageHeader title="Kelola User" subtitle="Tambah akun, atur role, dan tugaskan setiap akun ke gudang atau lapangan.">
        <Button onClick={openCreate}>
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
          Tambah User
        </Button>
      </PageHeader>

      <Card>
        {/* Filter: tab role (urut sesuai alur kerja) + lokasi */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {[['', 'Semua', totalCount], ...Object.keys(ROLE_LABELS).map((r) => [r, ROLE_LABELS[r], roleCounts[r] ?? 0])].map(([value, label, count]) => (
            <button
              key={value || 'all'}
              onClick={() => changeRole(value)}
              className={`inline-flex items-center gap-1.5 rounded-full py-1 pr-1.5 pl-3 text-sm font-medium transition ${
                roleFilter === value ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/25' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {label}
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-semibold ${
                  roleFilter === value ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
          <SearchInput placeholder="Cari nama / email..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-72" />
          <select
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value)
              setPage(1)
            }}
            className={`${selectSmClass} min-w-0 max-w-full`}
          >
            <option value="">Semua lokasi</option>
            {warehouses.map((w) => (
              <optgroup key={w.id} label={`Gudang ${w.name}`}>
                <option value={w.id}>Gudang {w.name} + semua lapangannya</option>
                {allLocations
                  .filter((l) => l.type === 'field' && l.parent?.id === w.id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>— {l.name}</option>
                  ))}
              </optgroup>
            ))}
          </select>
          {filtered && (
            <button onClick={resetFilters} className="inline-flex items-center gap-1 text-sm link">
              <Icon name="x" className="h-4 w-4" strokeWidth={2} />
              Reset filter
            </button>
          )}
        </div>

        <Alert>{pageError}</Alert>

        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className={thClass}>Nama</th>
                <th className={thClass}>Email</th>
                <th className={thClass}>Role</th>
                <th className={thClass}>Lokasi</th>
                <th className={`${thClass} text-right`}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5}>
                    <Loading />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon="users">{filtered ? 'Tidak ada user yang cocok dengan filter.' : 'Tidak ada data.'}</EmptyState>
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/70">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-100 to-slate-200 text-xs font-bold text-slate-600">
                          {initials(u.name)}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {u.name} {u.id === me.id && <span className="ml-1 rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700">Anda</span>}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600">{u.email}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ROLE_STYLE[u.role] || 'bg-slate-100 text-slate-700 ring-slate-500/20'}`}>
                        {u.role_label}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {u.locations?.length ? (
                        u.locations.map((l) => l.name).join(', ')
                      ) : ['logistic', 'operation1', 'user'].includes(u.role) ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                          <Icon name="warning" className="h-4 w-4" />
                          Belum ditugaskan
                        </span>
                      ) : (
                        <span className="text-slate-400">Semua lokasi</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {u.can?.update && (
                          <button onClick={() => openEdit(u)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-brand-600 transition hover:bg-brand-50 hover:text-brand-800">
                            <Icon name="pencil" className="h-4 w-4" />
                            Edit
                          </button>
                        )}
                        {u.can?.delete && (
                          <button onClick={() => handleDelete(u)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-red-600 transition hover:bg-red-50 hover:text-red-800">
                            <Icon name="trash" className="h-4 w-4" />
                            Hapus
                          </button>
                        )}
                        {!u.can?.update && !u.can?.delete && <span className="text-slate-400">-</span>}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm text-slate-500">
          <span>
            Halaman <b className="font-semibold text-slate-700">{meta.current_page}</b> dari <b className="font-semibold text-slate-700">{meta.last_page}</b>
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <Icon name="chevronLeft" className="h-4 w-4" strokeWidth={2} />
              Sebelumnya
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>
              Berikutnya
              <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2} />
            </Button>
          </div>
        </div>
      </Card>

      {modal && (
        <Modal title={modal.mode === 'create' ? 'Tambah User' : 'Edit User'} onClose={() => setModal(null)}>
          <form onSubmit={handleSave} className="space-y-4">
            <Alert>{errors.general?.[0]}</Alert>

            <Field label="Nama" error={fieldError('name')}>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>

            <Field label="Email" error={fieldError('email')}>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>

            <Field
              label={
                <>
                  Password {modal.mode === 'edit' && <span className="font-normal text-slate-400">(kosongkan jika tidak diubah)</span>}
                </>
              }
              error={fieldError('password')}
            >
              <input
                type="password"
                required={modal.mode === 'create'}
                minLength={8}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className={inputClass}
              />
            </Field>

            <Field label="Role" error={fieldError('role')}>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, location_ids: [] })} className={inputClass}>
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>

            {['logistic', 'operation1'].includes(form.role) && (
              <Field label={form.role === 'logistic' ? 'Gudang yang dikelola' : 'Lapangan yang ditangani'} error={fieldError('location_ids')}>
                <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg border border-slate-300 p-1.5">
                  {allLocations
                    .filter((l) => l.type === (form.role === 'logistic' ? 'warehouse' : 'field'))
                    .map((l) => (
                      <label
                        key={l.id}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition ${
                          form.location_ids.includes(l.id) ? 'bg-brand-50 text-brand-900' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={form.location_ids.includes(l.id)}
                          onChange={(e) =>
                            setForm({ ...form, location_ids: e.target.checked ? [...form.location_ids, l.id] : form.location_ids.filter((x) => x !== l.id) })
                          }
                        />
                        <span className="font-medium">{l.name}</span>
                        {l.parent && <span className="text-xs text-slate-400">(Gudang {l.parent.name})</span>}
                      </label>
                    ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {form.role === 'logistic'
                    ? 'Logistic mengelola stok, barang, penerimaan vendor, dan pengiriman ke lapangan untuk gudang ini.'
                    : 'Operation hanya melihat lapangan ini; tidak bisa melihat stok gudang.'}
                </p>
              </Field>
            )}
            {form.role === 'user' && (
              <Field label="Lapangan" error={fieldError('location_ids')}>
                <select
                  value={form.location_ids[0] || ''}
                  onChange={(e) => setForm({ ...form, location_ids: e.target.value ? [Number(e.target.value)] : [] })}
                  className={inputClass}
                >
                  <option value="">— Belum ditugaskan —</option>
                  {allLocations.filter((l) => l.type === 'field').map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} {l.parent ? `(Gudang ${l.parent.name})` : ''}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button variant="secondary" onClick={() => setModal(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
