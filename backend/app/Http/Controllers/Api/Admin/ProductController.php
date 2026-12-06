<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Api\ProductController as PublicProductController;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreProductRequest;
use App\Http\Requests\Admin\UpdateProductRequest;
use App\Http\Resources\Admin\ProductResource;
use App\Models\AffiliateNetwork;
use App\Models\CuratorMedia;
use App\Models\PickMerchant;
use App\Models\ProductRedirect;
use App\Models\SeoMetadata;
use App\Services\Admin\ProductAttributeService;
use App\Services\ProductRouteService;
use App\Support\AffiliatePriceVisibility;
use App\Support\PickKind;
use App\Support\RetailerUrl;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;
use Lunar\FieldTypes\Text;
use Lunar\Models\Attribute;
use Lunar\Models\Currency;
use Lunar\Models\Language;
use Lunar\Models\Product;
use Lunar\Models\ProductType;
use Lunar\Models\ProductVariant;
use Lunar\Models\TaxClass;

class ProductController extends Controller
{
    public function __construct(private readonly ProductAttributeService $attributeService) {}

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:draft,published'],
            'brand_id' => ['nullable', 'integer', 'exists:lunar_brands,id'],
            'product_type_id' => ['nullable', 'integer', 'exists:lunar_product_types,id'],
            'kind' => ['nullable', 'in:'.PickKind::PICK.','.PickKind::SHOP],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = Product::query()
            ->with(['productType', 'brand', 'thumbnail', 'collections', 'variants.prices'])
            ->withSum('variants', 'stock')
            ->latest('updated_at')
            ->orderByDesc('id');

        if ($search = trim((string) ($validated['search'] ?? ''))) {
            $like = '%'.strtolower($search).'%';
            $query->where(function ($query) use ($like): void {
                $query->whereRaw('LOWER(CAST(attribute_data AS CHAR)) LIKE ?', [$like])
                    ->orWhereHas('variants', fn ($variantQuery) => $variantQuery->whereRaw('LOWER(sku) LIKE ?', [$like]));
            });
        }

        foreach (['status', 'brand_id', 'product_type_id'] as $filter) {
            if (array_key_exists($filter, $validated) && $validated[$filter] !== null) {
                $query->where($filter, $validated[$filter]);
            }
        }

        if (! empty($validated['kind'])) {
            PickKind::constrain($query, $validated['kind']);
        }

        $products = $query->paginate($validated['per_page'] ?? 15);
        $currency = Currency::getDefault();

