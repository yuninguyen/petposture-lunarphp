import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

// Old blog slugs that Google had indexed and that returned 404 (reported 2026-12-22).
const MOVED_POSTS = [
    ['/blog/best-slow-feeder-for-french-bulldog', '/blog/best-slow-feeder-for-french-bulldogs'],
    ['/blog/tilted-bowl-vs-slow-feeder-for-french-bulldog', '/blog/tilted-bowl-vs-slow-feeder-french-bulldog'],
];

describe('blog slug redirects', () => {
    it.each(MOVED_POSTS)('sends %s to %s with a 301', async (source, destination) => {
        const redirects = await nextConfig.redirects!();

        expect(redirects).toContainEqual({ source, destination, statusCode: 301 });
    });
});
