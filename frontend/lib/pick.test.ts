import { describe, expect, it } from 'vitest';
import type { ProductPick } from '../types/shop';
import {
    filterPicksByBreed,
    filterPicksBySolution,
    formatPickDate,
    humanizeSlug,
    offeredPickSorts,
    pickBreeds,
    pickCardPrice,
    pickCtaLabel,
    pickMerchantCtaLabel,
    pickLowerPrice,
    pickPriceRows,
    pickVariantLine,
    pickListStats,
    pickPriceParts,
    pickSeoTitle,
    PICK_TITLE_MAX,
    PICKS_PER_PAGE,
    paginatePicks,
    pickSolutions,
    pickTakeSummary,
    picksHref,
    relatedPicks,
    type PickProduct,
} from './pick';

const pick = (overrides: Partial<ProductPick> = {}): ProductPick => ({
    retailer: 'chewy',
    retailerName: 'Chewy',
    url: 'https://retailer.example/necoichi-bowl',
    referencePrice: 49.96,
    priceCheckedDate: '2026-11-14',
    bestForBreeds: [],
    bestForNotes: [],
    ourTake: null,
    problem: null,
    approach: null,
    quickSpecs: [],
    pros: [],
    cons: [],
    ...overrides,
});

describe('pickCtaLabel', () => {
    it('says "Buy on Chewy" for Chewy', () => {
        expect(pickCtaLabel(pick())).toBe('Buy on Chewy');
    });

    it('says "Buy on Amazon" for Amazon', () => {
        expect(pickCtaLabel(pick({ retailer: 'amazon', retailerName: 'Amazon' }))).toBe('Buy on Amazon');
    });

    it('names any other retailer from its network name', () => {
        expect(pickCtaLabel(pick({ retailer: 'petco', retailerName: 'Petco' }))).toBe('View on Petco');
    });

    it('falls back to the slug when the network has no name', () => {
        expect(pickCtaLabel(pick({ retailer: 'pet-supplies-plus', retailerName: null }))).toBe('View on Pet Supplies Plus');
    });

    it('never names a store when the retailer is unknown', () => {
        expect(pickCtaLabel(pick({ retailer: null, retailerName: null }))).toBe('View on the retailer site');
    });

    it('says "Buy on PetSmart" for PetSmart', () => {
        expect(pickCtaLabel(pick({ retailer: 'petsmart', retailerName: 'PetSmart' }))).toBe('Buy on PetSmart');
    });
});

describe('pickMerchantCtaLabel', () => {
    it('names the second store from its network, the same way as the first button does', () => {
        expect(pickMerchantCtaLabel({ id: 1, retailer: 'petsmart', retailerName: 'PetSmart', url: 'https://retailer.example/x?retailer=second' })).toBe('Buy on PetSmart');
        expect(pickMerchantCtaLabel({ id: 1, retailer: 'chewy', retailerName: 'Chewy', url: 'https://retailer.example/' })).toBe('Buy on Chewy');
        expect(pickMerchantCtaLabel({ id: 1, retailer: 'amazon', retailerName: 'Amazon', url: 'https://retailer.example/' })).toBe('Buy on Amazon');
        expect(pickMerchantCtaLabel({ id: 1, retailer: 'petco', retailerName: 'Petco', url: 'https://retailer.example/' })).toBe('View on Petco');
    });
});

