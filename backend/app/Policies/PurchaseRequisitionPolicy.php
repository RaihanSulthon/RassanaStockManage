<?php

namespace App\Policies;

use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Models\PurchaseRequisition;
use App\Models\User;

/**
 * PR dibuat Logistic (gudang), divalidasi Purchasing yang membuat PO.
 * Bila PR perlu diperbaiki (mis. PO-nya ditolak Finance karena jumlah / jenis / harga barang), Purchasing
 * mengembalikan PR ke Logistic (status "revision"); Logistic merevisi lalu mengirim ulang ke Purchasing.
 */
class PurchaseRequisitionPolicy
{
    public function create(User $actor): bool
    {
        return $actor->hasRole(Role::Logistic);
    }

    public function view(User $actor, PurchaseRequisition $pr): bool
    {
        if ($actor->hasRole(Role::Logistic)) {
            return $actor->isAssignedTo($pr->warehouse_id);
        }

        // Purchasing/Finance/Admin tidak perlu melihat draft yang belum dikirim.
        return $actor->role->isPrivileged() && $pr->status !== RequestStatus::Draft;
    }

    /** Logistic mengubah PR selama draft, atau saat dikembalikan Purchasing untuk direvisi. */
    public function update(User $actor, PurchaseRequisition $pr): bool
    {
        return $actor->hasRole(Role::Logistic)
            && $actor->isAssignedTo($pr->warehouse_id)
            && in_array($pr->status, [RequestStatus::Draft, RequestStatus::Revision], true);
    }

    public function submit(User $actor, PurchaseRequisition $pr): bool
    {
        return $this->update($actor, $pr);
    }

    /** Hanya draft yang bisa dihapus (PR yang pernah dikirim punya riwayat). */
    public function delete(User $actor, PurchaseRequisition $pr): bool
    {
        return $this->update($actor, $pr) && $pr->status === RequestStatus::Draft;
    }

    /** Purchasing mengembalikan PR ke Logistic untuk direvisi, selama PR belum punya PO aktif. */
    public function sendBack(User $actor, PurchaseRequisition $pr): bool
    {
        return $actor->hasRole(Role::Purchasing)
            && $pr->status === RequestStatus::Submitted
            && ! $pr->purchaseOrder()->exists();
    }

    public function export(User $actor, PurchaseRequisition $pr): bool
    {
        return $this->view($actor, $pr);
    }
}
