<?php

namespace App\Enums;

/** Asal barang: produksi dalam negeri atau impor. */
enum ItemOrigin: string
{
    case Lokal = 'lokal';
    case Impor = 'impor';

    public function label(): string
    {
        return match ($this) {
            self::Lokal => 'Lokal',
            self::Impor => 'Impor',
        };
    }
}