describe('the price table', () => {
    const second = (price: number | null, priceCheckedDate: string | null) => ({ id: 1, retailer: 'petsmart', retailerName: 'PetSmart', url: 'https://retailer.example/?retailer=second', price, priceCheckedDate });
    const lower = (chewy: number, petsmart: number, chewyDate = '2026-11-21', petsmartDate = '2026-11-21') =>
        pickLowerPrice(pickPriceRows(pick({ referencePrice: chewy, priceCheckedDate: chewyDate, merchants: [second(petsmart, petsmartDate)] }), null, false, 'bowl'));

    it('has one row for one store and two, Chewy first, with a second store', () => {
        expect(pickPriceRows(pick(), null, false, 'bowl').map((row) => row.key)).toEqual(['first']);
        expect(pickPriceRows(pick({ merchants: [second(40.99, '2026-11-21')] }), null, false, 'bowl').map((row) => [row.key, row.name, row.price, row.checked])).toEqual([
            ['first', 'Chewy', '$49.96', '14 Nov 2026'],
            ['merchant-1', 'PetSmart', '$40.99', '21 Nov 2026'],
        ]);
    });

    it('names the main store from the Pick\'s own retailer, not Chewy: an Amazon Pick has an Amazon first row with its logo', () => {
        const [first, ...rest] = pickPriceRows(pick({ retailer: 'amazon', retailerName: 'Amazon', url: 'https://retailer.example/pick/rabbitgoo', referencePrice: 39.99, priceCheckedDate: '2026-11-21' }), null, false, 'bowl');

        expect(rest).toEqual([]);
        expect(first).toMatchObject({
            key: 'first',
            name: 'Amazon',
            logo: { src: '/images/retailers/amazon.png', width: 398, height: 120 },
            price: '$39.99',
            checked: '21 Nov 2026',
            url: 'https://retailer.example/pick/rabbitgoo',
            buttonLabel: 'Buy',
            ariaLabel: 'Buy on Amazon',
        });
        // a Chewy Pick keeps the Chewy logo and the Buy wording
        expect(pickPriceRows(pick(), null, false, 'bowl')[0]).toMatchObject({ name: 'Chewy', logo: { src: '/images/retailers/chewy.png' }, buttonLabel: 'Buy' });
    });

    it('says "Buy" on a button whose store has a price shown, whatever the store', () => {
        for (const retailer of ['chewy', 'petsmart', 'amazon', 'walmart', 'petco', 'pet-supplies-plus']) {
            const [row] = pickPriceRows(pick({ retailer, retailerName: null }), null, false, 'bowl');

            expect(row.buttonLabel, retailer).toBe('Buy');
        }
    });

    it('says "View" on a button whose row has no price shown, not "Buy"', () => {
        const [noPrice] = pickPriceRows(pick({ referencePrice: null }), null, false, 'bowl');
        const [noDate] = pickPriceRows(pick({ priceCheckedDate: null }), null, false, 'bowl');

        expect(noPrice).toMatchObject({ price: null, buttonLabel: 'View', ariaLabel: 'Buy on Chewy' });
        expect(noDate).toMatchObject({ price: null, buttonLabel: 'View' });
    });

    it('finds each store\'s logo by its slug whatever the case, and names a store with no logo in text', () => {
        expect(pickPriceRows(pick({ retailer: 'Amazon', retailerName: null }), null, false, 'bowl')[0]).toMatchObject({ name: 'Amazon', logo: { src: '/images/retailers/amazon.png' } });
        expect(pickPriceRows(pick({ retailer: 'zooplus', retailerName: 'Zooplus' }), null, false, 'bowl')[0]).toMatchObject({ name: 'Zooplus', logo: null });
    });

    it('takes Amazon as the second store too, with its own price and the same short Buy button', () => {
        const rows = pickPriceRows(pick({ merchants: [{ id: 1, retailer: 'amazon', retailerName: 'Amazon', url: 'https://retailer.example/?retailer=second', price: 40.99, priceCheckedDate: '2026-11-21' }] }), null, false, 'bowl');

        expect(rows.map((row) => [row.key, row.name, row.price, row.buttonLabel])).toEqual([
            ['first', 'Chewy', '$49.96', 'Buy'],
            ['merchant-1', 'Amazon', '$40.99', 'Buy'],
        ]);
        expect(rows[1].logo?.src).toBe('/images/retailers/amazon.png');
    });

    it('shows a price only with its date, and the first store follows the chosen variant', () => {
        expect(pickPriceRows(pick({ priceCheckedDate: null }), null, false, 'bowl')[0].price).toBeNull();
        const variant = { id: 2, label: 'Black', options: [], referencePrice: 52, url: 'https://retailer.example/?variant=2' };
        const [first] = pickPriceRows(pick(), variant, true, 'bowl');

        expect(first.price).toBe('$52.00');
        expect(first.url).toBe('https://retailer.example/?variant=2');
    });

    it('gives the second store its row and button whether or not it has a price and a check date', () => {
        for (const [price, date] of [[null, null], [40.99, null], [null, '2026-11-21'], [40.99, '2026-11-21']] as const) {
            const rows = pickPriceRows(pick({ merchants: [second(price, date)] }), null, false, 'bowl');

            expect(rows.map((row) => row.key), `${price} ${date}`).toEqual(['first', 'merchant-1']);
        }
        // an API that sends no price fields at all still gives the store its button
        expect(pickPriceRows(pick({ merchants: [{ id: 1, retailer: 'petsmart', retailerName: 'PetSmart', url: 'https://retailer.example/?retailer=second' }] }), null, false, 'bowl')).toHaveLength(2);
        // with a variant chooser the store keeps only its button, and nothing is compared
        const variant = { id: 1, label: 'Camo', options: [], referencePrice: 45.95, url: 'https://retailer.example/?variant=1' };
        expect(pickPriceRows(pick({ merchants: [second(null, null)] }), variant, true, 'bowl')).toHaveLength(2);
        expect(pickPriceRows(pick({ merchants: [second(40.99, '2026-11-21')] }), variant, true, 'bowl')[1]).toMatchObject({ price: null, checked: null });
    });

    it('gives the second store no price while the reader can choose between variants', () => {
        const variant = { id: 1, label: 'Camo', options: [], referencePrice: 45.95, url: 'https://retailer.example/?variant=1' };
        const rows = pickPriceRows(pick({ merchants: [second(40.99, '2026-11-21')] }), variant, true, 'bowl');

        expect(rows[1].price).toBeNull();
        expect(rows[1].url).toBe('https://retailer.example/?retailer=second');
        expect(pickLowerPrice(rows)).toEqual({});
    });

    it('names the cheaper store and the saving in dollars and cents', () => {
        expect(lower(64.99, 40.99)).toEqual({ 'merchant-1': '$24.00' });
        expect(lower(20, 25.5)).toEqual({ first: '$5.50' });
        expect(lower(30, 29)).toEqual({ 'merchant-1': '$1.00' });
    });

    it('stays silent under a dollar and at equal prices', () => {
        expect(lower(18.4, 18.39)).toEqual({});
        expect(lower(19.43, 19.43)).toEqual({});
        expect(lower(29.99, 29.0)).toEqual({});
    });

    it('counts in cents, so float noise cannot hide a saving of exactly one dollar', () => {
        // 10.1 + 0.2 is 10.299999999999999, and minus 9.3 is a hair under 1 when subtracted as floats
        expect(lower(10.1 + 0.2, 9.3)).toEqual({ 'merchant-1': '$1.00' });
    });

    it('marks the lower store from the prices the API sent, whatever their dates: the API decides what it sends', () => {
        expect(lower(64.99, 40.99, '2026-10-01', '2026-11-21')).toEqual({ 'merchant-1': '$24.00' });
        expect(lower(64.99, 40.99, '2026-11-21', '2026-10-01')).toEqual({ 'merchant-1': '$24.00' });
        expect(lower(64.99, 40.99, '2026-10-22')).toEqual({ 'merchant-1': '$24.00' });
    });

    it('has no comparison for a single store', () => {
        expect(pickLowerPrice(pickPriceRows(pick(), null, false, 'bowl'))).toEqual({});
    });

    it('reads the product from the colour and size of the quick specs', () => {
        const specs = (...pairs: [string, string][]) => pick({ quickSpecs: pairs.map(([label, value]) => ({ label, value })) });

        expect(pickVariantLine(specs(['Color', 'Mist Gray'], ['Size', 'Large']))).toBe('Mist Gray · Large');
        expect(pickVariantLine(specs(['Size', 'Large'], ['Colour', 'Black']))).toBe('Black · Large');
        expect(pickVariantLine(specs(['Color', 'Black'], ['Size', 'Medium: 24 to 34-in chest']))).toBe('Black · Medium');
        expect(pickVariantLine(specs(['Size', 'Medium — 3.5 in wide x 3 in high']))).toBe('Medium');
        expect(pickVariantLine(specs(['Size', '12 to 17-in chest']))).toBe('12 to 17-in chest');
        expect(pickVariantLine(specs(['Material', 'Nylon']))).toBeNull();
        expect(pickVariantLine(pick())).toBeNull();
    });
});

