<?php

namespace App\Http\Controllers;

use App\Enums\LocationType;
use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Http\Controllers\Concerns\PresentsDocuments;
use App\Models\Location;
use App\Models\User;
use App\Models\UserRequest;
use App\Support\BudgetService;
use App\Support\DocumentExport;
use App\Support\Fmt;
use App\Support\LineItems;
use App\Support\Notifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * UR (User Request): Kitchen/User (lapangan) -> Logistic (gudang induk). Operation1 bisa memantau progresnya.
 * Saat dikirim, nilai UR diestimasi dari harga master barang dan dibandingkan dengan sisa budget bulanan lapangan:
 *  - masih muat : langsung ke Logistic;
 *  - melebihi   : dikirim sebagai Unbudget Request ke Admin. Disetujui -> tambahan anggaran sebesar kekurangannya
 *                 (hanya untuk bulan itu) lalu diteruskan ke Logistic; ditolak -> UR selesai sebagai riwayat.
 * Kitchen & Operation tidak pernah melihat harga, estimasi, maupun nominal budget (hanya status dalam / di luar budget).
 */
class UserRequestController extends Controller
{
    use PresentsDocuments;

    public function index(Request $request): JsonResponse
    {
        $f = $this->dateFilters($request);
        $actor = $request->user();
        $search = trim((string) ($f['search'] ?? ''));

        $query = UserRequest::query()
            ->with(['field:id,name,type', 'warehouse:id,name,type', 'creator:id,name', 'purchaseRequisition:id,user_request_id,number,status',
                'purchaseRequisition.purchaseOrder:id,purchase_requisition_id,status', 'transfers:id,user_request_id,status'])
            ->withCount('items');

        match (true) {
            $actor->hasRole(Role::User) => $query->whereIn('field_id', $actor->assignedLocationIds()),
            $actor->hasRole(Role::Logistic) => $query->whereIn('warehouse_id', $actor->assignedLocationIds())
                ->whereIn('status', [RequestStatus::Submitted->value, RequestStatus::Processed->value]),
            $actor->hasRole(Role::Operation1) => $query->whereIn('field_id', $actor->assignedLocationIds())
                ->where('status', '!=', RequestStatus::Draft->value),
            default => $query->where('status', '!=', RequestStatus::Draft->value),
        };

        $urs = $query
            ->when($f['status'] ?? null, fn ($q, $v) => $q->whereProgress($v))
            ->when($f['date_from'] ?? null, fn ($q, $v) => $q->whereDate('created_at', '>=', $v))
            ->when($f['date_to'] ?? null, fn ($q, $v) => $q->whereDate('created_at', '<=', $v))
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('number', 'ilike', "%{$search}%")
                ->orWhereHas('items.item', fn ($i) => $i->where('name', 'ilike', "%{$search}%"))))
            ->orderByDesc('id')
            ->paginate(15);

        return response()->json($this->paginated($urs, fn ($ur) => $this->present($ur, $actor, false)));
    }

    public function show(Request $request, UserRequest $userRequest): JsonResponse
    {
        Gate::authorize('view', $userRequest);

        return response()->json(['data' => $this->present($this->load($userRequest), $request->user())]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', UserRequest::class);
        $actor = $request->user();
        $data = $this->validated($request);
        $field = $this->field($actor, $data['field_id'] ?? null);
        LineItems::assertWarehouse($data['items'], $field->parent_id);

        $ur = DB::transaction(function () use ($data, $field, $actor) {
            $ur = UserRequest::create([
                'field_id' => $field->id,
                'warehouse_id' => $field->parent_id,
                'needed_date' => $data['needed_date'] ?? null,
                'note' => $data['note'] ?? null,
                'status' => RequestStatus::Draft,
                'created_by' => $actor->id,
            ]);
            $ur->items()->createMany($data['items']);
            $ur->addLog($actor, 'created', ['items' => count($data['items'])]);

            return $ur;
        });

        return response()->json(['data' => $this->present($this->load($ur), $actor)], 201);
    }

    public function update(Request $request, UserRequest $userRequest): JsonResponse
    {
        $actor = $request->user();

        DB::transaction(function () use ($request, $userRequest, $actor) {
            $ur = UserRequest::lockForUpdate()->findOrFail($userRequest->id);
            Gate::authorize('update', $ur);
            $data = $this->validated($request);
            LineItems::assertWarehouse($data['items'], $ur->warehouse_id);

            $changes = LineItems::diff($ur->items()->get(), $data['items']);
            $ur->update(['needed_date' => $data['needed_date'] ?? null, 'note' => $data['note'] ?? null]);
            $ur->items()->delete();
            $ur->items()->createMany($data['items']);
            if ($changes) {
                $ur->addLog($actor, 'edited', ['changes' => $changes]);
            }
        });

        return response()->json(['data' => $this->present($this->load($userRequest->refresh()), $actor)]);
    }

    /**
     * Cek budget sebelum mengirim UR. Kitchen hanya mendapat status dalam / di luar budget (tanpa angka);
     * Admin/Purchasing/Finance mendapat rinciannya.
     */
    public function budgetCheck(Request $request, UserRequest $userRequest): JsonResponse
    {
        Gate::authorize('view', $userRequest);
        $actor = $request->user();
        $month = BudgetService::month($userRequest->budget_month);
        $estimate = BudgetService::estimate($userRequest->items()->get())['total'];
        $summary = BudgetService::summary($userRequest->field_id, $month);
        $within = BudgetService::fits($estimate, $summary);

        return response()->json(['data' => [
            'within' => $within,
            ...($actor->can('viewBudget', UserRequest::class) ? [
                'estimate' => $estimate,
                'shortfall' => BudgetService::shortfall($estimate, $summary),
                'summary' => $summary,
            ] : []),
        ]]);
    }

    /**
     * Kirim UR. Bila melebihi sisa budget bulan ini, Kitchen harus mengonfirmasi (confirm_unbudget) lalu UR dikirim ke Admin
     * sebagai Unbudget Request; bila masih muat, langsung ke Logistic. Harga master saat ini disimpan di baris UR.
     */
    public function submit(Request $request, UserRequest $userRequest): JsonResponse
    {
        $actor = $request->user();
        $request->validate(['confirm_unbudget' => ['nullable', 'boolean']]);
        $confirm = $request->boolean('confirm_unbudget');

        DB::transaction(function () use ($userRequest, $actor, $confirm) {
            $ur = UserRequest::lockForUpdate()->findOrFail($userRequest->id);
            Gate::authorize('submit', $ur);
            $lines = $ur->items()->get();
            if ($lines->isEmpty()) {
                throw ValidationException::withMessages(['items' => ['UR belum memiliki barang.']]);
            }

            $month = BudgetService::month();
            $estimate = BudgetService::estimate($lines);
            $summary = BudgetService::summary($ur->field_id, $month);
            $within = BudgetService::fits($estimate['total'], $summary);
            if (! $within && ! $confirm) {
                throw ValidationException::withMessages(['budget' => [
                    'Permintaan ini melebihi sisa budget bulan ini. Kirim sebagai Unbudget Request ke Admin untuk persetujuan tambahan anggaran.',
                ]]);
            }

            foreach ($lines as $l) {
                $l->update(['unit_price' => $estimate['prices'][$l->item_id]]);
            }
            $ur->update([
                'status' => $within ? RequestStatus::Submitted : RequestStatus::PendingBudget,
                'submitted_at' => now(),
                'budget_month' => $month->toDateString(),
                'estimated_total' => $estimate['total'],
                'is_unbudget' => ! $within,
                'requested_additional' => $within ? null : BudgetService::shortfall($estimate['total'], $summary),
            ]);

            if ($within) {
                $ur->addLog($actor, 'submitted', ['to' => 'logistic']);
                Notifier::role(Role::Logistic, "UR baru: {$ur->number}",
                    "{$actor->name} mengirim permintaan barang dari {$ur->field->name}.",
                    "/ur/{$ur->id}", $ur->warehouse_id);

                return;
            }

            // Riwayat UR terlihat Kitchen: jangan cantumkan nominal.
            $ur->addLog($actor, 'submitted_unbudget', ['to' => 'admin']);
            Notifier::role(Role::Admin, "Unbudget Request: {$ur->number}",
                "{$actor->name} ({$ur->field->name}) mengajukan UR di luar budget ".$month->translatedFormat('F Y').'. '
                .'Estimasi '.Fmt::money($estimate['total']).', sisa budget '.Fmt::money(max(0, $summary['remaining']))
                .', perlu tambahan '.Fmt::money($ur->requested_additional).'. Periksa lalu setujui atau tolak.',
                "/ur/{$ur->id}");
        });

        return response()->json(['data' => $this->present($this->load($userRequest->refresh()), $actor)]);
    }

    /**
     * Admin menyetujui Unbudget Request: tambahan anggaran = kekurangan saat ini (estimasi - sisa budget bulan UR),
     * hanya berlaku di bulan itu. UR lalu diteruskan ke Logistic.
     */
    public function approveBudget(Request $request, UserRequest $userRequest): JsonResponse
    {
        $actor = $request->user();
        $note = $request->validate(['note' => ['nullable', 'string', 'max:1000']])['note'] ?? null;

        DB::transaction(function () use ($userRequest, $actor, $note) {
            $ur = UserRequest::lockForUpdate()->findOrFail($userRequest->id);
            Gate::authorize('approveBudget', $ur);
            $summary = BudgetService::summary($ur->field_id, BudgetService::month($ur->budget_month));
            $additional = BudgetService::shortfall((float) $ur->estimated_total, $summary);

            $ur->update([
                'status' => RequestStatus::Submitted,
                'additional_budget' => $additional,
                'budget_reviewed_by' => $actor->id,
                'budget_reviewed_at' => now(),
                'budget_note' => $note,
            ]);
            $ur->addLog($actor, 'budget_approved', $note ? ['note' => $note] : null);

            Notifier::role(Role::Logistic, "UR baru: {$ur->number}",
                "Permintaan barang dari {$ur->field->name} (di luar budget) sudah disetujui Admin. Silakan diproses.",
                "/ur/{$ur->id}", $ur->warehouse_id);
            Notifier::field($ur->field_id, "UR disetujui Admin: {$ur->number}",
                'Permintaan di luar budget disetujui Admin dan diteruskan ke Logistic untuk diproses.'.($note ? " Catatan: {$note}" : ''),
                "/ur/{$ur->id}");
        });

        return response()->json(['data' => $this->present($this->load($userRequest->refresh()), $actor)]);
    }

    /** Admin menolak Unbudget Request (wajib dengan catatan). UR tetap tersimpan sebagai riwayat. */
    public function rejectBudget(Request $request, UserRequest $userRequest): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['note' => ['required', 'string', 'max:1000']], ['note.required' => 'Tuliskan alasan UR ditolak.']);

        DB::transaction(function () use ($userRequest, $actor, $data) {
            $ur = UserRequest::lockForUpdate()->findOrFail($userRequest->id);
            Gate::authorize('approveBudget', $ur);
            $ur->update([
                'status' => RequestStatus::Rejected,
                'budget_reviewed_by' => $actor->id,
                'budget_reviewed_at' => now(),
                'budget_note' => $data['note'],
            ]);
            $ur->addLog($actor, 'budget_rejected', ['note' => $data['note']]);

            Notifier::field($ur->field_id, "UR ditolak Admin: {$ur->number}",
                "Permintaan di luar budget tidak disetujui. Alasan: {$data['note']}", "/ur/{$ur->id}");
        });

        return response()->json(['data' => $this->present($this->load($userRequest->refresh()), $actor)]);
    }

    public function destroy(UserRequest $userRequest): JsonResponse
    {
        Gate::authorize('delete', $userRequest);
        $userRequest->logs()->delete();
        $userRequest->delete();

        return response()->json(['message' => 'UR dihapus.']);
    }

    public function export(Request $request, UserRequest $userRequest, string $format)
    {
        Gate::authorize('export', $userRequest);
        $this->exportFormat($format);
        $ur = $this->load($userRequest);
        $budget = $request->user()->can('viewBudget', UserRequest::class) && $ur->estimated_total !== null;

        $doc = (new DocumentExport('User Request (UR)', $ur->number))
            ->meta('Nomor UR', $ur->number)
            ->meta('Status', $ur->progressLabel())
            ->meta('Lapangan', $ur->field->name)
            ->meta('Gudang', $ur->warehouse->name)
            ->meta('Dibuat oleh', $ur->creator->name)
            ->meta('Tanggal kirim', Fmt::datetime($ur->submitted_at))
            ->meta('Dibutuhkan tanggal', Fmt::date($ur->needed_date))
            ->meta('Catatan', $ur->note)
            ->meta('Budget', $ur->budget_month ? ($ur->is_unbudget ? 'Di luar budget (Unbudget Request)' : 'Dalam budget') : null);
        if ($ur->budget_reviewed_at) {
            $doc->meta($ur->status === RequestStatus::Rejected ? 'Ditolak Admin' : 'Disetujui Admin',
                ($ur->budgetReviewer?->name ?? '-').' ('.Fmt::datetime($ur->budget_reviewed_at).')'.($ur->budget_note ? ": {$ur->budget_note}" : ''));
        }
        if ($budget) {
            $doc->meta('Bulan budget', $ur->budget_month->translatedFormat('F Y'))
                ->meta('Estimasi nilai', Fmt::money($ur->estimated_total));
            if ($ur->is_unbudget) {
                $doc->meta('Additional budget', $ur->additional_budget !== null ? Fmt::money($ur->additional_budget) : 'Diminta '.Fmt::money($ur->requested_additional));
            }
        }

        $cols = [['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Jenis'], ['label' => 'Penyimpanan'],
            ['label' => 'Satuan'], ['label' => 'Jumlah', 'type' => 'qty']];
        if ($budget) {
            array_push($cols, ['label' => 'Harga Satuan', 'type' => 'money'], ['label' => 'Estimasi', 'type' => 'money']);
        }
        $cols[] = ['label' => 'Catatan'];

        return $doc->table(null, $cols, $ur->items->values()->map(function ($l, $i) use ($budget) {
            $row = [$i + 1, $l->item->label, $l->item->category->label(), $l->item->storageText(), $l->item->unit, $l->quantity];
            if ($budget) {
                array_push($row, $l->unit_price, round($l->quantity * (float) $l->unit_price, 2));
            }
            $row[] = $l->note;

            return $row;
        })->all())
            ->download($format, $request->user());
    }

    // ---------------------------------------------------------------------

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'field_id' => ['nullable', 'integer'],
            'needed_date' => ['nullable', 'date', 'after_or_equal:today'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], ['needed_date.after_or_equal' => 'Tanggal dibutuhkan tidak boleh di masa lalu.']);
        $data['items'] = LineItems::validate($request);

        return $data;
    }

    /** Lapangan tempat Kitchen/User ditugaskan (otomatis jika hanya satu). */
    private function field(User $actor, ?int $fieldId): Location
    {
        $fields = Location::whereIn('id', $actor->assignedLocationIds())
            ->where('type', LocationType::Field->value)->where('is_active', true)->get();

        $field = $fieldId ? $fields->firstWhere('id', $fieldId) : ($fields->count() === 1 ? $fields->first() : null);
        if (! $field) {
            throw ValidationException::withMessages(['field_id' => [
                $fields->isEmpty() ? 'Akun Anda belum ditugaskan ke lapangan. Hubungi Admin.' : 'Pilih lapangan.',
            ]]);
        }

        return $field;
    }

    private function load(UserRequest $ur): UserRequest
    {
        return $ur->load(['items.item', 'field', 'warehouse', 'creator:id,name', 'budgetReviewer:id,name',
            'purchaseRequisition:id,user_request_id,number,status', 'purchaseRequisition.purchaseOrder:id,purchase_requisition_id,status',
            'transfers:id,user_request_id,number,status', 'logs.user']);
    }

    private function present(UserRequest $ur, User $actor, bool $full = true): array
    {
        $budget = $actor->can('viewBudget', UserRequest::class);

        return [
            'id' => $ur->id,
            'number' => $ur->number,
            'status' => $ur->status->value,
            'status_label' => $ur->status->labelFor('ur'),
            'progress' => $ur->progress(),
            'progress_label' => $ur->progressLabel(),
            'field' => $this->locationRef($ur->field),
            'warehouse' => $this->locationRef($ur->warehouse),
            'needed_date' => $ur->needed_date?->toDateString(),
            'note' => $ur->note,
            'creator' => $this->userRef($ur->creator),
            'submitted_at' => $ur->submitted_at,
            'processed_at' => $ur->processed_at,
            'created_at' => $ur->created_at,
            'items_count' => $ur->items_count ?? $ur->items->count(),
            'purchase_requisition' => $ur->purchaseRequisition?->only(['id', 'number']),
            // Status budget boleh dilihat semua (tanpa angka); nominal hanya Admin/Purchasing/Finance.
            'is_unbudget' => $ur->is_unbudget,
            'budget_month' => $ur->budget_month?->format('Y-m'),
            'budget_review' => $ur->budget_reviewed_at ? [
                'user' => $this->userRef($ur->budgetReviewer), 'at' => $ur->budget_reviewed_at, 'note' => $ur->budget_note,
                'approved' => $ur->status !== RequestStatus::Rejected,
            ] : null,
            ...($budget ? [
                'estimated_total' => $ur->estimated_total,
                'requested_additional' => $ur->requested_additional,
                'additional_budget' => $ur->additional_budget,
            ] : []),
            ...($full ? [
                'items' => $ur->items->map(fn ($l) => $this->line($l, [
                    'quantity' => $l->quantity,
                    ...($budget ? ['unit_price' => $l->unit_price] : []),
                ]))->values(),
                // Admin memeriksa Unbudget Request: posisi budget bulan UR saat ini.
                ...($budget && $ur->status === RequestStatus::PendingBudget ? (function () use ($ur) {
                    $summary = BudgetService::summary($ur->field_id, BudgetService::month($ur->budget_month));

                    return ['budget' => [...$summary, 'shortfall' => BudgetService::shortfall((float) $ur->estimated_total, $summary)]];
                })() : []),
                'transfers' => $ur->transfers->map(fn ($t) => ['id' => $t->id, 'number' => $t->number, 'status' => $t->status->value, 'status_label' => $t->status->label()])->values(),
                'logs' => $this->logs($ur),
            ] : []),
            'can' => [
                'update' => $actor->can('update', $ur),
                'submit' => $actor->can('submit', $ur),
                'delete' => $actor->can('delete', $ur),
                'approve_budget' => $actor->can('approveBudget', $ur),
                'create_pr' => $actor->can('process', $ur) && $ur->status === RequestStatus::Submitted && ! $ur->purchaseRequisition,
                'transfer' => $actor->can('process', $ur),
                'export' => $actor->can('export', $ur),
            ],
        ];
    }
}
