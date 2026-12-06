import type { PickMerchant, PickVariant, Product, ProductPick } from '@/types/shop';
import { isPublicRetailerLink } from '@/lib/affiliate-click';

export type PickProduct = Product & { pick: ProductPick };

export const PICK_DISCLOSURE = 'PetPosture may earn a commission if you buy through this link, at no extra cost to you.';
/** The same sentence for a price table with two stores, where there is more than one link. */
export const PICK_DISCLOSURE_MANY = 'PetPosture may earn a commission if you buy through these links, at no extra cost to you.';

/** Every breed some Pick is best for, once each and sorted, for the filter chips of the Picks list. */
export function pickBreeds(picks: PickProduct[]): string[] {
    return [...new Set(picks.flatMap((product) => product.pick.bestForBreeds))].sort();
}

// The solutions of the site come first, in the order of its menu; any other tag follows alphabetically.
const SOLUTION_ORDER = ['feeding', 'comfort', 'mobility', 'walking'];

/** Every solution some Pick is tagged with, once each: the options of the solution filter. Empty until Picks are tagged. */
export function pickSolutions(picks: PickProduct[]): string[] {
    const rank = (slug: string) => {
        const index = SOLUTION_ORDER.indexOf(slug);

        return index === -1 ? SOLUTION_ORDER.length : index;
    };

    return [...new Set(picks.flatMap((product) => product.solutionTags ?? []))].sort(
        (a, b) => rank(a) - rank(b) || a.localeCompare(b),
    );
}

/** The Picks tagged with a solution; no solution means all of them, an unknown one means none. */
export function filterPicksBySolution(picks: PickProduct[], solution: string | null): PickProduct[] {
    return solution ? picks.filter((product) => (product.solutionTags ?? []).includes(solution)) : picks;
}

/** How many Picks the list shows on one page; the rest are on the next pages. */
export const PICKS_PER_PAGE = 12;

/** The ways the Picks list can be ordered; `featured` is the order the API sends and has no parameter in the address. */
export const PICK_SORTS = [
    { value: 'featured', label: 'Featured' },
    { value: 'price-asc', label: 'Price: Low to High' },
    { value: 'price-desc', label: 'Price: High to Low' },
    { value: 'newest', label: 'Newest' },
    { value: 'name-asc', label: 'Name A–Z' },
    { value: 'name-desc', label: 'Name Z–A' },
] as const;

export type PickSort = (typeof PICK_SORTS)[number]['value'];

/**
 * The sorts the list offers for these Picks. The two price sorts only once some Pick shows a reference price: until a
 * price source is in place none does, and offering them would sort by name under a price label.
 */
export function offeredPickSorts(picks: PickProduct[]): (typeof PICK_SORTS)[number][] {
    const priced = picks.some((product) => product.pick.referencePrice !== null);

    return PICK_SORTS.filter((option) => priced || !option.value.startsWith('price-'));
}

/** The sort named in the address; anything unknown is the default. */
export function parsePickSort(raw: string | null | undefined): PickSort {
    return PICK_SORTS.find((sort) => sort.value === raw)?.value ?? 'featured';
}

/** The words searched for, trimmed and with runs of spaces collapsed; null when there is nothing to search. */
export function normalizePickQuery(raw: string | null | undefined): string | null {
    const query = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);

    return query || null;
}

/** Picks whose name or brand contains every word searched for, ignoring case. No query means all of them. */
export function searchPicks(picks: PickProduct[], query: string | null): PickProduct[] {
    const words = (normalizePickQuery(query) ?? '').toLowerCase().split(' ').filter(Boolean);
    if (words.length === 0) return picks;

    return picks.filter((product) => {
        const haystack = `${product.name} ${product.brand ?? ''}`.toLowerCase();

        return words.every((word) => haystack.includes(word));
    });
}

/** A copy of the Picks in the order chosen. Price is the Pick's reference price (a Pick without one goes last); newest is the highest id. */
export function sortPicks(picks: PickProduct[], sort: PickSort): PickProduct[] {
    const byName = (a: PickProduct, b: PickProduct) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    // A Pick without a price goes last in either direction.
    const byPrice = (direction: 1 | -1) => (a: PickProduct, b: PickProduct) => {
        const x = a.pick.referencePrice;
        const y = b.pick.referencePrice;
        if (x == null || y == null) return x == null && y == null ? byName(a, b) : x == null ? 1 : -1;

        return (x - y) * direction || byName(a, b);
    };
    const list = [...picks];

    switch (sort) {
        case 'price-asc':
            return list.sort(byPrice(1));
        case 'price-desc':
            return list.sort(byPrice(-1));
        case 'newest':
            return list.sort((a, b) => b.id - a.id);
        case 'name-asc':
            return list.sort(byName);
        case 'name-desc':
            return list.sort((a, b) => byName(b, a));
        default:
            return list;
    }
}

