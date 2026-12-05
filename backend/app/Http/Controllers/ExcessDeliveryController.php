<?php

namespace App\Http\Controllers;

use App\Enums\ExcessStatus;
use App\Enums\MovementType;
use App\Enums\PaymentStatus;
use App\Enums\Role;
use App\Http\Controllers\Concerns\PresentsDocuments;
use App\Models\ExcessDelivery;
use App\Models\User;
use App\Support\DocumentExport;
use App\Support\Fmt;
use App\Support\Notifier;
use App\Support\StockService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Kelebihan barang dari vendor (dicatat Logistic saat penerimaan PO):
 *  - Pengirim masih di lokasi: langsung dibawa kembali pengirim ("Dibawa Kembali Pengirim"), tanpa berita acara.
 *  - Pengirim tidak di lokasi & diterima gudang: berita acara ditandatangani Logistic -> Admin menandatangani (approve)
 *    -> stok gudang bertambah otomatis dan nilainya menjadi tagihan baru untuk PO yang sama (terpisah dari tagihan
 *    awal PO), dibayar Finance.
 *  - Pengirim tidak di lokasi & tidak diterima gudang (atau berita acara ditolak Admin): berita acara titipan
 *    "Dititipkan, Menunggu Diambil Pengirim" -> saat diambil, ditandatangani Gudang & Pengirim -> "Sudah Diambil Pengirim".
 *  Admin, Purchasing & Finance diberi tahu setiap kejadian.
 */
class ExcessDeliveryController extends Controller
{
    use PresentsDocuments;

    private const DEBT_LABELS = ['none' => '-', 'unpaid' => 'Belum dibayar', 'partial' => 'Dibayar sebagian', 'paid' => 'Lunas'];

    public function index(Request $request): JsonResponse
    {
        $rows = $this->filtered($request)->withCount('items')->with(['payments', 'items'])->paginate(15);

        return response()->json($this->paginated($rows, fn ($e) => $this->present($e, $request->user(), false)));
    }

    public function show(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        Gate::authorize('view', $excessDelivery);

        return response()->json(['data' => $this->present($this->load($excessDelivery), $request->user())]);
    }

    /** Logistic menandatangani berita acara, lalu dikirim ke Admin untuk ditandatangani (approval). */
    public function sign(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        $actor = $request->user();
        $signature = $this->signature($request);
        $note = $request->validate(['note' => ['nullable', 'string', 'max:1000']])['note'] ?? null;

        DB::transaction(function () use ($excessDelivery, $actor, $signature, $note) {
            $e = ExcessDelivery::lockForUpdate()->findOrFail($excessDelivery->id);
            Gate::authorize('sign', $e);
            $e->update([
                'status' => ExcessStatus::PendingApproval,
                'logistic_signed_by' => $actor->id,
                'logistic_signed_at' => now(),
                'logistic_signature' => $signature,
                'note' => $note ?? $e->note,
            ]);
            $e->addLog($actor, 'ba_signed', $note ? ['note' => $note] : null);

            Notifier::role(Role::Admin, "Berita acara menunggu tanda tangan Admin: {$e->number}",
                "Gudang {$e->warehouse->name} mengajukan penerimaan kelebihan barang dari PO {$e->purchaseOrder->number}. Periksa lalu tanda tangani (approve) atau tolak.",
                "/excess/{$e->id}");
            $this->inform($e, $actor, 'excess_signed', "Berita acara {$e->number} diajukan ke Admin",
                "Gudang {$e->warehouse->name} menandatangani berita acara kelebihan barang dan mengirimkannya ke Admin untuk disetujui.");
        });

        return $this->fresh($excessDelivery, $actor);
    }

    /** Logistic batal mengajukan berita acara: kelebihan tidak diterima, dititipkan sampai diambil pengirim. */
    public function decline(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['note' => ['required', 'string', 'max:1000']], ['note.required' => 'Tuliskan alasan kelebihan barang tidak diterima.']);

