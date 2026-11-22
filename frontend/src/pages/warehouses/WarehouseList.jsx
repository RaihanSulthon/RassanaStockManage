import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Icon } from "../../components/icons";
import { Alert, Badge, Button, Card, EmptyState, Loading, PageHeader, SearchInput, Segmented } from "../../components/ui";
import { useAuth } from "../../context/AuthContext";
import { useApi, useDebounced } from "../../lib/hooks";
import { isPrivileged } from "../../lib/roles";
import LocationFormModal from "./LocationFormModal";

const PER_PAGE = 10;

const inactiveBadge = (row) =>
  !row.is_active ? <Badge className="ml-2">Nonaktif</Badge> : null;

/**
 * Menu Gudang: pilih gudang dulu, lalu kelola stok, barang & harga, vendor, dan lapangan di dalamnya.
 * Admin/Purchasing/Finance melihat semua gudang; Logistic hanya gudang yang ditugaskan.
 */
export default function WarehouseList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user.role === "admin";
  const privileged = isPrivileged(user.role);
  const { data, loading, error, reload } = useApi("/locations", { all: 1 });
  const all = useMemo(() => data?.data || [], [data]);

  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim().toLowerCase(), 200);
  const [status, setStatus] = useState("active"); // active | inactive | all
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const warehouses = all.filter((l) => l.type === "warehouse");
  const fieldsOf = (wid) =>
    all.filter((l) => l.type === "field" && l.parent_id === wid);
  const statusOk = (l) =>
    status === "all" || (status === "active" ? l.is_active : !l.is_active);
  const matches = (l) =>
    !q ||
    l.name.toLowerCase().includes(q) ||
    (l.address || "").toLowerCase().includes(q);

  // Logistic dengan satu gudang langsung masuk ke gudangnya.
  if (!privileged && data && warehouses.length === 1)
    return <Navigate to={`/warehouses/${warehouses[0].id}`} replace />;

  // Pencarian juga melihat nama lapangan, supaya gudang tempat lapangan itu berada ikut ketemu.
  const rows = warehouses
    .filter(statusOk)
    .map((w) => {
      const fields = fieldsOf(w.id);
      const fieldHits = q && !matches(w) ? fields.filter(matches) : [];
      return {
        w,
        fields,
        fieldHits,
        visible: matches(w) || fieldHits.length > 0,
      };
    })
    .filter((r) => r.visible);

  const lastPage = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const current = Math.min(page, lastPage);
  const pageRows = rows.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  return (
    <div>
      <PageHeader
        title="Gudang"
        subtitle={
          isAdmin
            ? "Buat gudang terlebih dahulu, lalu buka gudang untuk mengelola stok, barang & harga, vendor, dan lapangannya."
            : "Pilih gudang untuk melihat stok, barang, vendor, dan lapangan di dalamnya."
        }
      >
        {isAdmin && (
          <Button onClick={() => setCreating(true)}>
            <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} />
            Gudang
          </Button>
        )}
      </PageHeader>

      <Card>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <SearchInput
            placeholder="Cari gudang / lapangan / alamat..."
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
            className="w-full sm:w-72"
          />
          <Segmented
            options={[
              ["active", "Aktif"],
              ["inactive", "Nonaktif"],
              ["all", "Semua"],
            ]}
            value={status}
            onChange={(v) => (setStatus(v), setPage(1))}
          />
          <span className="text-sm font-medium text-slate-500 sm:ml-auto">
            {warehouses.length} gudang
          </span>
        </div>

        <Alert>{error}</Alert>

        {loading && !data ? (
          <Loading />
        ) : warehouses.length === 0 ? (
          <EmptyState icon="warehouse">
            {isAdmin ? (
              <>
                Belum ada gudang. Mulai dengan{" "}
                <button
                  className="link"
                  onClick={() => setCreating(true)}
                >
                  menambah gudang
                </button>
                .
              </>
            ) : (
              "Akun Anda belum ditugaskan ke gudang. Hubungi Admin."
            )}
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState icon="search">Tidak ada gudang yang cocok.</EmptyState>
        ) : (
          <>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {pageRows.map(({ w, fields, fieldHits }) => (
                <li key={w.id}>
                  <Link
                    to={`/warehouses/${w.id}`}
                    className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md"
                  >
                    <span className="mb-4 flex items-start gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${w.is_active ? "bg-brand-50 text-brand-600 group-hover:bg-brand-100" : "bg-slate-100 text-slate-400"}`}
                      >
                        <Icon name="warehouse" className="h-5.5 w-5.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`font-semibold ${w.is_active ? "text-slate-900" : "text-slate-400"}`}
                        >
                          {w.name}
                        </span>
                        {inactiveBadge(w)}
                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                          {w.address || "Alamat belum diisi"}
                        </span>
                        {fieldHits.length > 0 && (
                          <span className="mt-1 block truncate text-xs font-medium text-brand-700">
                            Lapangan cocok:{" "}
                            {fieldHits.map((f) => f.name).join(", ")}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="mt-auto flex items-end gap-2 border-t border-slate-100 pt-3">
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1">
                        <Icon name="box" className="h-3.5 w-3.5 text-slate-400" />
                        {w.items_count ?? 0} barang
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1">
                        <Icon name="field" className="h-3.5 w-3.5 text-slate-400" />
                        {fields.length} lapangan
                      </span>
                      {privileged ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1">
                          <Icon name="truck" className="h-3.5 w-3.5 text-slate-400" />
                          {w.vendors_count ?? 0} vendor
                        </span>
                      ) : (
                        ""
                      )}
                    </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-600 transition group-hover:gap-1.5">
                        Buka
                        <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2} />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {lastPage > 1 && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm text-slate-500">
                <span>
                  Halaman <b className="font-semibold text-slate-700">{current}</b> dari <b className="font-semibold text-slate-700">{lastPage}</b> · {rows.length} gudang
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={current <= 1}
                    onClick={() => setPage(current - 1)}
                  >
                    <Icon name="chevronLeft" className="h-4 w-4" strokeWidth={2} />
                    Sebelumnya
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={current >= lastPage}
                    onClick={() => setPage(current + 1)}
                  >
                    Berikutnya
                    <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2} />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {creating && (
        <LocationFormModal
          type="warehouse"
          onClose={() => setCreating(false)}
          onSaved={(w) => {
            setCreating(false);
            reload();
            // Langsung ke gudang baru supaya bisa lanjut menambah barang & lapangan.
            if (w?.id) navigate(`/warehouses/${w.id}?tab=barang`);
          }}
        />
      )}
    </div>
  );
}
