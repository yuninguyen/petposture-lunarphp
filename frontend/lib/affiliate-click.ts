import { getApiBaseUrl } from '@/lib/api';

/** The public API path that counts a click on a buy button. */
export const AFFILIATE_CLICK_PATH = '/api/affiliate/clicks';

/**
 * Whether a retailer link may be drawn as a buy button: a public http(s) address. Loopback, private, link-local and
 * internal names are refused too, so an internal address is never shown to a reader.
 */
export function isPublicRetailerLink(value: string | null | undefined): value is string {
    if (!value) return false;

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return false;
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;

    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    if (!host || host.includes(':')) return false;
    // A name without a dot (localhost, a container name) is internal too.
    if (!host.includes('.') || /\.(localhost|local|internal|localdomain|test)$/.test(host)) return false;

    // An IP written another way (127.1, 0x7f000001) is still an IP: its last label is all digits or hex.
    if (/^(0x[0-9a-f]+|\d+)$/i.test(host.split('.').pop() ?? '')) return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? isPublicIPv4(host) : false;

    return true;
}

function isPublicIPv4(host: string): boolean {
    const [a, b] = host.split('.').map(Number);

    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;

    return true;
}

/**
 * Reports one click on a buy button, with navigator.sendBeacon and a URLSearchParams body (a form post, so no CORS
 * preflight). It is fire-and-forget: a browser without sendBeacon, or one that refuses the request, never stops the
 * reader from reaching the retailer.
 */
export function reportAffiliateClick(target: Record<string, string>): void {
    try {
        if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;

        navigator.sendBeacon(`${getApiBaseUrl()}${AFFILIATE_CLICK_PATH}`, new URLSearchParams(target));
    } catch {
        // The click still goes through: a count that fails must not block the link.
    }
}
