<?php

namespace App\Http\Controllers;

use App\Enums\ExcessStatus;
use App\Enums\MovementType;
use App\Enums\PaymentStatus;
use App\Enums\PoStatus;
use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Http\Controllers\Concerns\PresentsDocuments;
use App\Models\ExcessDelivery;
use App\Models\GoodsReceipt;
use App\Models\Item;
use App\Models\PurchaseOrder;
use App\Models\PurchaseRequisition;
use App\Models\User;
use App\Models\Vendor;
use App\Support\DocumentExport;
use App\Support\Fmt;
use App\Support\LineItems;
use App\Support\Notifier;
use App\Support\StockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * PO: Purchasing membuat dari PR (barang & jumlah terkunci) + memilih vendor & tanggal.
 * Harga satuan selalu harga master barang (diisi Admin); tidak ada role yang bisa mengubahnya di PO.
 * -> Finance approve, atau tolak dengan catatan: PO batal ("Ditolak Finance", tetap tersimpan sebagai arsip) dan PR kembali
 *    ke Purchasing, yang membuat PO baru atau mengembalikan PR ke Logistic untuk direvisi. Finance tidak mengubah isi PO
 * -> Purchasing kirim ke vendor -> Logistic mencatat penerimaan di gudang (bisa bertahap).
 */
class PurchaseOrderController extends Controller
{
    use PresentsDocuments;

    private const LOCKED_LINES = 'Jenis barang dan jumlah harus sesuai PR dan tidak dapat diubah.';

