<?php

namespace App\Policies;

use App\Enums\ExcessStatus;
use App\Enums\Role;
use App\Models\ExcessDelivery;
use App\Models\User;

/**
 * Kelebihan barang dari vendor:
 *  - Logistic (gudangnya) menandatangani & mengajukan berita acara penerimaan, atau memilih tidak menerima
 *    (dititipkan), lalu saat pengirim mengambil barang titipan, Logistic & pengirim menandatangani berita acara titipan.
 *  - Admin menandatangani (approve) atau menolak berita acara penerimaan.
 *  - Finance mencatat & membayar hutangnya (terpisah dari tagihan PO).
 *  - Admin, Purchasing & Finance diberi tahu setiap kejadian (termasuk barang dibawa kembali / dititipkan).
 */
class ExcessDeliveryPolicy
{
    public function viewAny(User $actor): bool
    {
        return $actor->role->isPrivileged() || $actor->hasRole(Role::Logistic);
    }

    public function view(User $actor, ExcessDelivery $e): bool
    {
        return $actor->role->isPrivileged() || $this->isWarehouseLogistic($actor, $e);
    }

    /** Logistic menandatangani berita acara lalu mengirimkannya ke Admin. */
    public function sign(User $actor, ExcessDelivery $e): bool
    {
        return $this->isWarehouseLogistic($actor, $e) && $e->status === ExcessStatus::PendingSignature;
    }

    /** Logistic batal mengajukan berita acara: kelebihan tidak diterima, dititipkan sampai diambil pengirim. */
    public function decline(User $actor, ExcessDelivery $e): bool
    {
        return $this->sign($actor, $e);
    }

    public function approve(User $actor, ExcessDelivery $e): bool
    {
        return $actor->hasRole(Role::Admin) && $e->status === ExcessStatus::PendingApproval;
    }

    public function reject(User $actor, ExcessDelivery $e): bool
    {
        return $this->approve($actor, $e);
    }

    /** Penyerahan barang titipan ke pengirim: ditandatangani petugas gudang (Logistic) & pengirim. */
    public function pickup(User $actor, ExcessDelivery $e): bool
    {
        return $this->isWarehouseLogistic($actor, $e) && $e->status === ExcessStatus::Held;
    }

    /**
     * Finance menambah tagihan kelebihan barang secara manual. Tagihannya sudah dibuat otomatis saat Admin approve,
     * jadi ini hanya bila masih ada nilai yang belum ditagihkan (mis. tagihan otomatis dihapus / dipecah).
     */
    public function pay(User $actor, ExcessDelivery $e): bool
    {
        return $actor->hasRole(Role::Finance) && $e->status === ExcessStatus::Approved
            && $e->total - $e->invoicedAmount() > 0.005;
    }

    public function export(User $actor, ExcessDelivery $e): bool
    {
        return $this->view($actor, $e);
    }

    private function isWarehouseLogistic(User $actor, ExcessDelivery $e): bool
    {
        return $actor->hasRole(Role::Logistic) && $actor->isAssignedTo($e->warehouse_id);
    }
}
