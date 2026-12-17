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
