// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider, useSettings } from './SettingsContext';

let host: HTMLDivElement;
let root: Root;

function Probe() {
    const settings = useSettings();

    return <span data-testid="amazon">{String(settings.amazonAssociate)}</span>;
}

async function render(payload: unknown): Promise<string | null> {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => payload })));

    await act(async () => {
        root.render(
            <SettingsProvider>
                <Probe />
            </SettingsProvider>,
        );
    });
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

    return host.querySelector('[data-testid="amazon"]')?.textContent ?? null;
}

beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

describe('SettingsProvider affiliate setting', () => {
    it('turns the Amazon Associates line on when the API says the tag is set', async () => {
        expect(await render({ data: { affiliate: { amazon_associate_tag_set: true } } })).toBe('true');
    });

    it('keeps it off when the API says the tag is empty', async () => {
        expect(await render({ data: { affiliate: { amazon_associate_tag_set: false } } })).toBe('false');
    });

    it('keeps it off when the value is anything but true', async () => {
        expect(await render({ data: { affiliate: { amazon_associate_tag_set: 'yes' } } })).toBe('false');
    });
});
