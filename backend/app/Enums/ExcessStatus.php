<?php

namespace App\Enums;

/**
 * Status kelebihan barang dari vendor:
 *  Diterima lewat berita acara : pending_signature -> pending_approval -> approved (stok bertambah, jadi hutang)
 *  Tidak diterima              : awaiting_pickup -> picked_up (stok tidak berubah)
 * Berita acara yang ditolak Admin (atau dibatalkan Logistic sebelum ditandatangani) menjadi awaiting_pickup.
 */
enum ExcessStatus: string
{
    case PendingSignature = 'pending_signature';
    case PendingApproval = 'pending_approval';
    case Approved = 'approved';
    case AwaitingPickup = 'awaiting_pickup';
    case PickedUp = 'picked_up';

    public function label(): string
    {
        return match ($this) {
            self::PendingSignature => 'Menunggu Tanda Tangan Gudang',
            self::PendingApproval => 'Menunggu Approval Admin',
            self::Approved => 'Disetujui (Masuk Stok)',
            self::AwaitingPickup => 'Menunggu Diambil Vendor',
            self::PickedUp => 'Sudah Diambil Vendor',
        };
    }

    /** Berita acara penerimaan (lewat tanda tangan Logistic & Admin). */
    public function isBeritaAcara(): bool
    {
        return in_array($this, [self::PendingSignature, self::PendingApproval, self::Approved], true);
    }
}
