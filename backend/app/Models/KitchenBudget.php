<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Penetapan budget bulanan Kitchen per lapangan oleh Admin (append-only, riwayat tersimpan).
 * type regular: berlaku mulai `month` sampai diganti budget reguler yang lebih baru.
 * type override: nominal khusus untuk satu bulan `month` saja.
 */
class KitchenBudget extends Model
{
    public const REGULAR = 'regular';

    public const OVERRIDE = 'override';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['month' => 'date', 'amount' => 'float'];
    }

    public function field(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'field_id');
    }

    public function setter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'set_by');
    }
}
