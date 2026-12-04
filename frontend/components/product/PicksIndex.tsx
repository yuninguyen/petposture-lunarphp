import Link from 'next/link';
import { Check, Search, Star } from 'lucide-react';
import {
    filterPicksByBreed,
    filterPicksBySolution,
    formatPickDate,
    humanizeSlug,
    offeredPickSorts,
    pickBreeds,
    pickListStats,
    pickSolutions,
    paginatePicks,
    picksHref,
    pickCardPrice,
    searchPicks,
    sortPicks,
    type PickSort,
    type PickProduct,
} from '@/lib/pick';
import { PickListCard } from './PickListCard';
import { PicksSearch } from './PicksSearch';
import { PicksSort } from './PicksSort';

// A breed chip turns slate when chosen, a solution chip turns orange, as in the design.
const chipClass = (active: boolean, activeClass = 'border-[#3e4c57] bg-[#3e4c57] text-white') =>
    `inline-flex min-h-[40px] shrink-0 items-center rounded-full border-[1.5px] px-4 py-2 text-[13.5px] font-semibold transition-colors ${
        active ? activeClass : 'border-[#e2e5e8] bg-white text-[#3e4c57] hover:border-[#df8448]'
    }`;

const NEED_ACTIVE = 'border-[#df8448] bg-[#df8448] text-[#1a2128]';

// On a phone the chips wrap onto as many rows as they need, so every choice is visible without sideways scrolling.
// The label sits level with the first row of chips; from sm up everything is centred on one row as before.
const rowLabelClass = 'mt-[11px] w-[54px] shrink-0 text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#6b7680] sm:mt-0';
const rowChipsClass = 'flex min-w-0 flex-1 flex-wrap gap-2';
const filterRowClass = 'flex items-start gap-3 sm:items-center';

const statClass =
    'inline-flex items-center gap-2 rounded-full border border-[#f3ddc9] bg-[#fdf7f0] px-[15px] py-2 text-[13px] font-semibold text-[#2c3840]';

// The third point depends on whether the list shows any price: "we don't list them" is only true when none is shown.
const howWeChoose = (anyPriced: boolean) => [
    {
        icon: Search,
        title: '1 · Matched to a body shape first',
        text: 'We start from the breed — chest width, back length, muzzle shape, neck strain — and only then look at products. If it doesn’t solve a shape-specific problem, it doesn’t become a Pick.',
    },
    {
        icon: Star,
        title: '2 · Checked against real reviews',
        text: 'Each pick is read against the seller’s description and customer reviews — including the critical ones. When a listing overstates something, like bowl capacity, we say so on the pick itself.',
    },
    {
        icon: Check,
        title: '3 · Check the price at the store',
        text: anyPriced
            ? 'Where we show a price, it is the retailer’s price we checked, with the date next to it. Prices change, so check the store before you order.'
            : 'Prices change often, so we don’t list them. See the retailer for the current price.',
    },
];

