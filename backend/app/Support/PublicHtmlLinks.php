<?php

namespace App\Support;

use App\Http\Controllers\AffiliateClickController;

/**
 * Links typed into stored HTML (an article, a description), as a visitor gets them: an old /go link of this site becomes
 * the retailer's own link, and an Amazon link carries the Associate tag where it applies. Either is marked as a sponsored
 * link. Every other link, and everything else in the HTML, is left exactly as stored.
 */
final class PublicHtmlLinks
{
    private const REL = 'sponsored nofollow noopener';

    public static function rewrite(mixed $html): mixed
    {
        if (! is_string($html) || stripos($html, '<a') === false) {
            return $html;
        }

        return preg_replace_callback(
            '/<a\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>/i',
            fn (array $match): string => self::anchor($match[0]),
            $html,
        ) ?? $html;
    }

    private static function anchor(string $tag): string
    {
        if (! preg_match('/\shref\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $tag, $match)) {
            return $tag;
        }

        $href = trim(html_entity_decode($match[2] ?? $match[1], ENT_QUOTES | ENT_HTML5));
        $parts = parse_url($href) ?: [];
        $path = $parts['path'] ?? '';
        $host = strtolower($parts['host'] ?? '');

        if (str_starts_with($path, '/go/') && self::isOwnHost($host, $href)) {
            parse_str($parts['query'] ?? '', $query);
            $target = app(AffiliateClickController::class)->destinationOf($path, $query);
        } else {
            $absolute = str_starts_with($href, '//') ? 'https:'.$href : $href;

            if (! preg_match('#^https?://#i', $absolute) || ! AmazonAssociates::isAmazonUrl($absolute)) {
                return $tag;
            }

            $target = AmazonAssociates::tagged($absolute, AmazonAssociates::configuredTag());
        }

        // Drop what was there and write the three attributes afresh. A link that leads nowhere keeps no href.
        $tag = preg_replace('/\s(?:href|rel|target)\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $tag);

        if ($target === null) {
            return $tag;
        }

        $attributes = ' href="'.htmlspecialchars($target, ENT_QUOTES).'" rel="'.self::REL.'" target="_blank"';

        return substr($tag, 0, 2).$attributes.substr($tag, 2);
    }

    /** A relative link, one of this site's hosts, or an internal address that no visitor could open anyway. */
    private static function isOwnHost(string $host, string $href): bool
    {
        if ($host === '') {
            return str_starts_with($href, '/');
        }

        $own = array_filter([
            parse_url((string) config('app.url'), PHP_URL_HOST),
            parse_url((string) config('app.frontend_url'), PHP_URL_HOST),
        ]);

        return in_array($host, array_map('strtolower', $own), true)
            || preg_match('/(^|\.)petposture\.com$/', $host) === 1
            || RetailerUrl::web('https://'.$host) === null;
    }
}