describe('an Amazon store', () => {
    const amazon = { id: 7, retailer: 'amazon', retailerName: 'Amazon', url: 'https://www.amazon.com/dp/B0', price: null, priceCheckedDate: null };

    it('keeps its row and button, without a price, like every other store', () => {
        const rows = pickPriceRows(pick({ merchants: [amazon] }), null, false, 'bowl');

        expect(rows.map((row) => [row.key, row.price, row.checked, row.url])).toContainEqual(['merchant-7', null, null, amazon.url]);
    });
});

describe('Picks list pages', () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

    it('shows twelve Picks on a page', () => {
        expect(PICKS_PER_PAGE).toBe(12);
    });

    it('puts twelve on the first page and the other eight of twenty on the second', () => {
        const first = paginatePicks(items(20), 1);
        const second = paginatePicks(items(20), 2);

        expect(first).toMatchObject({ page: 1, pages: 2, total: 20, from: 1, to: 12 });
        expect(first.items).toEqual(items(12));
        expect(second).toMatchObject({ page: 2, pages: 2, total: 20, from: 13, to: 20 });
        expect(second.items).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    });

    it('needs a second page only for the thirteenth Pick', () => {
        expect(paginatePicks(items(12), 1).pages).toBe(1);
        expect(paginatePicks(items(13), 1).pages).toBe(2);
        expect(paginatePicks(items(13), 2).items).toEqual([13]);
        expect(paginatePicks([], 1)).toMatchObject({ page: 1, pages: 1, total: 0, from: 0, to: 0, items: [] });
    });

    it('treats a page below 1 or not a number as the first, and one past the end as the last', () => {
        for (const page of [0, -3, Number.NaN, 1.9]) expect(paginatePicks(items(20), page).page, String(page)).toBe(1);
        expect(paginatePicks(items(20), 99)).toMatchObject({ page: 2, from: 13, to: 20 });
    });

    it('writes page 2 and on into the address, never page 1, and keeps the filters', () => {
        expect(picksHref({ breed: null, solution: null, page: 2 })).toBe('/picks?page=2');
        expect(picksHref({ breed: 'pug', solution: 'walking', page: 3 })).toBe('/picks?breed=pug&solution=walking&page=3');
        expect(picksHref({ breed: 'pug', solution: null, page: 1 })).toBe('/picks?breed=pug');
        expect(picksHref({ breed: null, solution: null, page: null })).toBe('/picks');
        expect(picksHref({ breed: null, solution: null })).toBe('/picks');
    });
});