    public function index(Request $request): JsonResponse
    {
        $f = $this->dateFilters($request);
        $request->validate(['vendor_id' => ['nullable', 'integer']]);
        $actor = $request->user();
        $search = trim((string) ($f['search'] ?? ''));

        $query = PurchaseOrder::query()
            ->with(['vendor:id,name', 'warehouse:id,name,type', 'creator:id,name', 'purchaseRequisition:id,number'])
            ->withCount('items');

        match (true) {
            $actor->hasRole(Role::Logistic) => $query->whereIn('warehouse_id', $actor->assignedLocationIds())
                ->whereNotIn('status', [PoStatus::Draft->value, PoStatus::PendingApproval->value, PoStatus::Rejected->value]),
            $actor->hasRole(Role::Purchasing) => $query,
            default => $query->where('status', '!=', PoStatus::Draft->value),
        };

        $pos = $query
            ->when($f['status'] ?? null, fn ($q, $v) => $q->where('status', $v))
            ->when($request->query('vendor_id'), fn ($q, $v) => $q->where('vendor_id', $v))
            ->when($f['date_from'] ?? null, fn ($q, $v) => $q->whereDate('order_date', '>=', $v))
            ->when($f['date_to'] ?? null, fn ($q, $v) => $q->whereDate('order_date', '<=', $v))
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('number', 'ilike', "%{$search}%")
                ->orWhereHas('vendor', fn ($v) => $v->where('name', 'ilike', "%{$search}%"))))
            ->orderByDesc('id')
            ->paginate(15);

        return response()->json($this->paginated($pos, fn ($po) => $this->present($po, $actor, false)));
    }

    public function show(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        Gate::authorize('view', $purchaseOrder);

        return response()->json(['data' => $this->present($this->load($purchaseOrder), $request->user())]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', PurchaseOrder::class);
        $actor = $request->user();
        $data = $this->validated($request);

        $request->validate(['purchase_requisition_id' => ['required', 'integer', 'exists:purchase_requisitions,id']]);
        $pr = PurchaseRequisition::with(['purchaseOrder', 'items'])->findOrFail($request->input('purchase_requisition_id'));
        if ($pr->status !== RequestStatus::Submitted || $pr->purchaseOrder) {
            throw ValidationException::withMessages(['purchase_requisition_id' => ['PR ini sudah dibuatkan PO atau belum dikirim.']]);
        }
        LineItems::assertSameItems($pr->items, $data['items'], self::LOCKED_LINES);
        $this->assertWarehouse($data, $pr->warehouse_id);
        $data['items'] = $this->priced($data['items']);

        $po = DB::transaction(function () use ($data, $pr, $actor) {
            $po = PurchaseOrder::create([
                'purchase_requisition_id' => $pr->id,
                'vendor_id' => $data['vendor_id'],
                'warehouse_id' => $pr->warehouse_id,
                'order_date' => $data['order_date'],
                'expected_date' => $data['expected_date'] ?? null,
                'note' => $data['note'] ?? null,
                'status' => PoStatus::Draft,
                'total' => $this->total($data['items']),
                'created_by' => $actor->id,
            ]);
            $po->items()->createMany($this->lines($data['items']));
            $po->addLog($actor, 'created', ['from' => $pr->number]);

            $pr->update(['status' => RequestStatus::Processed, 'processed_at' => now()]);
            $pr->addLog($actor, 'processed', ['po' => $po->number]);

            return $po;
        });

        return response()->json(['data' => $this->present($this->load($po), $actor)], 201);
    }

    public function update(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();

        DB::transaction(function () use ($request, $purchaseOrder, $actor) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('update', $po);
            $data = $this->validated($request);
            $oldLines = $po->items()->get();
            // Barang & jumlah selalu persis sama dengan PR asalnya.
            LineItems::assertSameItems($po->purchaseRequisition->items()->get(), $data['items'], self::LOCKED_LINES);
            $this->assertWarehouse($data, $po->warehouse_id, $po->vendor_id);
            $data['items'] = $this->priced($data['items']);

            $changes = LineItems::diff($oldLines, $data['items']);
            if ((int) $data['vendor_id'] !== $po->vendor_id) {
                $changes[] = 'Vendor: '.$po->vendor->name.' → '.Vendor::find($data['vendor_id'])->name;
            }

            $po->update([
                'vendor_id' => $data['vendor_id'],
                'order_date' => $data['order_date'],
                'expected_date' => $data['expected_date'] ?? null,
                'note' => $data['note'] ?? null,
                'total' => $this->total($data['items']),
            ]);
            $po->items()->delete();
            $po->items()->createMany($this->lines($data['items']));
            if ($changes) {
                $po->addLog($actor, 'edited', ['changes' => $changes]);
            }
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    /** Kirim Surat PO ke Finance untuk validasi & verifikasi. */
    public function submit(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();

        DB::transaction(function () use ($purchaseOrder, $actor) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('submit', $po);
            // PO pengganti: PR yang sama pernah punya PO yang ditolak Finance.
            $rejected = $po->purchaseRequisition->rejectedPurchaseOrders()->pluck('number');

            $po->update(['status' => PoStatus::PendingApproval, 'submitted_at' => now()]);
            $po->addLog($actor, 'submitted', ['to' => 'finance']);

            Notifier::role(Role::Finance, ($rejected->isNotEmpty() ? 'PO pengganti perlu approval: ' : 'PO perlu approval: ').$po->number,
                "{$actor->name} mengirim {$po->number} ke {$po->vendor->name} senilai ".Fmt::money($po->total).'.'
                .($rejected->isNotEmpty() ? ' PO ini menggantikan '.$rejected->implode(', ').' yang sebelumnya ditolak; periksa apakah catatan penolakan sudah diperbaiki.' : ''),
                "/po/{$po->id}");
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    public function approve(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();

        DB::transaction(function () use ($purchaseOrder, $actor) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('approve', $po);

            $po->update(['status' => PoStatus::Approved, 'approved_by' => $actor->id, 'approved_at' => now()]);
            $po->addLog($actor, 'approved');

            // Notifikasi ke Purchasing (PO valid) dan Logistic gudang (PO sudah dibuat dari PR-nya).
            Notifier::users([$po->creator], "PO disetujui: {$po->number}",
                'PO sudah valid dan dapat dikirim ke vendor.', "/po/{$po->id}");
            Notifier::role(Role::Logistic, "PO dibuat dari {$po->purchaseRequisition->number}",
                "PO {$po->number} ke {$po->vendor->name} sudah disetujui. Barang akan dikirim vendor ke gudang.",
                "/po/{$po->id}", $po->warehouse_id);
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    /**
     * Finance menolak PO (wajib dengan catatan): PO batal & menjadi arsip ("Ditolak Finance", tetap bisa dibuka & dicetak).
     * PR-nya kembali menunggu Purchasing, yang membuat PO baru (catatan & PO yang ditolak jadi acuan)
     * atau mengembalikan PR ke Logistic untuk direvisi (jumlah / jenis barang).
     */
    public function reject(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['note' => ['required', 'string', 'max:1000']], ['note.required' => 'Tuliskan alasan PO ditolak.']);

        DB::transaction(function () use ($purchaseOrder, $actor, $data) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('approve', $po);

            $po->update(['status' => PoStatus::Rejected, 'rejection_note' => $data['note'], 'rejected_by' => $actor->id, 'rejected_at' => now()]);
            $po->addLog($actor, 'rejected', ['note' => $data['note']]);

            $pr = $po->purchaseRequisition;
            $pr->update(['status' => RequestStatus::Submitted, 'processed_at' => null]);
            $pr->addLog($actor, 'po_rejected', ['po' => $po->number, 'note' => $data['note']]);

            Notifier::role(Role::Purchasing, "PO ditolak Finance: {$po->number}",
                "Alasan: {$data['note']}. PO ini dibatalkan. Buat PO baru dari {$pr->number}, atau kembalikan PR ke Logistic bila jumlah / jenis barang perlu direvisi.",
                "/po/{$po->id}");
            // Admin diberi tahu: bila masalahnya di harga barang, hanya Admin yang bisa mengubah harga master.
            Notifier::role(Role::Admin, "PO ditolak Finance: {$po->number}",
                "{$actor->name} menolak {$po->number} (dari {$pr->number}, gudang {$po->warehouse->name}). Alasan: {$data['note']}. "
                .'Bila masalahnya di harga barang, perbarui harga di menu Gudang → Barang.',
                "/po/{$po->id}");
            Notifier::role(Role::Logistic, "PO dari {$pr->number} ditolak Finance",
                "Alasan: {$data['note']}. Purchasing akan membuat PO baru atau mengembalikan PR ke Anda untuk direvisi.",
                "/pr/{$pr->id}", $po->warehouse_id);
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    /** Purchasing menandai PO sudah dikirim ke vendor (proses vendor di luar sistem). */
    public function send(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();

        DB::transaction(function () use ($purchaseOrder, $actor) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('send', $po);

            $po->update(['status' => PoStatus::Sent, 'sent_at' => now()]);
            $po->addLog($actor, 'sent_to_vendor');

            Notifier::role(Role::Logistic, "PO {$po->number} dikirim ke vendor",
                "Siapkan penerimaan barang dari {$po->vendor->name} di gudang {$po->warehouse->name}.",
                "/po/{$po->id}", $po->warehouse_id);
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    /**
     * Logistic mencatat barang + surat jalan dari vendor (bisa bertahap), termasuk stok gudang sebelum/sesudah.
     *  - Jumlah diterima maksimal sebesar sisa PO. Kurang: dicatat apa adanya, PO tetap terbuka sebanyak sisanya;
     *    begitu semua barang diterima, PO selesai otomatis ("Diterima Lengkap").
     *  - Kelebihan dari vendor tidak masuk stok di sini (lihat ExcessStatus):
     *      pengirim masih di lokasi -> kelebihan langsung dibawa kembali pengirim (tanpa berita acara);
     *      pengirim tidak di lokasi -> per barang Logistic memilih:
     *          accept -> berita acara penerimaan (tanda tangan Logistic lalu Admin), stok bertambah setelah Admin approve;
     *          hold   -> berita acara titipan, menunggu diambil pengirim (tanda tangan Gudang & Pengirim saat diambil).
     *    Admin, Purchasing & Finance diberi tahu.
     */
    public function receive(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate([
            'delivery_note_number' => ['required', 'string', 'max:100'],
            'received_date' => ['required', 'date', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:1000'],
            'sender_present' => ['nullable', 'boolean'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.purchase_order_item_id' => ['required', 'integer', 'distinct'],
            'items.*.quantity_received' => ['required', 'numeric', 'min:0', 'max:99999999'],
            'items.*.excess_quantity' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'items.*.excess_action' => ['nullable', Rule::in(['accept', 'hold'])],
            'items.*.note' => ['nullable', 'string', 'max:255'],
        ], [
            'delivery_note_number.required' => 'Nomor surat jalan wajib diisi.',
            'received_date.before_or_equal' => 'Tanggal terima tidak boleh di masa depan.',
            'items.*.quantity_received.required' => 'Isi jumlah diterima (0 jika tidak ada).',
        ]);

        $qty = fn ($l, $k) => round((float) ($l[$k] ?? 0), 3);
        if (! collect($data['items'])->contains(fn ($l) => $qty($l, 'quantity_received') > 0 || $qty($l, 'excess_quantity') > 0)) {
            throw ValidationException::withMessages(['items' => ['Isi jumlah diterima minimal untuk 1 barang.']]);
        }
        $hasExcess = collect($data['items'])->contains(fn ($l) => $qty($l, 'excess_quantity') > 0);
        if ($hasExcess && ! isset($data['sender_present'])) {
            throw ValidationException::withMessages(['sender_present' => ['Ada kelebihan barang: pilih apakah pengirim masih berada di lokasi.']]);
        }
        $senderPresent = $hasExcess && (bool) $data['sender_present'];

        DB::transaction(function () use ($purchaseOrder, $actor, $data, $qty, $senderPresent) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('receive', $po);
            $poItems = $po->items()->with('item')->get()->keyBy('id');

            // Validasi semua baris dulu (indeks error = indeks baris yang dikirim FE).
            $received = $excess = [];
            foreach ($data['items'] as $i => $line) {
                $poItem = $poItems->get($line['purchase_order_item_id']);
                if (! $poItem) {
                    throw ValidationException::withMessages(["items.{$i}.purchase_order_item_id" => ['Barang tidak ada di PO ini.']]);
                }
                $remaining = max(0, round($poItem->quantity - $poItem->quantity_received, 3));
                $in = $qty($line, 'quantity_received');
                $extra = $qty($line, 'excess_quantity');
                $unit = $poItem->item->unit;

                if ($in > $remaining + 0.0005) {
                    throw ValidationException::withMessages(["items.{$i}.quantity_received" => [
                        'Maksimal '.Fmt::qty($remaining)." {$unit} (sisa PO). Kelebihannya isi di kolom \"Kelebihan\".",
                    ]]);
                }
                if ($extra > 0) {
                    if ($in + 0.0005 < $remaining) {
                        throw ValidationException::withMessages(["items.{$i}.excess_quantity" => [
                            'Kelebihan hanya bisa dicatat bila jumlah diterima sudah sama dengan sisa PO ('.Fmt::qty($remaining)." {$unit}).",
                        ]]);
                    }
                    // Pengirim masih di lokasi: kelebihan langsung dibawa kembali, tidak perlu berita acara.
                    $action = $senderPresent ? 'return' : ($line['excess_action'] ?? null);
                    if (! $action) {
                        throw ValidationException::withMessages(["items.{$i}.excess_action" => ['Pilih: diterima gudang (berita acara ke Admin), atau tidak diterima (dititipkan sampai diambil pengirim).']]);
                    }
                    $excess[$action][] = [$poItem, $extra, $line['note'] ?? null];
                }
                if ($in > 0) {
                    $received[] = [$poItem, $in, $line['note'] ?? null];
                }
            }

            $receipt = GoodsReceipt::create([
                'purchase_order_id' => $po->id,
                'warehouse_id' => $po->warehouse_id,
                'delivery_note_number' => trim($data['delivery_note_number']),
                'received_date' => $data['received_date'],
                'note' => $data['note'] ?? null,
                'received_by' => $actor->id,
            ]);

            $diffs = [];
            foreach ($received as [$poItem, $in, $note]) {
                $poItem->update(['quantity_received' => round($poItem->quantity_received + $in, 3)]);

                $after = StockService::move($po->warehouse_id, $poItem->item_id, $in, MovementType::VendorReceipt,
                    $data['received_date'], $receipt, $actor, "Surat jalan {$receipt->delivery_note_number} ({$po->number})");
                $receipt->items()->create([
                    'purchase_order_item_id' => $poItem->id,
                    'item_id' => $poItem->item_id,
                    'quantity_received' => $in,
                    'stock_before' => round($after - $in, 3),
                    'stock_after' => $after,
                    'note' => $note,
                ]);

                $remaining = round($poItem->quantity - $poItem->quantity_received, 3);
                if ($remaining > 0.0005) {
                    $diffs[] = $poItem->item->label.': kurang '.Fmt::qty($remaining).' '.$poItem->item->unit;
                }
            }

            // Kelebihan: satu dokumen per pilihan (dibawa kembali / berita acara penerimaan / berita acara titipan).
            $excessDocs = [];
            $statuses = ['return' => ExcessStatus::Returned, 'accept' => ExcessStatus::PendingSignature, 'hold' => ExcessStatus::Held];
            foreach ($excess as $action => $rows) {
                $e = ExcessDelivery::create([
                    'purchase_order_id' => $po->id,
                    'goods_receipt_id' => $receipt->id,
                    'warehouse_id' => $po->warehouse_id,
                    'status' => $statuses[$action],
                    'delivery_note_number' => $receipt->delivery_note_number,
                    'received_date' => $data['received_date'],
                    'created_by' => $actor->id,
                ]);
                foreach ($rows as [$poItem, $extra, $note]) {
                    $e->items()->create([
                        'purchase_order_item_id' => $poItem->id,
                        'item_id' => $poItem->item_id,
                        'quantity' => $extra,
                        'unit_price' => $poItem->unit_price,
                        'subtotal' => round($extra * $poItem->unit_price, 2),
                        'note' => $note,
                    ]);
                    $diffs[] = $poItem->item->label.': lebih '.Fmt::qty($extra).' '.$poItem->item->unit.' ('.self::excessNote($e).')';
                }
                $e->addLog($actor, 'created', ['receipt' => $receipt->number, 'delivery_note' => $receipt->delivery_note_number, 'po' => $po->number]);
                $excessDocs[] = $e;
            }

            $lines = $po->items()->with('item')->get();
            $complete = $lines->every(fn ($i) => $i->quantity_received + 0.0005 >= $i->quantity);
            $po->update(['status' => $complete ? PoStatus::Received : PoStatus::PartiallyReceived]);

            $detail = ['receipt' => $receipt->number, 'delivery_note' => $receipt->delivery_note_number, 'diffs' => $diffs];
            $po->addLog($actor, 'received', $detail);
            $receipt->addLog($actor, 'created', $detail);

            // Purchasing & Finance berhak tahu detail kurang/lebih (info saja; diurus Logistic & Admin).
            // Admin juga diberi tahu bila ada kelebihan barang.
            $short = $lines->filter(fn ($i) => $i->quantity - $i->quantity_received > 0.0005)
                ->map(fn ($i) => $i->item->label.' kurang '.Fmt::qty(round($i->quantity - $i->quantity_received, 3)).' '.$i->item->unit);
            $extra = collect($excessDocs)->flatMap(fn ($e) => $e->items()->with('item')->get()->map(fn ($l) => $l->item->label.' lebih '.Fmt::qty($l->quantity).' '.$l->item->unit
                .' ('.self::excessNote($e).')'));
            $msg = "Gudang {$po->warehouse->name} menerima barang ({$receipt->delivery_note_number}). "
                .($complete ? 'PO sudah diterima lengkap.' : 'PO tetap terbuka untuk sisa barang: '.$short->implode('; ').'.')
                .($extra->isNotEmpty() ? ' Kelebihan dari vendor: '.$extra->implode('; ').'.' : '');
            Notifier::role(Role::Purchasing, "Barang diterima: {$po->number}", $msg, "/po/{$po->id}");
            Notifier::role(Role::Finance, "Barang diterima: {$po->number}", $msg, "/po/{$po->id}");
            if ($excessDocs) {
                Notifier::role(Role::Admin, "Kelebihan barang dari vendor: {$po->number}", $msg, "/po/{$po->id}");
            }

            // Lapangan yang meminta (lewat UR) diberi tahu, tanpa info stok gudang / harga.
            if ($received && ($ur = $po->purchaseRequisition?->userRequest)) {
                Notifier::field($ur->field_id,
                    ($complete ? 'Barang sudah sampai di gudang: ' : 'Sebagian barang sampai di gudang: ').$ur->number,
                    ($complete ? 'Barang' : 'Sebagian barang')." untuk permintaan {$ur->number} sudah sampai di gudang {$po->warehouse->name}. "
                        .'Menunggu dikirim ke lapangan oleh Logistic.',
                    "/ur/{$ur->id}");
            }
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    public function close(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['note' => ['required', 'string', 'max:1000']], ['note.required' => 'Tuliskan alasan PO ditutup.']);

        DB::transaction(function () use ($purchaseOrder, $actor, $data) {
            $po = PurchaseOrder::lockForUpdate()->findOrFail($purchaseOrder->id);
            Gate::authorize('close', $po);
            $po->update(['status' => PoStatus::Closed, 'closed_at' => now(), 'closed_note' => $data['note']]);
            $po->addLog($actor, 'closed', ['note' => $data['note']]);

            $msg = "Admin menutup {$po->number}: {$data['note']}. Gudang tidak bisa mencatat penerimaan lagi untuk PO ini.";
            Notifier::role(Role::Purchasing, "PO ditutup: {$po->number}", $msg, "/po/{$po->id}");
            Notifier::role(Role::Finance, "PO ditutup: {$po->number}", $msg, "/po/{$po->id}");
            Notifier::role(Role::Logistic, "PO ditutup: {$po->number}", $msg, "/po/{$po->id}", $po->warehouse_id);
        });

        return response()->json(['data' => $this->present($this->load($purchaseOrder->refresh()), $actor)]);
    }

    public function destroy(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        Gate::authorize('delete', $purchaseOrder);

        DB::transaction(function () use ($purchaseOrder, $request) {
            $pr = $purchaseOrder->purchaseRequisition;
            $purchaseOrder->logs()->delete();
            $purchaseOrder->delete();
            // PR kembali menunggu PO.
            $pr->update(['status' => RequestStatus::Submitted, 'processed_at' => null]);
            $pr->addLog($request->user(), 'po_deleted', ['po' => $purchaseOrder->number]);
        });

        return response()->json(['message' => 'PO dihapus.']);
    }

    public function export(Request $request, PurchaseOrder $purchaseOrder, string $format)
    {
        Gate::authorize('export', $purchaseOrder);
        $this->exportFormat($format);
        $po = $this->load($purchaseOrder);

        $doc = (new DocumentExport($po->status === PoStatus::Rejected ? 'Purchase Order (PO) - DITOLAK FINANCE' : 'Purchase Order (PO)', $po->number))
            ->meta('Nomor PO', $po->number)
            ->meta('Status', $po->status->label())
            ->meta('Vendor', $po->vendor->name)
            ->meta('Kontak vendor', collect([$po->vendor->contact_person, $po->vendor->phone, $po->vendor->email])->filter()->implode(' · '))
            ->meta('Alamat vendor', $po->vendor->address)
            ->meta('Kirim ke', 'Gudang '.$po->warehouse->name.($po->warehouse->address ? ', '.$po->warehouse->address : ''))
            ->meta('Tanggal PO', Fmt::date($po->order_date))
            ->meta('Estimasi tiba', Fmt::date($po->expected_date))
            ->meta('Berdasarkan PR', $po->purchaseRequisition->number)
            ->meta('Dibuat oleh', $po->creator->name)
            ->meta('Disetujui oleh', $po->approver ? $po->approver->name.' ('.Fmt::datetime($po->approved_at).')' : '-')
            ->meta('Catatan', $po->note);
        if ($po->status === PoStatus::Rejected) {
            $doc->meta('Ditolak Finance', ($po->rejecter?->name ?? '-').' ('.Fmt::datetime($po->rejected_at).')')
                ->meta('Alasan ditolak', $po->rejection_note);
        }

        return $doc
            ->table(null, [
                ['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'],
                ['label' => 'Jumlah', 'type' => 'qty'], ['label' => 'Harga Satuan', 'type' => 'money'],
                ['label' => 'Subtotal', 'type' => 'money'], ['label' => 'Catatan'],
            ], $po->items->values()->map(fn ($l, $i) => [
                $i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $l->quantity, $l->unit_price, $l->subtotal, $l->note,
            ])->all(), [null, 'TOTAL', null, null, null, null, $po->total, null])
            ->download($format, $request->user());
    }

    /**
     * Daftar PO terbuka: sudah dikirim ke vendor tetapi penerimaannya masih kurang dari pesanan
     * (status "Dikirim ke Vendor" / "Diterima Sebagian"), disaring menurut tanggal PO.
     * Jumlah yang dicetak = sisa yang belum diterima (dipesan - sudah diterima).
     */
    public function exportOpen(Request $request, string $format)
    {
        Gate::authorize('exportOpen', PurchaseOrder::class);
        $this->exportFormat($format);
        $f = $this->dateFilters($request);
        $actor = $request->user();
        $prices = $actor->can('viewPrices', PurchaseOrder::class);
        $search = trim((string) ($f['search'] ?? ''));

        $pos = PurchaseOrder::query()
            ->with(['items.item', 'vendor:id,name', 'warehouse:id,name'])
            ->whereIn('status', [PoStatus::Sent->value, PoStatus::PartiallyReceived->value])
            ->when($actor->hasRole(Role::Logistic), fn ($q) => $q->whereIn('warehouse_id', $actor->assignedLocationIds()))
            ->when($f['date_from'] ?? null, fn ($q, $v) => $q->whereDate('order_date', '>=', $v))
            ->when($f['date_to'] ?? null, fn ($q, $v) => $q->whereDate('order_date', '<=', $v))
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('number', 'ilike', "%{$search}%")
                ->orWhereHas('vendor', fn ($v) => $v->where('name', 'ilike', "%{$search}%"))))
            ->orderBy('order_date')->orderBy('id')
            ->limit(500)->get();

        $openLines = fn (PurchaseOrder $po) => $po->items->filter(fn ($l) => $l->quantity - $l->quantity_received > 0.0005)->values();
        $remaining = fn ($l) => round($l->quantity - $l->quantity_received, 3);
        $openValue = fn (PurchaseOrder $po) => round($openLines($po)->sum(fn ($l) => $remaining($l) * $l->unit_price), 2);

        $from = $f['date_from'] ?? null;
        $to = $f['date_to'] ?? null;
        $period = match (true) {
            ! $from && ! $to => 'Semua tanggal',
            $from === $to => Fmt::date($from),
            default => ($from ? Fmt::date($from) : '...').' s/d '.($to ? Fmt::date($to) : '...'),
        };

        $summaryCols = [
            ['label' => 'No', 'type' => 'int'], ['label' => 'Nomor PO'], ['label' => 'Tgl PO'], ['label' => 'Estimasi Tiba'],
            ['label' => 'Vendor'], ['label' => 'Gudang'], ['label' => 'Status'], ['label' => 'Barang Belum Lengkap', 'type' => 'int'],
        ];
        if ($prices) {
            $summaryCols[] = ['label' => 'Nilai Sisa', 'type' => 'money'];
        }

        $doc = (new DocumentExport('Daftar PO Terbuka', 'po-terbuka-'.($from ?? 'semua').'-'.($to ?? 'semua')))
            ->meta('Periode (tanggal PO)', $period)
            ->meta('Jumlah PO terbuka', $pos->count());
        if ($prices) {
            $doc->meta('Total nilai sisa', Fmt::money($pos->sum($openValue)));
        }
        $doc->table('Ringkasan per PO', $summaryCols, $pos->values()->map(function ($po, $i) use ($openLines, $openValue, $prices) {
            $row = [$i + 1, $po->number, Fmt::date($po->order_date), Fmt::date($po->expected_date), $po->vendor?->name,
                $po->warehouse?->name, $po->status->label(), $openLines($po)->count()];
            if ($prices) {
                $row[] = $openValue($po);
            }

            return $row;
        })->all());

        $lineCols = [['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'], ['label' => 'Sisa Belum Diterima', 'type' => 'qty']];
        if ($prices) {
            array_push($lineCols, ['label' => 'Harga Satuan', 'type' => 'money'], ['label' => 'Nilai Sisa', 'type' => 'money']);
        }
        foreach ($pos as $po) {
            $doc->table(
                "{$po->number} · ".Fmt::date($po->order_date)." · {$po->vendor?->name} · Gudang {$po->warehouse?->name}",
                $lineCols,
                $openLines($po)->map(function ($l, $i) use ($remaining, $prices) {
                    $row = [$i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $remaining($l)];
                    if ($prices) {
                        array_push($row, $l->unit_price, round($remaining($l) * $l->unit_price, 2));
                    }

                    return $row;
                })->all(),
            );
        }

        return $doc->note('Jumlah = sisa pesanan yang belum diterima gudang (dipesan dikurangi yang sudah diterima).')
            ->download($format, $actor);
    }

    /** Riwayat penerimaan bertahap + selisih per barang terhadap PO. */
    public function exportReceipts(Request $request, PurchaseOrder $purchaseOrder, string $format)
    {
        Gate::authorize('exportReceipts', $purchaseOrder);
        $this->exportFormat($format);
        $po = $this->load($purchaseOrder);
        $prices = $request->user()->can('viewPrices', PurchaseOrder::class);

        $summaryCols = [
            ['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'],
            ['label' => 'Dipesan', 'type' => 'qty'], ['label' => 'Diterima', 'type' => 'qty'],
            ['label' => 'Selisih', 'type' => 'qty'], ['label' => 'Keterangan'],
        ];
        if ($prices) {
            array_push($summaryCols, ['label' => 'Harga Satuan', 'type' => 'money'], ['label' => 'Nilai Diterima', 'type' => 'money']);
        }

        $doc = (new DocumentExport('Riwayat Penerimaan Barang', "penerimaan-{$po->number}"))
            ->meta('Nomor PO', $po->number)
            ->meta('Status', $po->status->label())
            ->meta('Vendor', $po->vendor->name)
            ->meta('Gudang', $po->warehouse->name)
            ->meta('Jumlah penerimaan', $po->receipts->count().' kali')
            ->table('Ringkasan per barang', $summaryCols, $po->items->values()->map(function ($l, $i) use ($prices) {
                $diff = round($l->quantity_received - $l->quantity, 3);
                $row = [$i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $l->quantity, $l->quantity_received, $diff,
                    $diff < 0 ? 'Kurang' : ($diff > 0 ? 'Lebih' : 'Sesuai')];
                if ($prices) {
                    array_push($row, $l->unit_price, round($l->quantity_received * $l->unit_price, 2));
                }

                return $row;
            })->all());

        foreach ($po->receipts as $r) {
            $doc->table(
                "{$r->number} · Surat jalan {$r->delivery_note_number} · ".Fmt::date($r->received_date)." · diterima {$r->receiver->name}",
                [['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'], ['label' => 'Jumlah Diterima', 'type' => 'qty'], ['label' => 'Catatan']],
                $r->items->values()->map(fn ($l, $i) => [$i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $l->quantity_received, $l->note])->all(),
            );
        }

        return $doc->download($format, $request->user());
    }

    // ---------------------------------------------------------------------

    /** Ringkasan PO yang ditolak Finance (dipakai di halaman PO & PR sebagai acuan revisi). */
    public static function rejectionRef(PurchaseOrder $po): array
    {
        return [
            'id' => $po->id,
            'number' => $po->number,
            'vendor' => $po->vendor?->name,
            'note' => $po->rejection_note,
            'rejected_at' => $po->rejected_at,
            'rejecter' => $po->rejecter?->name,
        ];
    }

    /** Keterangan singkat penanganan kelebihan barang untuk riwayat & notifikasi. */
    private static function excessNote(ExcessDelivery $e): string
    {
        return match ($e->status) {
            ExcessStatus::Returned => 'pengirim di lokasi, langsung dibawa kembali',
            ExcessStatus::Held => "pengirim tidak di lokasi, tidak diterima gudang: dititipkan, berita acara titipan {$e->number}",
            default => "pengirim tidak di lokasi, diterima gudang: berita acara {$e->number}, menunggu tanda tangan gudang & Admin",
        };
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'vendor_id' => ['required', 'integer', Rule::exists('vendors', 'id')->where('is_active', true)],
            'order_date' => ['required', 'date'],
            'expected_date' => ['nullable', 'date', 'after_or_equal:order_date'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], ['vendor_id.required' => 'Pilih vendor.', 'vendor_id.exists' => 'Vendor tidak ditemukan atau tidak aktif.']);
        // Harga tidak diterima dari request: selalu diambil dari master barang lewat priced().
        $data['items'] = LineItems::validate($request);

        return $data;
    }

    /**
     * Pasang harga satuan dari master barang (hanya Admin yang menentukan harga).
     * Barang yang harganya belum diisi Admin tidak bisa dimasukkan ke PO.
     *
     * @param  array<int, array<string, mixed>>  $items
     * @return array<int, array<string, mixed>>
     */
    private function priced(array $items): array
    {
        $master = Item::whereIn('id', array_column($items, 'item_id'))->get(['id', 'name', 'brand', 'price'])->keyBy('id');
        foreach ($items as $i => $line) {
            $item = $master[$line['item_id']];
            if ($item->price === null) {
                throw ValidationException::withMessages(["items.{$i}.unit_price" => [
                    "Harga {$item->label} belum diisi. Minta Admin melengkapi harga di menu Gudang → Barang.",
                ]]);
            }
            $items[$i]['unit_price'] = $item->price;
        }

        return $items;
    }

    /** Barang harus milik gudang PO dan vendor harus melayani gudang itu (vendor lama di PO tetap boleh). */
    private function assertWarehouse(array $data, int $warehouseId, ?int $currentVendorId = null): void
    {
        LineItems::assertWarehouse($data['items'], $warehouseId);

        $vendorId = (int) $data['vendor_id'];
        if ($vendorId !== $currentVendorId && ! DB::table('vendor_warehouse')->where(['vendor_id' => $vendorId, 'warehouse_id' => $warehouseId])->exists()) {
            throw ValidationException::withMessages(['vendor_id' => ['Vendor ini belum terdaftar untuk gudang tujuan PO. Tambahkan dulu di menu Gudang → Vendor.']]);
        }
    }

    private function lines(array $items): array
    {
        return array_map(fn ($l) => [
            'item_id' => $l['item_id'],
            'quantity' => $l['quantity'],
            'unit_price' => round((float) $l['unit_price'], 2),
            'subtotal' => round($l['quantity'] * (float) $l['unit_price'], 2),
            'note' => $l['note'],
        ], $items);
    }

    private function total(array $items): float
    {
        return round(array_sum(array_map(fn ($l) => $l['quantity'] * (float) $l['unit_price'], $items)), 2);
    }

    private function load(PurchaseOrder $po): PurchaseOrder
    {
        return $po->load(['items.item', 'vendor', 'warehouse', 'creator:id,name', 'approver:id,name', 'rejecter:id,name',
            'purchaseRequisition.userRequest:id,number', 'purchaseRequisition.purchaseOrder:id,purchase_requisition_id,number,status',
            'purchaseRequisition.rejectedPurchaseOrders.vendor:id,name', 'purchaseRequisition.rejectedPurchaseOrders.rejecter:id,name', 'receipts.items.item', 'receipts.receiver:id,name',
            'payments', 'allPayments.preparer:id,name', 'allPayments.payer:id,name', 'allPayments.excessDelivery:id,number',
            'excessDeliveries.items.item', 'logs.user']);
    }

    private function present(PurchaseOrder $po, User $actor, bool $full = true): array
    {
        $prices = $actor->can('viewPrices', PurchaseOrder::class);

        $data = [
            'id' => $po->id,
            'number' => $po->number,
            'status' => $po->status->value,
            'status_label' => $po->status->label(),
            'vendor' => $po->vendor?->only(['id', 'name']),
            'warehouse' => $this->locationRef($po->warehouse),
            'order_date' => $po->order_date->toDateString(),
            'expected_date' => $po->expected_date?->toDateString(),
            'note' => $po->note,
            'rejection_note' => $po->rejection_note,
            'rejected_at' => $po->rejected_at,
            'closed_note' => $po->closed_note,
            'creator' => $this->userRef($po->creator),
            'items_count' => $po->items_count ?? $po->items->count(),
            'purchase_requisition' => $po->purchaseRequisition?->only(['id', 'number', 'status']),
            'submitted_at' => $po->submitted_at,
            'approved_at' => $po->approved_at,
            'sent_at' => $po->sent_at,
            'closed_at' => $po->closed_at,
            'created_at' => $po->created_at,
            ...($prices ? ['total' => $po->total] : []),
            'can' => [
                'update' => $actor->can('update', $po),
                'submit' => $actor->can('submit', $po),
                'delete' => $actor->can('delete', $po),
                'approve' => $actor->can('approve', $po),
                'send' => $actor->can('send', $po),
                'receive' => $actor->can('receive', $po),
                'close' => $actor->can('close', $po),
                // PO ditolak: Purchasing membuat PO baru dari PR yang sama, atau mengembalikan PR ke Logistic.
                'create_replacement' => $full && $po->status === PoStatus::Rejected && $po->purchaseRequisition
                    && $actor->can('create', PurchaseOrder::class)
                    && $po->purchaseRequisition->status === RequestStatus::Submitted && ! $po->purchaseRequisition->purchaseOrder,
                'return_pr' => $full && $po->status === PoStatus::Rejected && $po->purchaseRequisition
                    && $actor->can('sendBack', $po->purchaseRequisition),
                'pay' => $full && $actor->can('pay', $po),
                'export' => $full && $actor->can('export', $po),
                'export_receipts' => $full && $actor->can('exportReceipts', $po),
                'view_prices' => $prices,
            ],
        ];

        if (! $full) {
            return $data;
        }

        $data['vendor'] = $po->vendor->only(['id', 'name', 'contact_person', 'phone', 'email', 'address']);
        $data['user_request'] = $po->purchaseRequisition?->userRequest?->only(['id', 'number']);
        $data['approver'] = $this->userRef($po->approver);
        $data['rejecter'] = $this->userRef($po->rejecter);
        // PO aktif pengganti (bila PO ini ditolak) & riwayat PO lain dari PR yang sama yang ditolak Finance.
        $active = $po->purchaseRequisition?->purchaseOrder;
        $data['replacement'] = $po->status === PoStatus::Rejected && $active ? $active->only(['id', 'number']) : null;
        $data['previous_rejections'] = ($po->purchaseRequisition?->rejectedPurchaseOrders ?? collect())
            ->reject(fn ($r) => $r->id === $po->id)
            ->map(fn ($r) => self::rejectionRef($r))->values();
        $data['items'] = $po->items->map(fn ($l) => $this->line($l, [
            'quantity' => $l->quantity,
            'quantity_received' => $l->quantity_received,
            'remaining' => round($l->quantity - $l->quantity_received, 3),
            ...($prices ? ['unit_price' => $l->unit_price, 'subtotal' => $l->subtotal] : []),
        ]))->values();
        $data['receipts'] = $po->receipts->map(fn ($r) => [
            'id' => $r->id,
            'number' => $r->number,
            'delivery_note_number' => $r->delivery_note_number,
            'received_date' => $r->received_date->toDateString(),
            'note' => $r->note,
            'receiver' => $this->userRef($r->receiver),
            'created_at' => $r->created_at,
            'items' => $r->items->map(fn ($l) => $this->line($l, [
                'purchase_order_item_id' => $l->purchase_order_item_id,
                'quantity_received' => $l->quantity_received,
                'stock_before' => $l->stock_before,
                'stock_after' => $l->stock_after,
            ]))->values(),
        ])->values();
        $data['excess_deliveries'] = $po->excessDeliveries->map(fn ($e) => [
            'id' => $e->id,
            'number' => $e->number,
            'status' => $e->status->value,
            'status_label' => $e->status->label(),
            'delivery_note_number' => $e->delivery_note_number,
            'received_date' => $e->received_date->toDateString(),
            'items' => $e->items->map(fn ($l) => $this->line($l, ['quantity' => $l->quantity]))->values(),
            ...($prices ? ['total' => $e->value()] : []),
        ])->values();
        $data['logs'] = $this->logs($po);

        if ($prices) {
            $excessPay = $po->allPayments->whereNotNull('excess_delivery_id');
            $data['summary'] = [
                'total' => $po->total,
                'received_value' => $po->receivedValue(),
                'invoice_total' => round($po->payments->sum('invoice_amount'), 2),
                'paid_total' => $po->paidAmount(),
                // Tagihan baru dari kelebihan barang (berita acara disetujui Admin), di luar tagihan awal PO.
                'excess_invoice_total' => round($excessPay->sum('invoice_amount'), 2),
                'excess_paid_total' => round($excessPay->where('status', PaymentStatus::Paid)->sum('invoice_amount'), 2),
            ];
            // Semua tagihan PO: tagihan awal + tagihan dari setiap kelebihan barang (satu PO bisa punya beberapa tagihan).
            $data['payments'] = $po->allPayments->each(fn ($p) => $p->setRelation('purchaseOrder', $po))
                ->map(fn ($p) => PaymentController::presentRow($p, $actor))->values();
        }

        return $data;
    }
}
