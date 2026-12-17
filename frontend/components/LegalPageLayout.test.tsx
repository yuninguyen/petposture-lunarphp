// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LegalPageLayout from './LegalPageLayout';

vi.mock('@/components/Header', () => ({ default: () => null }));
vi.mock('@/components/Footer', () => ({ default: () => null }));

const render = (content: string) =>
    renderToStaticMarkup(<LegalPageLayout page={{ title: 'Privacy', content, updatedAt: null }} />);

describe('LegalPageLayout anchors', () => {
    it('keeps the generated heading id and adds the stable us-state-rights anchor', () => {
        const html = render('<h2>8. Your privacy rights — US state privacy rights, including California</h2><p>x</p>');

        expect(html).toContain('id="8-your-privacy-rights-us-state-privacy-rights-including-california"');
        expect(html).toContain('<span id="us-state-rights"></span>');
    });

    it('does not add the alias to unrelated headings', () => {
        expect(render('<h2>6. Cookies</h2>')).not.toContain('us-state-rights"></span>');
    });
});

describe('LegalPageLayout text column', () => {
    const columnClass = (html: string) => html.match(/class="(flex-1 [^"]*max-w-\[800px\][^"]*)"/)?.[1] ?? '';

    it('centers the column when the page has no table of contents', () => {
        const html = render('<p>No headings here.</p>');

        expect(html).not.toContain('Table of Contents');
        expect(columnClass(html).split(' ')).toEqual(expect.arrayContaining(['w-full', 'mx-auto', 'max-w-[800px]']));
    });

    it('leaves the column alone next to the table of contents', () => {
        const html = render('<h2>1. Who we are</h2><p>x</p>');

        expect(html).toContain('Table of Contents');
        expect(columnClass(html)).toBe('flex-1 max-w-[800px]');
    });
});
