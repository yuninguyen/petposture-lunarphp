<?php

namespace App\Services\Instagram;

/**
 * Counting rules shared by validation: Unicode code points (PHP mb_strlen; the front-end uses [...str].length)
 * and hashtags. A hashtag is a # followed by at least one letter, number or underscore, not glued to a preceding
 * letter, number, underscore or &. Every occurrence counts, duplicates included.
 */
final class InstagramText
{
    public const HASHTAG_PATTERN = '/(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]+/u';

    public static function length(?string $value): int
    {
        return mb_strlen((string) $value, 'UTF-8');
    }

    public static function hashtagCount(?string $value): int
    {
        return (int) preg_match_all(self::HASHTAG_PATTERN, (string) $value);
    }

    /** Browsers send textarea line breaks as \r\n, which would count as 2 characters each. */
    public static function normalizeLineBreaks(?string $value): ?string
    {
        return $value === null ? null : str_replace(["\r\n", "\r"], "\n", $value);
    }
}
