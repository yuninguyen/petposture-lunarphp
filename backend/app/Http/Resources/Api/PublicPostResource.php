<?php

namespace App\Http\Resources\Api;

use App\Models\AffiliateNetwork;
use App\Models\Post;
use App\Support\AffiliatePriceVisibility;
use App\Support\AmazonAssociates;
use App\Support\PublicHtmlLinks;
use Illuminate\Http\Request;

/**
 * A post as a reader sees it on the storefront. The buy links are the retailers' own (with the Associate tag where it
 * applies), and the links of a link that is not a public web address are left out. A price, rating or check date typed
 * in by hand is sent only where AffiliatePriceVisibility allows it. The admin keeps the stored values: see PostResource.
 *
 * @mixin Post
 */
class PublicPostResource extends PostResource
{
    public function toArray(Request $request): array
    {
        $data = parent::toArray($request);
        $data['content'] = PublicHtmlLinks::rewrite($data['content']);

        return $data;
    }

    protected function resolveComparison(): array
    {
        $meta = $this->getAllMeta();
        $rawItems = collect($meta->get('comparison_items', []));

        $networks = AffiliateNetwork::whereIn('slug', $rawItems->pluck('retailer')->filter()->unique())
            ->get()
            ->keyBy('slug');

        $items = $rawItems
            ->values()
            ->map(function (array $item) use ($networks) {
                $network = $networks->get($item['retailer'] ?? null);
                // The buy link is the retailer's own, with the Associate tag when it is an amazon.com link. A link that
                // is not a public web address is left out, so the card has no button.
                $link = AmazonAssociates::forVisitors($item['affiliate_url'] ?? null);
                $figuresShown = AffiliatePriceVisibility::shownToVisitors($item['retailer'] ?? null, $link);

                $visible = [
                    ...$item,
                    'affiliate_url' => $link,
                    'image_url' => $this->resolveAssetUrl($item['image_url'] ?? null),
                    'retailer_label' => $network?->name ?? $item['retailer'] ?? null,
                    'retailer_logo' => $network ? $this->resolveAssetUrl($network->logo) : null,
                    // Older items were seeded with string numerics in metadata JSON;
                    // the frontend does a strict `typeof === 'number'` check on rating.
                    'rating' => isset($item['rating']) && $item['rating'] !== '' ? (float) $item['rating'] : null,
                    'price_cents' => isset($item['price_cents']) ? (int) $item['price_cents'] : null,
                ];
                // An old /go link saved with an item by hand is never sent on.
                unset($visible['redirect_url']);

                // A price, a rating and the date they were checked (and the page they came from) are typed in by hand:
                // none of them is sent unless AffiliatePriceVisibility allows it for this retailer.
                if (! $figuresShown) {
                    $visible['price_display'] = null;
                    $visible['price_cents'] = null;
                    $visible['rating'] = null;
                    unset($visible['metadata']);
                }

                return $visible;
            })
            ->values()
            ->all();

        return [
            'post_id' => (string) $this->id,
            'intro' => $meta->get('comparison_intro'),
            'disclosure_shown' => (bool) $meta->get('disclosure_shown', true)
                || $rawItems->contains(fn (array $item): bool => filled($item['affiliate_url'] ?? null)),
            'items' => $items,
        ];
    }
}
