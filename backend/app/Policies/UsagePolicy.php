<?php

namespace App\Policies;

use App\Enums\Role;
use App\Models\Usage;
use App\Models\User;

class UsagePolicy
{
    public function create(User $actor): bool
    {
        return $actor->role->isFieldRole();
    }

    public function view(User $actor, Usage $usage): bool
    {
        return $actor->canSeeLocation($usage->location_id);
    }

    // Pemakaian yang sudah dicatat tidak bisa dibatalkan (fitur pembatalan dihapus).
}