describe('pickSeoTitle', () => {
    const fullTitle = (name: string) => `${pickSeoTitle(name)} | PetPosture`;

    it('leaves a name that already fits the limit exactly as it is', () => {
        for (const name of [
            'KONG Puppy Chew Dog Toy',
            '2 Hounds Design Freedom No Pull Harness, Black, Medium',
            'PetSafe Drinkwell Pagoda Ceramic Dog & Cat Fountain',
            'Outward Hound Hide N\' Slide Puzzle Game Dog Toy',
        ]) {
            expect(pickSeoTitle(name), name).toBe(name);
        }
    });

    it('drops the trailing size details of a long name, one at a time, until the title fits', () => {
        const joyride = 'Joyride Harness Premium Advanced No Pull Dog Harness 2.0, Blue Serenity, X-Small: 12 to 17-in chest';

        expect(pickSeoTitle(joyride)).toBe('Joyride Harness Premium Advanced No Pull Dog Harness 2.0');
        expect(fullTitle(joyride).length).toBeLessThanOrEqual(PICK_TITLE_MAX);
    });

    it('stops at the first detail that makes it fit, keeping the rest', () => {
        expect(pickSeoTitle('Acme Super Comfortable Dog Bed, Charcoal Gray, Extra Large Size')).toBe('Acme Super Comfortable Dog Bed, Charcoal Gray');
    });

    it('cuts a long name with no comma or colon at a word and marks it with an ellipsis', () => {
        const name = 'Extraordinarily Long Product Name Without Any Separators Whatsoever That Keeps Going On';
        const title = pickSeoTitle(name);

        expect(title.endsWith('…')).toBe(true);
        expect(fullTitle(name).length).toBeLessThanOrEqual(PICK_TITLE_MAX);
        expect(name.startsWith(title.slice(0, -1))).toBe(true);
        expect(title.slice(0, -1).endsWith(' ')).toBe(false);
    });

    it('never needs more than the limit for any live Pick name', () => {
        for (const name of [
            'PetSafe Drinkwell Pagoda Ceramic Dog & Cat Fountain',
            'Outward Hound Fun Feeder Slo Bowl, Sage, Small 2-cup',
            'BullHug Adjustable No-Choke Harness, Medium Black',
            'Joyride Harness Premium Advanced No Pull Dog Harness 2.0, Blue Serenity, X-Small: 12 to 17-in chest',
        ]) {
            expect(fullTitle(name).length, name).toBeLessThanOrEqual(PICK_TITLE_MAX);
        }
    });
});

describe('formatPickDate', () => {
    it('writes the day, short month and year without a timezone shift', () => {
        expect(formatPickDate('2026-11-14')).toBe('14 Nov 2026');
        expect(formatPickDate('2026-01-01')).toBe('1 Jan 2026');
    });
});

describe('pickPriceParts', () => {
    it('labels the price as the retailer price and always carries the date it was checked', () => {
        expect(pickPriceParts(pick())).toEqual({
            label: 'Price at Chewy',
            amount: '$49.96',
            note: 'Checked 14 Nov 2026 — check current price',
        });
    });

    it('shows no price without a checked date', () => {
        expect(pickPriceParts(pick({ priceCheckedDate: null }))).toBeNull();
    });

    it('shows no price without a reference price', () => {
        expect(pickPriceParts(pick({ referencePrice: null }))).toBeNull();
    });

    it('keeps two decimals', () => {
        expect(pickPriceParts(pick({ referencePrice: 50 }))?.amount).toBe('$50.00');
    });

    it('does not name a store it does not know', () => {
        expect(pickPriceParts(pick({ retailer: null, retailerName: null }))?.label).toBe('Retailer price');
    });
});

describe('the Picks list helpers', () => {
    const withBreeds = (slug: string, breeds: string[]) => ({ slug, pick: pick({ bestForBreeds: breeds }) }) as unknown as PickProduct;
    const picks = [
        withBreeds('bowl', ['pug', 'french-bulldog']),
        withBreeds('harness', ['pug']),
        withBreeds('ramp', []),
    ];

    it('lists each breed once, sorted, across all the Picks', () => {
        expect(pickBreeds(picks)).toEqual(['french-bulldog', 'pug']);
        expect(pickBreeds([])).toEqual([]);
    });

    it('keeps every Pick when no breed is asked for', () => {
        expect(filterPicksByBreed(picks, null).map((p) => p.slug)).toEqual(['bowl', 'harness', 'ramp']);
    });

    it('keeps only the Picks that are best for the breed', () => {
        expect(filterPicksByBreed(picks, 'pug').map((p) => p.slug)).toEqual(['bowl', 'harness']);
        expect(filterPicksByBreed(picks, 'french-bulldog').map((p) => p.slug)).toEqual(['bowl']);
    });

    it('answers an unknown breed with no Picks rather than all of them', () => {
        expect(filterPicksByBreed(picks, 'not-a-breed')).toEqual([]);
    });
});

