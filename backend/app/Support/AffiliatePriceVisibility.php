<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use DateTimeInterface;
use Throwable;

/**
 * The one place that decides whether a price typed in by hand for an affiliate item may reach a visitor, together with
 * the date it was checked. An affiliate item is a comparison item of a post, or a Pick (its first store, its other
 * stores and its variants).
 *
 * A price is sent only for a retailer that is not Amazon (neither its slug nor its link is an Amazon link, short links
 * included) and only with a valid checked date that is not in the future (one day allowed for time zones) and not older
 * than seven days. A price with no date is never sent. Star ratings, review counts, compare prices and reference prices
 * are not decided here: they are not sent for an affiliate item at all.
 * PetPosture's own shop prices and its own review average are not affiliate data, and are not decided here.
 */
final class AffiliatePriceVisibility
{
    /** A price checked longer ago than this many days is not shown. */
    public const MAX_AGE_DAYS = 7;

    /** A checked date this many days after today is still accepted, for a reader in a time zone ahead of the server. */
    public const FUTURE_TOLERANCE_DAYS = 1;

    /**
     * Whether the price of one affiliate item (its retailer, its link and the date it was checked) may be sent to a visitor.
     */
    public static function shownToVisitors(?string $retailerSlug = null, ?string $url = null, mixed $checkedDate = null): bool
    {
        if (self::isAmazon($retailerSlug, $url)) {
            return false;
        }

        return self::isFresh($checkedDate);
    }

    /**
     * Whether a store is shown as out of stock: its "out of stock" day is within the same window as a price's checked date.
     * Unlike a price, this is also sent for Amazon.
     */
    public static function outOfStockShown(mixed $outOfStockDate = null): bool
    {
        return self::isFresh($outOfStockDate);
    }

    /** Whether a date is a real day that is not in the future (one day allowed for time zones) and not older than seven days. */
    private static function isFresh(mixed $date): bool
    {
        $day = self::checkedDay($date);
        if ($day === null) {
            return false;
        }

        $today = CarbonImmutable::now('UTC')->startOfDay();

        return ! $day->greaterThan($today->addDays(self::FUTURE_TOLERANCE_DAYS))
            && ! $day->lessThan($today->subDays(self::MAX_AGE_DAYS));
    }

    /** Whether the retailer or the link is Amazon. The slug is "amazon" or starts with it (for example amazon-uk). */
    public static function isAmazon(?string $retailerSlug, ?string $url): bool
    {
        $slug = strtolower(trim((string) $retailerSlug));

        return str_starts_with($slug, 'amazon') || AmazonAssociates::isAmazonUrl($url);
    }

    /** The day a checked date falls on (UTC), or null when it is missing or not a valid date. */
    private static function checkedDay(mixed $value): ?CarbonImmutable
    {
        // A date object keeps the calendar day it was written with, so it is read as a day, not as an instant.
        if ($value instanceof DateTimeInterface) {
            $value = $value->format('Y-m-d');
        }

        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/', trim($value)) !== 1) {
            return null;
        }

        try {
            return CarbonImmutable::parse(trim($value), 'UTC')->startOfDay();
        } catch (Throwable) {
            return null;
        }
    }
}
