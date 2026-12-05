import { Metadata } from 'next';
import { notFound } from 'next/navigation';

import LegalPageLayout from '@/components/LegalPageLayout';
import { fetchCmsPage, formatPageUpdatedAt } from '@/lib/pages';

export const dynamic = 'force-dynamic';

const SLUG = 'return-refund-policy';

export async function generateMetadata(): Promise<Metadata> {
    const page = await fetchCmsPage(SLUG);

    return {
        title: page?.meta_title || page?.title || 'Return & Refund Policy',
        description: page?.meta_description || "Learn about PetPosture's 30-day return policy and 25% restocking fee for carefully selected pet products.",
        alternates: { canonical: `/${SLUG}` },
        // SHOP-HIDDEN: the shop is hidden, so keep these out of the index until it opens; remove this robots line then.
        robots: { index: false, follow: true },
    };
}

export default async function Page() {
    const page = await fetchCmsPage(SLUG);

    if (!page) {
        notFound();
    }

    return (
        <LegalPageLayout
            page={{
                title: page.title,
                content: page.content,
                updatedAt: page.updated_at ? formatPageUpdatedAt(page.updated_at) : null,
            }}
        />
    );
}