describe('the solution filter helpers', () => {
    const tagged = (slug: string, tags?: string[]) => ({ slug, solutionTags: tags, pick: pick() }) as unknown as PickProduct;
    const picks = [tagged('harness', ['walking']), tagged('bowl', ['feeding']), tagged('mat', ['comfort', 'feeding']), tagged('untagged', []), tagged('missing')];

    it('lists the solutions in use once each, in the order of the site, with others after, alphabetically', () => {
        const mixed = [tagged('a', ['walking', 'zeta']), tagged('b', ['feeding', 'alpha']), tagged('c', ['comfort'])];

        expect(pickSolutions(mixed)).toEqual(['feeding', 'comfort', 'walking', 'alpha', 'zeta']);
    });

    it('has no solutions when no Pick carries a tag', () => {
        expect(pickSolutions([tagged('x', []), tagged('y')])).toEqual([]);
        expect(pickSolutions([])).toEqual([]);
    });

    it('keeps every Pick when no solution is asked for', () => {
        expect(filterPicksBySolution(picks, null).map((p) => p.slug)).toEqual(['harness', 'bowl', 'mat', 'untagged', 'missing']);
    });

    it('keeps only the Picks tagged with the solution, whatever else they are tagged with', () => {
        expect(filterPicksBySolution(picks, 'feeding').map((p) => p.slug)).toEqual(['bowl', 'mat']);
        expect(filterPicksBySolution(picks, 'walking').map((p) => p.slug)).toEqual(['harness']);
    });

    it('answers an unknown solution with no Picks rather than all of them', () => {
        expect(filterPicksBySolution(picks, 'not-a-solution')).toEqual([]);
    });
});

describe('picksHref', () => {
    it('links to the whole list when nothing is chosen', () => {
        expect(picksHref({ breed: null, solution: null })).toBe('/picks');
    });

    it('carries one filter or both, so choosing a chip in one row keeps the other row', () => {
        expect(picksHref({ breed: 'pug', solution: null })).toBe('/picks?breed=pug');
        expect(picksHref({ breed: null, solution: 'walking' })).toBe('/picks?solution=walking');
        expect(picksHref({ breed: 'french-bulldog', solution: 'feeding' })).toBe('/picks?breed=french-bulldog&solution=feeding');
    });
});

describe('a price on a list card is the one the API sent, with its date', () => {
    it('gives the same price parts as the Pick page when the API sent a price and its date', () => {
        expect(pickCardPrice(pick({ priceCheckedDate: '2026-11-15' }))).toEqual(pickPriceParts(pick({ priceCheckedDate: '2026-11-15' })));
        expect(pickCardPrice(pick({ priceCheckedDate: '2026-11-01' }))).toEqual(pickPriceParts(pick({ priceCheckedDate: '2026-11-01' })));
    });

    it('has no price without a reference price or without its date', () => {
        expect(pickCardPrice(pick({ referencePrice: null, priceCheckedDate: '2026-12-01' }))).toBeNull();
        expect(pickCardPrice(pick({ priceCheckedDate: null }))).toBeNull();
    });
});

describe('pickTakeSummary', () => {
    it('drops the "we have not tested this" sentence, which the page header already says, and keeps the take', () => {
        const text = "Based on the seller's description and customer reviews — we haven't tested this ourselves. A simple front-clip harness that gently steers a dog.";

        expect(pickTakeSummary(text)).toBe('A simple front-clip harness that gently steers a dog.');
    });

    it('recognises the same sentence typed with a curly apostrophe', () => {
        const text = 'Based on the seller’s description and customer reviews — we haven’t tested this ourselves. A snuffle mat.';

        expect(pickTakeSummary(text)).toBe('A snuffle mat.');
    });

    it('keeps several sentences when they fit', () => {
        expect(pickTakeSummary('One. Two.')).toBe('One. Two.');
    });

    it('is null when nothing is left or nothing was written', () => {
        expect(pickTakeSummary("Based on the seller's description — we haven't tested this ourselves.")).toBeNull();
        expect(pickTakeSummary('')).toBeNull();
        expect(pickTakeSummary(null)).toBeNull();
    });

    it('cuts a long take at a word boundary with an ellipsis', () => {
        const long = 'Word '.repeat(60).trim();
        const summary = pickTakeSummary(long, 50) as string;

        expect(summary.length).toBeLessThanOrEqual(51);
        expect(summary.endsWith('…')).toBe(true);
        expect(summary).not.toMatch(/Wor…$/);
    });
});

