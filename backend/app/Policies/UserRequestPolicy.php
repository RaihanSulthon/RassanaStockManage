<?php

namespace App\Policies;

use App\Enums\RequestStatus;
use App\Enums\Role;
use App\Models\User;
use App\Models\UserRequest;

/**
 * UR dibuat Kitchen/User (lapangan), dievaluasi Logistic (gudang induk). Operation1 hanya memantau.
 * UR yang melebihi sisa budget bulanan lapangan (Unbudget Request) diperiksa Admin dulu; Logistic baru melihat &
 * memproses UR setelah lolos budget atau disetujui Admin. Nominal budget & harga hanya terlihat Admin/Purchasing/Finance.
 */
class UserRequestPolicy
{
    public function create(User $actor): bool
    {
        return $actor->hasRole(Role::User);
    }

    public function view(User $actor, UserRequest $ur): bool
    {
        return ($actor->role->isPrivileged() && $ur->status !== RequestStatus::Draft)
            || ($actor->hasRole(Role::User) && $actor->isAssignedTo($ur->field_id))
            || ($actor->hasRole(Role::Operation1) && $actor->isAssignedTo($ur->field_id) && $ur->status !== RequestStatus::Draft)
            || ($actor->hasRole(Role::Logistic) && $actor->isAssignedTo($ur->warehouse_id) && self::forLogistic($ur));
    }

    public function update(User $actor, UserRequest $ur): bool
    {
        return $actor->hasRole(Role::User)
            && $actor->isAssignedTo($ur->field_id)
            && $ur->status === RequestStatus::Draft;
    }

    public function submit(User $actor, UserRequest $ur): bool
    {
        return $this->update($actor, $ur);
    }

    public function delete(User $actor, UserRequest $ur): bool
    {
        return $this->update($actor, $ur);
    }

    /** Logistic membuat PR dari UR ini, atau mengirim barang ke lapangan berdasarkan UR ini. */
    public function process(User $actor, UserRequest $ur): bool
    {
        return $actor->hasRole(Role::Logistic)
            && $actor->isAssignedTo($ur->warehouse_id)
            && self::forLogistic($ur);
    }

    /** Admin menyetujui (tambahan anggaran) atau menolak Unbudget Request. */
    public function approveBudget(User $actor, UserRequest $ur): bool
    {
        return $actor->hasRole(Role::Admin) && $ur->status === RequestStatus::PendingBudget;
    }

    /** Lihat nominal budget, harga & estimasi UR. */
    public function viewBudget(User $actor): bool
    {
        return $actor->role->isPrivileged();
    }

    /** UR yang sudah sampai ke Logistic: lolos budget atau disetujui Admin. */
    public static function forLogistic(UserRequest $ur): bool
    {
        return in_array($ur->status, [RequestStatus::Submitted, RequestStatus::Processed], true);
    }

    public function export(User $actor, UserRequest $ur): bool
    {
        return $this->view($actor, $ur);
    }
}
