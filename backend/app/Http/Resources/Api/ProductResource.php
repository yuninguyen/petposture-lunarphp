<?php

namespace App\Http\Resources\Api;

use App\Models\AffiliateNetwork;
use App\Models\PickMerchant;
use App\Services\InventoryService;
use App\Services\ProductRouteService;
use App\Services\ProductSyncService;
use App\Support\AffiliatePriceVisibility;
use App\Support\AmazonAssociates;
use App\Support\PickKind;
use App\Support\PickMerchants;
use App\Support\PublicHtmlLinks;
use App\Support\RetailerUrl;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $variants = $this->variants;
        $defaultVariant = $variants->first();
        $price = $defaultVariant?->prices->sortBy('min_quantity')->first();
        $productId = (int) $this->id;

        $routeService = app(ProductRouteService::class);
        $productSlug = $routeService->slug($this->resource);

        $firstCollection = $this->collections->first();

        $defaultInventory = app(InventoryService::class)->stockSnapshot($defaultVariant);

        return [
            'id' => $productId,
            'updated_at' => optional($this->updated_at)?->toISOString(),
            'seoMeta' => [
                'title' => $this->seo_meta_title,
                'description' => $this->seo_meta_description,
                'og_title' => $this->seo_meta_og_title,
                'og_description' => $this->seo_meta_og_description,
                'og_image' => $this->resolveSeoImageUrl($this->seo_meta_og_image),
                'is_indexable' => $this->seoFlag($this->seo_meta_is_indexable),
                'is_followable' => $this->seoFlag($this->seo_meta_is_followable),
            ],
            'variantId' => (int) ($defaultVariant?->id ?? $productId),
            'slug' => $productSlug,
            'name' => $this->translateAttribute('name'),
            'description' => PublicHtmlLinks::rewrite($this->translateAttribute('description')),
            'badge' => $this->translateAttribute('badge'),
            'isNew' => $this->translateAttribute('is_new') === '1',

            // Brand
            'brand' => $this->brand?->name,

            // Pricing. A Pick's price is only sent inside `pick`, with the date it was checked: these fields have no date.
            'price' => $this->shopAmount($this->minorToDecimal($price?->getRawOriginal('price'))),
            'comparePrice' => $this->shopAmount($this->minorToDecimal($price?->getRawOriginal('compare_price'))),

            // Category
            'category' => $firstCollection?->translateAttribute('name') ?? 'Shop',
            'categorySlug' => $routeService->categorySlug($this->resource),

            // Breed-type tags (e.g. "flat-faced", "long-backed") — comma-separated attribute
            'breedTags' => $this->resolveBreedTags(),

            // Solution tags (e.g. "eating-digestion", "mobility-support") — comma-separated attribute
            'solutionTags' => $this->resolveTagList('solution_tags'),

            // Reviews are calculated from approved Review records by the controller.
            // `reviews` is kept alongside `reviewCount` for existing storefront clients.
            'rating' => round((float) ($this->approved_reviews_avg_rating ?? 0), 2),
            'reviews' => (int) ($this->approved_reviews_count ?? 0),
            'reviewCount' => (int) ($this->approved_reviews_count ?? 0),

            // Images — primary image kept as `image` for backwards compat,
            // full gallery added as `images[]`
            'image' => $this->resolvePrimaryImageUrl(),
            'images' => $this->resolveImageGallery(),

            // Inventory (default variant)
            'available' => $defaultInventory['available'],
            'lowStockWarning' => $defaultInventory['lowStockWarning'],
            'backorder' => $defaultInventory['backorder'],
            'stockStatus' => $defaultInventory['stockStatus'],

            // Technical specs — e.g. [{"label":"Material","value":"..."}]
            'specs' => $this->resolveSpecs(),

            // Affiliate "Pick" details; null for an ordinary product
            'pick' => $this->resolvePick($variants),

            // Options — e.g. [{"name":"Size","values":["S","M","L"]}]
            'options' => $this->resolveOptions(),

            // Variants with their selected option values
            'variants' => $variants->map(fn ($v) => $this->formatVariant($v))->values()->all(),

            // Schema.org JSON-LD for SEO (included only on single-product responses)
            'seo' => $this->buildJsonLd($productSlug, $price),
        ];
    }

    // ─── Private helpers ──────────────────────────────────────────────────────

    /**
     * Prefer the WebP conversion when it's been generated (new uploads,
     * or media re-processed via `media-library:regenerate`); fall back to
     * the original file for media uploaded before this conversion existed.
     */
    private function mediaUrl($media): string
    {
        return $media->hasGeneratedConversion('webp')
            ? $media->getUrl('webp')
            : $media->getUrl();
    }

    private function seoFlag(mixed $value): bool
    {
        if ($value === null) {
            return true;
        }

        return $value === 1 || $value === '1';
    }

    private function resolveSeoImageUrl(?string $path): ?string
    {
        if (! $path) {
            return null;
        }

        if (filter_var($path, FILTER_VALIDATE_URL)) {
            return $path;
        }

        return asset('storage/'.ltrim($path, '/'));
    }

    private function resolvePrimaryImageUrl(): ?string
    {
        // 1. Lunar media collection (uploaded via admin)
        $thumbnail = $this->thumbnail;
        if ($thumbnail) {
            return $this->mediaUrl($thumbnail);
        }

        // 2. Legacy synced image URL stored as attribute
        $legacyUrl = $this->translateAttribute('image_url');
        if ($legacyUrl) {
            return ProductSyncService::normalizePublicImageUrl($legacyUrl);
        }

        return null;
    }

    private function resolveImageGallery(): array
    {
        $images = [];

        // Lunar media images (product gallery)
        if ($this->relationLoaded('images') && $this->images->isNotEmpty()) {
            foreach ($this->images as $media) {
                $images[] = [
                    'id' => $media->id,
                    'src' => $this->mediaUrl($media),
                    // The admin's "Alt text" box is stored as a custom property; media->name is only the file name.
                    'alt' => filled($media->getCustomProperty('alt')) ? $media->getCustomProperty('alt') : $this->translateAttribute('name'),
                ];
            }

            return $images;
        }

        // Fallback: wrap the primary image as a single-item gallery
        $primary = $this->resolvePrimaryImageUrl();
        if ($primary) {
            $images[] = [
                'id' => null,
                'src' => $primary,
                'alt' => $this->translateAttribute('name'),
            ];
        }

        return $images;
    }

    private function resolveBreedTags(): array
    {
        return $this->resolveTagList('breed_tags');
    }

    private function resolveTagList(string $attributeHandle): array
    {
        $raw = $this->translateAttribute($attributeHandle);

        if (! $raw) {
            return [];
        }

        return collect(explode(',', $raw))
            ->map(fn ($tag) => Str::slug(trim($tag)))
            ->filter()
            ->values()
            ->all();
    }

    /** The retailer link typed in the admin, or null when it is missing or not a public web link. */
    private function pickUrl(): ?string
    {
        return RetailerUrl::web($this->translateAttribute('external_url'));
    }

    /** The link a visitor gets: the retailer's own, with the Associate tag on an amazon.com link. */
    private function visitorUrl(?string $url): ?string
    {
        return $url === null ? null : AmazonAssociates::tagged($url, AmazonAssociates::configuredTag());
    }

    private function firstRetailerSlug(): string
    {
        return trim((string) $this->translateAttribute('affiliate_network_slug'));
    }

    private function isPick(): bool
    {
        return PickKind::of($this->resource) === PickKind::PICK;
    }

    /**
     * A price typed in by hand for this product (its price, or a Pick's reference price), as a visitor may see it. A shop
     * product's price is always sent. A Pick's is sent only where AffiliatePriceVisibility allows it for the store it
     * belongs to and the date it was checked.
     */
    private function visitorAmount(?float $amount, ?string $retailerSlug, ?string $url, ?string $checkedDate): ?float
    {
        if (! $this->isPick()) {
            return $amount;
        }

        return AffiliatePriceVisibility::shownToVisitors($retailerSlug, $url, $checkedDate) ? $amount : null;
    }

    /** A price or compare price of a shop product. Null for a Pick (see `pick` for the price a visitor may see). */
    private function shopAmount(?float $amount): ?float
    {
        return $this->isPick() ? null : $amount;
    }

    /**
     * [retailer slug, link] that a variant's price is judged by: its own link when it has one (then by that link alone),
     * otherwise the Pick's retailer and link.
     *
     * @return array{0: ?string, 1: ?string}
     */
    private function variantDestination(mixed $variant): array
    {
        $ownUrl = RetailerUrl::web($variant->translateAttribute('external_url'));

        return $ownUrl === null ? [$this->firstRetailerSlug(), $this->pickUrl()] : [null, $ownUrl];
    }

    /**
     * A Pick sends readers straight to a retailer. The link is returned as `url` (with the Associate tag where it applies),
     * so the button is a plain link. The reference price is the retailer's, so it is only returned together with a valid
     * checked date, and only where AffiliatePriceVisibility allows it.
     */
    private function resolvePick(Collection $variants): ?array
    {
        $url = $this->pickUrl();

        if ($url === null) {
            return null;
        }

        $retailer = $this->firstRetailerSlug();
        $network = $retailer !== '' ? AffiliateNetwork::where('slug', $retailer)->first() : null;
        $checkedDate = $this->resolveCheckedDate();
        // An out-of-stock store has no price on the page, and its price is not used anywhere else either.
        $outOfStock = AffiliatePriceVisibility::outOfStockShown($this->resolveCheckedDate('out_of_stock_date'));
        $price = $outOfStock ? null : $this->resolveReferencePrice($checkedDate);
        $pickVariants = $this->resolvePickVariants($checkedDate, $variants, $outOfStock);
        $anyPrice = $price !== null || collect($pickVariants)->contains(fn (array $variant): bool => $variant['referencePrice'] !== null);

        return [
            'retailer' => $retailer !== '' ? $retailer : null,
            'retailerName' => $network?->name,
            'retailerLogo' => $this->networkLogo($network),
            'url' => $this->visitorUrl($url),
            'merchants' => $this->resolveMerchants(),
            'referencePrice' => $price,
            'outOfStock' => $outOfStock,
            'variants' => $pickVariants,
            'priceCheckedDate' => $anyPrice ? $checkedDate : null,
            'bestForBreeds' => $this->resolveTagList('best_for_breeds'),
            'bestForNotes' => $this->resolveLines('best_for_note'),
            'ourTake' => $this->resolveText('our_take'),
            'problem' => $this->resolveText('problem'),
            'approach' => $this->resolveText('approach'),
            'quickSpecs' => $this->resolveLabelledLines('quick_specs'),
            'pros' => $this->resolveLines('pros'),
            'cons' => $this->resolveLines('cons'),
        ];
    }

    /**
     * The buttons for the stores after the first one (for example PetSmart, Amazon), in the order the admin put them.
     * Each has its link as `url`, so every store has its button whatever its price. A price is only returned together with
     * a valid checked date, and only where AffiliatePriceVisibility allows it.
     */
    private function resolveMerchants(): array
    {
        return PickMerchants::of($this->resource)->map(function (PickMerchant $merchant): array {
            $url = RetailerUrl::web($merchant->url);
            $outOfStock = AffiliatePriceVisibility::outOfStockShown($merchant->out_of_stock_date?->format('Y-m-d'));
            $entered = $merchant->price_checked_date !== null && $merchant->price !== null
                ? round((float) $merchant->price, 2)
                : null;
            $price = $outOfStock ? null : $this->visitorAmount($entered, $merchant->network->slug, $url, $merchant->price_checked_date?->format('Y-m-d'));

            return [
                'id' => $merchant->id,
                'retailer' => $merchant->network->slug,
                'retailerName' => $merchant->network->name,
                'retailerLogo' => $this->networkLogo($merchant->network),
                'url' => $this->visitorUrl($url),
                'price' => $price,
                'priceCheckedDate' => $price === null ? null : $merchant->price_checked_date->format('Y-m-d'),
                'outOfStock' => $outOfStock,
            ];
        })->all();
    }

    /** The logo chosen for a store in the admin, or null so the page falls back to its own artwork or the store's name. */
    private function networkLogo(?AffiliateNetwork $network): ?string
    {
        $logo = trim((string) $network?->logo);

        return $logo === '' ? null : $logo;
    }

    /** A trimmed text attribute, or null when it is empty so the page can leave the block out. */
    private function resolveText(string $attributeHandle): ?string
    {
        $text = trim((string) $this->translateAttribute($attributeHandle));

        return $text === '' ? null : $text;
    }

    /**
     * "label: value" lines as [{label, value}]. A line with no colon, no label or no value is dropped;
     * only the first colon splits, so a value such as "6 in: wide" keeps its own.
     */
    private function resolveLabelledLines(string $attributeHandle): array
    {
        return collect($this->resolveLines($attributeHandle))
            ->map(function (string $line): ?array {
                [$label, $value] = array_pad(explode(':', $line, 2), 2, '');

                return trim($label) !== '' && trim($value) !== ''
                    ? ['label' => trim($label), 'value' => trim($value)]
                    : null;
            })
            ->filter()
            ->values()
            ->all();
    }

    private function resolveCheckedDate(string $attributeHandle = 'price_checked_date'): ?string
    {
        $raw = trim((string) $this->translateAttribute($attributeHandle));
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $raw);

        // A rolled-over date such as 2026-13-45 formats differently, so it is rejected here.
        return $date && $date->format('Y-m-d') === $raw ? $raw : null;
    }

    private function resolveReferencePrice(?string $checkedDate): ?float
    {
        return $this->visitorAmount(
            $this->numericPrice($this->translateAttribute('reference_price')),
            $this->firstRetailerSlug(),
            $this->pickUrl(),
            $checkedDate,
        );
    }

    private function numericPrice(mixed $value): ?float
    {
        $raw = str_replace(['$', ','], '', trim((string) $value));

        return is_numeric($raw) && (float) $raw >= 0 ? round((float) $raw, 2) : null;
    }

    /**
     * The variants a reader can choose between on a Pick page, one per variant that has option values
     * (for example Colour: Camo). Empty unless there are at least two, so a single-variant Pick shows no
     * selector. A variant's own reference price wins; without one it uses the product's, and both only where
     * AffiliatePriceVisibility allows it. Each variant's button links to its own retailer page, or to the product's
     * when the variant has none. The first store's out-of-stock flag applies to the variants that have no link of their
     * own (they are that store), and then their price is not sent, nor is the product's price used for them.
     */
    private function resolvePickVariants(?string $checkedDate, Collection $allVariants, bool $mainOutOfStock): array
    {
        $variants = $allVariants
            ->filter(fn ($variant) => $variant->relationLoaded('values') && $variant->values->isNotEmpty())
            ->sortBy('id')
            ->values();

        if ($variants->count() < 2) {
            return [];
        }

        return $variants->map(function ($variant) use ($checkedDate, $mainOutOfStock): array {
            [$retailer, $destination] = $this->variantDestination($variant);
            $outOfStock = $mainOutOfStock && RetailerUrl::web($variant->translateAttribute('external_url')) === null;
            $productPrice = $mainOutOfStock ? null : $this->numericPrice($this->translateAttribute('reference_price'));

            $options = $variant->values->map(fn ($value): array => [
                'name' => $value->relationLoaded('option') ? $value->option->translate('name') : null,
                'value' => $value->translate('name'),
            ])->values()->all();

            return [
                'id' => (int) $variant->id,
                'label' => collect($options)->pluck('value')->implode(', '),
                'options' => $options,
                'referencePrice' => $checkedDate === null || $outOfStock
                    ? null
                    : $this->visitorAmount(
                        $this->numericPrice($variant->translateAttribute('reference_price')) ?? $productPrice,
                        $retailer,
                        $destination,
                        $checkedDate,
                    ),
                'outOfStock' => $outOfStock,
                'url' => $this->visitorUrl($destination),
            ];
        })->all();
    }

    /** One entry per non-empty line of a text attribute. */
    private function resolveLines(string $attributeHandle): array
    {
        return collect(preg_split('/\R/', (string) $this->translateAttribute($attributeHandle)))
            ->map(fn ($line) => trim((string) $line))
            ->filter()
            ->values()
            ->all();
    }

    private function resolveSpecs(): array
    {
        $specHandles = [
            'material' => 'Material',
            'weight' => 'Weight',
            'dimensions' => 'Dimensions',
            'care_instructions' => 'Care Instructions',
            'warranty' => 'Warranty',
        ];

        $specs = [];
        foreach ($specHandles as $handle => $label) {
            $value = $this->translateAttribute($handle);
            if ($value) {
                if (is_array($value) || is_object($value)) {
                    $value = json_encode($value);
                }
                $specs[] = ['label' => $label, 'value' => (string) $value];
            }
        }

        // Fallback to variant weight and dimensions if not set as attributes
        $defaultVariant = $this->variants->first();
        if ($defaultVariant) {
            $hasWeight = collect($specs)->contains('label', 'Weight');
            if (! $hasWeight && $defaultVariant->weight_value) {
                $specs[] = [
                    'label' => 'Weight',
                    'value' => $defaultVariant->weight_value.' '.($defaultVariant->weight_unit ?: 'kg'),
                ];
            }

            $hasDimensions = collect($specs)->contains('label', 'Dimensions');
            if (! $hasDimensions) {
                $dims = [];
                if ($defaultVariant->length_value) {
                    $dims[] = $defaultVariant->length_value;
                }
                if ($defaultVariant->width_value) {
                    $dims[] = $defaultVariant->width_value;
                }
                if ($defaultVariant->height_value) {
                    $dims[] = $defaultVariant->height_value;
                }
                if (count($dims) > 0) {
                    $specs[] = [
                        'label' => 'Dimensions',
                        'value' => implode(' x ', $dims).' '.($defaultVariant->length_unit ?: 'cm'),
                    ];
                }
            }
        }

        return $specs;
    }

    private function resolveOptions(): array
    {
        if (! $this->relationLoaded('productOptions')) {
            return [];
        }

        return $this->productOptions->map(fn ($option) => [
            'id' => $option->id,
            'name' => $option->translate('name'),
            'handle' => $option->handle ?? Str::slug($option->translate('name')),
            'values' => $option->values->map(fn ($v) => [
                'id' => $v->id,
                'name' => $v->translate('name'),
            ])->values()->all(),
        ])->values()->all();
    }

    private function formatVariant($v): array
    {
        $variantPrice = $v->prices->sortBy('min_quantity')->first();

        // Collect selected option values for this variant
        $selectedOptions = [];
        if ($v->relationLoaded('values')) {
            foreach ($v->values as $value) {
                $optionName = $value->relationLoaded('option')
                    ? $value->option->translate('name')
                    : null;

                $selectedOptions[] = [
                    'option' => $optionName,
                    'valueId' => $value->id,
                    'value' => $value->translate('name'),
                ];
            }
        }

        // Per-variant image (primary image from variant media)
        $variantImage = null;
        if ($v->relationLoaded('images') && $v->images->isNotEmpty()) {
            $primary = $v->images->first(fn ($m) => (bool) $m->pivot?->primary) ?? $v->images->first();
            $variantImage = $primary ? $this->mediaUrl($primary) : null;
        }

        $inventory = app(InventoryService::class)->stockSnapshot($v);

        $variantUrl = RetailerUrl::web($v->translateAttribute('external_url')) ?? $this->pickUrl();

        return [
            'id' => (int) $v->id,
            'sku' => $v->sku,
            'name' => $v->translateAttribute('name'),
            'price' => $this->shopAmount($this->minorToDecimal($variantPrice?->getRawOriginal('price'))),
            'comparePrice' => $this->shopAmount($this->minorToDecimal($variantPrice?->getRawOriginal('compare_price'))),
            'stock' => $inventory['stock'],
            'available' => $inventory['available'],
            'lowStockWarning' => $inventory['lowStockWarning'],
            'backorder' => $inventory['backorder'],
            'stockStatus' => $inventory['stockStatus'],
            'image' => $variantImage,
            'options' => $selectedOptions,
        ];
    }

    private function buildJsonLd(string $slug, mixed $price): array
    {
        $name = $this->translateAttribute('name') ?? '';
        $description = $this->translateAttribute('description') ?? '';
        $imageUrl = $this->resolvePrimaryImageUrl();
        $priceValue = $this->minorToDecimal($price?->getRawOriginal('price'));
        $sku = $this->variants->first()?->sku;
        $productUrl = url(app(ProductRouteService::class)->path($this->resource));

        $ld = [
            '@context' => 'https://schema.org',
            '@type' => 'Product',
            'name' => $name,
            'url' => $productUrl,
        ];

        if ($description) {
            $ld['description'] = $description;
        }

        if ($imageUrl) {
            $ld['image'] = $imageUrl;
        }

        if ($sku) {
            $ld['sku'] = $sku;
        }

        // A Pick is not sold here: no offer, and the rating is the retailer's, not ours.
        $isPick = $this->pickUrl() !== null;

        if (! $isPick && $priceValue !== null) {
            $ld['offers'] = [
                '@type' => 'Offer',
                'price' => $priceValue,
                'priceCurrency' => 'USD',
                'availability' => 'https://schema.org/'.($this->variants->first()?->stock > 0 ? 'InStock' : 'OutOfStock'),
                'url' => $productUrl,
            ];
        }

        $rating = round((float) ($this->approved_reviews_avg_rating ?? 0), 2);
        $reviewCount = (int) ($this->approved_reviews_count ?? 0);
        if (! $isPick && $rating > 0 && $reviewCount > 0) {
            $ld['aggregateRating'] = [
                '@type' => 'AggregateRating',
                'ratingValue' => $rating,
                'reviewCount' => $reviewCount,
            ];
        }

        return $ld;
    }

    private function minorToDecimal(int|string|null $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return round(((int) $value) / 100, 2);
    }
}
