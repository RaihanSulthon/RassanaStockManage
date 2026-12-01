<?php

namespace App\Models;

use App\Enums\ItemCategory;
use App\Enums\ItemNature;
use App\Enums\ItemOrigin;
use App\Enums\ItemPurpose;
use App\Enums\ItemStorage;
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
            'storage' => ItemStorage::class,
            'nature' => ItemNature::class,
            'purpose' => ItemPurpose::class,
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

    /** Atribut khusus bahan untuk API (null untuk barang atau bila belum diisi). */
    public function bahanAttributes(): array
    {
        return [
            'storage' => $this->storage?->value,
            'storage_label' => $this->storage?->label(),
            'nature' => $this->nature?->value,
            'nature_label' => $this->nature?->label(),
            'purpose' => $this->purpose?->value,
            'purpose_label' => $this->purpose?->label(),
        ];
    }

    /** Tempat penyimpanan untuk dokumen PDF/Excel ("-" untuk barang / belum diisi). */
    public function storageText(): string
    {
        return $this->storage?->label() ?? '-';
    }

    /**
     * Isian wajib yang belum diisi (data lama sebelum aturan wajib diberlakukan).
     * Harga hanya dihitung untuk role yang boleh melihat/mengisi harga.
     *
     * @return array<int, string>
     */
    public function missingFields(bool $withPrice): array
    {
        $isBahan = $this->category === ItemCategory::Bahan;

        return array_keys(array_filter([
            'Brand' => ! $this->brand,
            'Asal barang' => ! $this->origin,
            'Penyimpanan' => $isBahan && ! $this->storage,
            'Sifat' => $isBahan && ! $this->nature,
            'Peruntukan' => $isBahan && ! $this->purpose,
            'Stok minimal' => $this->min_stock === null,
            'Stok maksimal' => $this->max_stock === null,
            'Harga' => $withPrice && $this->price === null,
        ]));
    }

    /** Gudang pemilik barang ini (min/max/harga berlaku untuk gudang ini). */
    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'warehouse_id');
    }
}
