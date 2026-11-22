import { Link } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Badge } from '../../components/ui'

/** Daftar lapangan bergaya kartu (sama seperti daftar gudang). Klik = buka detail stok lapangan. */
export default function FieldCards({ fields, linkTo, showWarehouse = false }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {fields.map((f) => (
        <li key={f.id}>
          <Link
            to={linkTo(f)}
            className="group flex h-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md"
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition ${
                f.is_active ? 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100' : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Icon name="field" className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className={`font-semibold ${f.is_active ? 'text-slate-900' : 'text-slate-400'}`}>{f.name}</span>
                {!f.is_active && <Badge>Nonaktif</Badge>}
              </span>
              <span className="mt-0.5 block truncate text-xs text-slate-500">
                {showWarehouse && f.parent ? `Gudang ${f.parent.name} · ` : ''}
                {f.address || 'Alamat belum diisi'}
              </span>
              <span className="mt-3 flex items-center justify-between gap-2">
                {f.users_count != null ? (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Icon name="users" className="h-3.5 w-3.5" />
                    {f.users_count} akun
                  </span>
                ) : (
                  <span />
                )}
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 transition group-hover:gap-1.5">
                  Buka
                  <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2} />
                </span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
