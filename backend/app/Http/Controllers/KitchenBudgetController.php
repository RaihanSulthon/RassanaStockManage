<?php

namespace App\Http\Controllers;

use App\Enums\LocationType;
use App\Enums\PoStatus;
use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Http\Controllers\Concerns\PresentsDocuments;
use App\Models\KitchenBudget;
use App\Models\Location;
use App\Models\UserRequest;
use App\Support\BudgetService;
use App\Support\DocumentExport;
use App\Support\Fmt;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Budget bulanan Kitchen per lapangan + rekap/laporan.
 *  - Admin menetapkan budget reguler (berlaku mulai bulan tertentu sampai diubah) atau nominal khusus satu bulan.
 *    Setiap penetapan disimpan sebagai riwayat (tidak ditimpa).
 *  - Admin, Purchasing & Finance melihat posisi budget dan laporannya. Kitchen/Operation/Logistic tidak punya akses.
 */
class KitchenBudgetController extends Controller
{
    use PresentsDocuments;

    private const MAX_MONTHS = 24;

    /** Posisi budget semua lapangan pada satu bulan (default bulan ini). */
    public function index(Request $request): JsonResponse
    {
        $this->authorizeView($request);
        $data = $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $month = BudgetService::month(isset($data['month']) ? $data['month'].'-01' : null);
        $report = $this->compute($month, $month, null);
        $budgets = KitchenBudget::with('setter:id,name')->orderByDesc('month')->orderByDesc('id')->get()->groupBy('field_id');

        $rows = collect($report['rows'])->map(function ($r) use ($budgets, $month) {
            $records = $budgets->get($r['field']['id'], collect());

            return [
                ...$r,
                'regular_record' => $this->record($records->first(fn ($b) => $b->type === KitchenBudget::REGULAR && $b->month->lte($month))),
                'override_record' => $this->record($records->first(fn ($b) => $b->type === KitchenBudget::OVERRIDE && $b->month->equalTo($month))),
            ];
        })->values();

        return response()->json(['data' => [
            'month' => $month->format('Y-m'),
            'rows' => $rows,
            'totals' => $report['totals'],
            'can_manage' => $request->user()->hasRole(Role::Admin),
        ]]);
    }

    /** Riwayat penetapan budget satu lapangan. */
    public function history(Request $request): JsonResponse
    {
        $this->authorizeView($request);
        $data = $request->validate(['field_id' => ['required', 'integer']]);

        $rows = KitchenBudget::with('setter:id,name')->where('field_id', $data['field_id'])
            ->orderByDesc('created_at')->orderByDesc('id')->get()->map(fn ($b) => $this->record($b));

        return response()->json(['data' => $rows]);
    }