/**
 * The list URL for a combination of filters, so a chip in one row keeps what was chosen in the other.
 * A filter link leaves `page` out, which starts again from the first page; page 1 never carries a `page` parameter.
 * The search words and the sort ride along the same way; the default sort has no parameter.
 */
export function picksHref({ breed, solution, page, q, sort }: {
    breed: string | null;
    solution: string | null;
    page?: number | null;
    q?: string | null;
    sort?: PickSort | null;
}): string {
    const params = new URLSearchParams();
    if (breed) params.set('breed', breed);
    if (solution) params.set('solution', solution);
    const query = normalizePickQuery(q);
    if (query) params.set('q', query);
    if (sort && sort !== 'featured') params.set('sort', sort);
    if (page && page > 1) params.set('page', String(page));
    const search = params.toString();

    return search ? `/picks?${search}` : '/picks';
}

/** One page of the list. A page below 1 or not a number is the first; one past the end is the last. */
export function paginatePicks<T>(items: T[], page: number): { items: T[]; page: number; pages: number; total: number; from: number; to: number } {
    const pages = Math.max(1, Math.ceil(items.length / PICKS_PER_PAGE));
    const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
    const start = (current - 1) * PICKS_PER_PAGE;

    return {
        items: items.slice(start, start + PICKS_PER_PAGE),
        page: current,
        pages,
        total: items.length,
        from: items.length === 0 ? 0 : start + 1,
        to: Math.min(start + PICKS_PER_PAGE, items.length),
    };
}

/** The Picks that are best for a breed; no breed means all of them, an unknown breed means none. */
export function filterPicksByBreed(picks: PickProduct[], breed: string | null): PickProduct[] {
    return breed ? picks.filter((product) => product.pick.bestForBreeds.includes(breed)) : picks;
}

/**
 * Where the Picks come from: the newest products, of which the Picks are kept. 100 is the API's
 * page limit, plenty while the catalogue is small; a backend filter would be needed beyond that.
 */
export const PICKS_PATH = '/api/products?per_page=100';

/**
 * The products that are Picks. Stock is deliberately not looked at: PetPosture does not hold
 * stock for a Pick, so a variant with stock 0 is still a Pick.
 */
export function pickProducts(products: Product[]): PickProduct[] {
    return products.filter((product): product is PickProduct => Boolean(product.pick));
}

/**
 * The price line of a list card. Whether a price is sent at all (and how old its check may be) is decided by the API, so
 * a price that arrives is shown with its date and nothing is judged here.
 */
export function pickCardPrice(pick: ProductPick): ReturnType<typeof pickPriceParts> {
    return pickPriceParts(pick);
}

/**
 * The short take for a list card. Every take opens with "we haven't tested this ourselves", which the list header
 * already says once for all Picks, so that sentence is dropped and the rest is cut at a word boundary.
 */
