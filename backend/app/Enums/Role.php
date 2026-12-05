<?php

namespace App\Enums;

/**
 * Pembagian tugas:
 *  - User / Kitchen (dapur)      : buat UR, terima barang dari gudang, pemakaian harian, lihat stok lapangannya.
 *  - Operation1 (lapangan)       : pantau UR, terima barang dari gudang, pemakaian harian, lihat stok lapangan yang ditugaskan.
 *  - Logistic (gudang)           : evaluasi UR, PR, terima barang vendor (maks. sisa PO), berita acara kelebihan barang,
 *                                  kirim ke lapangan, tindak lanjut selisih kiriman, lihat stok gudang yang ditugaskan.
 *  - Purchasing                  : validasi PR, PO (barang & jumlah terkunci sesuai PR; harga dari master, tidak bisa diubah), vendor.
 *  - Finance                     : approval PO (tidak bisa mengubah PO; bila tidak sesuai, tolak dengan catatan agar
 *                                  Purchasing merevisi), pembayaran ke vendor (termasuk hutang kelebihan barang).
 *  - Admin                       : kelola user & lokasi, kelola barang/bahan + harga, ubah stok manual, approve berita acara
 *                                  kelebihan barang, tutup PO (darurat), tetapkan budget bulanan Kitchen per lapangan &
 *                                  setujui/tolak UR di luar budget (additional budget), lihat semua data.
 *  User & Operation1 tidak bisa melihat stok gudang sama sekali.
 *  Kontrol stok & master barang sepenuhnya di Admin: Ubah Stok (gudang & lapangan), tambah/ubah/hapus
 *  barang & bahan (termasuk stok awal) dan harga barang hanya Admin. Role lain hanya melihat
 *  (Purchasing/Finance termasuk harga). Harga di PO selalu harga master barang; tidak ada role yang bisa mengubahnya.
 *  Role lain, stok berubah otomatis lewat dokumen: gudang lewat penerimaan vendor (+) dan pengiriman (-);
 *  lapangan lewat terima kiriman gudang (+) dan pemakaian harian (-).
 */
enum Role: string
{
    case Admin = 'admin';
    case Purchasing = 'purchasing';
    case Finance = 'finance';
    case Logistic = 'logistic';
    case Operation1 = 'operation1';
    case User = 'user';

    public function label(): string
    {
        return match ($this) {
            self::Admin => 'Admin',
            self::Purchasing => 'Purchasing',
            self::Finance => 'Finance',
            self::Logistic => 'Logistic',
            self::Operation1 => 'Operation',
            self::User => 'Kitchen',
        };
    }

    /** Role yang melihat semua lokasi dan harga. */
    public function isPrivileged(): bool
    {
        return in_array($this, [self::Admin, self::Purchasing, self::Finance], true);
    }

    /** Role yang bekerja di lapangan (ditugaskan ke lapangan, tidak melihat gudang). */
    public function isFieldRole(): bool
    {
        return in_array($this, [self::Operation1, self::User], true);
    }

    /**
     * Role-role yang boleh dikelola (dibuat/diubah/dihapus/diberikan) oleh role ini.
     * Hanya Admin yang mengelola akun.
     *
     * @return array<int, self>
     */
    public function manageableRoles(): array
    {
        return $this === self::Admin ? self::cases() : [];
    }

    /** @return array<int, string> */
    public function manageableRoleValues(): array
    {
        return array_map(fn (self $role) => $role->value, $this->manageableRoles());
    }
}