describe('pickListStats', () => {
    const withData = (checked: string | null, cons: string[]) => ({ pick: pick({ priceCheckedDate: checked, cons }) }) as unknown as PickProduct;

    it('counts the Picks and finds the latest check date', () => {
        const stats = pickListStats([withData('2026-11-10', ['x']), withData('2026-11-15', ['x']), withData(null, ['x'])]);

        expect(stats).toEqual({ count: 3, latestChecked: '2026-11-15', everyPickHasCons: true });
    });

    it('says the downsides claim is not true for every Pick when one has none', () => {
        expect(pickListStats([withData('2026-11-10', ['x']), withData('2026-11-10', [])]).everyPickHasCons).toBe(false);
    });

    it('has no date and no downsides claim for an empty list', () => {
        expect(pickListStats([])).toEqual({ count: 0, latestChecked: null, everyPickHasCons: false });
    });
});

describe('relatedPicks', () => {
    // The API sends "id" and no "productId" (the Product type still declares one), so fixtures carry only "id".
    const apiPick = (id: number, breeds: string[] = []) => ({ id, slug: `pick-${id}`, pick: pick({ bestForBreeds: breeds }) }) as unknown as PickProduct;
    const ordinary = { id: 99, slug: 'not-a-pick', pick: null } as unknown as PickProduct;

    it('lists other Picks even though the API sends no productId (the section used to come out empty)', () => {
        const related = relatedPicks([apiPick(1), apiPick(2), apiPick(3)], 1);

        expect(related.map((p) => p.slug)).toEqual(['pick-2', 'pick-3']);
    });

    it('leaves out the Pick being viewed and anything that is not a Pick', () => {
        const related = relatedPicks([apiPick(1), ordinary, apiPick(2)], 2);

        expect(related.map((p) => p.slug)).toEqual(['pick-1']);
    });

    it('shows at most three', () => {
        const related = relatedPicks([apiPick(1), apiPick(2), apiPick(3), apiPick(4), apiPick(5)], 1);

        expect(related).toHaveLength(3);
    });

    it('puts Picks for the same breed first', () => {
        const related = relatedPicks(
            [apiPick(1, ['pug']), apiPick(2, ['corgi']), apiPick(3, ['pug']), apiPick(4, ['corgi']), apiPick(5, ['pug'])],
            1,
            ['pug'],
        );

        expect(related.map((p) => p.slug)).toEqual(['pick-3', 'pick-5', 'pick-2']);
    });

    it('ranks a shared solution and breed first, then a solution alone, then a breed alone, then the rest, each in list order', () => {
        const tagged = (id: number, breeds: string[], tags: string[]) => ({ ...apiPick(id, breeds), solutionTags: tags }) as unknown as PickProduct;
        const related = relatedPicks(
            [
                apiPick(1, ['pug']),                          // the viewed Pick
                tagged(2, [], []),                            // d: the rest
                tagged(3, ['corgi'], ['feeding']),            // b: solution only
                tagged(4, ['pug'], []),                       // c: breed only
                tagged(5, ['pug'], ['feeding']),              // a: solution and breed
                tagged(6, ['corgi'], ['comfort']),            // d
                tagged(7, ['pug'], ['walking']),              // c
                tagged(8, ['pug'], ['feeding', 'walking']),   // a
                tagged(9, [], ['feeding']),                   // b
            ],
            1,
            ['pug'],
            9,
            ['feeding'],
        );

        expect(related.map((p) => p.slug)).toEqual(['pick-5', 'pick-8', 'pick-3', 'pick-9', 'pick-4', 'pick-7', 'pick-2', 'pick-6']);
    });

    it('still matches on breeds alone when no solution is passed, as before', () => {
        const tagged = (id: number, tags: string[]) => ({ ...apiPick(id), solutionTags: tags }) as unknown as PickProduct;
        const related = relatedPicks([apiPick(1), tagged(2, ['feeding']), apiPick(3, ['pug'])], 1, ['pug']);

        expect(related.map((p) => p.slug)).toEqual(['pick-3', 'pick-2']);
    });

    it('keeps the count: the first ones of the ranking, at most the count given', () => {
        const tagged = (id: number, tags: string[]) => ({ ...apiPick(id), solutionTags: tags }) as unknown as PickProduct;
        const related = relatedPicks([apiPick(1), apiPick(2), tagged(3, ['feeding']), apiPick(4)], 1, [], 2, ['feeding']);

        expect(related.map((p) => p.slug)).toEqual(['pick-3', 'pick-2']);
    });

    it('returns nothing when the viewed Pick is the only one', () => {
        expect(relatedPicks([apiPick(1)], 1)).toEqual([]);
    });
});