        DB::transaction(function () use ($excessDelivery, $actor, $data) {
            $e = ExcessDelivery::lockForUpdate()->findOrFail($excessDelivery->id);
            Gate::authorize('decline', $e);
            $e->update(['status' => ExcessStatus::Held, 'note' => $data['note']]);
            $e->addLog($actor, 'ba_declined', ['note' => $data['note']]);
            $this->inform($e, $actor, 'excess_declined', "Kelebihan barang {$e->number} tidak diterima gudang",
                "Gudang {$e->warehouse->name} tidak menerima kelebihan barang ({$data['note']}). Barang dititipkan di gudang sampai diambil pengirim (berita acara titipan); stok tidak berubah.",
                [Role::Admin, Role::Purchasing, Role::Finance]);
        });

        return $this->fresh($excessDelivery, $actor);
    }

    /**
     * Admin menandatangani berita acara (approve): stok gudang bertambah otomatis sebesar kelebihan barang,
     * dan nilainya (jumlah x harga satuan PO) tercatat sebagai hutang terpisah dari tagihan PO.
     */
    public function approve(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        $actor = $request->user();
        $signature = $this->signature($request);

        DB::transaction(function () use ($excessDelivery, $actor, $signature) {
            $e = ExcessDelivery::lockForUpdate()->findOrFail($excessDelivery->id);
            Gate::authorize('approve', $e);
            $e->load(['items.item', 'purchaseOrder', 'warehouse']);
            $po = $e->purchaseOrder;

            foreach ($e->items as $l) {
                $after = StockService::move($e->warehouse_id, $l->item_id, $l->quantity, MovementType::ExcessReceipt,
                    now()->toDateString(), $e, $actor, "Berita acara {$e->number} (kelebihan {$po->number}, surat jalan {$e->delivery_note_number})");
                $l->update(['stock_before' => round($after - $l->quantity, 3), 'stock_after' => $after]);
            }

            $e->update([
                'status' => ExcessStatus::Approved,
                'admin_signed_by' => $actor->id,
                'admin_signed_at' => now(),
                'admin_signature' => $signature,
                'total' => $e->value(),
            ]);
            $e->addLog($actor, 'ba_approved', ['po' => $po->number]);

            // Tagihan baru untuk PO yang sama (terpisah dari tagihan awal PO): satu PO bisa punya beberapa tagihan.
            // No. tagihan sementara = nomor berita acara; Finance bisa menggantinya dengan no. invoice vendor (Edit).
            $payment = null;
            if ($e->total > 0) {
                $payment = $e->payments()->create([
                    'purchase_order_id' => $po->id,
                    'status' => PaymentStatus::Prepared,
                    'invoice_number' => $e->number,
                    'invoice_date' => now()->toDateString(),
                    'invoice_amount' => $e->total,
                    'prepared_by' => $actor->id,
                ]);
                $payment->setRelation('purchaseOrder', $po)->setRelation('excessDelivery', $e);
                $detail = ['payment' => $payment->number, 'invoice' => $payment->invoice_number, 'amount' => $payment->invoice_amount];
                $payment->addLog($actor, 'prepared', $detail + ['note' => $payment->description()]);
                $e->addLog($actor, 'payment_prepared', $detail);
            }

            Notifier::role(Role::Logistic, "Berita acara disetujui: {$e->number}",
                "Admin menyetujui penerimaan kelebihan barang dari PO {$po->number}. Stok gudang sudah bertambah.",
                "/excess/{$e->id}", $e->warehouse_id);
            $this->inform($e, $actor, 'excess_approved', "Berita acara {$e->number} disetujui Admin",
                'Kelebihan barang masuk stok gudang '.$e->warehouse->name.'.'
                .($payment ? " Tagihan baru {$payment->number} senilai ".Fmt::money($e->total).' dibuat untuk PO ini, terpisah dari tagihan awal PO.' : ''),
                [Role::Purchasing]);
            if ($payment) {
                Notifier::role(Role::Finance, "Tagihan baru dari kelebihan barang: {$po->number}",
                    "Admin menyetujui berita acara {$e->number}. Tagihan {$payment->number} senilai ".Fmt::money($e->total)
                    ." dibuat untuk PO {$po->number} (barang berlebih yang disetujui Admin untuk disimpan di gudang), terpisah dari tagihan awal PO. "
                    .'Periksa, ganti no. tagihan dengan no. invoice vendor bila ada, lalu lakukan pembayaran.',
                    "/po/{$po->id}");
            }
        });

        return $this->fresh($excessDelivery, $actor);
    }

    /** Admin menolak berita acara: kelebihan barang tidak diterima, dititipkan sampai diambil pengirim. */
    public function reject(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['note' => ['required', 'string', 'max:1000']], ['note.required' => 'Tuliskan alasan berita acara ditolak.']);

        DB::transaction(function () use ($excessDelivery, $actor, $data) {
            $e = ExcessDelivery::lockForUpdate()->findOrFail($excessDelivery->id);
            Gate::authorize('reject', $e);
            $e->update([
                'status' => ExcessStatus::Held,
                'rejected_by' => $actor->id,
                'rejected_at' => now(),
                'rejection_note' => $data['note'],
            ]);
            $e->addLog($actor, 'ba_rejected', ['note' => $data['note']]);

            Notifier::role(Role::Logistic, "Berita acara ditolak: {$e->number}",
                "Admin menolak penerimaan kelebihan barang ({$data['note']}). Barang dititipkan di gudang sampai diambil pengirim; saat diambil, tanda tangani berita acara titipan bersama pengirim.",
                "/excess/{$e->id}", $e->warehouse_id);
            $this->inform($e, $actor, 'excess_rejected', "Berita acara {$e->number} ditolak Admin",
                "Admin menolak penerimaan kelebihan barang ({$data['note']}). Barang dititipkan di gudang sampai diambil pengirim; stok tidak berubah.");
        });

        return $this->fresh($excessDelivery, $actor);
    }

    /**
     * Barang titipan diambil pengirim: berita acara titipan ditandatangani petugas gudang (Logistic) & pengirim.
     * Stok tidak berubah.
     */
    public function pickup(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate([
            'picked_up_date' => ['required', 'date', 'before_or_equal:today'],
            'pickup_note' => ['nullable', 'string', 'max:1000'],
            'sender_name' => ['required', 'string', 'max:100'],
        ], [
            'picked_up_date.before_or_equal' => 'Tanggal diambil tidak boleh di masa depan.',
            'sender_name.required' => 'Nama pengirim yang mengambil barang wajib diisi.',
        ]);
        $signature = $this->signature($request);
        $senderSignature = $this->signature($request, 'sender_signature', 'Tanda tangan pengirim');

        DB::transaction(function () use ($excessDelivery, $actor, $data, $signature, $senderSignature) {
            $e = ExcessDelivery::lockForUpdate()->findOrFail($excessDelivery->id);
            Gate::authorize('pickup', $e);
            if ($data['picked_up_date'] < $e->received_date->toDateString()) {
                throw ValidationException::withMessages(['picked_up_date' => ['Tanggal diambil tidak boleh sebelum tanggal barang diterima ('.Fmt::date($e->received_date).').']]);
            }
            $e->update([
                'status' => ExcessStatus::PickedUp,
                'picked_up_by' => $actor->id,
                'picked_up_date' => $data['picked_up_date'],
                'pickup_note' => $data['pickup_note'] ?? null,
                'pickup_signature' => $signature,
                'sender_name' => trim($data['sender_name']),
                'sender_signature' => $senderSignature,
            ]);
            $e->addLog($actor, 'picked_up', array_filter(['sender' => $e->sender_name, 'note' => $data['pickup_note'] ?? null]));

            $this->inform($e, $actor, 'excess_picked_up', "Kelebihan barang {$e->number} sudah diambil pengirim",
                "Barang titipan sudah diambil pengirim ({$e->sender_name}) pada ".Fmt::date($data['picked_up_date'])
                .(($data['pickup_note'] ?? null) ? " ({$data['pickup_note']})" : '').'. Berita acara titipan ditandatangani gudang & pengirim.',
                [Role::Admin, Role::Purchasing, Role::Finance]);
        });

        return $this->fresh($excessDelivery, $actor);
    }

    /** Finance menambah tagihan kelebihan barang secara manual (bila tagihan otomatis dari approval Admin dihapus / dipecah). */
    public function storePayment(Request $request, ExcessDelivery $excessDelivery): JsonResponse
    {
        Gate::authorize('pay', $excessDelivery);
        $actor = $request->user();
        $data = PaymentController::invoiceRules($request);
        $left = round($excessDelivery->total - $excessDelivery->invoicedAmount(), 2);
        if ($data['invoice_amount'] > $left + 0.005) {
            throw ValidationException::withMessages(['invoice_amount' => ['Maksimal '.Fmt::money($left).' (nilai kelebihan barang yang belum ditagihkan).']]);
        }

        $payment = DB::transaction(function () use ($excessDelivery, $actor, $data) {
            $payment = $excessDelivery->payments()->create([
                ...$data,
                'purchase_order_id' => $excessDelivery->purchase_order_id,
                'status' => PaymentStatus::Prepared,
                'prepared_by' => $actor->id,
            ]);
            $detail = ['payment' => $payment->number, 'invoice' => $payment->invoice_number, 'amount' => $payment->invoice_amount];
            $payment->addLog($actor, 'prepared', $detail + ['note' => "Hutang kelebihan barang {$excessDelivery->number} (dari {$excessDelivery->purchaseOrder->number})"]);
            $excessDelivery->addLog($actor, 'payment_prepared', $detail);

            return $payment;
        });

        return response()->json(['data' => PaymentController::presentRow($payment->load('preparer'), $actor)], 201);
    }

    /** Dokumen berita acara (PDF/Excel) dengan kolom tanda tangan Gudang & Admin. */
    public function export(Request $request, ExcessDelivery $excessDelivery, string $format)
    {
        Gate::authorize('export', $excessDelivery);
        $this->exportFormat($format);
        $e = $this->load($excessDelivery);
        $actor = $request->user();
        $prices = $actor->role->isPrivileged();
        $po = $e->purchaseOrder;
        $isBa = $e->status->isBeritaAcara();
        $approved = $e->status === ExcessStatus::Approved;

        $cols = [['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Penyimpanan'], ['label' => 'Satuan'], ['label' => 'Jumlah Kelebihan', 'type' => 'qty']];
        if ($approved) {
            array_push($cols, ['label' => 'Stok Gudang Sebelum', 'type' => 'qty'], ['label' => 'Stok Gudang Sesudah', 'type' => 'qty']);
        }
        if ($prices) {
            array_push($cols, ['label' => 'Harga Satuan PO', 'type' => 'money'], ['label' => 'Nilai', 'type' => 'money']);
        }
        $rows = $e->items->values()->map(function ($l, $i) use ($approved, $prices) {
            $row = [$i + 1, $l->item->label, $l->item->storageText(), $l->item->unit, $l->quantity];
            if ($approved) {
                array_push($row, $l->stock_before, $l->stock_after);
            }
            if ($prices) {
                array_push($row, $l->unit_price, $l->subtotal);
            }

            return $row;
        })->all();
        $totals = $prices ? [...array_fill(0, count($cols) - 1, null), $e->value()] : null;
        if ($totals) {
            $totals[1] = 'TOTAL';
        }

        $title = match (true) {
            $isBa => 'Berita Acara Penerimaan Kelebihan Barang',
            $e->status->isTitipan() => 'Berita Acara Titipan Kelebihan Barang (Tidak Diterima Gudang)',
            default => 'Catatan Kelebihan Barang (Dibawa Kembali Pengirim)',
        };
        $doc = (new DocumentExport($title, "berita-acara-{$e->number}"))
            ->meta('Nomor', $e->number)
            ->meta('Status', $e->status->label())
            ->meta('Nomor PO', $po->number)
            ->meta('Vendor', $po->vendor?->name)
            ->meta('Gudang', $e->warehouse->name)
            ->meta('Surat jalan', $e->delivery_note_number)
            ->meta('Tanggal barang datang', Fmt::date($e->received_date))
            ->meta('Dicatat oleh', $e->creator?->name);
        if ($e->rejected_at) {
            $doc->meta('Ditolak Admin', "{$e->rejecter?->name} (".Fmt::datetime($e->rejected_at)."): {$e->rejection_note}");
        }
        if ($e->picked_up_date) {
            $doc->meta('Diambil pengirim', Fmt::date($e->picked_up_date).($e->sender_name ? " · {$e->sender_name}" : '').($e->pickup_note ? " · {$e->pickup_note}" : ''));
        }
        if ($prices && $approved) {
            $doc->meta('Hutang', Fmt::money($e->total).' · '.self::DEBT_LABELS[$e->debtStatus()].' (terpisah dari tagihan '.$po->number.')');
        }
        $doc->meta('Catatan', $e->note)
            ->table('Rincian kelebihan barang', $cols, $rows, $totals);

        if ($isBa) {
            $doc->note("Dengan ini menyatakan bahwa gudang {$e->warehouse->name} menerima kelebihan barang dari vendor "
                .($po->vendor?->name ?? '-')." atas {$po->number} (surat jalan {$e->delivery_note_number}) sesuai rincian di atas. "
                .'Kelebihan barang masuk stok gudang setelah berita acara ditandatangani Admin.')
                ->signature($this->signer('Pihak Gudang (Logistic)', $e->logisticSigner, $e->logistic_signed_at, $e->logistic_signature))
                ->signature($this->signer('Menyetujui (Admin)', $e->adminSigner, $e->admin_signed_at, $e->admin_signature));
        } elseif ($e->status->isTitipan()) {
            $doc->note("Pengirim tidak berada di lokasi saat barang datang. Kelebihan barang dari vendor ".($po->vendor?->name ?? '-')
                ." atas {$po->number} (surat jalan {$e->delivery_note_number}) tidak diterima gudang {$e->warehouse->name} "
                .'dan dititipkan sampai diambil oleh pengirim. Tidak masuk stok gudang. '
                .'Dengan ditandatanganinya berita acara ini, barang di atas telah diserahkan kembali kepada pengirim.')
                ->signature([...$this->signer('Pihak Gudang (Logistic)', $e->pickedUpBy, null, $e->pickup_signature), 'signed_at' => $e->picked_up_date ? Fmt::date($e->picked_up_date) : null])
                ->signature(['title' => 'Pengirim', 'name' => $e->sender_name, 'signed_at' => $e->picked_up_date ? Fmt::date($e->picked_up_date) : null, 'image' => $e->sender_signature]);
        } else {
            $doc->note('Pengirim berada di lokasi saat barang datang; kelebihan barang langsung dibawa kembali oleh pengirim. Tidak masuk stok gudang.');
        }

        return $doc->download($format, $actor);
    }

    /** Rekap kelebihan barang sesuai filter; mode hutang = berita acara disetujui per tanggal approval. */
    public function exportRecap(Request $request, string $format)
    {
        $this->exportFormat($format);
        $actor = $request->user();
        $prices = $actor->role->isPrivileged();
        $debt = $request->boolean('debt') && $prices;
        $f = $this->dateFilters($request);
        $rows = $this->filtered($request)->with(['items.item', 'payments'])->limit(500)->get();

        $from = $f['date_from'] ?? null;
        $to = $f['date_to'] ?? null;
        $period = match (true) {
            ! $from && ! $to => 'Semua tanggal',
            $from === $to => Fmt::date($from),
            default => ($from ? Fmt::date($from) : '...').' s/d '.($to ? Fmt::date($to) : '...'),
        };

        $cols = [['label' => 'No', 'type' => 'int'], ['label' => 'Nomor'], ['label' => $debt ? 'Tgl Disetujui' : 'Tgl Datang'], ['label' => 'Dari PO'],
            ['label' => 'Vendor'], ['label' => 'Gudang'], ['label' => 'Status'], ['label' => 'Jml Barang', 'type' => 'int']];
        if ($prices) {
            $cols[] = ['label' => 'Nilai', 'type' => 'money'];
        }
        if ($debt) {
            array_push($cols, ['label' => 'Sudah Dibayar', 'type' => 'money'], ['label' => 'Sisa Hutang', 'type' => 'money'], ['label' => 'Status Bayar']);
        }

        $doc = (new DocumentExport($debt ? 'Rekap Hutang Kelebihan Barang' : 'Rekap Kelebihan Barang dari Vendor', ($debt ? 'rekap-hutang-kelebihan-' : 'rekap-kelebihan-barang-').($from ?? 'semua').'-'.($to ?? 'semua')))
            ->meta($debt ? 'Periode (tanggal disetujui)' : 'Periode (tanggal datang)', $period)
            ->meta('Jumlah dokumen', $rows->count());
        if ($debt) {
            $doc->meta('Total hutang', Fmt::money($rows->sum('total')))
                ->meta('Sudah dibayar', Fmt::money($rows->sum(fn ($e) => $e->paidAmount())))
                ->meta('Sisa hutang', Fmt::money($rows->sum(fn ($e) => max(0, $e->total - $e->paidAmount()))));
        }

        $doc->table('Ringkasan', $cols, $rows->values()->map(function ($e, $i) use ($prices, $debt) {
            $row = [$i + 1, $e->number, Fmt::date($debt ? $e->admin_signed_at : $e->received_date), $e->purchaseOrder?->number,
                $e->purchaseOrder?->vendor?->name, $e->warehouse?->name, $e->status->label(), $e->items->count()];
            if ($prices) {
                $row[] = $e->value();
            }
            if ($debt) {
                array_push($row, $e->paidAmount(), max(0, round($e->total - $e->paidAmount(), 2)), self::DEBT_LABELS[$e->debtStatus()]);
            }

            return $row;
        })->all());

        foreach ($rows as $e) {
            $doc->table("{$e->number} · {$e->purchaseOrder?->number} · Surat jalan {$e->delivery_note_number} · {$e->status->label()}",
                [['label' => 'No', 'type' => 'int'], ['label' => 'Nama Barang'], ['label' => 'Satuan'], ['label' => 'Jumlah Kelebihan', 'type' => 'qty']],
                $e->items->values()->map(fn ($l, $i) => [$i + 1, $l->item->label, $l->item->unit, $l->quantity])->all());
        }

        if ($debt) {
            $doc->note('Hutang kelebihan barang dicatat terpisah dari tagihan PO asalnya.');
        }

        return $doc->download($format, $actor);
    }

    // ---------------------------------------------------------------------

    private function filtered(Request $request): Builder
    {
        $actor = $request->user();
        Gate::authorize('viewAny', ExcessDelivery::class);
        $f = $this->dateFilters($request);
        $search = trim((string) ($f['search'] ?? ''));
        // Mode hutang: berita acara yang sudah disetujui (bernilai), disaring per tanggal approval.
        $debt = $request->boolean('debt') && $actor->role->isPrivileged();
        $dateCol = $debt ? 'admin_signed_at' : 'received_date';

        return ExcessDelivery::query()
            ->with(['warehouse:id,name,type', 'purchaseOrder:id,number,vendor_id', 'purchaseOrder.vendor:id,name', 'creator:id,name'])
            ->when($actor->hasRole(Role::Logistic), fn ($q) => $q->whereIn('warehouse_id', $actor->assignedLocationIds()))
            ->when($debt, fn ($q) => $q->where('status', ExcessStatus::Approved->value)->where('total', '>', 0))
            ->when(! $debt && ($f['status'] ?? null), fn ($q) => $q->where('status', $f['status']))
            ->when($f['date_from'] ?? null, fn ($q, $v) => $q->whereDate($dateCol, '>=', $v))
            ->when($f['date_to'] ?? null, fn ($q, $v) => $q->whereDate($dateCol, '<=', $v))
            ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q->where('number', 'ilike', "%{$search}%")
                ->orWhere('delivery_note_number', 'ilike', "%{$search}%")
                ->orWhereHas('purchaseOrder', fn ($p) => $p->where('number', 'ilike', "%{$search}%"))
                ->orWhereHas('purchaseOrder.vendor', fn ($v) => $v->where('name', 'ilike', "%{$search}%"))
                ->orWhereHas('items.item', fn ($i) => $i->where('name', 'ilike', "%{$search}%"))))
            ->orderByDesc($debt ? 'admin_signed_at' : 'id')->orderByDesc('id');
    }

    /**
     * Tanda tangan dari layar (digambar) atau unggahan. FE selalu mengirim JPEG berlatar putih (data URL)
     * yang sudah diperkecil: PDF (dompdf) bisa menyematkan JPEG tanpa ekstensi PHP GD, PNG tidak.
     */
    private function signature(Request $request, string $field = 'signature', string $label = 'Tanda tangan'): string
    {
        $sig = $request->validate([$field => ['required', 'string', 'max:800000']], [
            "{$field}.required" => "{$label} wajib diisi: gambar di layar atau unggah gambar tanda tangan.",
            "{$field}.max" => "Gambar {$label} terlalu besar.",
        ])[$field];

        $bin = preg_match('#^data:image/jpeg;base64,([A-Za-z0-9+/=]+)$#', $sig, $m) ? base64_decode($m[1], true) : false;
        $info = $bin ? @getimagesizefromstring($bin) : false;
        if (! $info || $info[2] !== IMAGETYPE_JPEG || $info[0] < 20 || $info[1] < 10 || $info[0] > 2000 || $info[1] > 1200) {
            throw ValidationException::withMessages([$field => ["{$label} tidak valid. Gambar ulang atau unggah gambar PNG/JPG."]]);
        }

        return $sig;
    }

    private function signer(string $title, ?User $user, $at, ?string $image): array
    {
        return [
            'title' => $title,
            'name' => $user?->name,
            'role' => $user?->role->label(),
            'signed_at' => $at ? Fmt::datetime($at) : null,
            'image' => $image,
        ];
    }

    /**
     * Purchasing & Finance (dan Admin untuk barang titipan) berhak tahu setiap langkah pengurusan kelebihan barang,
     * tetapi tidak ikut mengurusnya: hanya notifikasi info + catatan di riwayat PO asalnya.
     */
    private function inform(ExcessDelivery $e, User $actor, string $poAction, string $title, string $message, array $roles = [Role::Purchasing, Role::Finance]): void
    {
        $po = $e->purchaseOrder;
        $po->addLog($actor, $poAction, ['note' => "{$title}. {$message}"]);

        foreach ($roles as $role) {
            Notifier::role($role, "Info: {$title}", "PO {$po->number}: {$message} (Info saja, tidak perlu tindakan.)", "/excess/{$e->id}");
        }
    }

    private function load(ExcessDelivery $e): ExcessDelivery
    {
        return $e->load(['items.item', 'purchaseOrder.vendor', 'warehouse', 'goodsReceipt:id,number', 'creator:id,name,role',
            'logisticSigner:id,name,role', 'adminSigner:id,name,role', 'rejecter:id,name,role', 'pickedUpBy:id,name',
            'payments.preparer:id,name', 'payments.payer:id,name', 'logs.user']);
    }

    private function fresh(ExcessDelivery $e, User $actor): JsonResponse
    {
        return response()->json(['data' => $this->present($this->load($e->refresh()), $actor)]);
    }

    private function present(ExcessDelivery $e, User $actor, bool $full = true): array
    {
        $prices = $actor->role->isPrivileged();
        $debt = $e->debtStatus();

        $data = [
            'id' => $e->id,
            'number' => $e->number,
            'status' => $e->status->value,
            'status_label' => $e->status->label(),
            'purchase_order' => $e->purchaseOrder?->only(['id', 'number']),
            'vendor' => $e->purchaseOrder?->vendor?->only(['id', 'name']),
            'warehouse' => $this->locationRef($e->warehouse),
            'delivery_note_number' => $e->delivery_note_number,
            'received_date' => $e->received_date->toDateString(),
            'items_count' => $e->items_count ?? $e->items->count(),
            'creator' => $this->userRef($e->creator),
            'approved_at' => $e->admin_signed_at,
            'created_at' => $e->created_at,
            ...($prices ? [
                'total' => $e->status === ExcessStatus::Approved ? $e->total : $e->value(),
                'debt_status' => $debt,
                'debt_status_label' => self::DEBT_LABELS[$debt],
                'paid_total' => $e->paidAmount(),
            ] : []),
        ];
        if (! $full) {
            return $data;
        }

        $sig = fn (?User $u, $at, ?string $img) => $at ? ['user' => $this->userRef($u), 'role' => $u?->role->label(), 'signed_at' => $at, 'image' => $img] : null;

        return $data + [
            'goods_receipt' => $e->goodsReceipt?->only(['id', 'number']),
            'note' => $e->note,
            'items' => $e->items->map(fn ($l) => $this->line($l, [
                'quantity' => $l->quantity,
                'stock_before' => $l->stock_before,
                'stock_after' => $l->stock_after,
                ...($prices ? ['unit_price' => $l->unit_price, 'subtotal' => $l->subtotal] : []),
            ]))->values(),
            'logistic_signature' => $sig($e->logisticSigner, $e->logistic_signed_at, $e->logistic_signature),
            'admin_signature' => $sig($e->adminSigner, $e->admin_signed_at, $e->admin_signature),
            'rejection' => $e->rejected_at ? ['user' => $this->userRef($e->rejecter), 'at' => $e->rejected_at, 'note' => $e->rejection_note] : null,
            'pickup' => $e->picked_up_date ? [
                'user' => $this->userRef($e->pickedUpBy),
                'date' => $e->picked_up_date->toDateString(),
                'note' => $e->pickup_note,
                'signature' => $e->pickup_signature,
                'sender_name' => $e->sender_name,
                'sender_signature' => $e->sender_signature,
            ] : null,
            ...($prices ? [
                // Bentuk sama seperti PO supaya komponen pembayaran FE bisa dipakai ulang.
                'summary' => [
                    'total' => $e->total,
                    'received_value' => $e->total,
                    'invoice_total' => $e->invoicedAmount(),
                    'paid_total' => $e->paidAmount(),
                ],
                'payments' => $e->payments->map(fn ($p) => PaymentController::presentRow($p, $actor))->values(),
            ] : []),
            'logs' => $this->logs($e),
            'can' => [
                'sign' => $actor->can('sign', $e),
                'decline' => $actor->can('decline', $e),
                'approve' => $actor->can('approve', $e),
                'reject' => $actor->can('reject', $e),
                'pickup' => $actor->can('pickup', $e),
                'pay' => $actor->can('pay', $e),
                'export' => $actor->can('export', $e),
                'view_prices' => $prices,
            ],
        ];
    }
}
