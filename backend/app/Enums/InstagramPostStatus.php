<?php

namespace App\Enums;

/** Stored as a plain string (not a DB ENUM) so Phase 2 can add values such as Queued without a migration. */
enum InstagramPostStatus: string
{
    case Draft = 'draft';
    case Ready = 'ready';
    case Publishing = 'publishing';
    case Posted = 'posted';
    case Failed = 'failed';

    /** What a person may choose in the admin. Publishing and Failed are set by the system (Phase 2) only. */
    public static function settable(): array
    {
        return [self::Draft->value, self::Ready->value, self::Posted->value];
    }
}
