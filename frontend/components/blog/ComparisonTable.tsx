import Image from 'next/image';
import { ShieldAlert, Star } from 'lucide-react';
import AffiliateBuyLink from '@/components/AffiliateBuyLink';
import { isPublicRetailerLink } from '@/lib/affiliate-click';
import { formatPickDate } from '@/lib/pick';

export type ComparisonItem = {
    id?: string;
    product_name: string;
    image_url?: string | null;
    image_alt?: string | null;
    retailer: string;
    retailer_label?: string | null;
    retailer_logo?: string | null;
    /** Null for every item while the API sends no price (its AffiliatePriceVisibility decides): the card then has no price. */
    price_display?: string | null;
    price_cents?: number | null;
    /** Sent only with a price: checked_at is the date the price was checked (UTC, "2026-12-04T10:00:00Z"). */
    metadata?: { checked_at?: string | null } | null;
    rating?: number | null;
    highlight?: string | null;
    pros?: string[];
    cons?: string[];
    /** The retailer's own link, with the Associate tag where it applies; null when it is not a public web address. */
    affiliate_url: string | null;
    in_house_match_url?: string | null;
};

export type ComparisonData = {
    /** The post the items belong to: the click report names it with the item's position. */
    post_id?: string | null;
    intro?: string | null;
    disclosure_shown: boolean;
    items: ComparisonItem[];
};

// The admin stores the price without a currency symbol ("64.99"); display it
// with "$" unless the stored value already carries one (legacy data).
function formatPrice(value: string | null | undefined): string {
    const trimmed = value?.trim();
    if (!trimmed) return '';
    return trimmed.startsWith('$') ? trimmed : `$${trimmed}`;
}

// Highlight is a free-text slug like "best_overall"; the badge relies on CSS
// `uppercase` for casing, but that alone leaves the underscore/hyphen visible
// ("BEST_OVERALL"), so convert separators to spaces before display.
function formatHighlight(value: string): string {
    return value.replace(/[_-]+/g, ' ').trim();
}

function Stars({ rating }: { rating: number }) {
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating - fullStars >= 0.5;
    const emptyStars = Math.max(0, 5 - fullStars - (hasHalfStar ? 1 : 0));

    return (
        <div className="flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
            {Array.from({ length: fullStars }).map((_, i) => (
                <Star
                    key={`full-${i}`}
                    size={13}
                    className="fill-secondary text-rust"
                />
            ))}
            {hasHalfStar && (
                <div className="relative" key="half">
                    <Star size={13} className="text-rust" />
                    <div className="absolute inset-0 overflow-hidden" style={{ width: '50%' }}>
                        <Star size={13} className="fill-secondary text-rust" />
                    </div>
                </div>
            )}
            {Array.from({ length: emptyStars }).map((_, i) => (
                <Star
                    key={`empty-${i}`}
                    size={13}
                    className="text-rust"
                />
            ))}
        </div>
    );
}

function ComparisonCard({ item, postId, index }: { item: ComparisonItem; postId?: string | null; index: number }) {
    const retailerLabel = item.retailer_label || item.retailer;

    return (
        <div className="flex flex-col rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
            {item.highlight ? (
                <span className="mb-3 inline-block w-fit rounded-full bg-secondary/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-rust">
                    {formatHighlight(item.highlight)}
                </span>
            ) : (
                <span className="mb-3 h-[22px]" aria-hidden="true" />
            )}

            <div className="relative mb-3 aspect-square overflow-hidden rounded-xl bg-[#f8f9fa]">
                {item.image_url ? (
                    <Image
                        src={item.image_url}
                        alt={item.image_alt?.trim() || item.product_name}
                        fill
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover"
                    />
                ) : null}
            </div>

            <h4 className="mb-1 text-[15px] font-bold leading-snug text-primary">{item.product_name}</h4>
            <span className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {item.retailer_logo ? (
                    <Image src={item.retailer_logo} alt={retailerLabel} width={14} height={14} className="rounded-sm object-contain" />
                ) : null}
                {retailerLabel}
            </span>

            {typeof item.rating === 'number' ? (
                <div className="mb-2">
                    <Stars rating={item.rating} />
                </div>
            ) : null}

            {item.price_display && item.metadata?.checked_at ? (
                <div className="mb-3">
                    <div className="text-[20px] font-bold text-primary">{formatPrice(item.price_display)}</div>
                    <div className="text-xs text-zinc-500">Checked {formatPickDate(item.metadata.checked_at.slice(0, 10))}</div>
                </div>
            ) : null}

            {(item.pros?.length || item.cons?.length) ? (
                <ul className="mb-4 space-y-1 text-[12.5px] text-zinc-500">
                    {item.pros?.map((pro) => (
                        <li key={pro} className="flex gap-1.5">
                            <span className="text-emerald-500">+</span> {pro}
                        </li>
                    ))}
                    {item.cons?.map((con) => (
                        <li key={con} className="flex gap-1.5">
                            <span className="text-rose-400">–</span> {con}
                        </li>
                    ))}
                </ul>
            ) : null}

            <div className="mt-auto flex flex-col gap-2">
                {item.in_house_match_url ? (
                    <a
                        href={item.in_house_match_url}
                        className="text-center text-[11.5px] font-bold text-rust underline underline-offset-2"
                    >
                        We carry a similar product
                    </a>
                ) : null}
                {isPublicRetailerLink(item.affiliate_url) ? (
                    <AffiliateBuyLink
                        href={item.affiliate_url}
                        track={{ kind: 'comparison', post: postId ?? '', item: String(index) }}
                        className="rounded-[3px] bg-secondary py-3 text-center text-[13px] font-bold uppercase tracking-widest text-ink transition-colors hover:bg-secondary-dark"
                    >
                        View on {retailerLabel}
                    </AffiliateBuyLink>
                ) : null}
            </div>
        </div>
    );
}

export default function ComparisonTable({ data }: { data: ComparisonData }) {
    if (!data.items?.length) {
        return null;
    }

    return (
        <div className="mb-12 space-y-6">
            {data.disclosure_shown ? (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-[13px] leading-relaxed text-amber-800">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                    <p>
                        This post contains affiliate links. If you buy through one, PetPosture may earn a commission at
                        no extra cost to you — see our{' '}
                        <a href="/affiliate-disclosure" className="font-bold underline underline-offset-2">
                            affiliate disclosure
                        </a>
                        .
                    </p>
                </div>
            ) : null}

            {data.intro ? (
                <p className="text-[17px] leading-[1.8] text-primary">{data.intro}</p>
            ) : null}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {data.items.map((item, index) => (
                    <ComparisonCard key={item.id ?? item.product_name} item={item} postId={data.post_id} index={index} />
                ))}
            </div>
        </div>
    );
}