export function pickTakeSummary(ourTake: string | null | undefined, maxLength = 150): string | null {
    if (!ourTake) return null;

    const kept = ourTake
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !/haven['’]t tested/i.test(sentence))
        .join(' ')
        .trim();

    if (!kept) return null;
    if (kept.length <= maxLength) return kept;

    return `${kept.slice(0, maxLength).replace(/\s+\S*$/, '')}…`;
}

/** What the list header may claim, worked out from the Picks themselves rather than typed in. */
export function pickListStats(picks: PickProduct[]): { count: number; latestChecked: string | null; everyPickHasCons: boolean } {
    const dates = picks.map((product) => product.pick.priceCheckedDate).filter((date): date is string => Boolean(date));

    return {
        count: picks.length,
        latestChecked: dates.length ? dates.reduce((latest, date) => (date > latest ? date : latest)) : null,
        everyPickHasCons: picks.length > 0 && picks.every((product) => product.pick.cons.length > 0),
    };
}

export const RELATED_PICK_COUNT = 3;

/**
 * The Picks to suggest under a Pick: the others, in four groups, each keeping the order of the list: first those that
 * share a solution and a breed, then a solution only, then a breed only, then the rest. They are matched on "id":
 * the API sends no "productId" (the Product type still declares one), and comparing on it left this list empty.
 */
export function relatedPicks(
    products: Product[],
    currentId: number,
    breeds: string[] = [],
    count: number = RELATED_PICK_COUNT,
    solutionTags: string[] = [],
): PickProduct[] {
    const others = pickProducts(products).filter((candidate) => candidate.id !== currentId);
    const sharesBreed = (candidate: PickProduct) => candidate.pick.bestForBreeds.some((breed) => breeds.includes(breed));
    const sharesSolution = (candidate: PickProduct) => (candidate.solutionTags ?? []).some((tag) => solutionTags.includes(tag));
    const group = (candidate: PickProduct) => {
        if (sharesSolution(candidate) && sharesBreed(candidate)) return 0;
        if (sharesSolution(candidate)) return 1;
        if (sharesBreed(candidate)) return 2;

        return 3;
    };

    return [0, 1, 2, 3].flatMap((rank) => others.filter((candidate) => group(candidate) === rank)).slice(0, count);
}

/** The site adds this to every page title (see the title template in app/layout.tsx). */
const TITLE_SUFFIX = ' | PetPosture';

/** Search tools flag a whole title (name plus suffix) longer than this. */
export const PICK_TITLE_MAX = 70;

/**
 * The page title of a Pick, made from its name. A name that already fits is used as it is. A longer one loses its
 * trailing details one at a time, each after the last comma or colon (the size, "12 to 17-in chest"), until the whole
 * title fits; a name with no such break is cut at a word and ends in an ellipsis. The name shown on the page is
 * never changed, and a title typed in the admin is used instead of this.
 */
export function pickSeoTitle(name: string): string {
    const limit = PICK_TITLE_MAX - TITLE_SUFFIX.length;
    let title = name.trim();

    while (title.length > limit) {
        const cut = Math.max(title.lastIndexOf(', '), title.lastIndexOf(': '));
        if (cut <= 0) break;
        title = title.slice(0, cut);
    }

    if (title.length > limit) title = `${title.slice(0, limit - 1).replace(/\s+\S*$/, '')}…`;

    return title;
}

/** "french-bulldog" -> "French Bulldog" */
export function humanizeSlug(slug: string): string {
    return slug
        .split('-')
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function retailerName(pick: ProductPick): string | null {
    return pick.retailerName ?? (pick.retailer ? humanizeSlug(pick.retailer) : null);
}

export { retailerName as pickRetailerName };

function ctaLabelFor(name: string | null): string {
    if (name === 'Chewy' || name === 'PetSmart' || name === 'Amazon') return `Buy on ${name}`;

    return name ? `View on ${name}` : 'View on the retailer site';
}

/** The button text must name the store the button actually opens. */
export function pickCtaLabel(pick: ProductPick): string {
    return ctaLabelFor(retailerName(pick));
}

/** The text of the button for one of the other stores, named the same way as the first button. */
export function pickMerchantCtaLabel(merchant: PickMerchant): string {
    return ctaLabelFor(merchant.retailerName ?? (merchant.retailer ? humanizeSlug(merchant.retailer) : null));
}

/** "2026-11-14" -> "14 Nov 2026", read as a calendar date so no timezone can move it a day. */
export function formatPickDate(isoDate: string): string {
    return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

/**
 * The price is the retailer's, never PetPosture's, so it only appears with the date it was
 * checked. Without both, there is no price line at all.
 */
export function pickPriceParts(pick: ProductPick): { label: string; amount: string; note: string } | null {
    if (pick.outOfStock || pick.referencePrice === null || pick.priceCheckedDate === null) return null;

    const name = retailerName(pick);

    return {
        label: name ? `Price at ${name}` : 'Retailer price',
        amount: `$${pick.referencePrice.toFixed(2)}`,
        note: `Checked ${formatPickDate(pick.priceCheckedDate)} — check current price`,
    };
}

/** The stores whose logo is on the site, cropped to the artwork so the height alone sets the size. Any other store is named in text. */
const RETAILER_LOGOS: Record<string, { src: string; width: number; height: number }> = {
    chewy: { src: '/images/retailers/chewy.png', width: 396, height: 118 },
    petsmart: { src: '/images/retailers/petsmart.png', width: 516, height: 132 },
    amazon: { src: '/images/retailers/amazon.png', width: 398, height: 120 },
};

/** A store has to be this much cheaper (in cents) before the table says so; one cent is not a saving. */
export const PICK_SAVE_MIN_CENTS = 100;

/** A store's logo: one chosen in the admin (an address, size not known) or one of the site's own (size known). */
export interface PickLogo {
    src: string;
    width: number | null;
    height: number | null;
}

/** One store of the price table: its name or logo, its own price with the date it was checked, and its tracked button. */
export interface PickPriceRow {
    /** "first", or "merchant-<id>" for the others, so a row keeps its identity when the list changes. */
    key: string;
    name: string;
    logo: PickLogo | null;
    /** Marked out of stock: the row says "Out of stock" where the price would be, and has no price. */
    outOfStock: boolean;
    /** "$64.99", or null when there is no price (none entered, no date, or a store whose price cannot be compared). */
    price: string | null;
    cents: number | null;
    checkedDate: string | null;
    /** "17 Nov 2026" */
    checked: string | null;
    /** The retailer's link for the button; null when it is missing or not a public web address (no button then). */
    url: string | null;
    /** What the click report sends: { kind: 'pick', slug, merchant | variant }. */
    track: Record<string, string>;
    /** The visible button text: "Buy" when a price is shown, "View" when there is none. */
    buttonLabel: string;
    /** What the button does, for a screen reader: "Buy on Chewy". */
    ariaLabel: string;
}

function priceRow(key: string, name: string, slug: string | null, logoUrl: string | null, price: number | null, checkedDate: string | null, url: string | null, track: Record<string, string>, ariaLabel: string, outOfStock: boolean): PickPriceRow {
    // An out-of-stock store shows no price even when one was sent, and its button is the one for a row with no price.
    const shown = !outOfStock && price !== null && checkedDate !== null;
    const own = RETAILER_LOGOS[(slug ?? name).toLowerCase()];

    return {
        key,
        name,
        // The logo chosen in the admin wins; without one the site's own artwork for the store, then its name in text.
        logo: logoUrl ? { src: logoUrl, width: null, height: null } : own ?? null,
        outOfStock,
        price: shown ? `$${price.toFixed(2)}` : null,
        cents: shown ? Math.round(price * 100) : null,
        checkedDate: shown ? checkedDate : null,
        checked: shown ? formatPickDate(checkedDate) : null,
        url: isPublicRetailerLink(url) ? url : null,
        track,
        // The button names no store (the logo beside it does). Without a price the reader is sent to check it, so it says so.
        buttonLabel: shown ? 'Buy' : 'View',
        ariaLabel,
    };
}

/**
 * The rows of the price table: the first store, then each of the other stores in the order the admin put them. Every
 * store has its row and its button whatever its price: a price cell is only drawn when the API sent a price with the
 * date it was checked. The first store's price follows the chosen variant; another store's link is for the one product
 * that was checked, so when the reader can choose between variants its row keeps only the button (and nothing is
 * compared). `slug` is the Pick's own address, which the click report needs.
 */
export function pickPriceRows(pick: ProductPick, selected: PickVariant | null, hasVariantChoice: boolean, slug: string): PickPriceRow[] {
    const variantChoice: Record<string, string> = hasVariantChoice && selected ? { variant: String(selected.id) } : {};
    const rows = [
        priceRow('first', retailerName(pick) ?? 'Retailer', pick.retailer, pick.retailerLogo ?? null, selected ? selected.referencePrice : pick.referencePrice, pick.priceCheckedDate, selected?.url ?? pick.url, { kind: 'pick', slug, ...variantChoice }, pickCtaLabel(pick), selected ? Boolean(selected.outOfStock) : Boolean(pick.outOfStock)),
    ];

    for (const merchant of pick.merchants ?? []) {
        const name = merchant.retailerName ?? (merchant.retailer ? humanizeSlug(merchant.retailer) : 'Retailer');
        const comparable = !hasVariantChoice;

        rows.push(priceRow(`merchant-${merchant.id}`, name, merchant.retailer, merchant.retailerLogo ?? null, comparable ? merchant.price ?? null : null, comparable ? merchant.priceCheckedDate ?? null : null, merchant.url, { kind: 'pick', slug, merchant: String(merchant.id) }, pickMerchantCtaLabel(merchant), Boolean(merchant.outOfStock)));
    }

    return rows;
}

/**
 * Which store is the lowest, as { row key: "$4.00" }: only the cheapest store is marked, and the amount is how far it is
 * below the next cheapest ("Save $4.00" against the second lowest price). Empty when there is nothing fair to say: fewer
 * than two prices to compare, or a difference under a dollar (so a tie marks nothing). Only the prices the API sent
 * count (a row has a price only with its date), so a store without one is neither marked nor used as the price the
 * cheapest one is compared with. With two stores this is the old rule: the cheaper of the two, by the difference between them.
 */
export function pickLowerPrice(rows: PickPriceRow[]): Record<string, string> {
    const current = rows
        .flatMap((row) => (row.cents !== null ? [{ key: row.key, cents: row.cents }] : []))
        .sort((a, b) => a.cents - b.cents);

    if (current.length < 2) return {};

    const [cheapest, next] = current;
    const difference = next.cents - cheapest.cents;

    return difference >= PICK_SAVE_MIN_CENTS ? { [cheapest.key]: `$${(difference / 100).toFixed(2)}` } : {};
}

/**
 * The line under "Compare prices" that says which product the prices are for: the colour and size from the quick
 * specs ("Mist Gray · Large"), the size cut where a longer note starts ("Medium: 24 to 34-in chest"). A Pick with a
 * variant chooser says it in the chooser instead.
 */
export function pickVariantLine(pick: ProductPick): string | null {
    const spec = (labels: string[]) => {
        const found = pick.quickSpecs.find((item) => labels.includes(item.label.trim().toLowerCase()));

        return found ? found.value.split(/\s+[—–-]\s+|:/)[0].trim() : '';
    };

    return [spec(['color', 'colour']), spec(['size'])].filter(Boolean).join(' · ') || null;
}
