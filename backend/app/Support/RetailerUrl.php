<?php

namespace App\Support;

/**
 * The retailer link of a Pick is typed in the admin, so it is only trusted when it is a plain web link to a public
 * host. Anything else (javascript:, ftp:, a relative path, loopback or internal addresses…) is treated as no link at all.
 */
final class RetailerUrl
{
    public static function web(mixed $value): ?string
    {
        $url = trim((string) $value);

        if (! filter_var($url, FILTER_VALIDATE_URL) || ! preg_match('#^https?://#i', $url)) {
            return null;
        }

        $host = strtolower(trim((string) parse_url($url, PHP_URL_HOST), '.'));

        return $host === '' || self::isInternalHost($host) ? null : $url;
    }

    private static function isInternalHost(string $host): bool
    {
        // An IPv6 literal is never a retailer, and IPv4-mapped forms such as ::ffff:127.0.0.1 slip past the IP filter.
        if (str_contains($host, ':') || str_contains($host, '[')) {
            return true;
        }

        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
        }

        // A name without a dot (localhost, or a container such as "backend"), and the names reserved for a machine's
        // own network.
        if (! str_contains($host, '.') || preg_match('/\.(localhost|local|internal|localdomain|test)$/', $host)) {
            return true;
        }

        // A host whose last label is all digits (or hex) is an IP written another way: 2130706433, 127.1, 0x7f000001.
        $labels = explode('.', $host);

        return preg_match('/^(0x[0-9a-f]+|\d+)$/i', end($labels)) === 1;
    }
}
