<?php

namespace App\Policies;

use App\Enums\Role;
use App\Models\Usage;
use App\Models\User;
use Carbon\CarbonInterface;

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

    /** Batas waktu pembatalan setelah pemakaian dicatat. */
    public const CANCEL_WINDOW_HOURS = 24;

    /** Salah input hanya bisa dibatalkan oleh pencatatnya, maksimal 24 jam setelah dicatat. */
    public function cancel(User $actor, Usage $usage): bool
    {
        return $usage->created_by === $actor->id
            && $usage->cancelled_at === null
            && now()->lt(self::cancelDeadline($usage));
    }

    public static function cancelDeadline(Usage $usage): CarbonInterface
    {
        return $usage->created_at->copy()->addHours(self::CANCEL_WINDOW_HOURS);
    }
}
