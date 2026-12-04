'use client';

import type { ReactNode } from 'react';
import { reportAffiliateClick } from '@/lib/affiliate-click';

/**
 * A buy button: a plain link straight to the retailer, opened in a new tab. The click is reported when it is made with
 * the left or the middle button, so the count never depends on the link taking the reader somewhere.
 */
export default function AffiliateBuyLink({
    href,
    track,
    className,
    ariaLabel,
    children,
}: {
    href: string;
    /** What the API needs to find the link again: { kind, post, item } or { kind, slug, merchant | variant }. */
    track: Record<string, string>;
    className?: string;
    ariaLabel?: string;
    children: ReactNode;
}) {
    return (
        <a
            href={href}
            target="_blank"
            rel="sponsored nofollow noopener"
            className={className}
            aria-label={ariaLabel}
            onClick={() => reportAffiliateClick(track)}
            onAuxClick={(event) => {
                if (event.button === 1) reportAffiliateClick(track);
            }}
        >
            {children}
        </a>
    );
}
