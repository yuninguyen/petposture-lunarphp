<?php

namespace App\Services\Instagram;

use Illuminate\Support\Carbon;
use Throwable;

/**
 * Storage is UTC; input and display are America/New_York. Conversions are explicit so they never depend on
 * (or change) the global app.timezone.
 */
final class InstagramTime
{
    public static function zone(): string
    {
        return (string) config('instagram.timezone', 'America/New_York');
    }

    /** A datetime-local value (no timezone) read as New York time, as UTC. Null when blank or not a real date. */
    public static function localToUtc(?string $local): ?Carbon
    {
        if ($local === null || ! self::isLocalDateTime($local)) {
            return null;
        }

        try {
            return Carbon::parse(str_replace('T', ' ', trim($local)), self::zone())->utc();
        } catch (Throwable) {
            return null;
        }
    }

    public static function isLocalDateTime(string $value): bool
    {
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/', trim($value), $m) !== 1) {
            return false;
        }

        return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) && (int) $m[4] < 24 && (int) $m[5] < 60 && (int) ($m[6] ?? 0) < 60;
    }

    /** A date-only value means start of day (00:00) in New York, as UTC. */
    public static function dateToUtcStartOfDay(?string $date): ?Carbon
    {
        if ($date === null || preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) !== 1) {
            return null;
        }

        return Carbon::createFromFormat('Y-m-d H:i:s', "{$date} 00:00:00", self::zone())->utc();
    }

    public static function toLocal(?Carbon $utc): ?Carbon
    {
        return $utc?->copy()->setTimezone(self::zone());
    }
}
