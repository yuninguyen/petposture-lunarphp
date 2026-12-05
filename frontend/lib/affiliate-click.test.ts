import { afterEach, describe, expect, it, vi } from 'vitest';
import { getConsent } from '@/lib/cookieConsent';
import { AFFILIATE_CLICK_PATH, isPublicRetailerLink, reportAffiliateClick } from './affiliate-click';

vi.mock('@/lib/cookieConsent', () => ({ getConsent: vi.fn(() => null) }));

const consentGranted = () => vi.mocked(getConsent).mockReturnValue({
    essential: true,
    analytics: true,
    method: 'accept_all',
    decidedAt: 0,
});

afterEach(() => {
    vi.mocked(getConsent).mockReturnValue(null);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('isPublicRetailerLink', () => {
    it.each([
        'https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456',
        'http://shop.example.co.uk/item',
        'https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20',
        'https://8.8.8.8/item',
    ])('keeps a public web link: %s', (url) => {
        expect(isPublicRetailerLink(url)).toBe(true);
    });

    it.each([
        ['loopback with a port', 'http://127.0.0.1:8001/go/pick/x'],
        ['another loopback address', 'https://127.1.2.3/'],
        ['the decimal form of loopback', 'https://2130706433/'],
        ['the hex form of loopback', 'https://0x7f000001/'],
        ['localhost', 'https://localhost/x'],
        ['localhost with a trailing dot', 'https://localhost./x'],
        ['a container name', 'http://backend:8001/x'],
        ['a machine-local name', 'https://intranet.local/x'],
        ['an internal name', 'https://api.internal/x'],
        ['a private range', 'https://10.0.0.5/x'],
        ['a 172.16 private range', 'https://172.20.1.1/x'],
        ['a 192.168 private range', 'https://192.168.1.10/x'],
        ['link-local', 'https://169.254.10.10/x'],
        ['an IPv6 literal', 'https://[::1]/x'],
        ['javascript', 'javascript:alert(1)'],
        ['a relative path', '/go/pick/x'],
        ['ftp', 'ftp://www.chewy.com/x'],
        ['nothing', ''],
        ['null', null],
        ['undefined', undefined],
    ])('refuses %s', (_label, url) => {
        expect(isPublicRetailerLink(url as string | null | undefined)).toBe(false);
    });
});

describe('reportAffiliateClick', () => {
    it('sends a form body with navigator.sendBeacon to the public API, without a redirect', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const sendBeacon = vi.fn(() => true);
        vi.stubGlobal('navigator', { sendBeacon });

        reportAffiliateClick({ kind: 'comparison', post: '12', item: '0' });

        expect(sendBeacon).toHaveBeenCalledTimes(1);
        const [url, body] = sendBeacon.mock.calls[0] as unknown as [string, URLSearchParams];
        expect(url).toBe(`https://api.example.com${AFFILIATE_CLICK_PATH}`);
        expect(AFFILIATE_CLICK_PATH).toBe('/api/affiliate/clicks');
        expect(body).toBeInstanceOf(URLSearchParams);
        expect(body.toString()).toBe('kind=comparison&post=12&item=0');
    });

    it('sends a Pick click with its slug and store or variant', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const sendBeacon = vi.fn(() => true);
        vi.stubGlobal('navigator', { sendBeacon });

        reportAffiliateClick({ kind: 'pick', slug: 'necoichi-bowl', merchant: '3' });

        const [, body] = sendBeacon.mock.calls[0] as unknown as [string, URLSearchParams];
        expect(body.toString()).toBe('kind=pick&slug=necoichi-bowl&merchant=3');
    });

    it('never throws when the browser has no sendBeacon or refuses the report', () => {
        vi.stubGlobal('navigator', {});
        expect(() => reportAffiliateClick({ kind: 'pick', slug: 'x' })).not.toThrow();

        vi.stubGlobal('navigator', { sendBeacon: () => { throw new Error('blocked'); } });
        expect(() => reportAffiliateClick({ kind: 'pick', slug: 'x' })).not.toThrow();
    });

    it('sends a GA4 affiliate_click event with affiliate_ parameters when analytics consent is granted', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const sendBeacon = vi.fn(() => true);
        const gtag = vi.fn();
        vi.stubGlobal('navigator', { sendBeacon });
        vi.stubGlobal('window', { gtag });
        consentGranted();

        reportAffiliateClick({ kind: 'pick', slug: 'necoichi-bowl', merchant: '3' });

        expect(gtag).toHaveBeenCalledTimes(1);
        expect(gtag).toHaveBeenCalledWith('event', 'affiliate_click', {
            affiliate_kind: 'pick',
            affiliate_slug: 'necoichi-bowl',
            affiliate_merchant: '3',
        });
        expect(sendBeacon).toHaveBeenCalledTimes(1);
    });

    it('does not send the GA4 event without analytics consent', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const gtag = vi.fn();
        vi.stubGlobal('navigator', { sendBeacon: vi.fn(() => true) });
        vi.stubGlobal('window', { gtag });
        vi.mocked(getConsent).mockReturnValue({ essential: true, analytics: false, method: 'customize', decidedAt: 0 });

        reportAffiliateClick({ kind: 'pick', slug: 'x' });

        expect(gtag).not.toHaveBeenCalled();
    });

    it('does not send the GA4 event when gtag is not a function', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const sendBeacon = vi.fn(() => true);
        vi.stubGlobal('navigator', { sendBeacon });
        vi.stubGlobal('window', { gtag: 'not-a-function' });
        consentGranted();

        expect(() => reportAffiliateClick({ kind: 'pick', slug: 'x' })).not.toThrow();
        expect(sendBeacon).toHaveBeenCalledTimes(1);
    });

    it('sends the GA4 event even when the browser has no sendBeacon', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const gtag = vi.fn();
        vi.stubGlobal('navigator', {});
        vi.stubGlobal('window', { gtag });
        consentGranted();

        reportAffiliateClick({ kind: 'pick', slug: 'x' });

        expect(gtag).toHaveBeenCalledWith('event', 'affiliate_click', { affiliate_kind: 'pick', affiliate_slug: 'x' });
    });

    it('keeps the beacon when gtag throws, and never throws', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const sendBeacon = vi.fn(() => true);
        vi.stubGlobal('navigator', { sendBeacon });
        vi.stubGlobal('window', { gtag: () => { throw new Error('blocked'); } });
        consentGranted();

        expect(() => reportAffiliateClick({ kind: 'pick', slug: 'x' })).not.toThrow();
        expect(sendBeacon).toHaveBeenCalledTimes(1);
    });

    it('still sends the GA4 event when sendBeacon throws, and never throws', () => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        const gtag = vi.fn();
        vi.stubGlobal('navigator', { sendBeacon: () => { throw new Error('blocked'); } });
        vi.stubGlobal('window', { gtag });
        consentGranted();

        expect(() => reportAffiliateClick({ kind: 'pick', slug: 'x' })).not.toThrow();
        expect(gtag).toHaveBeenCalledTimes(1);
    });
});
