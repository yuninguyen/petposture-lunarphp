import Image from 'next/image';
import Link from 'next/link';
import { formatPickDate, humanizeSlug, pickCardPrice, pickProducts, pickRetailerName } from '@/lib/pick';
import type { Product } from '@/types/shop';

// "Products mentioned in this guide": the Picks an article links, at the end of the article above the comments. A compact
// version of the /picks card (photo, solution tag, brand, name, the retailer price with the date it was checked) that
// opens the Pick's own page. Left out entirely when the article links no Pick.
export function MentionedPicks({ picks, postTitle }: { picks: Product[]; postTitle: string }) {
    const items = pickProducts(picks);
    if (items.length === 0) return null;

    // The copy names the prices only when one is shown: "we don't list them" is false once any price is on the page.
    const anyPriced = items.some((product) => pickCardPrice(product.pick) !== null);

    return (
        <section aria-labelledby="mentioned-picks-title" className="mt-16">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3e4c57]">{postTitle}</p>
            <h2 id="mentioned-picks-title" className="mt-1 text-[22px] font-extrabold text-[#2c3840]">
                Products mentioned in this guide
            </h2>
            <p className="mt-1 text-[14px] leading-6 text-[#4b5563]">
                {anyPriced
                    ? 'Where we show a price, it is the retailer’s price we checked, with the date next to it. Prices change, so check the store before you order.'
                    : 'Prices change often, so we don’t list them. See the retailer for the current price.'}
            </p>

            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {items.map((product) => {
                    const price = pickCardPrice(product.pick);
                    const retailer = pickRetailerName(product.pick);
                    const solution = product.solutionTags?.[0] ? humanizeSlug(product.solutionTags[0]) : null;

                    return (
                        <li
                            key={product.slug}
                            className="group flex flex-col rounded-xl border border-[#e4e4e7] bg-white transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_36px_rgba(34,33,33,0.08)]"
                        >
                            <Link
                                href={`/picks/${product.slug}`}
                                className="flex flex-1 flex-col rounded-xl p-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9713a]"
                            >
                                {product.image && (
                                    <div className="relative mb-2.5 aspect-[4/3] overflow-hidden rounded-lg bg-[#fdf2ea]">
                                        <Image
                                            src={product.image}
                                            alt={product.name}
                                            fill
                                            sizes="(max-width: 640px) 100vw, 400px"
                                            className="object-contain p-2 mix-blend-multiply transition duration-500 group-hover:scale-[1.03]"
                                        />
                                    </div>
                                )}
                                {solution && <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#c9713a]">{solution}</span>}
                                {product.brand && <p className="mt-[5px] text-[14px] font-bold text-[#2c3840]">{product.brand}</p>}
                                <h3 className="mt-0.5 text-[13px] font-normal leading-[1.45] text-[#4b5563]">{product.name}</h3>
                                {price && (
                                    <p className="mt-[9px] text-[14px] font-extrabold text-[#2c3840]">
                                        {price.amount}{' '}
                                        <span className="text-xs font-normal text-[#71717a]">
                                            {retailer ? `at ${retailer} · ` : ''}Checked {formatPickDate(product.pick.priceCheckedDate as string)}
                                        </span>
                                    </p>
                                )}
                                <span className="mt-2.5 inline-block text-[13px] font-bold text-[#c9713a] group-hover:underline">View pick →</span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
