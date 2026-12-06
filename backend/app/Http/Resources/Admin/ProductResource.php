<?php

namespace App\Http\Resources\Admin;

use App\Models\PickMerchant;
use App\Models\SeoMetadata;
use App\Services\Admin\ProductAttributeService;
use App\Support\PickKind;
use App\Support\PostPickLinks;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\DB;
use Lunar\Models\Currency;
use Lunar\Models\Product;
use Lunar\Models\ProductVariant;
use Lunar\Models\TaxClass;

class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $currency = Currency::getDefault();
        $attributeService = app(ProductAttributeService::class);
        $seo = SeoMetadata::query()
            ->where('seoable_type', Product::class)
            ->where('seoable_id', $this->id)
            ->first();
        $historyVariantIds = DB::table(config('lunar.database.table_prefix').'order_lines')
            ->where('purchasable_type', ProductVariant::morphName())
            ->whereIn('purchasable_id', $this->variants->pluck('id'))
            ->pluck('purchasable_id')
            ->map(fn ($id) => (int) $id)
            ->all();
        $this->variants->each(fn ($variant) => $variant->setAttribute(
            'has_order_history',
            in_array($variant->id, $historyVariantIds, true)
        ));

        return [
            'id' => $this->id,
            'slug' => $this->defaultUrl?->slug,
            'status' => $this->status,
            'kind' => PickKind::of($this->resource),
            'brand_id' => $this->brand_id,
            'product_type_id' => $this->product_type_id,
            'product_type' => [
                'id' => $this->productType->id,
                'name' => $this->productType->name,
            ],
            'brand' => $this->brand ? ['id' => $this->brand->id, 'name' => $this->brand->name] : null,
            'has_variants' => (bool) $this->has_variants,
            'product_attributes' => $attributeService
                ->definitions($this->productType, 'product', $this->attribute_data ?? collect()),
            'product_options' => $this->productOptions->map(fn ($option): array => [
                'id' => $option->id,
                'name' => $option->translate('name') ?? '',
                'shared' => (bool) $option->shared,
                'values' => $option->values
                    ->filter(fn ($value): bool => ($value->meta['admin_active'] ?? true) !== false)
                    ->map(fn ($value): array => [
                        'id' => $value->id,
                        'name' => $value->translate('name') ?? '',
                    ])->values()->all(),
            ])->values()->all(),
            'variants' => ProductVariantResource::collection($this->variants),
            'collection_ids' => $this->collections->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
            'seo' => [
                'title' => $seo?->title ?? '',
                'description' => $seo?->description ?? '',
                'keyphrase' => $seo?->keyphrase ?? '',
                'og_title' => $seo?->og_title ?? '',
                'og_description' => $seo?->og_description ?? '',
                'og_image' => $seo?->og_image,
                'canonical_url' => $seo?->canonical_url ?? '',
                'is_indexable' => $seo?->is_indexable ?? true,
                'is_followable' => $seo?->is_followable ?? true,
            ],
            'media' => $this->images->map(function ($media): array {
                $curatorMediaId = $media->getCustomProperty('curator_media_id');

                return [
                    'id' => (string) ($curatorMediaId ?: $media->id),
                    'url' => $media->getUrl('small') ?: $media->getUrl(),
                    'source' => $curatorMediaId ? 'curator' : 'spatie',
                    'alt' => $media->getCustomProperty('alt') ?: '',
                ];
            })->values()->all(),
            'default_currency' => $currency ? [
                'id' => $currency->id,
                'code' => $currency->code,
                'decimal_places' => $currency->decimal_places,
                'factor' => (int) $currency->factor,
            ] : null,
            'tax_classes' => TaxClass::query()->orderBy('name')->get()->map(fn (TaxClass $taxClass): array => [
                'id' => $taxClass->id,
                'name' => $taxClass->name,
            ])->values()->all(),
            // The stores after the first one, as the admin typed them (a row that the page would not show is listed too,
            // so it can be fixed). The first store is in product_attributes.
            'merchants' => PickMerchant::query()
                ->where('product_id', $this->id)
                ->orderBy('position')
                ->orderBy('id')
                ->get()
                ->map(fn (PickMerchant $merchant): array => [
                    'id' => $merchant->id,
                    'affiliate_network_id' => $merchant->affiliate_network_id,
                    'url' => $merchant->url,
                    'price' => $merchant->price === null ? '' : (string) $merchant->price,
                    'price_checked_date' => $merchant->price_checked_date?->format('Y-m-d') ?? '',
                    'out_of_stock_date' => $merchant->out_of_stock_date?->format('Y-m-d') ?? '',
                ])->values()->all(),
            // Read-only: the live posts that mention this Pick. The link is edited on the post, never here.
            'mentioned_in' => PostPickLinks::postsOf($this->resource)
                ->map(fn ($post): array => [
                    'id' => $post->id,
                    'title' => $post->title,
                    'published_at' => $post->published_at?->toISOString(),
                ])->values()->all(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
