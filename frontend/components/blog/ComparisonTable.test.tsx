// @vitest-environment jsdom
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ComparisonTable, { type ComparisonData } from './ComparisonTable';

const amazonItem = {
    product_name: 'Rabbitgoo harness',
    retailer: 'amazon',
    retailer_label: 'Amazon',
    price_display: null,
    price_cents: null,
    rating: null,
    affiliate_url: 'https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20',
};

const chewyItem = {
    product_name: 'Necoichi bowl',
    retailer: 'chewy',
    retailer_label: 'Chewy',
    price_display: '64.99',
    price_cents: 6499,
    // The API sends the price with the date it was checked, and never a rating for an affiliate item.
    metadata: { checked_at: '2026-12-04T10:00:00Z' },
    rating: null,
    affiliate_url: 'https://www.chewy.com/dp/123456',
};

const data: ComparisonData = { post_id: '42', disclosure_shown: true, items: [amazonItem, chewyItem] };

describe('ComparisonTable markup', () => {
    const html = renderToStaticMarkup(<ComparisonTable data={data} />);

    it('links each buy button straight to the retailer, with the sponsored rel and a new tab, and no redirect', () => {
        expect(html).toContain('href="https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20"');
        expect(html).toContain('href="https://www.chewy.com/dp/123456"');
        expect(html).not.toContain('/go/');
        expect(html).not.toContain('noreferrer');
        expect(html.match(/rel="sponsored nofollow noopener"/g)?.length).toBe(2);
        expect(html.match(/target="_blank"/g)?.length).toBe(2);
    });

    it('shows the price with its check date for the other item, and no price or date for the Amazon item', () => {
        expect(html).toContain('$64.99');
        expect(html).toContain('Checked 4 Dec 2026');
        const amazonCard = html.split('Rabbitgoo harness')[1].split('Necoichi bowl')[0];
        expect(amazonCard).not.toContain('$');
        expect(amazonCard).not.toContain('Checked');
    });

    it('shows no price without its check date, so a price never appears undated', () => {
        const undated = renderToStaticMarkup(<ComparisonTable data={{ disclosure_shown: true, items: [{ ...chewyItem, metadata: null }] }} />);

        expect(undated).not.toContain('$64.99');
        expect(undated).not.toContain('Checked');
        expect(undated).toContain('href="https://www.chewy.com/dp/123456"');
    });

    it('draws no buy button for a link that is not a public web address', () => {
        const local = renderToStaticMarkup(
            <ComparisonTable data={{ disclosure_shown: false, items: [{ ...chewyItem, affiliate_url: 'http://127.0.0.1:8001/go/x' }] }} />,
        );

        expect(local).not.toContain('127.0.0.1');
        expect(local).not.toContain('View on Chewy');
    });
});

describe('ComparisonTable click report', () => {
    let host: HTMLDivElement;
    let root: Root;
    let sendBeacon: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
        sendBeacon = vi.fn(() => true);
        vi.stubGlobal('navigator', { sendBeacon });
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it('reports the post and the position of the item that was clicked', () => {
        act(() => {
            root.render(<ComparisonTable data={data} />);
        });
        const links = host.querySelectorAll('a[target="_blank"]');
        const second = links[1] as HTMLAnchorElement;

        act(() => {
            second.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        });

        expect(sendBeacon).toHaveBeenCalledTimes(1);
        const [url, body] = sendBeacon.mock.calls[0] as unknown as [string, URLSearchParams];
        expect(url).toBe('https://api.example.com/api/affiliate/clicks');
        expect(body.toString()).toBe('kind=comparison&post=42&item=1');
    });
});
