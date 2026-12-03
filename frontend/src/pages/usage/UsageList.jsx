import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, Spinner } from '../../components/icons'
import { Alert, Badge, Button, Card, EmptyState, Field, LinkButton, PageHeader, Pager, Segmented, Table, inputClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { downloadFile, errorMessage, formatDate, formatDateTime, formatQty, todayISO } from '../../lib/format'
import { useApi, useLocations } from '../../lib/hooks'
import DateInput from '../../components/DateInput'

/** Senin–Minggu dari minggu yang memuat tanggal ini (sama dengan backend). */
function weekRange(iso) {
  const d = new Date(`${iso}T00:00:00`)
  const monday = new Date(d)
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const fmt = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  return [fmt(monday), fmt(sunday)]
}

/**
 * Filter periode / tanggal / lapangan. Dipakai untuk menyaring riwayat di bawahnya
 * sekaligus untuk cetak laporan pemakaian (PDF) satu hari atau satu minggu.
 */
function PrintPanel({ period, setPeriod, date, setDate, locationId, setLocationId, from, to }) {
  const fields = useLocations().filter((l) => l.type === 'field')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const print = async () => {
    setBusy(true)
    setError('')
    try {
      const qs = new URLSearchParams({ period, date, ...(locationId ? { location_id: locationId } : {}) })
      await downloadFile(`/usages/export/pdf?${qs}`, `pemakaian-${period}-${from}.pdf`)
    } catch (err) {
      setError(errorMessage(err, 'Gagal membuat PDF.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="mb-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Icon name="pdf" className="h-5 w-5 text-red-500" />
        Cetak laporan pemakaian
      </div>
      <Alert>{error}</Alert>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Periode">
          <Segmented options={[['harian', 'Harian'], ['mingguan', 'Mingguan']]} value={period} onChange={setPeriod} />
        </Field>
        <Field label={period === 'mingguan' ? 'Tanggal dalam minggu' : 'Tanggal'}>
          <div className="flex items-center gap-2">
            <DateInput value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            {date && (
              <Button variant="secondary" onClick={() => setDate('')} title="Tampilkan semua tanggal">
                Semua tanggal
              </Button>
            )}
          </div>
        </Field>
        {fields.length > 1 && (
          <Field label="Lapangan">
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className={inputClass}>
              <option value="">Semua lapangan</option>
              {fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </Field>
        )}
        <Button onClick={print} disabled={busy || !date} title={date ? undefined : 'Pilih tanggal untuk mencetak PDF'}>
          {busy ? <Spinner className="h-4 w-4" /> : <Icon name="pdf" className="h-4 w-4" />}
          {busy ? 'Membuat PDF...' : 'Print PDF'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {!date
          ? 'Menampilkan semua tanggal. Pilih tanggal untuk menyaring riwayat dan mencetak PDF.'
          : `${period === 'mingguan' ? `Minggu ${formatDate(from)} – ${formatDate(to)} (Senin–Minggu), dengan jumlah per hari.` : `Pemakaian tanggal ${formatDate(from)}.`} Berisi total per barang dan rincian tiap pemakaian.`}
      </p>
    </Card>
  )
}

/** Riwayat Pemakaian Harian + tombol untuk mencatat pemakaian baru (User / Operation di lapangan). */
export default function UsageList() {
  const { user } = useAuth()
  const canCreate = ['user', 'operation1'].includes(user.role)
  const hasField = (user.locations || []).some((l) => l.type === 'field')
  const [page, setPage] = useState(1)
  const [period, setPeriodState] = useState('harian')
  // Default: semua tanggal & semua lapangan; user yang memilih filternya.
  const [date, setDateState] = useState('')
  const [locationId, setLocationIdState] = useState('')
  const [from, to] = !date ? ['', ''] : period === 'mingguan' ? weekRange(date) : [date, date]
  // Ganti filter → kembali ke halaman 1.
  const withReset = (setter) => (v) => {
    setter(v)
    setPage(1)
  }
  const filters = {
    period,
    setPeriod: withReset(setPeriodState),
    date,
    setDate: withReset(setDateState),
    locationId,
    setLocationId: withReset(setLocationIdState),
    from,
    to,
  }
  const list = useApi('/usages', {
    page,
    ...(date ? { date_from: from, date_to: to } : {}),
    ...(locationId ? { location_id: locationId } : {}),
  })
  const emptyText = !date && !locationId
    ? 'Belum ada pemakaian.'
    : date
      ? `Tidak ada pemakaian pada ${period === 'mingguan' ? `minggu ${formatDate(from)} – ${formatDate(to)}` : `tanggal ${formatDate(from)}`}${locationId ? ' di lapangan ini' : ''}.`
      : 'Tidak ada pemakaian di lapangan ini.'

  const addButton = canCreate && hasField && (
    <LinkButton to="/usage/new">
      <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
      Catat Pemakaian Harian
    </LinkButton>
  )

  return (
    <div>
      <PageHeader
        title="Pemakaian Harian"
        subtitle={canCreate ? 'Riwayat barang & bahan yang terpakai di lapangan. Klik "Catat Pemakaian Harian" untuk menambah pemakaian baru.' : 'Riwayat pemakaian di lapangan.'}
      >
        {addButton}
      </PageHeader>

      {canCreate && !hasField && <Alert kind="warn">Akun Anda belum ditugaskan ke lapangan. Hubungi Admin.</Alert>}

      <PrintPanel {...filters} />

      <Card>
        <h2 className="mb-4 text-base font-semibold text-slate-900">Riwayat pemakaian</h2>
        {list.error && <Alert>Riwayat gagal dimuat: {list.error}</Alert>}

        {!list.loading && !list.error && list.data?.data?.length === 0 ? (
          <EmptyState icon="clipboard" hint={canCreate && hasField ? 'Pemakaian yang sudah dikonfirmasi akan muncul di sini.' : undefined}>
            {emptyText}
            {addButton && <div className="mt-4 flex justify-center">{addButton}</div>}
          </EmptyState>
        ) : (
          <Table
            loading={list.loading}
            rows={list.data?.data}
            empty={list.error ? '-' : emptyText}
            columns={[
              {
                label: 'Nomor',
                render: (u) => (
                  <Link to={`/usage/${u.id}`} className="link font-semibold whitespace-nowrap">
                    {u.number}
                  </Link>
                ),
              },
              { label: 'Tanggal', render: (u) => <span className="whitespace-nowrap">{formatDate(u.usage_date)}</span> },
              { label: 'Lapangan', render: (u) => u.location?.name },
              {
                label: 'Barang',
                render: (u) => (
                  <span className="text-slate-600">
                    <span className="font-medium text-slate-800">{u.items.length} barang</span>
                    <span className="block max-w-xs truncate text-xs text-slate-500" title={u.items.map((i) => `${i.name}: ${formatQty(i.quantity)} ${i.unit}`).join(', ')}>
                      {u.items.map((i) => `${i.name} ${formatQty(i.quantity)} ${i.unit}`).join(' · ')}
                    </span>
                  </span>
                ),
              },
              {
                label: 'Dicatat',
                render: (u) => (
                  <span className="block text-xs whitespace-nowrap text-slate-500">
                    <span className="block font-medium text-slate-700">{u.creator?.name}</span>
                    {formatDateTime(u.created_at)}
                  </span>
                ),
              },
              { label: 'Status', render: (u) => (u.cancelled_at ? <Badge tone="red">Dibatalkan</Badge> : <Badge tone="green">Tercatat</Badge>) },
              {
                label: '',
                className: 'text-right',
                render: (u) => (
                  <LinkButton to={`/usage/${u.id}`} variant="secondary" size="sm">
                    <Icon name="eye" className="h-4 w-4" />
                    Lihat Detail
                  </LinkButton>
                ),
              },
            ]}
          />
        )}
        <Pager meta={list.data?.meta} page={page} setPage={setPage} />
      </Card>
    </div>
  )
}
