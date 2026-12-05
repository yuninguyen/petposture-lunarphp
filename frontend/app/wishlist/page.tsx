import type { Metadata } from 'next';
import WishlistPage from '@/components/WishlistPage';

export const metadata: Metadata = {
    title: 'Wishlist',
    description: 'Products you\'ve saved for later.',
    // SHOP-HIDDEN: the shop is hidden, so keep these out of the index until it opens; remove this robots line then.
    robots: { index: false, follow: true },
};

export default function Page() {
    return <WishlistPage />;
}