    /** Admin menetapkan budget reguler (mulai bulan tertentu) atau nominal khusus satu bulan untuk satu lapangan. */
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasRole(Role::Admin), 403, 'Hanya Admin yang dapat menetapkan budget.');
        $data = $request->validate([
            'field_id' => ['required', 'integer', Rule::exists('locations', 'id')->where('type', LocationType::Field->value)],
            'type' => ['required', Rule::in([KitchenBudget::REGULAR, KitchenBudget::OVERRIDE])],
            'month' => ['required', 'date_format:Y-m'],
            'amount' => ['required', 'numeric', 'min:0', 'max:9999999999999'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], [
            'field_id.exists' => 'Lapangan tidak ditemukan.',
            'amount.required' => 'Isi nominal budget.',
            'month.required' => 'Pilih bulan.',
        ]);

        $budget = KitchenBudget::create([
            'field_id' => $data['field_id'],
            'type' => $data['type'],
            'month' => $data['month'].'-01',
            'amount' => round((float) $data['amount'], 2),
            'note' => $data['note'] ?? null,
            'set_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $this->record($budget->load('setter:id,name'))], 201);
    }

    /** Admin menghapus satu penetapan budget (koreksi salah input). */
    public function destroy(Request $request, KitchenBudget $kitchenBudget): JsonResponse
    {
        abort_unless($request->user()->hasRole(Role::Admin), 403, 'Hanya Admin yang dapat menghapus budget.');
        $kitchenBudget->delete();

        return response()->json(['message' => 'Penetapan budget dihapus.']);
    }

    /** Rekap budget & UR per bulan per lapangan dalam rentang bulan. */
    public function report(Request $request): JsonResponse
    {
        $this->authorizeView($request);
        [$from, $to, $fieldId] = $this->range($request);
        $report = $this->compute($from, $to, $fieldId);

        return response()->json(['data' => [
            'from' => $from->format('Y-m'),
            'to' => $to->format('Y-m'),
            ...$report,
            'requests' => $this->requests($from, $to, $fieldId),
        ]]);
    }

    public function export(Request $request, string $format)
    {
        $this->authorizeView($request);
        $this->exportFormat($format);
        [$from, $to, $fieldId] = $this->range($request);
        $report = $this->compute($from, $to, $fieldId);
        $requests = $this->requests($from, $to, $fieldId);
        $t = $report['totals'];
        $period = $from->equalTo($to) ? $from->translatedFormat('F Y') : $from->translatedFormat('F Y').' s/d '.$to->translatedFormat('F Y');

        $doc = (new DocumentExport('Rekap Budget Kitchen', 'rekap-budget-'.$from->format('Y-m').'-'.$to->format('Y-m')))
            ->meta('Periode', $period)
            ->meta('Lapangan', $fieldId ? (Location::find($fieldId)?->name ?? '-') : 'Semua lapangan')
            ->meta('Budget reguler', Fmt::money($t['regular']))
            ->meta('Additional budget', Fmt::money($t['additional']))
            ->meta('Total budget', Fmt::money($t['total']))
            ->meta('Terpakai (estimasi UR)', Fmt::money($t['used']))
            ->meta('Sisa', Fmt::money($t['remaining']))
            ->meta('UR diajukan', "{$t['ur_total']} UR (dalam budget {$t['ur_within']}, di luar budget {$t['ur_unbudget']})")
            ->meta('UR di luar budget', "disetujui {$t['ur_approved']}, ditolak {$t['ur_rejected']}, menunggu {$t['ur_pending']}")
            ->meta('Realisasi pembelian dari UR', 'Nilai PO '.Fmt::money($t['po_value']).' · diterima gudang '.Fmt::money($t['received_value']));

        $doc->table('Rekap per bulan & lapangan', [
            ['label' => 'Bulan'], ['label' => 'Lapangan'], ['label' => 'Budget Reguler', 'type' => 'money'], ['label' => 'Additional', 'type' => 'money'],
            ['label' => 'Total Budget', 'type' => 'money'], ['label' => 'Terpakai', 'type' => 'money'], ['label' => 'Sisa', 'type' => 'money'],
            ['label' => 'UR Diajukan', 'type' => 'int'], ['label' => 'Di Luar Budget', 'type' => 'int'], ['label' => 'Disetujui', 'type' => 'int'],
            ['label' => 'Ditolak', 'type' => 'int'], ['label' => 'Nilai PO', 'type' => 'money'], ['label' => 'Diterima Gudang', 'type' => 'money'],
        ], collect($report['rows'])->map(fn ($r) => [
            Carbon::parse($r['month'].'-01')->translatedFormat('M Y'), $r['field']['name'], $r['regular'], $r['additional'], $r['total'],
            $r['used'], $r['remaining'], $r['ur_total'], $r['ur_unbudget'], $r['ur_approved'], $r['ur_rejected'], $r['po_value'], $r['received_value'],
        ])->all(), [
            'TOTAL', null, $t['regular'], $t['additional'], $t['total'], $t['used'], $t['remaining'],
            $t['ur_total'], $t['ur_unbudget'], $t['ur_approved'], $t['ur_rejected'], $t['po_value'], $t['received_value'],
        ]);

        $doc->table('Daftar UR', [
            ['label' => 'No', 'type' => 'int'], ['label' => 'Nomor UR'], ['label' => 'Bulan'], ['label' => 'Lapangan'], ['label' => 'Dikirim'],
            ['label' => 'Budget'], ['label' => 'Status'], ['label' => 'Estimasi', 'type' => 'money'], ['label' => 'Additional', 'type' => 'money'],
            ['label' => 'PO'], ['label' => 'Nilai PO', 'type' => 'money'], ['label' => 'Diterima Gudang', 'type' => 'money'],
        ], collect($requests)->values()->map(fn ($r, $i) => [
            $i + 1, $r['number'], Carbon::parse($r['budget_month'].'-01')->translatedFormat('M Y'), $r['field'], Fmt::datetime($r['submitted_at']),
            $r['is_unbudget'] ? 'Di luar budget' : 'Dalam budget', $r['status_label'], $r['estimated_total'], $r['additional_budget'],
            $r['po_number'], $r['po_value'], $r['received_value'],
        ])->all());

        return $doc->note('Terpakai = estimasi nilai UR (harga master saat UR dikirim) yang lolos budget atau disetujui Admin. '
            .'Additional budget hanya berlaku di bulan pengajuan. Realisasi pembelian = PO (sudah disetujui Finance) dari PR yang dibuat untuk UR tersebut.')
            ->download($format, $request->user());
    }

    // ---------------------------------------------------------------------

    private function authorizeView(Request $request): void
    {
        abort_unless($request->user()->role->isPrivileged(), 403, 'Anda tidak memiliki akses ke budget Kitchen.');
    }

    /** @return array{0: Carbon, 1: Carbon, 2: ?int} */
    private function range(Request $request): array
    {
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m'],
            'to' => ['nullable', 'date_format:Y-m'],
            'field_id' => ['nullable', 'integer'],
        ]);
        $to = BudgetService::month(isset($data['to']) ? $data['to'].'-01' : null);
        $from = BudgetService::month(isset($data['from']) ? $data['from'].'-01' : $to->copy()->subMonths(5));
        if ($from->gt($to)) {
            throw ValidationException::withMessages(['from' => ['Bulan awal tidak boleh setelah bulan akhir.']]);
        }
        if ($from->diffInMonths($to) >= self::MAX_MONTHS) {
            throw ValidationException::withMessages(['from' => ['Rentang maksimal '.self::MAX_MONTHS.' bulan.']]);
        }

        return [$from, $to, isset($data['field_id']) ? (int) $data['field_id'] : null];
    }

    /**
     * Hitung rekap per (bulan, lapangan) dengan sedikit query: budget, agregat UR, dan realisasi PO.
     *
     * @return array{rows: array<int, array<string, mixed>>, totals: array<string, float|int>}
     */
    private function compute(Carbon $from, Carbon $to, ?int $fieldId): array
    {
        $fromD = $from->toDateString();
        $toD = $to->toDateString();
        $counted = array_map(fn ($s) => $s->value, BudgetService::COUNTED);

        $ur = DB::table('user_requests')->whereNotNull('budget_month')->whereBetween('budget_month', [$fromD, $toD])
            ->when($fieldId, fn ($q) => $q->where('field_id', $fieldId))
            ->groupBy('field_id', 'budget_month')
            ->selectRaw('field_id, budget_month,
                count(*) as ur_total,
                sum(case when is_unbudget then 0 else 1 end) as ur_within,
                sum(case when is_unbudget then 1 else 0 end) as ur_unbudget,
                sum(case when is_unbudget and status in (?, ?) then 1 else 0 end) as ur_approved,
                sum(case when status = ? then 1 else 0 end) as ur_rejected,
                sum(case when status = ? then 1 else 0 end) as ur_pending,
                coalesce(sum(estimated_total), 0) as submitted_value,
                coalesce(sum(case when status in (?, ?) then estimated_total else 0 end), 0) as used,
                coalesce(sum(case when status in (?, ?) then additional_budget else 0 end), 0) as additional',
                [...$counted, RequestStatus::Rejected->value, RequestStatus::PendingBudget->value, ...$counted, ...$counted])
            ->get()->keyBy(fn ($r) => $r->field_id.'|'.substr((string) $r->budget_month, 0, 7));

        $po = DB::table('user_requests as ur')
            ->join('purchase_requisitions as pr', 'pr.user_request_id', '=', 'ur.id')
            ->join('purchase_orders as po', 'po.purchase_requisition_id', '=', 'pr.id')
            ->join('purchase_order_items as poi', 'poi.purchase_order_id', '=', 'po.id')
            ->whereNotNull('ur.budget_month')->whereBetween('ur.budget_month', [$fromD, $toD])
            ->whereNotIn('po.status', [PoStatus::Draft->value, PoStatus::PendingApproval->value, PoStatus::Rejected->value])
            ->when($fieldId, fn ($q) => $q->where('ur.field_id', $fieldId))
            ->groupBy('ur.field_id', 'ur.budget_month')
            ->selectRaw('ur.field_id, ur.budget_month, coalesce(sum(poi.quantity * poi.unit_price), 0) as po_value,
                coalesce(sum(poi.quantity_received * poi.unit_price), 0) as received_value')
            ->get()->keyBy(fn ($r) => $r->field_id.'|'.substr((string) $r->budget_month, 0, 7));

        $usedFieldIds = $ur->pluck('field_id')->unique();
        $fields = Location::with('parent:id,name')->where('type', LocationType::Field->value)
            ->where(fn ($q) => $q->where('is_active', true)->orWhereIn('id', $usedFieldIds))
            ->when($fieldId, fn ($q) => $q->where('id', $fieldId))
            ->orderBy('name')->get();
        $budgets = KitchenBudget::whereIn('field_id', $fields->pluck('id'))->whereDate('month', '<=', $toD)
            ->orderByDesc('month')->orderByDesc('id')->get()->groupBy('field_id');

        $rows = [];
        for ($m = $from->copy(); $m->lte($to); $m->addMonth()) {
            $key = $m->format('Y-m');
            foreach ($fields as $f) {
                $records = $budgets->get($f->id, collect());
                $reg = $this->regularFrom($records, $m);
                $u = $ur->get("{$f->id}|{$key}");
                $p = $po->get("{$f->id}|{$key}");
                $additional = round((float) ($u->additional ?? 0), 2);
                $used = round((float) ($u->used ?? 0), 2);
                $total = round($reg['amount'] + $additional, 2);
                $rows[] = [
                    'month' => $key,
                    'field' => ['id' => $f->id, 'name' => $f->name, 'warehouse' => $f->parent?->name],
                    'regular' => round($reg['amount'], 2),
                    'regular_source' => $reg['source'],
                    'additional' => $additional,
                    'total' => $total,
                    'used' => $used,
                    'remaining' => round($total - $used, 2),
                    'ur_total' => (int) ($u->ur_total ?? 0),
                    'ur_within' => (int) ($u->ur_within ?? 0),
                    'ur_unbudget' => (int) ($u->ur_unbudget ?? 0),
                    'ur_approved' => (int) ($u->ur_approved ?? 0),
                    'ur_rejected' => (int) ($u->ur_rejected ?? 0),
                    'ur_pending' => (int) ($u->ur_pending ?? 0),
                    'submitted_value' => round((float) ($u->submitted_value ?? 0), 2),
                    'po_value' => round((float) ($p->po_value ?? 0), 2),
                    'received_value' => round((float) ($p->received_value ?? 0), 2),
                ];
            }
        }

        $sum = fn ($k) => collect($rows)->sum($k);
        $totals = [];
        foreach (['regular', 'additional', 'total', 'used', 'remaining', 'submitted_value', 'po_value', 'received_value'] as $k) {
            $totals[$k] = round((float) $sum($k), 2);
        }
        foreach (['ur_total', 'ur_within', 'ur_unbudget', 'ur_approved', 'ur_rejected', 'ur_pending'] as $k) {
            $totals[$k] = (int) $sum($k);
        }

        return ['rows' => $rows, 'totals' => $totals];
    }

    /** Sama dengan BudgetService::regular(), tetapi dari riwayat yang sudah dimuat (urut bulan & id menurun). */
    private function regularFrom(Collection $records, Carbon $month): array
    {
        $override = $records->first(fn ($b) => $b->type === KitchenBudget::OVERRIDE && $b->month->equalTo($month));
        if ($override) {
            return ['amount' => $override->amount, 'source' => KitchenBudget::OVERRIDE];
        }
        $regular = $records->first(fn ($b) => $b->type === KitchenBudget::REGULAR && $b->month->lte($month));

        return $regular ? ['amount' => $regular->amount, 'source' => KitchenBudget::REGULAR] : ['amount' => 0.0, 'source' => null];
    }

    /** Daftar UR (sudah dikirim) dalam rentang bulan beserta realisasi pembeliannya. */
    private function requests(Carbon $from, Carbon $to, ?int $fieldId): array
    {
        return UserRequest::query()
            ->with(['field:id,name', 'purchaseRequisition:id,user_request_id', 'purchaseRequisition.purchaseOrder.items'])
            ->whereNotNull('budget_month')->whereBetween('budget_month', [$from->toDateString(), $to->toDateString()])
            ->when($fieldId, fn ($q) => $q->where('field_id', $fieldId))
            ->orderBy('budget_month')->orderBy('id')->limit(500)->get()
            ->map(function (UserRequest $u) {
                $po = $u->purchaseRequisition?->purchaseOrder;
                $real = $po && ! in_array($po->status, [PoStatus::Draft, PoStatus::PendingApproval], true);

                return [
                    'id' => $u->id,
                    'number' => $u->number,
                    'budget_month' => $u->budget_month->format('Y-m'),
                    'field' => $u->field?->name,
                    'submitted_at' => $u->submitted_at,
                    'is_unbudget' => $u->is_unbudget,
                    'status' => $u->status->value,
                    'status_label' => $u->status->labelFor('ur'),
                    'estimated_total' => $u->estimated_total,
                    'additional_budget' => $u->additional_budget,
                    'po_number' => $po?->number,
                    'po_value' => $real ? round($po->items->sum(fn ($l) => $l->quantity * $l->unit_price), 2) : null,
                    'received_value' => $real ? round($po->items->sum(fn ($l) => $l->quantity_received * $l->unit_price), 2) : null,
                ];
            })->all();
    }

    private function record(?KitchenBudget $b): ?array
    {
        return $b ? [
            'id' => $b->id,
            'field_id' => $b->field_id,
            'type' => $b->type,
            'month' => $b->month->format('Y-m'),
            'amount' => $b->amount,
            'note' => $b->note,
            'set_by' => $b->relationLoaded('setter') ? $this->userRef($b->setter) : null,
            'created_at' => $b->created_at,
        ] : null;
    }
}
