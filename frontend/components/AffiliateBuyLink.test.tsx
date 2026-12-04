// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AffiliateBuyLink from './AffiliateBuyLink';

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

function render(): HTMLAnchorElement {
    act(() => {
        root.render(
            <AffiliateBuyLink href="https://www.chewy.com/dp/1" track={{ kind: 'comparison', post: '7', item: '1' }} ariaLabel="Buy on Chewy">
                Buy
            </AffiliateBuyLink>,
        );
    });

    return host.querySelector('a') as HTMLAnchorElement;
}

describe('AffiliateBuyLink', () => {
    it('is a plain link straight to the retailer, in a new tab, with the sponsored rel and no referrer block', () => {
        const link = render();

        expect(link.getAttribute('href')).toBe('https://www.chewy.com/dp/1');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('sponsored nofollow noopener');
        expect(link.getAttribute('rel')).not.toContain('noreferrer');
        expect(link.getAttribute('aria-label')).toBe('Buy on Chewy');
        expect(link.getAttribute('href')).not.toContain('/go');
    });

    it('reports a left click, and the link still has its own address', () => {
        const link = render();

        act(() => {
            link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        });

        expect(sendBeacon).toHaveBeenCalledTimes(1);
        const [url, body] = sendBeacon.mock.calls[0] as unknown as [string, URLSearchParams];
        expect(url).toBe('https://api.example.com/api/affiliate/clicks');
        expect(body.toString()).toBe('kind=comparison&post=7&item=1');
    });

    it('reports a middle click, which opens the link in a background tab', () => {
        const link = render();

        act(() => {
            link.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
        });

        expect(sendBeacon).toHaveBeenCalledTimes(1);
    });

    it('does not report another mouse button as a click on the link', () => {
        const link = render();

        act(() => {
            link.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }));
        });

        expect(sendBeacon).not.toHaveBeenCalled();
    });

    it('still renders the link when the report cannot be sent', () => {
        sendBeacon.mockImplementation(() => {
            throw new Error('blocked');
        });
        const link = render();

        expect(() => {
            act(() => {
                link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
            });
        }).not.toThrow();
        expect(link.getAttribute('href')).toBe('https://www.chewy.com/dp/1');
    });
});