// The list of PetPosture Picks, optionally narrowed to one breed. It is handed every Pick and works out the rest:
// the breed chips, the count, and what the header may claim. There is no cart, stock or sale here; a retailer price
// on a card comes with its date, and only where the API sends one (see AffiliatePriceVisibility).
export function PicksIndex({
    allPicks,
    breed,
    solution,
    q = null,
    sort = 'featured',
    page = 1,
}: {
    allPicks: PickProduct[];
    breed: string | null;
    solution: string | null;
    q?: string | null;
    sort?: PickSort;
    page?: number;
}) {
    const breeds = pickBreeds(allPicks);
    const solutions = pickSolutions(allPicks);
    // A sort that is not offered (a price sort while no price is shown) is the default, so the menu and the list agree.
    const sorts = offeredPickSorts(allPicks);
    const anyPriced = allPicks.some((product) => pickCardPrice(product.pick) !== null);
    const activeSort: PickSort = sorts.some((option) => option.value === sort) ? sort : 'featured';
    const picks = sortPicks(searchPicks(filterPicksBySolution(filterPicksByBreed(allPicks, breed), solution), q), activeSort);
    const paged = paginatePicks(picks, page);
    const stats = pickListStats(allPicks);
    const breedName = breed ? humanizeSlug(breed) : null;
    const solutionName = solution ? humanizeSlug(solution) : null;

    return (
        <>
            <nav aria-label="Breadcrumb" className="border-b border-[#e2e5e8] bg-[#f4f5f6]">
                <ol className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-2 px-4 py-[11px] text-[13px] text-[#6b7680]">
                    <li>
                        <Link href="/" className="text-[#6b7680] hover:underline">Home</Link>
                    </li>
                    <li aria-hidden="true">›</li>
                    <li aria-current="page" className="font-bold text-[#3e4c57]">Picks</li>
                </ol>
            </nav>

            <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-[38px] md:pb-10">
                <header className="text-center">
                    <span className="inline-block rounded-[3px] bg-[#fdf2ea] px-[11px] py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8f4a1f]">
                        PetPosture Picks
                    </span>
                    <h1 className="mt-3.5 text-[clamp(30px,4.4vw,44px)] font-extrabold leading-[1.15] tracking-[-0.015em] text-[#2c3840]">
                        Picked for the <em className="not-italic text-[#c9713a]">shape of your dog</em>,<br />not just the shelf it sat on.
                    </h1>
                    <p className="mx-auto mt-3.5 max-w-[640px] text-[17px] leading-7 text-[#4b5563]">
                        Products we looked at for dogs with a particular body shape — what we like and what to know first, all on the
                        card. No fake ratings, no “best ever” claims.
                    </p>

                    {stats.count > 0 && (
                        <div className="mt-[22px] flex flex-wrap justify-center gap-2.5">
                            <span className={statClass}>
                                <Check size={15} strokeWidth={2.6} className="text-[#c9713a]" aria-hidden="true" />
                                {stats.count === 1 ? '1 pick' : `${stats.count} picks`}
                                {stats.latestChecked ? `, checked ${formatPickDate(stats.latestChecked)}` : ''}
                            </span>
                            {stats.everyPickHasCons && (
                                <span className={statClass}>
                                    <Check size={15} strokeWidth={2.6} className="text-[#c9713a]" aria-hidden="true" />
                                    Honest downsides on every pick
                                </span>
                            )}
                            <span className={statClass}>
                                <Check size={15} strokeWidth={2.6} className="text-[#c9713a]" aria-hidden="true" />
                                {"We haven't tested these ourselves — and we say so"}
                            </span>
                        </div>
                    )}
                </header>

                {allPicks.length > 0 && (
                    <>
                    <section aria-label="Filter picks" className="mt-8 border-y border-[#e2e5e8] py-3.5">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                        <div className="grid min-w-0 flex-1 gap-2.5">
                        {breeds.length > 0 && (
                            <div className={filterRowClass}>
                                <span className={rowLabelClass}>Breed</span>
                                <div className={rowChipsClass}>
                                    <Link href={picksHref({ breed: null, solution, q, sort })} className={chipClass(!breed)} {...(!breed ? { 'aria-current': 'true' } : {})}>All breeds</Link>
                                    {breeds.map((slug) => (
                                        <Link
                                            key={slug}
                                            href={picksHref({ breed: slug, solution, q, sort })}
                                            className={chipClass(slug === breed)}
                                            {...(slug === breed ? { 'aria-current': 'true' } : {})}
                                        >
                                            {humanizeSlug(slug)}
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        )}
                        {solutions.length > 0 && (
                            <div className={filterRowClass}>
                                <span className={rowLabelClass}>Solution</span>
                                <div className={rowChipsClass}>
                                    <Link href={picksHref({ breed, solution: null, q, sort })} className={chipClass(!solution, NEED_ACTIVE)} {...(!solution ? { 'aria-current': 'true' } : {})}>All solutions</Link>
                                    {solutions.map((slug) => (
                                        <Link
                                            key={slug}
                                            href={picksHref({ breed, solution: slug, q, sort })}
                                            className={chipClass(slug === solution, NEED_ACTIVE)}
                                            {...(slug === solution ? { 'aria-current': 'true' } : {})}
                                        >
                                            {humanizeSlug(slug)}
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        )}
                        </div>
                        <PicksSearch breed={breed} solution={solution} q={q} sort={sort} />
                      </div>
                    </section>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <p role="status" className="text-[13.5px] text-[#6b7680]">
                            Showing{' '}
                            <b className="font-semibold text-[#2c3840]">
                                {paged.pages > 1 ? `${paged.from}–${paged.to} of ${picks.length}` : `${picks.length} of ${allPicks.length}`}
                            </b>{' '}
                            picks
                        </p>
                        <PicksSort breed={breed} solution={solution} q={q} sort={activeSort} sorts={sorts} />
                    </div>
                    </>
                )}

                {picks.length > 0 ? (
                    <>
                        {/* The card titles are h3, so the list needs an h2 above them for the headings to go h1, h2, h3. */}
                        <h2 className="sr-only">{breedName || solutionName ? 'Matching Picks' : 'All Picks'}</h2>
                        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                            {paged.items.map((product) => (
                                <PickListCard key={product.slug} product={product} allBreedsCount={breeds.length} />
                            ))}
                        </div>
                        {paged.pages > 1 && <PicksPagination breed={breed} solution={solution} q={q} sort={sort} page={paged.page} pages={paged.pages} />}
                    </>
                ) : q ? (
                    <div className="mt-6 rounded-2xl border-[1.5px] border-dashed border-[#e2e5e8] px-5 py-10 text-center text-[15px] text-[#4b5563]">
                        <p className="font-semibold text-[#2c3840]">No picks found</p>
                        <p className="mt-1">
                            Nothing matches “{q}”{breedName || solutionName ? ' with the filters chosen' : ''}.{' '}
                            <Link href="/picks" className="font-semibold underline">Clear search</Link>
                        </p>
                    </div>
                ) : breedName && solutionName ? (
                    <p className="mt-6 rounded-2xl border-[1.5px] border-dashed border-[#e2e5e8] px-5 py-10 text-center text-[15px] text-[#4b5563]">
                        No Picks match that combination yet. We only list Picks we have actually looked at for that breed and solution.{' '}
                        <Link href="/picks" className="font-semibold underline">Clear filters</Link>
                    </p>
                ) : breedName || solutionName ? (
                    <p className="mt-6 rounded-2xl border-[1.5px] border-dashed border-[#e2e5e8] px-5 py-10 text-center text-[15px] text-[#4b5563]">
                        No Picks for {breedName ?? solutionName} yet. <Link href="/picks" className="font-semibold underline">See all Picks</Link>
                    </p>
                ) : (
                    <p className="mt-6 text-[15px] text-[#56616a]">
                        No Picks are published right now. Our guides by <Link href="/dogs" className="font-semibold underline">breed</Link> and{' '}
                        <Link href="/solutions" className="font-semibold underline">problem</Link> are open meanwhile.
                    </p>
                )}
            </div>

            {allPicks.length > 0 && (
                <section className="bg-[#f4f5f6] py-[46px]">
                    <div className="mx-auto max-w-[1180px] px-4">
                        <div className="mx-auto mb-8 max-w-[700px] text-center">
                            <span className="inline-block rounded-[3px] bg-white px-[11px] py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#8f4a1f] shadow-[0_2px_8px_rgba(44,56,64,0.08)]">
                                How We Choose
                            </span>
                            <h2 className="mt-3.5 text-[clamp(25px,3.4vw,35px)] font-bold tracking-[-0.01em] text-[#2c3840]">
                                Every pick has to earn its place.
                            </h2>
                            <div className="mx-auto mt-3.5 h-[3px] w-11 rounded-sm bg-[#df8448]" aria-hidden="true" />
                        </div>
                        <div className="grid gap-[18px] md:grid-cols-3">
                            {howWeChoose(anyPriced).map(({ icon: Icon, title, text }) => (
                                <div key={title} className="rounded-[14px] bg-white p-[22px] shadow-[0_4px_18px_rgba(44,56,64,0.06)]">
                                    <span className="mb-3 grid h-[42px] w-[42px] place-items-center rounded-full bg-[#fdf2ea]">
                                        <Icon size={20} strokeWidth={2} className="text-[#c9713a]" aria-hidden="true" />
                                    </span>
                                    <h3 className="mb-1.5 text-[16.5px] font-semibold text-[#2c3840]">{title}</h3>
                                    <p className="text-[14.5px] leading-6 text-[#4b5563]">{text}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </>
    );
}

// Previous, the page numbers and next, as plain links that keep the breed and solution chosen. Page 1 has no
// `page` parameter, so there is one address for it.
function PicksPagination({ breed, solution, q, sort, page, pages }: { breed: string | null; solution: string | null; q: string | null; sort: PickSort; page: number; pages: number }) {
    const href = (target: number) => picksHref({ breed, solution, q, sort, page: target });

    return (
        <nav aria-label="Pagination" className="mt-10 flex flex-wrap items-center justify-center gap-2">
            {page > 1 && (
                <Link href={href(page - 1)} rel="prev" className={chipClass(false)}>
                    ← Previous
                </Link>
            )}
            {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
                <Link
                    key={number}
                    href={href(number)}
                    className={`${chipClass(number === page)} min-w-[40px] justify-center`}
                    aria-label={`Page ${number}`}
                    {...(number === page ? { 'aria-current': 'page' as const } : {})}
                >
                    {number}
                </Link>
            ))}
            {page < pages && (
                <Link href={href(page + 1)} rel="next" className={chipClass(false)}>
                    Next →
                </Link>
            )}
        </nav>
    );
}