describe('the sorts a Picks list offers', () => {
    const product = (referencePrice: number | null): PickProduct => ({ id: 1, name: 'Bowl', pick: pick({ referencePrice }) }) as unknown as PickProduct;
    const values = (picks: PickProduct[]) => offeredPickSorts(picks).map((option) => option.value);

    it('leaves the two price sorts out while no Pick shows a price, so they never sort by name under a price label', () => {
        expect(values([product(null), product(null)])).toEqual(['featured', 'newest', 'name-asc', 'name-desc']);
    });

    it('offers the price sorts once some Pick shows a price', () => {
        expect(values([product(null), product(40)])).toEqual(['featured', 'price-asc', 'price-desc', 'newest', 'name-asc', 'name-desc']);
    });
});

describe('a list of stores', () => {
    const store = (id: number, retailer: string, retailerName: string, price: number | null, priceCheckedDate: string | null, retailerLogo: string | null = null) =>
        ({ id, retailer, retailerName, retailerLogo, url: `https://retailer.example/?merchant=${id}`, price, priceCheckedDate });
    const rowsFor = (chewy: number, ...others: [number, number | null][]) =>
        pickPriceRows(pick({ referencePrice: chewy, priceCheckedDate: '2026-11-21', merchants: others.map(([id, price]) => store(id, `shop-${id}`, `Shop ${id}`, price, price === null ? null : '2026-11-21')) }), null, false, 'bowl');

    it('has one row per store, in the order the admin put them, each keyed by its own id', () => {
        const rows = pickPriceRows(pick({ merchants: [store(8, 'amazon', 'Amazon', 39.99, '2026-11-21'), store(5, 'petsmart', 'PetSmart', 40.99, '2026-11-20'), store(9, 'petco', 'Petco', 44, '2026-11-19')] }), null, false, 'bowl');

        expect(rows.map((row) => [row.key, row.name, row.price, row.url])).toEqual([
            ['first', 'Chewy', '$49.96', 'https://retailer.example/necoichi-bowl'],
            ['merchant-8', 'Amazon', '$39.99', 'https://retailer.example/?merchant=8'],
            ['merchant-5', 'PetSmart', '$40.99', 'https://retailer.example/?merchant=5'],
            ['merchant-9', 'Petco', '$44.00', 'https://retailer.example/?merchant=9'],
        ]);
        expect(rows.map((row) => row.buttonLabel)).toEqual(['Buy', 'Buy', 'Buy', 'Buy']);
        expect(rows.map((row) => row.ariaLabel)).toEqual(['Buy on Chewy', 'Buy on Amazon', 'Buy on PetSmart', 'View on Petco']);
    });

    it('keeps every store, with or without a price or a check date', () => {
        const rows = pickPriceRows(pick({ merchants: [store(1, 'amazon', 'Amazon', null, null), store(2, 'petsmart', 'PetSmart', 40.99, '2026-11-21'), store(3, 'petco', 'Petco', 44, null)] }), null, false, 'bowl');

        expect(rows.map((row) => row.key)).toEqual(['first', 'merchant-1', 'merchant-2', 'merchant-3']);
        // a price cell is drawn only for a store the API sent both a price and its date for (here the first and store 2)
        expect(rows.filter((row) => row.price !== null).map((row) => row.key)).toEqual(['first', 'merchant-2']);
    });

    it('treats a missing list like an empty one', () => {
        expect(pickPriceRows(pick({ merchants: undefined }), null, false, 'bowl')).toHaveLength(1);
        expect(pickPriceRows(pick({ merchants: [] }), null, false, 'bowl')).toHaveLength(1);
    });

    it('uses the logo chosen in the admin before the site\'s own, and the site\'s own before the name', () => {
        const rows = pickPriceRows(pick({
            retailerLogo: 'https://cdn.example.test/chewy-new.png',
            merchants: [
                store(1, 'amazon', 'Amazon', 39.99, '2026-11-21', 'https://cdn.example.test/amazon-new.svg'),
                store(2, 'petsmart', 'PetSmart', 40.99, '2026-11-21'),
                store(3, 'zooplus', 'Zooplus', 41.5, '2026-11-21'),
            ],
        }), null, false, 'bowl');

        expect(rows[0].logo).toEqual({ src: 'https://cdn.example.test/chewy-new.png', width: null, height: null });
        expect(rows[1].logo).toEqual({ src: 'https://cdn.example.test/amazon-new.svg', width: null, height: null });
        expect(rows[2].logo).toMatchObject({ src: '/images/retailers/petsmart.png' });
        expect(rows[3].logo).toBeNull();
    });

    it('marks only the cheapest store, by how far it is below the second cheapest', () => {
        // Chewy 50, A 45, B 40, C 49.50: B is the cheapest and A the second, so B saves $5.00 and nobody else is marked
        expect(pickLowerPrice(rowsFor(50, [1, 45], [2, 40], [3, 49.5]))).toEqual({ 'merchant-2': '$5.00' });
    });

    it('marks the cheapest of three even when it is not next to the first: Amazon $36.99 against PetSmart $40.99', () => {
        const rows = pickPriceRows(pick({ referencePrice: 49.99, priceCheckedDate: '2026-11-21', merchants: [store(1, 'petsmart', 'PetSmart', 40.99, '2026-11-21'), store(2, 'amazon', 'Amazon', 36.99, '2026-11-21')] }), null, false, 'bowl');

        expect(pickLowerPrice(rows)).toEqual({ 'merchant-2': '$4.00' });
    });

    it('marks the first store when it is the cheapest, by how far it is below the next cheapest', () => {
        expect(pickLowerPrice(rowsFor(40, [1, 45], [2, 50]))).toEqual({ first: '$5.00' });
        // not when the next cheapest is within a dollar
        expect(pickLowerPrice(rowsFor(40, [1, 40.5], [2, 50]))).toEqual({});
    });

    it('marks nothing when the two lowest prices are equal or within a dollar', () => {
        expect(pickLowerPrice(rowsFor(50, [1, 40], [2, 40]))).toEqual({});
        expect(pickLowerPrice(rowsFor(50, [1, 40], [2, 40.99]))).toEqual({});
        expect(pickLowerPrice(rowsFor(50, [1, 40], [2, 41]))).toEqual({ 'merchant-1': '$1.00' });
    });

    it('compares only the prices the API sent: a store with no price is neither marked nor used as the price to beat', () => {
        const withoutFirst = pickPriceRows(pick({ referencePrice: 50, priceCheckedDate: '2026-11-21', merchants: [store(1, 'a', 'A', null, null), store(2, 'b', 'B', 44, '2026-11-21'), store(3, 'c', 'C', 47, '2026-11-20')] }), null, false, 'bowl');

        // A has no price, so B (44) is compared with C (47)
        expect(pickLowerPrice(withoutFirst)).toEqual({ 'merchant-2': '$3.00' });
        // one price is nothing to compare with
        expect(pickLowerPrice(pickPriceRows(pick({ referencePrice: null, priceCheckedDate: null, merchants: [store(2, 'b', 'B', 44, '2026-11-21')] }), null, false, 'bowl'))).toEqual({});
    });
});

