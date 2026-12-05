<?php

namespace App\Models;

use App\Enums\ExcessStatus;
use App\Enums\PaymentStatus;
use App\Models\Concerns\IsDocument;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Kelebihan barang dari vendor pada satu penerimaan PO (lihat ExcessStatus).
 * Bila diterima lewat berita acara, nilainya (jumlah x harga satuan PO) menjadi hutang
 * tersendiri, terpisah dari tagihan PO asalnya.
 */
class ExcessDelivery extends Model
{
    use IsDocument;

    public const NUMBER_PREFIX = 'BA';

    protected $guarded = [];

    protected $hidden = ['logistic_signature', 'admin_signature', 'pickup_signature', 'sender_signature'];

    protected function casts(): array
    {
        return [
            'status' => ExcessStatus::class,
            'received_date' => 'date',
            'picked_up_date' => 'date',
            'total' => 'float',
            'logistic_signed_at' => 'datetime',
            'admin_signed_at' => 'datetime',
            'rejected_at' => 'datetime',
        ];
    }

    public function items(): HasMany
    {
        return $this->hasMany(ExcessDeliveryItem::class)->orderBy('id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class)->orderBy('id');
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function goodsReceipt(): BelongsTo
    {
        return $this->belongsTo(GoodsReceipt::class);
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'warehouse_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function logisticSigner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'logistic_signed_by');
    }

    public function adminSigner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'admin_signed_by');
    }

    public function rejecter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rejected_by');
    }

    public function pickedUpBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'picked_up_by');
    }

    /** Nilai kelebihan barang (jumlah x harga satuan PO). */
    public function value(): float
    {
        return round($this->items->sum('subtotal'), 2);
    }

    public function invoicedAmount(): float
    {
        return round($this->payments->sum('invoice_amount'), 2);
    }

    public function paidAmount(): float
    {
        return round($this->payments->where('status', PaymentStatus::Paid)->sum('invoice_amount'), 2);
    }

    /** Status hutang: none (bukan hutang) | unpaid | partial | paid. */
    public function debtStatus(): string
    {
        if ($this->status !== ExcessStatus::Approved || $this->total <= 0) {
            return 'none';
        }
        $paid = $this->paidAmount();

        return match (true) {
            $paid + 0.005 >= $this->total => 'paid',
            $paid > 0 => 'partial',
            default => 'unpaid',
        };
    }
}
