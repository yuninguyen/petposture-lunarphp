<?php

namespace App\Support;

/**
 * Amazon links of the public site. The Associate tag is one setting: when it is set, every amazon.com link served to a
 * visitor carries it (replacing any tag already in the link); when it is empty the link is left as it was typed.
 * Whether a price or rating is shown is decided by AffiliatePriceVisibility, not here.
 */
final class AmazonAssociates
{
    /** A tag is letters, digits and hyphens and ends in a hyphen and two digits, for example "petposture-20". */
    public const TAG_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9-]*-\d{2}$/';

    public static function isValidTag(string $tag): bool
    {
        return preg_match(self::TAG_PATTERN, $tag) === 1;
    }

    /** The Associate tag from the settings, or null while it is empty. */
    public static function configuredTag(): ?string
    {
        $tag = trim((string) setting('amazon_associate_tag'));

        return $tag === '' ? null : $tag;
    }

    /**
     * A web link as a visitor may see it: a public http(s) retailer link, with the Associate tag when it is an
     * amazon.com link and a tag is set. Null for anything that must not be shown or followed.
     */
    public static function forVisitors(mixed $value): ?string
    {
        $url = RetailerUrl::web($value);

        return $url === null ? null : self::tagged($url, self::configuredTag());
    }

    /** The link with `tag=<tag>` in place of any tag it had, when it is an amazon.com link. Any other link is returned as it is. */
    public static function tagged(string $url, ?string $tag): string
    {
        if ($tag === null || $tag === '' || ! self::isAmazonComHost(parse_url($url, PHP_URL_HOST))) {
            return $url;
        }

        $fragment = '';
        if (($hash = strpos($url, '#')) !== false) {
            $fragment = substr($url, $hash);
            $url = substr($url, 0, $hash);
        }

        $query = '';
        if (($question = strpos($url, '?')) !== false) {
            $query = substr($url, $question + 1);
            $url = substr($url, 0, $question);
        }

        $pairs = array_values(array_filter(
            explode('&', $query),
            fn (string $pair): bool => $pair !== '' && strtolower(rawurldecode(explode('=', $pair, 2)[0])) !== 'tag',
        ));
        $pairs[] = 'tag='.rawurlencode($tag);

        return $url.'?'.implode('&', $pairs).$fragment;
    }

    /** Whether a link is on an Amazon store (any country, and Amazon's own short links). */
    public static function isAmazonUrl(?string $url): bool
    {
        $host = $url === null ? null : parse_url($url, PHP_URL_HOST);

        // amzn.to and a.co are Amazon's own short links.
        return is_string($host) && preg_match('/(^|\.)amazon\.[a-z]{2,3}(\.[a-z]{2})?$|^(amzn\.to|amzn\.com|a\.co)$/i', $host) === 1;
    }

    /** amazon.com itself or one of its subdomains, and never a lookalike such as amazon.com.example.net. */
    public static function isAmazonComHost(mixed $host): bool
    {
        $host = strtolower((string) $host);

        return $host === 'amazon.com' || str_ends_with($host, '.amazon.com');
    }
}
