<?php

namespace App\Models;

use App\Enums\PaymentStatus;
use App\Models\Concerns\IsDocument;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Pembayaran tagihan vendor oleh Finance. */
class Payment extends Model
{
    use IsDocument;

    public const NUMBER_PREFIX = 'PAY';

    public const METHODS = ['transfer' => 'Transfer Bank', 'tunai' => 'Tunai', 'lainnya' => 'Lainnya'];

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'status' => PaymentStatus::class,
            'invoice_date' => 'date',
            'invoice_amount' => 'float',
            'paid_date' => 'date',
            'paid_at' => 'datetime',
        ];
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    /** Diisi bila pembayaran ini untuk hutang kelebihan barang (berita acara), bukan tagihan PO. */
    public function excessDelivery(): BelongsTo
    {
        return $this->belongsTo(ExcessDelivery::class);
    }

    /**
     * Keterangan tagihan yang berasal dari kelebihan barang. Satu PO bisa punya beberapa tagihan:
     * tagihan PO awal + satu tagihan baru untuk setiap berita acara kelebihan barang yang disetujui Admin.
     */
    public function description(): ?string
    {
        if (! $this->excess_delivery_id) {
            return null;
        }

        return "Tagihan kelebihan barang dari PO {$this->purchaseOrder?->number}: barang berlebih yang datang dari vendor "
            ."dan sudah disetujui Admin untuk disimpan di gudang (berita acara {$this->excessDelivery?->number}).";
    }

    public function preparer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'prepared_by');
    }

    public function payer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'paid_by');
    }

    /** Mis. "BCA 1234567890", atau null bila bukan transfer bank. */
    public function sourceAccountLabel(): ?string
    {
        return trim("{$this->source_bank} {$this->source_account_number}") ?: null;
    }

    /** Mis. "Mandiri 0987654321 a.n. PT Sumber Pangan", atau null bila bukan transfer bank. */
    public function destinationAccountLabel(): ?string
    {
        $label = trim("{$this->destination_bank} {$this->destination_account_number}");

        return trim($label.($this->destination_account_name ? " a.n. {$this->destination_account_name}" : '')) ?: null;
    }
}
