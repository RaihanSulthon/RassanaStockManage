<?php

namespace App\Enums;

enum PoStatus: string
{
    case Draft = 'draft';
    case PendingApproval = 'pending_approval';
    case Rejected = 'rejected';
    case Approved = 'approved';
    case Sent = 'sent';
    case PartiallyReceived = 'partially_received';
    case Received = 'received';
    case Closed = 'closed';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Draft',
            self::PendingApproval => 'Menunggu Approval',
            self::Rejected => 'Ditolak Finance',
            self::Approved => 'Disetujui',
            self::Sent => 'Dikirim ke Vendor',
            self::PartiallyReceived => 'Diterima Sebagian',
            self::Received => 'Diterima Lengkap',
            self::Closed => 'Ditutup',
        };
    }

    /** Hanya draft yang bisa diubah. PO yang ditolak Finance sudah batal (arsip): Purchasing membuat PO baru. */
    public function editable(): bool
    {
        return $this === self::Draft;
    }

    /** Status di mana gudang boleh mencatat penerimaan barang dari vendor. */
    public function receivable(): bool
    {
        return in_array($this, [self::Sent, self::PartiallyReceived], true);
    }
}