describe('humanizeSlug', () => {
    it('turns a breed slug into a name', () => {
        expect(humanizeSlug('french-bulldog')).toBe('French Bulldog');
        expect(humanizeSlug('pug')).toBe('Pug');
    });
});

describe('an out-of-stock store', () => {
    const petsmartRow = { id: 1, retailer: 'petsmart', retailerName: 'PetSmart', url: 'https://retailer.example/x?retailer=second', price: 40.99, priceCheckedDate: '2026-11-21' };

    it('shows no price for the first store, keeps its link, and labels its button "View"', () => {
        const [first] = pickPriceRows(pick({ outOfStock: true }), null, false, 'bowl');

        expect(first).toMatchObject({ key: 'first', outOfStock: true, price: null, checked: null, cents: null, buttonLabel: 'View', url: 'https://retailer.example/necoichi-bowl' });
    });

    it('shows no price for another store that is out of stock, and leaves the others as they were', () => {
        const [, petsmart, amazon] = pickPriceRows(pick({ merchants: [{ ...petsmartRow, outOfStock: true }, { id: 2, retailer: 'amazon', retailerName: 'Amazon', url: 'https://retailer.example/amazon', price: 39, priceCheckedDate: '2026-11-21' }] }), null, false, 'bowl');

        expect(petsmart).toMatchObject({ outOfStock: true, price: null, buttonLabel: 'View', url: 'https://retailer.example/x?retailer=second' });
        expect(amazon).toMatchObject({ outOfStock: false, price: '$39.00', buttonLabel: 'Buy' });
    });

    it('is not compared: it is not the lower price, and a price of the first store is not used for it', () => {
        const rows = pickPriceRows(pick({ outOfStock: true, merchants: [petsmartRow] }), null, false, 'bowl');

        expect(pickLowerPrice(rows)).toEqual({});
        expect(pickLowerPrice(pickPriceRows(pick({ merchants: [petsmartRow] }), null, false, 'bowl'))).toEqual({ 'merchant-1': '$8.97' });
    });

    it('follows the chosen variant, and a variant that is out of stock shows no price', () => {
        const variant = { id: 1, label: 'Camo', options: [{ name: 'Colour', value: 'Camo' }], referencePrice: null, outOfStock: true, url: 'https://retailer.example/bowl?variant=1' };

        expect(pickPriceRows(pick(), variant, true, 'bowl')[0]).toMatchObject({ outOfStock: true, price: null, buttonLabel: 'View' });
    });

    it('is never a card price', () => {
        expect(pickPriceParts(pick({ outOfStock: true }))).toBeNull();
        expect(pickCardPrice(pick({ outOfStock: true }))).toBeNull();
    });
});
