import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
    headers: async () => new Headers(),
}));

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND');
    },
    permanentRedirect: () => {
        throw new Error('NEXT_REDIRECT');
    },
}));

vi.mock('@/components/Header', () => ({ default: () => null }));
vi.mock('@/components/Footer', () => ({ default: () => null }));
vi.mock('@/components/product/PickDetails', () => ({ PickDetails: () => null }));

import { generateMetadata } from './[slug]/page';

const params = Promise.resolve({ slug: 'calm-chew' });
const searchParams = Promise.resolve({});

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('the /picks/[slug] page fetch', () => {
    it('reads the Pick from the API with no Next data cache and no revalidate window', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ data: { id: 1, slug: 'calm-chew', name: 'Calm Chew', pick: {} } }));

        await generateMetadata({ params, searchParams: Promise.resolve({}) });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const init = fetchMock.mock.calls[0][1] as RequestInit & { next?: unknown };
        expect(init.cache).toBe('no-store');
        expect(init.next).toBeUndefined();
    });

    it('uses no-store for a signed preview link too', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ data: { id: 1, slug: 'calm-chew', name: 'Calm Chew', pick: {} } }));

        await generateMetadata({ params, searchParams: Promise.resolve({ expires: '1', signature: 'abc' }) });

        const init = fetchMock.mock.calls[0][1] as RequestInit & { next?: unknown };
        expect(init.cache).toBe('no-store');
        expect(init.next).toBeUndefined();
    });

    it('answers a hidden Pick (404) with the noindex fallback metadata', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'Not found' }, 404));

        const metadata = await generateMetadata({ params, searchParams });

        expect(metadata).toEqual({ title: 'Pick', robots: { index: false, follow: false } });
    });

    it('throws on a 500 instead of answering not found', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'Server error' }, 500));

        await expect(generateMetadata({ params, searchParams })).rejects.toThrow();
    });

    it('throws on a 429 instead of answering not found', async () => {
        fetchMock.mockResolvedValue(jsonResponse({ message: 'Too many requests' }, 429));

        await expect(generateMetadata({ params, searchParams })).rejects.toThrow();
    });

    it('throws when the network request fails', async () => {
        fetchMock.mockRejectedValue(new TypeError('fetch failed'));

        await expect(generateMetadata({ params, searchParams })).rejects.toThrow('fetch failed');
    });
});
