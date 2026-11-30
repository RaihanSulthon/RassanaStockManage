<?php

namespace App\Enums;

/** Peruntukan bahan. Hanya untuk barang berjenis Bahan. */
enum ItemPurpose: string
{
    case Dapur = 'dapur';
    case Housekeeping = 'housekeeping';
    case Laundry = 'laundry';

    public function label(): string
    {
        return match ($this) {
            self::Dapur => 'Dapur',
            self::Housekeeping => 'Housekeeping',
            self::Laundry => 'Laundry',
        };
    }
}

