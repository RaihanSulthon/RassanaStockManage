<?php

namespace App\Http\Controllers;

use App\Enums\LocationType;
use App\Enums\MovementType;
use App\Http\Controllers\Concerns\PresentsDocuments;
use App\Models\Location;
use App\Models\Usage;
use App\Support\DocumentExport;
use App\Support\Fmt;
use App\Support\LineItems;
use App\Support\StockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Catat Pemakaian Harian (Operation1 / User di lapangannya). Mengurangi saldo lapangan. */
class UsageController extends Controller
{
    use PresentsDocuments;

    public function index(Request $request): JsonResponse
    {
        $f = $this->dateFilters($request);
        $request->validate(['location_id' => ['nullable', 'integer']]);
        $actor = $request->user();
        $ids = $actor->visibleLocationIds();

        $usages = Usage::query()
            ->with(['location:id,name,type', 'creator:id,name', 'items.item:id,name,brand,unit,category,storage,nature,purpose'])
            ->when($ids !== null, fn ($q) => $q->whereIn('location_id', $ids))
            ->when($request->query('location_id'), fn ($q, $v) => $q->where('location_id', $v))
            ->when($f['date_from'] ?? null, fn ($q, $v) => $q->whereDate('usage_date', '>=', $v))
            ->when($f['date_to'] ?? null, fn ($q, $v) => $q->whereDate('usage_date', '<=', $v))
            ->orderByDesc('usage_date')->orderByDesc('id')
            ->paginate(15);

        return response()->json($this->paginated($usages, fn ($u) => $this->present($u)));
    }

