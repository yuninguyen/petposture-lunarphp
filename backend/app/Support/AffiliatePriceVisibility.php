<?php

namespace App\Support;

/**
 * The one place that decides whether a price, compare price, reference price, the date one was checked, or a retailer's
 * star rating of an affiliate item reaches a visitor. An affiliate item is a comparison item of a post, or a Pick (its
 * first store, its other stores and its variants), whatever the retailer.
 *
 * Those figures are typed in by hand, so none of them is shown: the answer is no for every retailer. When an API source
 * supplies them, that decision is made here, per retailer if it has to be; nothing else in the code asks.
 * PetPosture's own shop prices and its own review average are not affiliate data, and are not decided here.
 */
final class AffiliatePriceVisibility
{
    /**
     * Whether the figures of one affiliate item (for its retailer and its link) may be sent to a visitor.
     */
    public static function shownToVisitors(?string $retailerSlug = null, ?string $url = null): bool
    {
        return false;
    }
}
