<?php

namespace App\Enums;

/**
 * Status UR (User Request) dan PR (Purchasing Requisition).
 * Revision hanya untuk PR: dikembalikan Purchasing ke Logistic untuk direvisi (mis. setelah PO-nya ditolak Finance).
 */
enum RequestStatus: string
{
    case Draft = 'draft';
    case Submitted = 'submitted';
    case Processed = 'processed';
    case Revision = 'revision';

    public function labelFor(string $doc): string
    {
        return match ($this) {
            self::Draft => 'Draft',
            self::Submitted => $doc === 'ur' ? 'Menunggu Logistic' : 'Menunggu Purchasing',
            self::Processed => $doc === 'ur' ? 'Sudah dibuat PR' : 'Sudah dibuat PO',
            self::Revision => 'Perlu Revisi',
        };
    }
}
