<?php

namespace App\Models;

use App\Enums\ItemCategory;
use App\Enums\ItemOrigin;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Item extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'category' => ItemCategory::class,
            'origin' => ItemOrigin::class,
            'min_stock' => 'float',
            'max_stock' => 'float',
            'price' => 'float',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Nama untuk ditampilkan: "Beras · Bango", atau "Beras" bila tanpa brand.
     * Nama yang sama boleh ada di satu gudang selama brand-nya berbeda, jadi tampilan
     * (dropdown, dokumen, PDF/Excel, pesan) harus memakai ini, bukan $name saja.
     */
    protected function label(): Attribute
    {
        return Attribute::get(fn () => self::makeLabel($this->name, $this->brand));
    }

    public static function makeLabel(?string $name, ?string $brand): ?string
    {
        return $brand ? "{$name} · {$brand}" : $name;
    }

    /** Gudang pemilik barang ini (min/max/harga berlaku untuk gudang ini). */
    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'warehouse_id');
    }
}
