import { describe, expect, it } from 'vitest';
import { markArticleLead } from './article-lead';

const disclosure = 'PetPosture may earn a commission if you buy through links on this page, at no extra cost to you.';

describe('markArticleLead', () => {
    it('marks the disclosure and moves the lead to the next paragraph', () => {
        expect(markArticleLead(`<p>${disclosure}</p><p>Intro.</p><p>More.</p>`))
            .toBe(`<p class="affiliate-disclosure">${disclosure}</p><p class="article-lead">Intro.</p><p>More.</p>`);
    });

    it('recognises an italic disclosure', () => {
        expect(markArticleLead(`<p><em>${disclosure}</em></p><p>Intro.</p>`))
            .toBe(`<p class="affiliate-disclosure"><em>${disclosure}</em></p><p class="article-lead">Intro.</p>`);
    });

    it('skips a testing note that follows the disclosure', () => {
        expect(markArticleLead(`<p>${disclosure}</p><p>Not tested by PetPosture. Specs only.</p><p>Intro.</p>`))
            .toBe(`<p class="affiliate-disclosure">${disclosure}</p><p>Not tested by PetPosture. Specs only.</p><p class="article-lead">Intro.</p>`);
    });

    it('gives no lead when a heading comes before any intro paragraph', () => {
        expect(markArticleLead(`<p>${disclosure}</p><h2>Specs</h2><p>Source.</p>`))
            .toBe(`<p class="affiliate-disclosure">${disclosure}</p><h2>Specs</h2><p>Source.</p>`);
    });

    it('leaves articles without a disclosure untouched', () => {
        const html = '<p>Intro.</p><p>More.</p>';
        expect(markArticleLead(html)).toBe(html);
    });
});
