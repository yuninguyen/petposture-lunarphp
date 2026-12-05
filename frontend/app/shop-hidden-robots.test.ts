import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/WishlistPage', () => ({ default: () => null }));
vi.mock('@/components/RequestReturnPage', () => ({ default: () => null }));
vi.mock('@/components/LegalPageLayout', () => ({ default: () => null }));
vi.mock('@/lib/pages', () => ({ fetchCmsPage: vi.fn(async () => null), formatPageUpdatedAt: vi.fn() }));

import { metadata as wishlistMetadata } from './wishlist/page';
import { metadata as returnsMetadata } from './returns/page';
import { generateMetadata as returnRefundMetadata } from './return-refund-policy/page';
import { generateMetadata as shippingMetadata } from './shipping-policy/page';

const HIDDEN = { index: false, follow: true };

describe('shop-hidden pages are noindex, follow', () => {
    it('wishlist', () => {
        expect(wishlistMetadata.robots).toEqual(HIDDEN);
    });

    it('returns', () => {
        expect(returnsMetadata.robots).toEqual(HIDDEN);
    });

    it('return-refund-policy', async () => {
        expect((await returnRefundMetadata()).robots).toEqual(HIDDEN);
    });

    it('shipping-policy', async () => {
        expect((await shippingMetadata()).robots).toEqual(HIDDEN);
    });
});
