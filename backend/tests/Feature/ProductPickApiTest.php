<?php

namespace Tests\Feature;

use App\Models\AffiliateNetwork;
use App\Models\PickMerchant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Lunar\FieldTypes\Text;
use Lunar\Models\Channel;
use Lunar\Models\Currency;
use Lunar\Models\Language;
use Lunar\Models\Product;
use Lunar\Models\ProductOption;
use Lunar\Models\ProductOptionValue;
use Lunar\Models\ProductType;
use Lunar\Models\TaxClass;
use Lunar\Models\TaxZone;
use Tests\TestCase;

class ProductPickApiTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Every check in this file is made on this day. The fixture's default checked date (2026-11-14) is then older than seven
     * days, so its prices are not sent unless a test gives a fresh date.
     */
    private const TODAY = '2026-12-05 12:00:00';

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(self::TODAY);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    private const CHEWY_URL = 'https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456';

    private function pick(array $fields = [], string $slug = 'necoichi-bowl'): Product
    {
        $currency = Currency::query()->firstOrCreate(['code' => 'USD'], [
            'name' => 'US Dollar', 'exchange_rate' => 1, 'decimal_places' => 2, 'enabled' => true, 'default' => true, 'sync_prices' => false,
        ]);
        $taxClass = TaxClass::query()->firstOrCreate(['name' => 'Default Tax'], ['default' => true]);
        $type = ProductType::query()->firstOrCreate(['name' => 'Pets']);
        $language = Language::query()->firstOrCreate(['code' => 'en'], ['name' => 'English', 'default' => true]);

        $defaults = [
            'name' => 'Necoichi bowl',
            'external_url' => self::CHEWY_URL,
            'affiliate_network_slug' => 'chewy',
            'reference_price' => '49.96',
            'price_checked_date' => '2026-11-14',
            'best_for_breeds' => 'french-bulldog, Pug',
            'pros' => "Raised design\nEasy to clean",
            'cons' => "Holds about one cup\n",
        ];
        $attributes = [];
        foreach (array_merge($defaults, $fields) as $handle => $value) {
            $attributes[$handle] = new Text($value);
        }

        $product = Product::query()->create([
            'product_type_id' => $type->id,
            'status' => 'published',
            'attribute_data' => $attributes,
        ]);
        $product->urls()->delete();
        $product->urls()->create(['language_id' => $language->id, 'slug' => $slug, 'default' => true]);

        $variant = $product->variants()->create([
            'tax_class_id' => $taxClass->id, 'sku' => "SKU-{$slug}", 'stock' => 5, 'backorder' => 0,
            'purchasable' => 'always', 'unit_quantity' => 1, 'min_quantity' => 1, 'quantity_increment' => 1,
            'shippable' => true, 'attribute_data' => [],
        ]);
        $variant->prices()->create(['currency_id' => $currency->id, 'customer_group_id' => null, 'min_quantity' => 1, 'price' => 2271]);

        return $product;
    }

    private function listed(string $slug = 'necoichi-bowl'): array
    {
        $item = collect($this->getJson('/api/products?per_page=100')->assertOk()->json('data'))->firstWhere('slug', $slug);
        $this->assertNotNull($item, "{$slug} is not in the public listing");

        return $item;
    }

    public function test_a_product_with_a_retailer_url_exposes_a_pick_block(): void
    {
        AffiliateNetwork::query()->firstOrCreate(['slug' => 'chewy'], ['name' => 'Chewy', 'active' => true]);
        $this->pick();

        $pick = $this->listed()['pick'];

        $this->assertSame('chewy', $pick['retailer']);
        $this->assertSame('Chewy', $pick['retailerName']);
        $this->assertSame(self::CHEWY_URL, $pick['url']);
        // The default checked date is older than seven days, so the reference price is not sent.
        $this->assertNull($pick['referencePrice']);
        $this->assertNull($pick['priceCheckedDate']);
        $this->assertSame(['french-bulldog', 'pug'], $pick['bestForBreeds']);
        $this->assertSame(['Raised design', 'Easy to clean'], $pick['pros']);
        $this->assertSame(['Holds about one cup'], $pick['cons']);
    }

    public function test_the_buy_link_is_the_retailer_url_whatever_host_the_storefront_calls_the_api_on(): void
    {
        // The storefront renders on the server and calls the API at http://127.0.0.1:8001. The button links straight
        // to the retailer, so the link never depends on the host the request came in on.
        config(['app.url' => 'https://api.petposture.com', 'app.frontend_url' => 'https://petposture.com']);
        $this->pick();

        $item = collect($this->withServerVariables(['HTTP_HOST' => '127.0.0.1:8001'])
            ->getJson('/api/products?per_page=100')->assertOk()->json('data'))->firstWhere('slug', 'necoichi-bowl');

        $this->assertSame(self::CHEWY_URL, $item['pick']['url']);
        $this->assertStringNotContainsString('/go/', json_encode($item['pick']));
        $this->assertStringNotContainsString('127.0.0.1', json_encode($item['pick']));
    }

    public function test_a_photo_alt_is_the_admin_alt_text_and_never_the_file_name(): void
    {
        Storage::fake('local');
        $product = $this->pick();
        $collection = config('lunar.media.collection');
        $product->addMedia(UploadedFile::fake()->image('kong-puppy.jpg'))
            ->withCustomProperties(['primary' => true, 'alt' => 'Necoichi bowl, Gray, Large'])
            ->toMediaCollection($collection);
        $product->addMedia(UploadedFile::fake()->image('side.jpg'))
            ->withCustomProperties(['primary' => false])
            ->toMediaCollection($collection);

        $alts = collect($this->getJson('/api/products/necoichi-bowl')->assertOk()->json('data.images'))->pluck('alt')->all();

        $this->assertSame(['Necoichi bowl, Gray, Large', 'Necoichi bowl'], $alts);
    }

    /** Gives the product's variant a Colour of Camo and adds a second variant with Black; returns [camo, black]. */
    private function colourVariants(Product $product, array $camoAttributes = [], array $blackAttributes = []): array
    {
        $option = ProductOption::query()->create(['name' => ['en' => 'Colour'], 'label' => ['en' => 'Colour'], 'handle' => 'colour', 'shared' => false]);
        $camoValue = ProductOptionValue::query()->create(['product_option_id' => $option->id, 'name' => ['en' => 'Camo'], 'position' => 1]);
        $blackValue = ProductOptionValue::query()->create(['product_option_id' => $option->id, 'name' => ['en' => 'Black'], 'position' => 2]);
        $product->productOptions()->attach([$option->id => ['position' => 1]]);

        $camo = $product->variants()->firstOrFail();
        $camo->values()->sync([$camoValue->id]);
        $camo->update(['attribute_data' => collect(array_map(fn ($value) => new Text($value), $camoAttributes))]);

        $black = $camo->replicate();
        $black->sku = 'SKU-black';
        $black->attribute_data = collect(array_map(fn ($value) => new Text($value), $blackAttributes));
        $black->save();
        $black->values()->sync([$blackValue->id]);

        return [$camo->fresh(), $black->fresh()];
    }

    public function test_a_pick_with_two_variants_lists_them_with_their_own_link_and_no_price(): void
    {
        config(['app.frontend_url' => 'https://petposture.com']);
        $product = $this->pick();
        [$camo, $black] = $this->colourVariants($product, [], ['reference_price' => '49.95', 'external_url' => 'https://www.chewy.com/black/dp/2']);

        $pick = $this->listed()['pick'];

        $this->assertSame([
            ['id' => $camo->id, 'label' => 'Camo', 'options' => [['name' => 'Colour', 'value' => 'Camo']], 'referencePrice' => null, 'outOfStock' => false, 'url' => self::CHEWY_URL],
            ['id' => $black->id, 'label' => 'Black', 'options' => [['name' => 'Colour', 'value' => 'Black']], 'referencePrice' => null, 'outOfStock' => false, 'url' => 'https://www.chewy.com/black/dp/2'],
        ], $pick['variants']);
        $this->assertStringNotContainsString('/go/', json_encode($pick));
    }

    public function test_a_pick_with_one_variant_has_no_variant_list(): void
    {
        $this->pick();

        $this->assertSame([], $this->listed()['pick']['variants']);
    }

    public function test_variant_prices_are_withheld_without_a_checked_date_like_the_product_price(): void
    {
        $product = $this->pick(['price_checked_date' => '']);
        $this->colourVariants($product, [], ['reference_price' => '49.95']);

        $this->assertSame([null, null], collect($this->listed()['pick']['variants'])->pluck('referencePrice')->all());
    }

    public function test_the_story_fields_are_exposed_and_parsed(): void
    {
        $this->pick([
            'our_take' => "  Based on the seller's description and customer reviews.\n",
            'best_for_note' => "Pug & flat-faced breeds\n\nSmall, split meals\n",
            'problem' => 'A flat bowl makes a flat-faced dog bend its neck.',
            'approach' => 'A tilted, raised shape brings the food closer.',
            'quick_specs' => "Material: Porcelain\nTilt: 15°\nSize: 6 in: wide\nno colon here\n: no label\nNo value:\n",
        ]);

        $pick = $this->listed()['pick'];

        $this->assertSame("Based on the seller's description and customer reviews.", $pick['ourTake']);
        $this->assertSame(['Pug & flat-faced breeds', 'Small, split meals'], $pick['bestForNotes']);
        $this->assertSame('A flat bowl makes a flat-faced dog bend its neck.', $pick['problem']);
        $this->assertSame('A tilted, raised shape brings the food closer.', $pick['approach']);
        $this->assertSame([
            ['label' => 'Material', 'value' => 'Porcelain'],
            ['label' => 'Tilt', 'value' => '15°'],
            ['label' => 'Size', 'value' => '6 in: wide'],
        ], $pick['quickSpecs']);
    }

    public function test_empty_story_fields_are_null_or_empty_so_the_page_can_hide_them(): void
    {
        $this->pick();

        $pick = $this->listed()['pick'];

        $this->assertNull($pick['ourTake']);
        $this->assertSame([], $pick['bestForNotes']);
        $this->assertNull($pick['problem']);
        $this->assertNull($pick['approach']);
        $this->assertSame([], $pick['quickSpecs']);
    }

    public function test_the_retailer_url_is_the_button_link_and_no_redirect_link_is_emitted(): void
    {
        $this->pick();

        $this->assertStringContainsString(self::CHEWY_URL, json_encode($this->listed(), JSON_UNESCAPED_SLASHES));
        $this->assertStringNotContainsString('/go/', json_encode($this->listed(), JSON_UNESCAPED_SLASHES));
    }

    public function test_a_product_without_a_retailer_url_has_no_pick_block(): void
    {
        $this->pick(['external_url' => '']);

        $this->assertNull($this->listed()['pick']);
    }

    public function test_a_retailer_url_that_is_not_http_has_no_pick_block(): void
    {
        $this->pick(['external_url' => 'javascript:alert(1)']);

        $this->assertNull($this->listed()['pick']);
    }

    public function test_the_reference_price_is_withheld_without_a_valid_checked_date(): void
    {
        foreach (['' => 'no-date', 'yesterday' => 'bad-text', '2026-13-45' => 'bad-date', '2026-12-05 10:00:00' => 'datetime'] as $date => $slug) {
            $this->pick(['price_checked_date' => (string) $date], $slug);

            $pick = $this->listed($slug)['pick'];

            $this->assertNull($pick['referencePrice'], "price must be hidden for date '{$date}'");
            $this->assertNull($pick['priceCheckedDate']);
        }
    }

    public function test_the_reference_price_is_sent_with_its_date_only_while_the_date_is_fresh(): void
    {
        // Today, yesterday and a week old are shown; tomorrow (time zones) is allowed; older or two days ahead is not.
        $cases = [
            ['2026-12-05', true], ['2026-11-28', true], ['2026-12-06', true],
            ['2026-11-27', false], ['2026-12-07', false],
        ];

        foreach ($cases as $index => [$date, $shown]) {
            $this->pick(['price_checked_date' => $date], "fresh-{$index}");

            $pick = $this->listed("fresh-{$index}")['pick'];

            $this->assertSame($shown ? 49.96 : null, $pick['referencePrice'], "price for {$date}");
            $this->assertSame($shown ? $date : null, $pick['priceCheckedDate'], "date for {$date}");
        }
    }

    public function test_a_reference_price_of_a_retailer_that_is_not_amazon_is_sent_with_its_date(): void
    {
        $this->pick(['price_checked_date' => '2026-12-03']);

        $pick = $this->listed()['pick'];

        $this->assertSame(49.96, $pick['referencePrice']);
        $this->assertSame('2026-12-03', $pick['priceCheckedDate']);
    }

    public function test_a_pick_price_is_never_sent_for_amazon_by_slug_or_by_any_amazon_link(): void
    {
        AffiliateNetwork::query()->firstOrCreate(['slug' => 'amazon'], ['name' => 'Amazon', 'active' => true]);
        $fresh = '2026-12-03';

        $this->pick(['external_url' => self::AMAZON_URL, 'affiliate_network_slug' => 'amazon', 'price_checked_date' => $fresh], 'amazon-slug');
        $this->pick(['external_url' => 'https://amzn.to/3AbCdEf', 'price_checked_date' => $fresh], 'amazon-short');
        $this->pick(['external_url' => 'https://www.amazon.co.uk/dp/B0EXAMPLE01', 'price_checked_date' => $fresh], 'amazon-uk');
        $this->pick(['affiliate_network_slug' => 'amazon', 'price_checked_date' => $fresh], 'amazon-slug-chewy-link');

        foreach (['amazon-slug', 'amazon-short', 'amazon-uk', 'amazon-slug-chewy-link'] as $slug) {
            $pick = $this->listed($slug)['pick'];

            $this->assertNull($pick['referencePrice'], $slug);
            $this->assertNull($pick['priceCheckedDate'], $slug);
        }
    }

    public function test_a_pick_never_sends_a_compare_price_even_with_a_fresh_checked_date(): void
    {
        $product = $this->pick(['price_checked_date' => '2026-12-03']);
        $product->variants()->first()->prices()->update(['compare_price' => 3000]);

        $item = $this->listed();

        // The generic fields carry no date, so the price is only in `pick`
        $this->assertNull($item['price']);
        $this->assertNull($item['comparePrice']);
        $this->assertSame([null, null], [$item['variants'][0]['price'], $item['variants'][0]['comparePrice']]);
        $this->assertSame(49.96, $item['pick']['referencePrice']);
        $this->assertSame('2026-12-03', $item['pick']['priceCheckedDate']);
    }

    public function test_a_variant_price_is_never_sent_without_its_check_date(): void
    {
        // The first store is Amazon (no price), but one variant has its own page elsewhere
        $product = $this->pick(['external_url' => self::AMAZON_URL, 'affiliate_network_slug' => 'amazon', 'price_checked_date' => '2026-12-03']);
        $this->colourVariants($product, [], ['reference_price' => '49.95', 'external_url' => self::CHEWY_URL]);

        $pick = $this->listed()['pick'];

        $this->assertNull($pick['referencePrice']);
        $this->assertSame([null, 49.95], collect($pick['variants'])->pluck('referencePrice')->all());
        $this->assertSame('2026-12-03', $pick['priceCheckedDate']);
    }

    public function test_a_reference_price_that_is_not_a_number_is_withheld(): void
    {
        $this->pick(['reference_price' => 'about fifty', 'price_checked_date' => '2026-12-03']);

        $this->assertNull($this->listed()['pick']['referencePrice']);
    }

    public function test_a_pick_is_left_out_of_the_price_sort_the_price_filters_and_the_price_range(): void
    {
        // A Pick's price (22.71) was typed in by hand and is not sent here (its checked date is stale), so it must not order, filter or bound the list.
        $this->pick();
        $shop = $this->pick(['external_url' => '', 'affiliate_network_slug' => ''], 'shop-bowl');
        $shop->variants()->first()->prices()->update(['price' => 1000]);

        $this->assertSame(['shop-bowl'], array_column($this->getJson('/api/products?sort=price_asc&per_page=100')->assertOk()->json('data'), 'slug'));
        $this->assertSame(['shop-bowl'], array_column($this->getJson('/api/products?min_price=5&per_page=100')->assertOk()->json('data'), 'slug'));
        $this->getJson('/api/products/facets')->assertOk()
            ->assertJsonPath('price_range.min', 10)
            ->assertJsonPath('price_range.max', 10);
    }

    public function test_a_pick_cannot_be_added_to_the_cart_even_with_stock_but_a_shop_product_can(): void
    {
        Channel::factory()->create(['default' => true]);
        TaxZone::factory()->create(['default' => true]);
        $pick = $this->pick()->variants()->first();
        $shop = $this->pick(['external_url' => '', 'affiliate_network_slug' => ''], 'shop-bowl')->variants()->first();

        $response = $this->postJson('/api/cart/lines', ['variantId' => $pick->id, 'quantity' => 1], ['X-Cart-Token' => 'pick-cart'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['variantId']);
        $this->assertStringNotContainsString('22.71', $response->getContent());
        $this->assertDatabaseCount('lunar_cart_lines', 0);

        $this->postJson('/api/cart/lines', ['variantId' => $shop->id, 'quantity' => 1], ['X-Cart-Token' => 'shop-cart'])
            ->assertCreated()
            ->assertJsonPath('lines.0.price', 22.71);
    }

    public function test_a_pick_json_ld_has_no_offers_or_aggregate_rating(): void
    {
        $this->pick();

        $seo = $this->listed()['seo'];

        $this->assertArrayNotHasKey('offers', $seo);
        $this->assertArrayNotHasKey('aggregateRating', $seo);
    }

    private const PETSMART_URL = 'https://www.petsmart.com/dog/toys/chew-toys/benebone-maple-stick-dog-chew-toy-94595.html';

    private const AMAZON_URL = 'https://www.amazon.com/rabbitgoo-example/dp/B0EXAMPLE01';

    /** Adds another store to the end of a Pick's list of stores. */
    private function store(Product $product, string $slug, string $name, string $url, array $extra = []): PickMerchant
    {
        $network = AffiliateNetwork::query()->firstOrCreate(['slug' => $slug], ['name' => $name, 'active' => true]);

        return PickMerchant::query()->create(array_merge([
            'product_id' => $product->id,
            'position' => ((int) PickMerchant::query()->where('product_id', $product->id)->max('position')) + 1,
            'affiliate_network_id' => $network->id,
            'url' => $url,
        ], $extra));
    }

    private function chewy(): AffiliateNetwork
    {
        return AffiliateNetwork::query()->firstOrCreate(['slug' => 'chewy'], ['name' => 'Chewy', 'active' => true]);
    }

    public function test_the_other_stores_are_listed_in_order_each_with_its_own_link(): void
    {
        $this->chewy();
        $product = $this->pick();
        $petsmart = $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL);
        $amazon = $this->store($product, 'amazon', 'Amazon', self::AMAZON_URL);

        $pick = $this->listed()['pick'];

        $this->assertSame(
            [
                ['id' => $petsmart->id, 'retailer' => 'petsmart', 'retailerName' => 'PetSmart', 'retailerLogo' => null, 'url' => self::PETSMART_URL, 'price' => null, 'priceCheckedDate' => null, 'outOfStock' => false],
                ['id' => $amazon->id, 'retailer' => 'amazon', 'retailerName' => 'Amazon', 'retailerLogo' => null, 'url' => self::AMAZON_URL, 'price' => null, 'priceCheckedDate' => null, 'outOfStock' => false],
            ],
            $pick['merchants'],
        );
        // the first retailer's button is untouched
        $this->assertSame('chewy', $pick['retailer']);
        $this->assertSame(self::CHEWY_URL, $pick['url']);
        $this->assertStringNotContainsString('/go/', json_encode($pick));
        $this->assertArrayNotHasKey('secondRetailer', $pick);
    }

    public function test_the_stores_follow_the_position_the_admin_gave_them(): void
    {
        $this->chewy();
        $product = $this->pick();
        $this->store($product, 'amazon', 'Amazon', self::AMAZON_URL, ['position' => 2]);
        $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL, ['position' => 1]);

        $this->assertSame(['petsmart', 'amazon'], array_column($this->listed()['pick']['merchants'], 'retailer'));
    }

    public function test_a_pick_sold_only_on_amazon_exposes_amazon_as_its_retailer_with_its_link_and_no_price_and_no_other_stores(): void
    {
        AffiliateNetwork::query()->firstOrCreate(['slug' => 'amazon'], ['name' => 'Amazon', 'active' => true]);
        $this->pick([
            'external_url' => self::AMAZON_URL, 'affiliate_network_slug' => 'amazon',
            'reference_price' => '39.99', 'price_checked_date' => '2026-11-21',
        ], slug: 'rabbitgoo-harness');

        $pick = $this->listed('rabbitgoo-harness')['pick'];

        $this->assertSame('amazon', $pick['retailer']);
        $this->assertSame('Amazon', $pick['retailerName']);
        $this->assertSame(self::AMAZON_URL, $pick['url']);
        // A Pick's reference price and its date are not sent: the default checked date is stale.
        $this->assertNull($pick['referencePrice']);
        $this->assertNull($pick['priceCheckedDate']);
        $this->assertSame([], $pick['merchants']);
    }

    public function test_a_store_price_is_sent_with_its_checked_date_for_a_retailer_that_is_not_amazon(): void
    {
        $this->chewy();
        $product = $this->pick(['price_checked_date' => '2026-12-03']);
        $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL, ['price' => 40.99, 'price_checked_date' => '2026-12-04']);
        $this->store($product, 'amazon', 'Amazon', self::AMAZON_URL, ['price' => 38.50, 'price_checked_date' => '2026-12-04']);

        $pick = $this->listed()['pick'];

        $this->assertSame(40.99, $pick['merchants'][0]['price']);
        $this->assertSame('2026-12-04', $pick['merchants'][0]['priceCheckedDate']);
        // An Amazon store keeps its button but never its price, even with a fresh date
        $this->assertSame(self::AMAZON_URL, $pick['merchants'][1]['url']);
        $this->assertNull($pick['merchants'][1]['price']);
        $this->assertNull($pick['merchants'][1]['priceCheckedDate']);
    }

    public function test_a_store_price_is_sent_only_with_a_fresh_checked_date_and_its_button_stays_whatever_the_price(): void
    {
        $this->chewy();

        $cases = [
            'no-date' => [['price' => 40.99], null],
            'no-price' => [['price_checked_date' => '2026-12-04'], null],
            'stale' => [['price' => 40.99, 'price_checked_date' => '2026-11-27'], null],
            'fresh' => [['price' => 40.99, 'price_checked_date' => '2026-12-04'], 40.99],
        ];

        foreach ($cases as $slug => [$extra, $expected]) {
            $product = $this->pick(slug: "priced-{$slug}");
            $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL, $extra);

            $store = $this->listed("priced-{$slug}")['pick']['merchants'][0] ?? null;

            $this->assertNotNull($store, "the button stays, case {$slug}");
            $this->assertSame(self::PETSMART_URL, $store['url'], $slug);
            $this->assertSame($expected, $store['price'], $slug);
            $this->assertSame($expected === null ? null : '2026-12-04', $store['priceCheckedDate'], $slug);
        }
    }

    public function test_a_store_whose_link_is_not_a_web_address_is_left_out(): void
    {
        $this->chewy();

        foreach (['javascript:alert(1)', 'petsmart.com/dog', 'ftp://example.com/file', ''] as $index => $url) {
            $product = $this->pick(slug: "pick-{$index}");
            $this->store($product, 'petsmart', 'PetSmart', $url);

            $this->assertSame([], $this->listed("pick-{$index}")['pick']['merchants'], 'case '.$index);
        }
    }

    public function test_the_logo_chosen_for_a_network_is_returned_for_the_first_store_and_the_others(): void
    {
        $chewy = $this->chewy();
        $chewy->update(['logo' => 'https://cdn.example.test/chewy.png']);
        $product = $this->pick();
        $amazon = $this->store($product, 'amazon', 'Amazon', self::AMAZON_URL);
        $amazon->network->update(['logo' => '  https://cdn.example.test/amazon.svg  ']);
        $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL);

        $pick = $this->listed()['pick'];

        $this->assertSame('https://cdn.example.test/chewy.png', $pick['retailerLogo']);
        $this->assertSame('https://cdn.example.test/amazon.svg', $pick['merchants'][0]['retailerLogo']);
        // a store with no logo says so, and the page then uses its own artwork or the store's name
        $this->assertNull($pick['merchants'][1]['retailerLogo']);
    }

    public function test_a_variant_with_its_own_amazon_link_is_not_priced_though_the_pick_is_on_another_store(): void
    {
        $product = $this->pick(['price_checked_date' => '2026-12-03']);
        [$camo, $black] = $this->colourVariants($product, [], ['reference_price' => '49.95', 'external_url' => self::AMAZON_URL]);

        $variants = $this->listed()['pick']['variants'];

        // The Camo variant has no link of its own, so it takes the Pick's store and the product's price
        $this->assertSame([49.96, self::CHEWY_URL], [$variants[0]['referencePrice'], $variants[0]['url']]);
        // The Black variant is judged by its own Amazon link: no price, the link stays
        $this->assertSame([null, self::AMAZON_URL], [$variants[1]['referencePrice'], $variants[1]['url']]);
    }

    public function test_an_ordinary_product_keeps_its_offers_json_ld(): void
    {
        $this->pick(['external_url' => '']);

        $this->assertArrayHasKey('offers', $this->listed()['seo']);
    }

    public function test_an_out_of_stock_first_store_shows_no_price_but_keeps_its_link(): void
    {
        $this->chewy();
        $this->pick(['price_checked_date' => '2026-12-05', 'out_of_stock_date' => '2026-12-05']);

        $pick = $this->listed()['pick'];

        $this->assertTrue($pick['outOfStock']);
        $this->assertNull($pick['referencePrice']);
        $this->assertNull($pick['priceCheckedDate']);
        $this->assertSame(self::CHEWY_URL, $pick['url']);
    }

    public function test_an_out_of_stock_day_older_than_a_week_is_not_sent(): void
    {
        $this->chewy();
        $this->pick(['price_checked_date' => '2026-12-05', 'out_of_stock_date' => '2026-11-20']);

        $pick = $this->listed()['pick'];

        $this->assertFalse($pick['outOfStock']);
        $this->assertSame('49.96', (string) $pick['referencePrice']);
    }

    public function test_an_out_of_stock_store_has_no_price_and_other_stores_are_unchanged(): void
    {
        $this->chewy();
        $product = $this->pick();
        $petsmart = $this->store($product, 'petsmart', 'PetSmart', self::PETSMART_URL, ['price' => '40.99', 'price_checked_date' => '2026-12-05', 'out_of_stock_date' => '2026-12-05']);
        $this->store($product, 'amazon', 'Amazon', self::AMAZON_URL, ['out_of_stock_date' => '2026-12-05']);

        $merchants = $this->listed()['pick']['merchants'];

        $this->assertSame($petsmart->id, $merchants[0]['id']);
        $this->assertSame([true, true], [$merchants[0]['outOfStock'], $merchants[1]['outOfStock']]);
        $this->assertSame([null, null], [$merchants[0]['price'], $merchants[1]['price']]);
        $this->assertSame(self::PETSMART_URL, $merchants[0]['url']);
        $this->assertSame(self::AMAZON_URL, $merchants[1]['url']);
    }

    public function test_a_variant_without_its_own_link_follows_an_out_of_stock_first_store(): void
    {
        $this->chewy();
        $product = $this->pick(['price_checked_date' => '2026-12-05', 'out_of_stock_date' => '2026-12-05']);
        [$camo, $black] = $this->colourVariants($product, [], ['reference_price' => '49.95', 'external_url' => 'https://www.chewy.com/black/dp/2']);

        $pick = $this->listed()['pick'];

        $this->assertSame([
            ['id' => $camo->id, 'label' => 'Camo', 'options' => [['name' => 'Colour', 'value' => 'Camo']], 'referencePrice' => null, 'outOfStock' => true, 'url' => self::CHEWY_URL],
            ['id' => $black->id, 'label' => 'Black', 'options' => [['name' => 'Colour', 'value' => 'Black']], 'referencePrice' => 49.95, 'outOfStock' => false, 'url' => 'https://www.chewy.com/black/dp/2'],
        ], $pick['variants']);
    }
}
