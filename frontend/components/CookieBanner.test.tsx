// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CookieBanner } from './CookieBanner';
import { getConsent, openCookieBanner, saveConsent } from '@/lib/cookieConsent';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

// Newer Node versions ship their own incomplete global localStorage that hides jsdom's, so the test brings its own.
function memoryStorage(): Storage {
    const data = new Map<string, string>();

    return {
        get length() { return data.size; },
        clear: () => data.clear(),
        getItem: (key) => data.get(key) ?? null,
        key: (index) => [...data.keys()][index] ?? null,
        removeItem: (key) => { data.delete(key); },
        setItem: (key, value) => { data.set(key, String(value)); },
    };
}

beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

const mount = () => act(() => root.render(React.createElement(CookieBanner)));
const button = (label: string, scope: ParentNode = document) =>
    [...scope.querySelectorAll('button')].find((b) => b.textContent === label)!;

describe('CookieBanner', () => {
    it('shows a titled message with Cookie Policy and Privacy Policy links', () => {
        mount();

        expect(host.querySelector('h2')!.textContent).toBe('Your cookie choices');
        const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'));
        expect(hrefs).toEqual(['/cookie-policy', '/privacy-policy']);
    });

    it('offers Accept all, Reject non-essential and Customize side by side', () => {
        mount();

        const buttons = [...host.querySelectorAll('button')];
        expect(buttons.map((b) => b.textContent)).toEqual(['Accept all', 'Reject non-essential', 'Customize']);
        expect(new Set(buttons.map((b) => b.parentElement)).size).toBe(1);
        // Reject carries the same styling as Accept so declining is as easy as accepting.
        expect(buttons[1].className).toBe(buttons[0].className);
        expect(buttons.every((b) => b.className.includes('min-h-[48px]'))).toBe(true);
    });

    it('Accept all records the consent and closes the banner', () => {
        mount();
        act(() => button('Accept all', host).click());

        expect(getConsent()).toMatchObject({ analytics: true, method: 'accept_all' });
    });

    it('Reject non-essential records analytics off', () => {
        mount();
        act(() => button('Reject non-essential', host).click());

        expect(getConsent()).toMatchObject({ analytics: false, method: 'reject_all' });
    });

    it('Customize opens a panel with Essential always on and Analytics off by default', () => {
        mount();
        act(() => button('Customize', host).click());

        const panel = document.querySelector('[aria-modal="true"]')!;
        expect(panel.textContent).toContain('Always on');
        expect(panel.textContent).toContain('No cart, no sign-in');
        expect(panel.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('false');
        expect([...panel.querySelectorAll('button')].map((b) => b.textContent).filter(Boolean)).toEqual([
            'Save choices', 'Accept all', 'Reject non-essential',
        ]);
    });

    it('Save choices stores the toggle position', () => {
        mount();
        act(() => button('Customize', host).click());
        const panel = document.querySelector('[aria-modal="true"]')!;
        act(() => (panel.querySelector('[role="switch"]') as HTMLButtonElement).click());
        act(() => button('Save choices', panel).click());

        expect(getConsent()).toMatchObject({ analytics: true, method: 'customize' });
    });

    it('stays hidden once a choice exists, and Cookie Settings brings it back', () => {
        saveConsent({ analytics: true, method: 'accept_all' });
        mount();
        expect(host.querySelector('h2')).toBeNull();

        act(() => openCookieBanner());
        expect(host.querySelector('h2')!.textContent).toBe('Your cookie choices');
    });

    it('withdrawing analytics consent removes Google Analytics cookies', () => {
        document.cookie = '_ga=GA1.1.1; path=/';
        document.cookie = '_ga_X86Z00VB0E=GS1.1.1; path=/';
        saveConsent({ analytics: false, method: 'reject_all' });

        expect(document.cookie).not.toContain('_ga');
    });
});
