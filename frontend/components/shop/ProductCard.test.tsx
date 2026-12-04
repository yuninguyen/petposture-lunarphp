import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ProductCard } from './ProductCard';
import type { Product } from '@/types/shop';

vi.mock('@/context/CartContext', () => ({ useCart: () => ({ addItem: vi.fn() }) }));
vi.mock('@/context/WishlistContext', () => ({ useWishlist: () => ({ isWishlisted: () => false, toggle: vi.fn() }) }));
vi.mock('next/image', () => ({ default: () => null }));

const base = { id: 1, productId: 1, variantId: 10, slug: 'x', name: 'X', category: 'Bowls', categorySlug: 'bowls', rating: 0, reviews: 0, image: '/x.png' };

describe('ProductCard', () => {
    it('offers no Add to Cart and no price for a Pick, which the retailer sells', () => {
        const html = renderToStaticMarkup(<ProductCard product={{ ...base, price: null as unknown as number, pick: { url: 'https://www.chewy.com/a' } as Product['pick'] }} />);

        expect(html).not.toContain('Add to Cart');
        expect(html).not.toContain('$');
    });

    it('keeps the price and Add to Cart of a shop product', () => {
        const html = renderToStaticMarkup(<ProductCard product={{ ...base, price: 55.5, pick: null }} />);

        expect(html).toContain('Add to Cart');
        expect(html).toContain('$55.50');
    });
});