    public function show(Usage $usage): JsonResponse
    {
        Gate::authorize('view', $usage);

        return response()->json(['data' => $this->present($usage->load(['location', 'creator', 'canceller', 'items.item', 'logs.user']), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', Usage::class);
        $actor = $request->user();
        $data = $request->validate([
            'location_id' => ['nullable', 'integer'],
            'usage_date' => ['required', 'date', 'before_or_equal:today', 'after_or_equal:'.now()->subDays(7)->toDateString()],
            'note' => ['nullable', 'string', 'max:1000'],
        ], [
            'usage_date.before_or_equal' => 'Tanggal pemakaian tidak boleh di masa depan.',
            'usage_date.after_or_equal' => 'Pemakaian hanya bisa dicatat maksimal 7 hari ke belakang.',
        ]);
        $items = LineItems::validate($request);

        $fields = Location::whereIn('id', $actor->assignedLocationIds())->where('type', LocationType::Field->value)->get();
        $field = ! empty($data['location_id']) ? $fields->firstWhere('id', $data['location_id']) : ($fields->count() === 1 ? $fields->first() : null);
        if (! $field) {
            throw ValidationException::withMessages(['location_id' => [$fields->isEmpty() ? 'Akun Anda belum ditugaskan ke lapangan. Hubungi Admin.' : 'Pilih lapangan.']]);
        }
        LineItems::assertWarehouse($items, $field->parent_id);

        $usage = DB::transaction(function () use ($data, $items, $actor, $field) {
            $usage = Usage::create([
                'location_id' => $field->id,
                'usage_date' => $data['usage_date'],
                'note' => $data['note'] ?? null,
                'created_by' => $actor->id,
            ]);
            $usage->items()->createMany($items);
            foreach ($items as $i => $line) {
                StockService::move($field->id, $line['item_id'], -$line['quantity'], MovementType::Usage,
                    $data['usage_date'], $usage, $actor, $line['note'], "items.{$i}.quantity");
            }
            $usage->addLog($actor, 'created', ['items' => count($items)]);

            return $usage;
        });

        return response()->json(['data' => $this->present($usage->load(['location', 'creator', 'items.item']))], 201);
    }

    /**
     * Laporan Pemakaian Harian (PDF) untuk satu hari atau satu minggu (Senin–Minggu).
     * Berisi total per barang (mingguan: dirinci per hari) dan rincian tiap pemakaian.
     * Pemakaian yang dibatalkan (data lama) tidak dihitung.
     */
    public function export(Request $request, string $format)
    {
        abort_unless($format === 'pdf', 404);
        $data = $request->validate([
            'period' => ['required', Rule::in(['harian', 'mingguan'])],
            'date' => ['required', 'date', 'before_or_equal:today'],
            'location_id' => ['nullable', 'integer'],
        ], ['date.before_or_equal' => 'Tanggal tidak boleh di masa depan.']);
        $actor = $request->user();
        $visible = $actor->visibleLocationIds();
        $location = null;
        if (! empty($data['location_id'])) {
            $location = Location::where('type', LocationType::Field->value)->findOrFail($data['location_id']);
            abort_unless($actor->canSeeLocation($location->id), 403, 'Anda tidak punya akses ke lapangan ini.');
        }
        [$from, $to] = StockService::periodRange($data['period'], $data['date']);

        $all = Usage::query()
            ->with(['location:id,name', 'creator:id,name', 'items.item:id,name,brand,unit,category,storage,nature,purpose'])
            ->when($location, fn ($q) => $q->where('location_id', $location->id))
            ->when(! $location && $visible !== null, fn ($q) => $q->whereIn('location_id', $visible))
            ->whereBetween('usage_date', [$from, $to])
            ->orderBy('usage_date')->orderBy('id')
            ->get();
        $usages = $all->whereNull('cancelled_at')->values();
        $cancelled = $all->count() - $usages->count();
        $weekly = $data['period'] === 'mingguan';
        $days = $weekly ? collect(range(0, 6))->map(fn ($d) => Carbon::parse($from)->addDays($d)) : collect();
        $multiField = $usages->pluck('location_id')->unique()->count() > 1;

        // 1. Total per barang (per lapangan bila lebih dari satu), mingguan dirinci per hari.
        $lines = $usages->flatMap(fn ($u) => $u->items->map(fn ($l) => [
            'field' => $u->location->name, 'date' => $u->usage_date->toDateString(), 'item' => $l->item, 'qty' => (float) $l->quantity,
        ]));
        $totals = $lines->groupBy(fn ($l) => $l['field'].'|'.$l['item']->id)
            ->sortBy(fn ($g) => [$g->first()['field'], $g->first()['item']->category->value, mb_strtolower($g->first()['item']->label)])
            ->values();
        $columns = [
            ['label' => 'No', 'type' => 'int'],
            ...($multiField ? [['label' => 'Lapangan']] : []),
            ['label' => 'Barang'], ['label' => 'Jenis'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'],
            ...$days->map(fn ($d) => ['label' => self::DAYS[$d->dayOfWeekIso - 1].' '.$d->format('d/m'), 'type' => 'qty'])->all(),
            ['label' => $weekly ? 'Total' : 'Jumlah dipakai', 'type' => 'qty'],
        ];
        $rows = $totals->map(function ($g, $i) use ($multiField, $days) {
            $item = $g->first()['item'];

            return [
                $i + 1,
                ...($multiField ? [$g->first()['field']] : []),
                $item->label, $item->category->label(), $item->storageText(), $item->unit,
                ...$days->map(fn ($d) => ($q = $g->where('date', $d->toDateString())->sum('qty')) ? $q : null)->all(),
                $g->sum('qty'),
            ];
        })->all();

        $periodText = $from === $to ? Fmt::date($from) : Fmt::date($from).' s/d '.Fmt::date($to);
        $doc = (new DocumentExport(
            'Laporan Pemakaian '.($weekly ? 'Mingguan' : 'Harian'),
            'pemakaian-'.($weekly ? 'mingguan' : 'harian').'-'.($location ? Str::slug($location->name).'-' : '')."{$from}",
        ))
            ->meta('Lapangan', $location?->name ?? ($visible === null ? 'Semua lapangan' : ($usages->pluck('location.name')->unique()->join(', ') ?: '-')))
            ->meta('Periode', $weekly ? 'Mingguan (Senin–Minggu)' : 'Harian')
            ->meta('Tanggal', $periodText)
            ->meta('Jumlah pemakaian', $usages->count().' pemakaian · '.$totals->count().' barang')
            ->table('Total pemakaian per barang', $columns, $rows);

        // 2. Rincian tiap pemakaian.
        foreach ($usages as $u) {
            $doc->table(
                "{$u->number} · ".Fmt::date($u->usage_date)." · {$u->location->name} · dicatat {$u->creator?->name}".($u->note ? " · Catatan: {$u->note}" : ''),
                [['label' => 'No', 'type' => 'int'], ['label' => 'Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'], ['label' => 'Jumlah', 'type' => 'qty'], ['label' => 'Catatan']],
                $u->items->values()->map(fn ($l, $i) => [$i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $l->quantity, $l->note])->all(),
            );
        }
        if ($usages->isEmpty()) {
            $doc->note('Tidak ada pemakaian yang tercatat pada periode ini.');
        }
        if ($cancelled) {
            $doc->note("{$cancelled} pemakaian yang dibatalkan tidak dihitung dalam laporan ini.");
        }

        return $doc->download($format, $actor);
    }

    private const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

    /**
     * Pemakaian tidak bisa dibatalkan. cancelled_at/canceller tetap dikirim agar pemakaian
     * yang dibatalkan sebelum fitur ini dihapus tetap tampil dengan status yang benar.
     */
    private function present(Usage $u, bool $full = false): array
    {
        return [
            'id' => $u->id,
            'number' => $u->number,
            'location' => $this->locationRef($u->location),
            'usage_date' => $u->usage_date->toDateString(),
            'note' => $u->note,
            'creator' => $this->userRef($u->creator),
            'cancelled_at' => $u->cancelled_at,
            'canceller' => $u->relationLoaded('canceller') ? $this->userRef($u->canceller) : null,
            'created_at' => $u->created_at,
            'items' => $u->items->map(fn ($l) => $this->line($l, ['quantity' => $l->quantity]))->values(),
            ...($full ? ['logs' => $this->logs($u)] : []),
        ];
    }
}
