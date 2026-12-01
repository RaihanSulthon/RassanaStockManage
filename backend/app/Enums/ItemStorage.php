<?php

namespace App\Enums;

/** Tempat penyimpanan bahan. Hanya untuk barang berjenis Bahan. */
enum ItemStorage: string
{
    case Chiller = 'chiller';
    case Frozen = 'frozen';
    case Dry = 'dry';
    case Umum = 'umum';

    public function label(): string
    {
        return match ($this) {
            self::Chiller => 'Chiller',
            self::Frozen => 'Frozen',
            self::Dry => 'Dry',
            self::Umum => 'Umum',
        };
    }
}

