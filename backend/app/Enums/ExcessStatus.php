<?php

namespace App\Enums;

/**
 * Status kelebihan barang dari vendor (gudang hanya mencatat penerimaan sebesar yang dipesan):
 *  Pengirim masih di lokasi                    : returned (langsung dibawa kembali pengirim, tanpa berita acara)
 *  Pengirim tidak di lokasi, diterima gudang   : pending_signature -> pending_approval -> approved
 *                                                (berita acara Gudang & Admin; stok bertambah, jadi hutang)
 *  Pengirim tidak di lokasi, tidak diterima    : held -> picked_up
 *                                                (berita acara titipan, ditandatangani Gudang & Pengirim saat diambil)
 * Berita acara penerimaan yang ditolak Admin (atau dibatalkan Logistic sebelum ditandatangani) menjadi held.
 */
enum ExcessStatus: string
{
    case PendingSignature = 'pending_signature';
    case PendingApproval = 'pending_approval';
    case Approved = 'approved';
    case Returned = 'returned';
    case Held = 'held';
    case PickedUp = 'picked_up';

    public function label(): string
    {
        return match ($this) {
            self::PendingSignature => 'Menunggu Tanda Tangan Gudang',
            self::PendingApproval => 'Menunggu Approval Admin',
            self::Approved => 'Disetujui (Masuk Stok)',
            self::Returned => 'Dibawa Kembali Pengirim',
            self::Held => 'Dititipkan, Menunggu Diambil Pengirim',
            self::PickedUp => 'Sudah Diambil Pengirim',
        };
    }

    /** Berita acara penerimaan (lewat tanda tangan Logistic & Admin). */
    public function isBeritaAcara(): bool
    {
        return in_array($this, [self::PendingSignature, self::PendingApproval, self::Approved], true);
    }

    /** Berita acara titipan: tidak diterima gudang, menunggu / sudah diambil pengirim (tanda tangan Gudang & Pengirim). */
    public function isTitipan(): bool
    {
        return in_array($this, [self::Held, self::PickedUp], true);
    }
}