        return response()->json([
            'data' => $products->getCollection()->map(function (Product $product) use ($currency): array {
                $prices = $currency ? $product->variants
                    ->flatMap->prices
                    ->filter(fn ($price) => (int) $price->currency_id === (int) $currency->id
                        && $price->customer_group_id === null
                        && (int) $price->min_quantity === 1) : collect();
                $lowest = $prices->sortBy(fn ($price) => $price->getRawOriginal('price'))->first();

                return [
                    'id' => $product->id,
                    'thumbnail' => $product->thumbnail?->getUrl('small') ?: null,
                    'name' => (string) ($product->translateAttribute('name') ?: 'Untitled product'),
                    'description' => strip_tags((string) $product->translateAttribute('description')),
                    'product_type' => ['id' => $product->productType->id, 'name' => $product->productType->name],
                    'brand' => $product->brand ? ['id' => $product->brand->id, 'name' => $product->brand->name] : null,
                    'first_collection' => $product->collections->first() ? [
                        'id' => $product->collections->first()->id,
                        'name' => (string) $product->collections->first()->translateAttribute('name'),
                    ] : null,
                    'total_stock' => (int) ($product->variants_sum_stock ?? 0),
                    'price' => $lowest ? [
                        'amount' => (int) $lowest->getRawOriginal('price'),
                        'formatted' => $lowest->price->formatted(),
                        'currency' => $currency->code,
                    ] : null,
                    'status' => $product->status,
                    'kind' => PickKind::of($product),
                    'created_at' => $product->created_at?->toISOString(),
                    'updated_at' => $product->updated_at?->toISOString(),
                ];
            })->values(),
            'meta' => [
                'current_page' => $products->currentPage(),
                'last_page' => $products->lastPage(),
                'per_page' => $products->perPage(),
                'total' => $products->total(),
            ],
        ]);
    }

    public function orderProductPicker(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
        ]);
        $query = Product::query()->select(['id', 'attribute_data'])->orderByDesc('id');

        if ($search = trim((string) ($validated['search'] ?? ''))) {
            $like = '%'.strtolower($search).'%';
            $query->where(function ($query) use ($like): void {
                $query->whereRaw('LOWER(CAST(attribute_data AS CHAR)) LIKE ?', [$like])
                    ->orWhereHas('variants', fn ($variantQuery) => $variantQuery->whereRaw('LOWER(sku) LIKE ?', [$like]));
            });
        }

        return response()->json([
            'data' => $query->limit(20)->get()->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => (string) ($product->translateAttribute('name') ?: 'Untitled product'),
            ])->values(),
        ]);
    }

    public function variants(Product $product): JsonResponse
    {
        $currency = Currency::getDefault();
        $product->load([
            'variants' => fn ($query) => $query->orderBy('id'),
            'variants.prices.currency',
            'variants.values' => fn ($query) => $query->orderBy('product_option_id')->orderBy('position')->orderBy('id'),
            'variants.values.option',
        ]);
        $productName = (string) ($product->translateAttribute('name') ?: 'Untitled product');

        return response()->json([
            'data' => $product->variants->map(function (ProductVariant $variant) use ($currency, $productName): array {
                $price = $currency ? $variant->prices->first(
                    fn ($price) => (int) $price->currency_id === (int) $currency->id
                        && $price->customer_group_id === null
                        && (int) $price->min_quantity === 1
                ) : null;
                $parts = [$productName];
                $values = $variant->values
                    ->map(fn ($value) => (string) $value->translate('name'))
                    ->filter()
                    ->implode(' / ');

                if ($values !== '') {
                    $parts[] = $values;
                }
                if ($variant->sku !== null && $variant->sku !== '') {
                    $parts[] = $variant->sku;
                }

                return [
                    'id' => $variant->id,
                    'sku' => $variant->sku ?? '',
                    'label' => implode(' — ', $parts),
                    'price' => $price ? (int) $price->getRawOriginal('price') : null,
                    'formatted_price' => $price?->price?->formatted(),
                    'stock' => (int) $variant->stock,
                    'purchasable' => $variant->purchasable,
                ];
            })->values(),
        ]);
    }

    public function store(StoreProductRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $product = DB::transaction(function () use ($validated): Product {
            $productType = ProductType::query()->lockForUpdate()->findOrFail($validated['product_type_id']);
            $nameAttribute = Attribute::query()
                ->where('attribute_type', Product::morphName())
                ->where('handle', 'name')
                ->first();
            $currency = Currency::getDefault();
            $taxClass = TaxClass::getDefault();

            if (! $nameAttribute || ! $currency || ! $taxClass) {
                throw ValidationException::withMessages([
                    'product' => 'Product prerequisites are not configured: name attribute, default currency, and default tax class are required.',
                ]);
            }

            $attributeData = [
                'name' => $this->attributeService->makeNameValue($nameAttribute->type, $validated['name']),
            ];

            // A Pick is born with its retailer link, so it is never a Pick without one (the request has checked it).
            if (($validated['kind'] ?? null) === PickKind::PICK) {
                $urlAttribute = Attribute::query()
                    ->where('attribute_type', Product::morphName())
                    ->where('handle', 'external_url')
                    ->first();

                if (! $urlAttribute) {
                    throw ValidationException::withMessages([
                        'external_url' => 'The retailer link attribute is not configured.',
                    ]);
                }

                $attributeData['external_url'] = $this->attributeService->makeNameValue($urlAttribute->type, RetailerUrl::web($validated['external_url']));
            }

            $product = Product::query()->create([
                'status' => 'draft',
                'product_type_id' => $productType->id,
                'attribute_data' => $attributeData,
            ]);
            $variant = $product->variants()->create([
                'tax_class_id' => $taxClass->id,
                'sku' => $validated['sku'],
            ]);
            $variant->prices()->create([
                'min_quantity' => 1,
                'currency_id' => $currency->id,
                'customer_group_id' => null,
                'price' => (int) bcmul((string) $validated['base_price'], (string) $currency->factor, 0),
            ]);

            return $product;
        });

        activity()
            ->causedBy($request->user())
            ->performedOn($product)
            ->event('created')
            ->withProperties([
                'after' => [
                    'name' => $validated['name'],
                    'sku' => $validated['sku'],
                    'base_price' => $validated['base_price'],
                    'status' => 'draft',
                ],
            ])
            ->log('created');

        return (new ProductResource($this->loadProduct($product)))
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }

    public function show(Product $product): ProductResource
    {
        return new ProductResource($this->loadProduct($product));
    }

    public function previewUrl(Product $product, ProductRouteService $routes): JsonResponse
    {
        $product->loadMissing(['defaultUrl', 'collections.defaultUrl']);
        $slug = $routes->slug($product);
        // Signed on the path, not the host: the storefront renders on the server and calls this API at
        // an internal address, which would make a host-bound signature look invalid.
        $signedUrl = URL::temporarySignedRoute('products.show', now()->addDay(), [
            'slug' => $slug,
        ], absolute: false);
        // A Pick lives at /picks/{slug}; its shop address is hidden and would redirect the preview away.
        $path = RetailerUrl::web($product->translateAttribute('external_url')) !== null
            ? "/picks/{$slug}"
            : $routes->path($product);
        $url = rtrim((string) config('app.frontend_url'), '/')
            .$path
            .'?'.parse_url($signedUrl, PHP_URL_QUERY);

        return response()->json(['url' => $url]);
    }

    public function update(UpdateProductRequest $request, Product $product): ProductResource
    {
        $validated = $request->validated();
        $product->loadMissing('defaultUrl');
        $before = [
            'status' => $product->status,
            'slug' => $product->defaultUrl?->slug,
            'brand_id' => $product->brand_id,
        ];

        DB::transaction(function () use ($validated, $product): void {
            $locked = Product::query()->lockForUpdate()->findOrFail($product->id);
            $locked->load('productType');
            $locked->attribute_data = $this->attributeService->apply(
                $locked->productType,
                'product',
                $locked->attribute_data ?? collect(),
                $this->stampMainPriceDate($locked, $validated['attributes'])
            );
            $locked->status = $validated['status'];
            $locked->brand_id = $validated['brand_id'] ?? null;
            $locked->save();

            if (array_key_exists('slug', $validated)) {
                $defaultUrl = $locked->defaultUrl()->lockForUpdate()->first();

                if ($defaultUrl && $defaultUrl->slug !== $validated['slug']) {
                    ProductRedirect::query()->create([
                        'product_id' => $locked->id,
                        'old_slug' => $defaultUrl->slug,
                    ]);
                    $defaultUrl->update(['slug' => $validated['slug']]);
                } elseif (! $defaultUrl) {
                    $language = Language::getDefault();

                    if (! $language) {
                        throw ValidationException::withMessages([
                            'slug' => 'A default language is required to create the product URL.',
                        ]);
                    }

                    $locked->urls()->create([
                        'language_id' => $language->id,
                        'slug' => $validated['slug'],
                        'default' => true,
                    ]);
                }
            }

            if (array_key_exists('collections', $validated)) {
                $sync = collect($validated['collections'])->mapWithKeys(
                    fn ($id, $index): array => [(int) $id => ['position' => $index + 1]]
                )->all();
                $locked->collections()->sync($sync);
            }

            if (array_key_exists('media', $validated)) {
                $this->syncMedia($locked, $validated['media']);
            }

            if (array_key_exists('merchants', $validated)) {
                $this->syncMerchants($locked, $validated['merchants']);
            }

            if (array_key_exists('seo', $validated)) {
                SeoMetadata::query()->updateOrCreate([
                    'seoable_type' => Product::class,
                    'seoable_id' => $locked->id,
                ], $validated['seo']);
            }
        });

        $afterProduct = $product->fresh(['defaultUrl']);
        $after = [
            'status' => $afterProduct->status,
            'slug' => $afterProduct->defaultUrl?->slug,
            'brand_id' => $afterProduct->brand_id,
        ];

        $diffBefore = [];
        $diffAfter = [];
        foreach ($before as $key => $val) {
            if ($val !== $after[$key]) {
                $diffBefore[$key] = $val;
                $diffAfter[$key] = $after[$key];
            }
        }

        if (! empty($diffBefore)) {
            activity()
                ->causedBy($request->user())
                ->performedOn($product)
                ->event('updated')
                ->withProperties([
                    'before' => $diffBefore,
                    'after' => $diffAfter,
                ])
                ->log('updated');
        }

        return new ProductResource($this->loadProduct($afterProduct));
    }

    public function bulkDestroy(Request $request): Response
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer', 'distinct', 'exists:lunar_products,id'],
        ]);

        Product::query()->whereIn('id', $validated['ids'])->delete();
        // A bulk query fires no model events, so the observer cannot clear this.
        Cache::forget(PublicProductController::INDEX_CACHE_KEY);

        return response()->noContent();
    }

    public function bulkStatus(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['integer', 'distinct', 'exists:lunar_products,id'],
            'status' => ['required', 'in:draft,published'],
        ]);

        $updated = Product::query()->whereIn('id', $validated['ids'])->update([
            'status' => $validated['status'],
        ]);
        // A bulk query fires no model events, so the observer cannot clear this.
        Cache::forget(PublicProductController::INDEX_CACHE_KEY);

        return response()->json(['updated' => $updated]);
    }

    /** Every store of every Pick that has a price typed in or is marked out of stock, except Amazon, oldest checked date first. */
    public function priceChecks(): JsonResponse
    {
        $networks = AffiliateNetwork::query()->get()->keyBy('slug');
        $products = PickKind::constrain(Product::query(), PickKind::PICK)->get();
        $merchants = PickMerchant::query()->with('network')
            ->whereIn('product_id', $products->pluck('id'))
            ->orderBy('position')
            ->get()
            ->groupBy('product_id');
        $rows = [];

        foreach ($products as $product) {
            $name = (string) ($product->translateAttribute('name') ?: 'Untitled product');
            $slug = trim((string) $product->translateAttribute('affiliate_network_slug'));
            $url = RetailerUrl::web($product->translateAttribute('external_url'));
            $price = trim((string) $product->translateAttribute('reference_price'));
            $outOfStock = $this->storedDate($product->translateAttribute('out_of_stock_date'));

            if (($price !== '' || $outOfStock !== null) && ! AffiliatePriceVisibility::isAmazon($slug, $url)) {
                $rows[] = [
                    'product_id' => $product->id,
                    'merchant_id' => null,
                    'product_name' => $name,
                    'status' => $product->status,
                    'store_name' => $networks->get($slug)?->name ?? ($slug !== '' ? $slug : null),
                    'store_url' => $url,
                    'price' => $price !== '' ? $price : null,
                    'price_checked_date' => $this->storedDate($product->translateAttribute('price_checked_date')),
                    'out_of_stock_date' => $outOfStock,
                ];
            }

            foreach ($merchants->get($product->id, collect()) as $merchant) {
                $merchantUrl = RetailerUrl::web($merchant->url);

                if (($merchant->price === null && $merchant->out_of_stock_date === null) || $merchant->network === null || AffiliatePriceVisibility::isAmazon($merchant->network->slug, $merchant->url)) {
                    continue;
                }

                $rows[] = [
                    'product_id' => $product->id,
                    'merchant_id' => $merchant->id,
                    'product_name' => $name,
                    'status' => $product->status,
                    'store_name' => $merchant->network->name,
                    'store_url' => $merchantUrl,
                    'price' => $merchant->price === null ? null : (string) $merchant->price,
                    'price_checked_date' => $merchant->price_checked_date?->format('Y-m-d'),
                    'out_of_stock_date' => $merchant->out_of_stock_date?->format('Y-m-d'),
                ];
            }
        }

        usort($rows, fn (array $a, array $b): int => ($a['price_checked_date'] ?? '') <=> ($b['price_checked_date'] ?? ''));

        return response()->json(['data' => $rows]);
    }

    /**
     * Marks stores as checked today without changing their price: the price the person saw must still be the stored one,
     * so a price that changed since the list was loaded is skipped, not stamped. With status "out_of_stock" a store is
     * instead marked out of stock today, whatever its price (none is needed).
     */
    public function markPriceChecked(Request $request): JsonResponse
    {
        $outOfStock = $request->input('status') === 'out_of_stock';
        $validated = $request->validate([
            'status' => ['sometimes', 'in:checked,out_of_stock'],
            'items' => ['required', 'array', 'min:1', 'max:200'],
            'items.*.product_id' => ['required', 'integer'],
            'items.*.merchant_id' => ['nullable', 'integer'],
            'items.*.price' => [$outOfStock ? 'nullable' : 'required', 'string', 'max:32'],
        ]);
        $today = now('UTC')->toDateString();
        $stamped = 0;
        $skipped = [];

        DB::transaction(function () use ($validated, $request, $today, $outOfStock, &$stamped, &$skipped): void {
            foreach ($validated['items'] as $item) {
                $reason = $this->stampPriceChecked($item, $today, $request->user(), $outOfStock);

                if ($reason === null) {
                    $stamped++;

                    continue;
                }

                $skipped[] = [
                    'product_id' => (int) $item['product_id'],
                    'merchant_id' => isset($item['merchant_id']) ? (int) $item['merchant_id'] : null,
                    'reason' => $reason,
                ];
            }
        });

        return response()->json(['stamped' => $stamped, 'skipped' => $skipped]);
    }

    public function destroy(Request $request, Product $product): Response
    {
        $product->loadMissing('defaultUrl');
        $before = [
            'status' => $product->status,
            'slug' => $product->defaultUrl?->slug,
        ];

        $product->delete();

        activity()
            ->causedBy($request->user())
            ->performedOn($product)
            ->event('deleted')
            ->withProperties([
                'before' => $before,
            ])
            ->log('deleted');

        return response()->noContent();
    }

    private function loadProduct(Product $product): Product
    {
        return $product->load([
            'productType',
            'defaultUrl',
            'brand',
            'collections',
            'productOptions.values',
            'images' => fn ($query) => $query->orderBy('order_column')->orderBy('id'),
            'variants' => fn ($query) => $query->orderBy('id'),
            'variants.product.productType',
            'variants.prices.currency',
            'variants.values' => fn ($query) => $query->orderBy('product_option_id')->orderBy('position')->orderBy('id'),
            'variants.values.option',
        ]);
    }

    /**
     * Replaces a Pick's list of other stores with the submitted one, in the submitted order. A row that is still on the
     * list keeps its id: the id is in the /go link of its Buy button, so it must not change when the list is saved again.
     *
     * @param  array<int, array<string, mixed>>  $rows
     */
    private function syncMerchants(Product $product, array $rows): void
    {
        $existing = PickMerchant::query()->where('product_id', $product->id)->get()->keyBy('id');
        $keep = [];

        foreach (array_values($rows) as $index => $row) {
            $merchant = isset($row['id']) ? $existing->get((int) $row['id']) : null;
            $price = isset($row['price']) && $row['price'] !== '' ? round((float) $row['price'], 2) : null;
            $date = ($row['price_checked_date'] ?? '') !== '' ? $row['price_checked_date'] : null;

            if (array_key_exists('price_checked_date', $row)) {
                $date = $this->checkedDateFor($price, $date, $this->priceKey($merchant?->price), $merchant?->price_checked_date?->format('Y-m-d'));
            }

            $values = [
                'position' => $index + 1,
                'affiliate_network_id' => (int) $row['affiliate_network_id'],
                'url' => RetailerUrl::web($row['url']),
                'price' => $price,
                'price_checked_date' => $date,
            ];

            // Only a row that sends the date changes it: a save without the field leaves the stored day alone.
            if (array_key_exists('out_of_stock_date', $row)) {
                $values['out_of_stock_date'] = ($row['out_of_stock_date'] ?? '') !== '' ? $row['out_of_stock_date'] : null;
            }

            if ($merchant) {
                $merchant->update($values);
            } else {
                $merchant = PickMerchant::query()->create(['product_id' => $product->id] + $values);
            }

            $keep[] = $merchant->id;
        }

        PickMerchant::query()->where('product_id', $product->id)->whereNotIn('id', $keep)->delete();
    }

    /**
     * The product's own price and checked date. Applies only when both keys are in the request; otherwise the date is left alone.
     *
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    private function stampMainPriceDate(Product $product, array $attributes): array
    {
        if (! array_key_exists('reference_price', $attributes) || ! array_key_exists('price_checked_date', $attributes)) {
            return $attributes;
        }

        $attributes['price_checked_date'] = $this->checkedDateFor(
            $attributes['reference_price'],
            $attributes['price_checked_date'],
            $this->priceKey($product->translateAttribute('reference_price')),
            $this->storedDate($product->translateAttribute('price_checked_date')),
        );

        return $attributes;
    }

    /**
     * The checked date to save with a price. A price that changed gets today's date (UTC) when the person did not type a
     * date of their own, meaning the date is empty or still the stored one. Anything else keeps the date that was sent.
     */
    private function checkedDateFor(mixed $price, mixed $date, ?string $storedPrice, ?string $storedDate): mixed
    {
        $newPrice = $this->priceKey($price);

        if ($newPrice === null || $newPrice === $storedPrice) {
            return $date;
        }

        $typed = $this->scalarText($date);

        if ($typed !== '' && $typed !== $storedDate) {
            return $date;
        }

        return now('UTC')->toDateString();
    }

    /**
     * A price as a comparable value, so that "49.9", "49.90" and "$49.90" are the same price. Null when it is empty.
     */
    private function priceKey(mixed $value): ?string
    {
        $raw = str_replace(['$', ','], '', $this->scalarText($value));

        if ($raw === '') {
            return null;
        }

        return is_numeric($raw) ? rtrim(rtrim(sprintf('%.6F', (float) $raw), '0'), '.') : $raw;
    }

    /** A stored checked date as Y-m-d, or null when it is empty or not a real calendar date. */
    private function storedDate(mixed $value): ?string
    {
        $raw = $this->scalarText($value);
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $raw);

        return $date && $date->format('Y-m-d') === $raw ? $raw : null;
    }

    private function scalarText(mixed $value): string
    {
        return is_scalar($value) ? trim((string) $value) : '';
    }

    /**
     * Stamps one store as checked today (its price unchanged, and no longer out of stock) or, with $outOfStock, as out of
     * stock today. Returns null, or the reason it was skipped. Nothing else changes: a check never moves a price.
     *
     * @param  array{product_id: int|string, merchant_id?: int|string|null, price?: string|null}  $item
     */
    private function stampPriceChecked(array $item, string $today, mixed $user, bool $outOfStock = false): ?string
    {
        $product = Product::query()->lockForUpdate()->find($item['product_id']);

        if (! $product) {
            return 'product_not_found';
        }

        if (PickKind::of($product) !== PickKind::PICK) {
            return 'not_a_pick';
        }

        $merchant = null;

        if (($item['merchant_id'] ?? null) === null) {
            $slug = trim((string) $product->translateAttribute('affiliate_network_slug'));
            $amazon = AffiliatePriceVisibility::isAmazon($slug, $product->translateAttribute('external_url'));
            $storedPrice = $this->priceKey($product->translateAttribute('reference_price'));
            $current = [
                'price_checked_date' => $this->storedDate($product->translateAttribute('price_checked_date')),
                'out_of_stock_date' => $this->storedDate($product->translateAttribute('out_of_stock_date')),
            ];
        } else {
            $merchant = PickMerchant::query()->with('network')
                ->where('product_id', $product->id)
                ->find((int) $item['merchant_id']);

            if (! $merchant || ! $merchant->network) {
                return 'store_not_found';
            }

            $amazon = AffiliatePriceVisibility::isAmazon($merchant->network->slug, $merchant->url);
            $storedPrice = $this->priceKey($merchant->price);
            $current = [
                'price_checked_date' => $merchant->price_checked_date?->format('Y-m-d'),
                'out_of_stock_date' => $merchant->out_of_stock_date?->format('Y-m-d'),
            ];
        }

        $skip = $outOfStock
            ? ($amazon ? 'amazon' : null)
            : $this->priceCheckSkip($amazon, $storedPrice, $this->priceKey($item['price'] ?? null));

        if ($skip !== null) {
            return $skip;
        }

        // A store checked again with its price is available, so it is no longer marked out of stock.
        $changes = $outOfStock ? ['out_of_stock_date' => $today] : ['price_checked_date' => $today];

        if (! $outOfStock && $current['out_of_stock_date'] !== null) {
            $changes['out_of_stock_date'] = null;
        }

        $prefix = $merchant ? "merchant.{$merchant->id}." : '';
        $logged = fn (array $values): array => collect($values)->mapWithKeys(fn ($value, $key): array => [$prefix.$key => $value])->all();

        if ($merchant) {
            $merchant->update($changes);
        } else {
            $data = $product->attribute_data ?? collect();

            foreach ($changes as $key => $value) {
                $data->put($key, new Text($value ?? ''));
            }

            $product->attribute_data = $data;
        }

        // Saving the product (even with no change of its own) fires the observers that refresh the public caches.
        $product->save();

        activity()
            ->causedBy($user)
            ->performedOn($product)
            ->event('updated')
            ->withProperties([
                'before' => $logged(array_intersect_key($current, $changes)),
                'after' => $logged($changes),
            ])
            ->log('updated');

        return null;
    }

    private function priceCheckSkip(bool $amazon, ?string $storedPrice, ?string $seenPrice): ?string
    {
        if ($amazon) {
            return 'amazon';
        }

        if ($storedPrice === null) {
            return 'no_price';
        }

        return $storedPrice === $seenPrice ? null : 'price_changed';
    }

    private function syncMedia(Product $product, array $requested): void
    {
        $current = $product->images()->lockForUpdate()->get()->keyBy('id');
        $keptIds = [];

        foreach ($requested as $index => $item) {
            if ($item['source'] === 'spatie') {
                $media = $current->get((int) $item['id']);
                if (! $media) {
                    throw ValidationException::withMessages(['media' => 'An existing product image is invalid.']);
                }
            } else {
                $curator = CuratorMedia::query()->find($item['id']);
                if (! $curator) {
                    throw ValidationException::withMessages(['media' => 'A selected media-library image is invalid.']);
                }

                $media = $current->first(fn ($candidate) => (int) $candidate->getCustomProperty('curator_media_id') === (int) $curator->id);
                if (! $media) {
                    $media = $product->addMediaFromDisk($curator->path, $curator->disk)
                        ->usingName($curator->name)
                        ->withCustomProperties(['curator_media_id' => $curator->id, 'primary' => false])
                        ->toMediaCollection(config('lunar.media.collection'));
                    $current->put($media->id, $media);
                }
            }

            $media->order_column = $index + 1;
            $media->setCustomProperty('primary', $index === 0);
            $media->setCustomProperty('alt', $item['alt'] ?? null);
            $media->save();
            $keptIds[] = $media->id;
        }

        $current->reject(fn ($media) => in_array($media->id, $keptIds, true))->each->delete();
    }
}
