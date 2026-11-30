<?php

namespace App\Enums;

/** Sifat bahan. Hanya untuk barang berjenis Bahan. */
enum ItemNature: string
{
    case Cair = 'cair';
    case Padat = 'padat';
    case Gas = 'gas';

    public function label(): string
    {
        return match ($this) {
            self::Cair => 'Cair',
            self::Padat => 'Padat',
            self::Gas => 'Gas',
        };
    }
}

