<?php

namespace App\Models;

use App\Enums\PoStatus;
use App\Enums\RequestStatus;
use App\Enums\TransferStatus;
use App\Models\Concerns\IsDocument;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/** UR: permintaan barang dari lapangan (Operation) ke gudang (Logistic). */
class UserRequest extends Model
{
    use IsDocument;

    public const NUMBER_PREFIX = 'UR';

    /**
     * Progres UR yang terlihat semua pihak (termasuk lapangan), dihitung otomatis dari
     * PR -> PO -> penerimaan vendor -> pengiriman ke lapangan. Tidak disimpan di database.
     */
    public const PROGRESS = [
        'draft' => 'Draft',
        'pending_budget' => 'Menunggu persetujuan Admin (di luar budget)',
        'rejected' => 'Ditolak Admin',
        'submitted' => 'Menunggu Logistic',
        'processing' => 'Diproses (PR dibuat)',
        'ordered' => 'Dipesan ke vendor',
        'arrived_partial' => 'Sebagian barang sampai di gudang',
        'arrived' => 'Barang sudah sampai di gudang',
        'shipping' => 'Dalam pengiriman ke lapangan',
        'discrepancy' => 'Ada selisih kiriman',
        'done' => 'Selesai',
    ];

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'status' => RequestStatus::class,
            'needed_date' => 'date',
            'submitted_at' => 'datetime',
            'processed_at' => 'datetime',
            'budget_month' => 'date',
            'estimated_total' => 'float',
            'is_unbudget' => 'boolean',
            'requested_additional' => 'float',
            'additional_budget' => 'float',
            'budget_reviewed_at' => 'datetime',
        ];
    }

    public function items(): HasMany
    {
        return $this->hasMany(UserRequestItem::class)->orderBy('id');
    }

    public function field(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'field_id');
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'warehouse_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function purchaseRequisition(): HasOne
    {
        return $this->hasOne(PurchaseRequisition::class);
    }

    /** Admin yang menyetujui / menolak Unbudget Request. */
    public function budgetReviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'budget_reviewed_by');
    }

    public function transfers(): HasMany
    {
        return $this->hasMany(Transfer::class)->orderBy('id');
    }

    /** Butuh relasi transfers & purchaseRequisition.purchaseOrder (dimuat otomatis jika belum). */
    public function progress(): string
    {
        if ($this->status === RequestStatus::Draft) {
            return 'draft';
        }
        if ($this->status === RequestStatus::PendingBudget) {
            return 'pending_budget';
        }
        if ($this->status === RequestStatus::Rejected) {
            return 'rejected';
        }

        // Begitu Logistic mengirim barang, progres mengikuti pengiriman ke lapangan.
        $transfers = $this->transfers;
        if ($transfers->isNotEmpty()) {
            return match (true) {
                $transfers->contains(fn ($t) => $t->status === TransferStatus::Sent) => 'shipping',
                $transfers->contains(fn ($t) => $t->status === TransferStatus::Discrepancy) => 'discrepancy',
                default => 'done',
            };
        }

        if ($this->status === RequestStatus::Submitted) {
            return 'submitted';
        }

        $po = $this->purchaseRequisition?->purchaseOrder;

        return match ($po?->status) {
            PoStatus::Sent => 'ordered',
            PoStatus::PartiallyReceived => 'arrived_partial',
            PoStatus::Received => 'arrived',
            PoStatus::Closed => $po->receipts()->exists() ? 'arrived' : 'processing',
            default => 'processing',
        };
    }

    public function progressLabel(): string
    {
        return self::PROGRESS[$this->progress()];
    }

    /** Filter daftar UR berdasarkan progres (logika sama dengan progress()). */
    public function scopeWhereProgress(Builder $query, string $key): void
    {
        $sent = fn ($t) => $t->where('status', TransferStatus::Sent->value);
        $discrepancy = fn ($t) => $t->where('status', TransferStatus::Discrepancy->value);
        $arrived = fn ($p) => $p->where(fn ($w) => $w->where('status', PoStatus::Received->value)
            ->orWhere(fn ($c) => $c->where('status', PoStatus::Closed->value)->has('receipts')));
        $viaPo = fn (callable $po) => $query->where('status', RequestStatus::Processed->value)->doesntHave('transfers')
            ->whereHas('purchaseRequisition.purchaseOrder', $po);

        match ($key) {
            'draft' => $query->where('status', RequestStatus::Draft->value),
            'pending_budget' => $query->where('status', RequestStatus::PendingBudget->value),
            'rejected' => $query->where('status', RequestStatus::Rejected->value),
            'submitted' => $query->where('status', RequestStatus::Submitted->value)->doesntHave('transfers'),
            'shipping' => $query->whereHas('transfers', $sent),
            'discrepancy' => $query->whereHas('transfers', $discrepancy)->whereDoesntHave('transfers', $sent),
            'done' => $query->has('transfers')->whereDoesntHave('transfers', fn ($t) => $t->whereIn('status', [
                TransferStatus::Sent->value, TransferStatus::Discrepancy->value,
            ])),
            'ordered' => $viaPo(fn ($p) => $p->where('status', PoStatus::Sent->value)),
            'arrived_partial' => $viaPo(fn ($p) => $p->where('status', PoStatus::PartiallyReceived->value)),
            'arrived' => $viaPo($arrived),
            'processing' => $query->where('status', RequestStatus::Processed->value)->doesntHave('transfers')
                ->whereDoesntHave('purchaseRequisition.purchaseOrder', fn ($p) => $p->where(fn ($w) => $w
                    ->whereIn('status', [PoStatus::Sent->value, PoStatus::PartiallyReceived->value])
                    ->orWhere(fn ($a) => $arrived($a)))),
            default => null,
        };
    }
}
