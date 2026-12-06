export interface ProductSpec {
    label: string;
    value: string;
}

export interface ProductOptionValue {
    id: number;
    name: string;
}

export interface ProductOption {
    id: number;
    name: string;
    handle: string;
    values: ProductOptionValue[];
}

export interface ProductVariantOption {
    option: string | null;
    valueId: number;
    value: string;
}

export interface ProductSeoMeta {
    title?: string | null;
    description?: string | null;
    og_title?: string | null;
    og_description?: string | null;
    og_image?: string | null;
    is_indexable?: boolean | null;
    is_followable?: boolean | null;
}

export interface ProductJsonLd {
    '@context': 'https://schema.org';
    '@type': 'Product';
    name: string;
    url: string;
    description?: string;
    image?: string;
    sku?: string;
    offers?: {
        '@type': 'Offer';
        price: number;
        priceCurrency: string;
        availability: string;
        url: string;
    };
    aggregateRating?: {
        '@type': 'AggregateRating';
        ratingValue: number;
        reviewCount: number;
    };
}

export interface ProductVariant {
    id: number;
    sku: string | null;
    name?: string | null;
    price: number;
    comparePrice?: number | null;
    stock: number;
    available: boolean;
    lowStockWarning?: boolean;
    backorder?: boolean;
    stockStatus?: string;
    image?: string | null;
    options: ProductVariantOption[];
}

/**
 * Details of a "PetPosture Pick": an affiliate product page that sends readers to a retailer.
 * `url` is the retailer's own link (with the Associate tag on an amazon.com link): the button is a plain link, and
 * the click is reported to the API by the page. The reference price is the retailer's price and only comes with its
 * checked date (YYYY-MM-DD). The API sends neither for any retailer today (its AffiliatePriceVisibility decides), so
 * a price is null until a price source is in place.
 */
/** One choice on a Pick page that has several variants (for example Colour: Camo). Absent or empty with one variant. */
export interface PickVariant {
    id: number;
    /** "Camo" or "Camo, Medium": the option values of the variant. */
    label: string;
    options: { name: string | null; value: string }[];
    /** The variant's own retailer price, or the product's when it has none; null without a checked date, and while the API sends none. */
    referencePrice: number | null;
    /** The retailer's link for this variant (the product's when the variant has none). */
    url: string | null;
    /** The first store is out of stock and this variant is that store: no price is shown for it. */
    outOfStock?: boolean;
}

/** A store after the first one that a Pick can be bought from. Its button links straight to `url`. */
export interface PickMerchant {
    id: number;
    retailer: string | null;
    retailerName: string | null;
    /** The logo chosen for this store in the admin, or null (the page then uses its own artwork or the store's name). */
    retailerLogo?: string | null;
    url: string | null;
    /** This store's own price and the date it was checked; only both together, and null while the API sends none. */
    price?: number | null;
    priceCheckedDate?: string | null;
    /** Marked out of stock (within the freshness window): the page shows "Out of stock" and no price. */
    outOfStock?: boolean;
}

export interface ProductPick {
    variants?: PickVariant[];
    retailer: string | null;
    retailerName: string | null;
    /** The first store's link (see the note above). */
    url: string | null;
    /** The logo chosen for the first store in the admin, or null. */
    retailerLogo?: string | null;
    /** The other stores, in the order the admin put them; empty when there are none. */
    merchants?: PickMerchant[];
    referencePrice: number | null;
    priceCheckedDate: string | null;
    /** The first store is marked out of stock: its price is not sent, and its row says "Out of stock". */
    outOfStock?: boolean;
    bestForBreeds: string[];
    /** Free-text "best for" notes ("Small, split meals"), shown next to the breed links. */
    bestForNotes: string[];
    /** Editorial copy. Each is null or empty when not entered, and the page then leaves the block out. */
    ourTake: string | null;
    problem: string | null;
    approach: string | null;
    quickSpecs: { label: string; value: string }[];
    pros: string[];
    cons: string[];
}

export interface Product {
    id: number;
    productId: number;
    variantId: number;
    /** "Size: M · Color: Black" for the variant added to the cart; absent when it has no options. */
    variantLabel?: string | null;
    slug: string;
    name: string;
    category: string;
    categorySlug: string;
    breedTags?: string[];
    solutionTags?: string[];
    /** The API sends null for a Pick's price (its price is typed in by hand and never shown): check before formatting. */
    price: number;
    oldPrice?: number | null;
    comparePrice?: number | null;
    rating: number;
    reviews: number;
    image: string;
    images?: { id: number | null; src: string; alt?: string }[];
    badge?: string | null;
    isNew?: boolean;
    lowStockWarning?: boolean;
    backorder?: boolean;
    description?: string;
    brand?: string;
    specs?: ProductSpec[];
    /** Present only for an affiliate Pick; null or absent for an ordinary product. */
    pick?: ProductPick | null;
    options?: ProductOption[];
    variants?: ProductVariant[];
    seoMeta?: ProductSeoMeta | null;
    seo?: ProductJsonLd | null;
}
