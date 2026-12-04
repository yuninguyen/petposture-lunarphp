"use client";

import React, { useState } from 'react';
import { Star, Heart } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import type { Product } from '@/types/shop';
import { VariantPickerModal } from './VariantPickerModal';

export function ProductCard({
    product,
    sizes = "(max-width: 768px) 100vw, 33vw",
    presentation = 'default',
}: {
    product: Product;
    sizes?: string;
    presentation?: 'default' | 'homepage';
}) {
    const isHomepage = presentation === 'homepage';
    const { addItem } = useCart();
    const { isWishlisted, toggle } = useWishlist();
    const wishlisted = isWishlisted(product.id);
    const [pickerOpen, setPickerOpen] = useState(false);
    const hasChoices = (product.variants?.length ?? 0) > 1 && (product.options?.length ?? 0) > 0;

    return (
        <article className={`group overflow-hidden border transition duration-300 hover:-translate-y-1 ${isHomepage ? 'rounded-[15px] border-[#e8e1d8] bg-white shadow-[0_8px_24px_rgba(34,33,33,0.035)] hover:shadow-[0_18px_36px_rgba(34,33,33,0.08)]' : 'rounded-[20px] border-[#eee3d7] bg-[#fcfbf8] shadow-[0_12px_28px_rgba(34,33,33,0.04)] hover:shadow-[0_18px_36px_rgba(34,33,33,0.08)]'}`}>
            <Link href={`/shop/${product.categorySlug}/${product.slug}`} className="block">
                <div className={`relative aspect-square overflow-hidden border-b ${isHomepage ? 'border-[#eee8e0] bg-[#f8f6f2]' : 'border-[#efe5dc] bg-white'}`}>
                    <Image
                        src={product.image}
                        alt={product.name}
                        fill
                        sizes={sizes}
                        className={`object-contain transition duration-500 group-hover:scale-[1.03] ${isHomepage ? 'p-6 mix-blend-multiply' : 'p-8'}`}
                    />

                    <div className="absolute left-2 top-2 max-w-[45%] sm:left-3 sm:top-3">
                        <span className="block truncate rounded-full bg-white/92 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-[#56616a] shadow-sm sm:px-2.5 sm:text-[10px] sm:tracking-[0.16em]">
                            {product.category}
                        </span>
                    </div>

                    <Button
                        type="button"
                        variant="quiet"
                        size="icon"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggle(product);
                        }}
                        aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                        aria-pressed={wishlisted}
                        className={`absolute z-10 h-11 w-11 rounded-full bg-white/92 text-[#56616a] shadow-sm hover:text-rust ${isHomepage ? 'right-3 top-3' : 'right-3 bottom-3'}`}
                    >
                        <Heart size={16} className={wishlisted ? 'fill-secondary text-rust' : ''} />
                    </Button>

                    <div className="absolute right-2 top-2 flex max-w-[52%] flex-col items-end gap-1.5 sm:right-3 sm:top-3 sm:gap-2">
                        {product.badge && (
                            <span className="truncate rounded-full bg-secondary px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-ink shadow-lg shadow-orange-500/20 sm:px-2.5 sm:text-[10px] sm:tracking-[0.16em]">
                                {product.badge}
                            </span>
                        )}
                        {product.isNew && (
                            <span className="truncate rounded-full bg-primary px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-zinc-500/20 sm:px-2.5 sm:text-[10px] sm:tracking-[0.16em]">
                                New
                            </span>
                        )}
                        {product.lowStockWarning && !product.backorder && (
                            <span className="truncate rounded-full bg-danger px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-danger/20 sm:px-2.5 sm:text-[10px] sm:tracking-[0.16em]">
                                Low Stock
                            </span>
                        )}
                        {product.backorder && (
                            <span className="truncate rounded-full bg-gray-600 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-white shadow-lg shadow-zinc-500/20 sm:px-2.5 sm:text-[10px] sm:tracking-[0.16em]">
                                Backorder
                            </span>
                        )}
                    </div>
                </div>
            </Link>

            <div className={isHomepage ? 'p-[18px]' : 'p-4'}>
                <div className="mb-2 flex items-center gap-1">
                    {[...Array(5)].map((_, i) => (
                        <Star
                            key={i}
                            size={11}
                            className={product.reviews > 0 && i < product.rating ? "fill-secondary text-rust" : "text-zinc-200"}
                        />
                    ))}
                    <span className="ml-1 text-xs font-medium text-[#1a2128b8]">
                        {product.reviews > 0 ? `${product.reviews} reviews` : 'No reviews yet'}
                    </span>
                </div>

                <Link href={`/shop/${product.categorySlug}/${product.slug}`} className="block">
                    <h3 className={`line-clamp-2 font-semibold leading-6 text-[#2d3a43] transition-colors group-hover:text-[#2c3840] ${isHomepage ? 'min-h-[46px] text-[15px]' : 'min-h-[48px] text-[16px]'}`}>
                        {product.name}
                    </h3>
                </Link>

                <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="flex items-baseline gap-2">
                        {product.price != null && <span className="text-[22px] font-bold text-primary">${product.price.toFixed(2)}</span>}
                        {(product.comparePrice ?? product.oldPrice) != null && (
                            <span className="text-xs font-medium text-zinc-300 line-through">${(product.comparePrice ?? product.oldPrice)!.toFixed(2)}</span>
                        )}
                    </div>

                    {!isHomepage && (
                        <Link
                            href={`/shop/${product.categorySlug}/${product.slug}`}
                            className="inline-flex items-center gap-1 text-xs normal-case tracking-normal text-[#1a2128b8] hover:text-[#2c3840]"
                        >
                            View <span aria-hidden="true">↗</span>
                        </Link>
                    )}
                </div>

                {/* A Pick is sold by the retailer, so it never goes into our cart (the card's links open it). */}
                {!product.pick && (
                    <Button
                        type="button"
                        variant="primary"
                        // A product with several variants (size, color…) needs a choice first, not the default one.
                        onClick={() => (hasChoices ? setPickerOpen(true) : addItem(product))}
                        className="mt-4 w-full"
                    >
                        Add to Cart
                    </Button>
                )}
            </div>

            {hasChoices && !product.pick && (
                <VariantPickerModal
                    product={product}
                    open={pickerOpen}
                    onClose={() => setPickerOpen(false)}
                    onAdd={(item) => {
                        addItem(item);
                        setPickerOpen(false);
                    }}
                />
            )}
        </article>
    );
}
