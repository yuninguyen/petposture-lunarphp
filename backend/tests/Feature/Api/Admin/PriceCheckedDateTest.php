<?php

namespace Tests\Feature\Api\Admin;

use App\Models\AffiliateNetwork;
use App\Models\PickMerchant;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Lunar\FieldTypes\Text;
use Lunar\Models\Attribute;
use Lunar\Models\AttributeGroup;
use Lunar\Models\Currency;
use Lunar\Models\Product;
use Lunar\Models\ProductType;
use Lunar\Models\TaxClass;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

/**
 * A price's checked date is filled in with today (UTC) when the price changes and the person did not type a date
 * of their own, and the price-check list lets the admin mark a store checked without touching its price. A store
 * can also be marked out of stock for a day, which the editor saves and the price-check list sets.
 */
class PriceCheckedDateTest extends TestCase
{
    use RefreshDatabase;

    private ProductType $type;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Role::firstOrCreate(['name' => 'customer', 'guard_name' => 'web']);
        Carbon::setTestNow(Carbon::parse('2026-12-06 09:00:00', 'UTC'));
        // The default-records migration already creates USD, so only create it when it is missing.
        Currency::query()->firstOrCreate(['code' => 'USD'], ['name' => 'US Dollar', 'exchange_rate' => 1, 'decimal_places' => 2, 'enabled' => true, 'default' => true, 'sync_prices' => false]);
        TaxClass::query()->create(['name' => 'Default Tax', 'default' => true]);

        $group = AttributeGroup::query()->create([
            'attributable_type' => Product::morphName(),
            'name' => ['en' => 'Product details'],
            'handle' => 'product_details',
            'position' => 1,
        ]);
        $this->type = ProductType::query()->create(['name' => 'Pick type']);
        $handles = ['name', 'external_url', 'affiliate_network_slug', 'reference_price', 'price_checked_date', 'out_of_stock_date'];
        $ids = [];
        foreach ($handles as $position => $handle) {
            $ids[] = Attribute::query()->create([
                'attribute_type' => Product::morphName(),
                'attribute_group_id' => $group->id,
                'position' => $position + 1,
                'name' => ['en' => ucfirst(str_replace('_', ' ', $handle))],
                'description' => ['en' => ''],
                'handle' => $handle,
                'section' => 'main',
                'type' => Text::class,
                'required' => $handle === 'name',
                'default_value' => null,
                'configuration' => [],
                'system' => $handle === 'name',
                'validation_rules' => null,
                'filterable' => false,
                'searchable' => $handle === 'name',
            ])->id;
        }
        $this->type->mappedAttributes()->attach($ids);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->assignRole('admin');
        Sanctum::actingAs($user);

        return $user;
    }

    private function network(string $slug, string $name): AffiliateNetwork
    {
        return AffiliateNetwork::query()->firstOrCreate(['slug' => $slug], ['name' => $name, 'active' => true]);
    }

    /** A Pick whose own store is chewy, with the given extra attributes (Text values). */
    private function pick(string $name, array $attributes = [], string $retailerUrl = 'https://www.chewy.com/p/1'): Product
    {
        return Product::query()->create([
            'product_type_id' => $this->type->id,
            'status' => 'published',
            'attribute_data' => array_merge([
                'name' => new Text($name),
                'external_url' => new Text($retailerUrl),
                'affiliate_network_slug' => new Text('chewy'),
            ], $attributes),
        ]);
    }

    private function stored(Product $product, string $handle): ?string
    {
        return $product->refresh()->translateAttribute($handle) ?: null;
    }

    /** A save of the Pick through the admin API, with the given attributes and any other request keys. */
    private function save(Product $product, array $attributes, array $extra = []): TestResponse
    {
        return $this->putJson("/api/admin/products/{$product->id}", array_merge([
            'status' => 'published',
            'brand_id' => null,
            'attributes' => array_merge([
                'name' => 'Pick',
                'external_url' => 'https://www.chewy.com/p/1',
                'affiliate_network_slug' => 'chewy',
            ], $attributes),
        ], $extra));
    }

    public function test_a_changed_price_gets_todays_date_when_the_date_was_not_typed(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['reference_price' => '50.00', 'price_checked_date' => '2026-11-20'])->assertOk();

        $this->assertSame('2026-12-06', $this->stored($product, 'price_checked_date'));
    }

    public function test_an_unchanged_price_never_moves_the_date(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['reference_price' => '49.90', 'price_checked_date' => '2026-11-20'])->assertOk();

        $this->assertSame('2026-11-20', $this->stored($product, 'price_checked_date'));
    }

    public function test_a_formatting_only_difference_is_not_a_price_change(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['reference_price' => '$49.9', 'price_checked_date' => '2026-11-20'])->assertOk();
        $this->assertSame('2026-11-20', $this->stored($product, 'price_checked_date'));

        $this->save($product, ['reference_price' => '49.900', 'price_checked_date' => '2026-11-20'])->assertOk();
        $this->assertSame('2026-11-20', $this->stored($product, 'price_checked_date'));
    }

    public function test_a_date_the_person_typed_is_kept(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['reference_price' => '50.00', 'price_checked_date' => '2026-12-01'])->assertOk();

        $this->assertSame('2026-12-01', $this->stored($product, 'price_checked_date'));
    }

    public function test_an_emptied_price_leaves_the_date_alone(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['reference_price' => '', 'price_checked_date' => '2026-11-20'])->assertOk();

        $this->assertSame('2026-11-20', $this->stored($product, 'price_checked_date'));
    }

    public function test_a_first_price_on_a_pick_gets_todays_date(): void
    {
        $this->admin();
        $product = $this->pick('Pick');

        $this->save($product, ['reference_price' => '39.99', 'price_checked_date' => ''])->assertOk();

        $this->assertSame('2026-12-06', $this->stored($product, 'price_checked_date'));
    }

    public function test_a_request_without_the_price_keys_does_not_touch_the_date(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-20')]);

        $this->save($product, ['name' => 'Renamed'])->assertOk();

        $this->assertSame('2026-11-20', $this->stored($product, 'price_checked_date'));
        $this->assertSame('49.90', $this->stored($product, 'reference_price'));
    }

    private function merchantRow(Product $product, AffiliateNetwork $network, ?string $price, ?string $date): PickMerchant
    {
        return PickMerchant::query()->create([
            'product_id' => $product->id,
            'position' => 1,
            'affiliate_network_id' => $network->id,
            'url' => 'https://www.petsmart.com/dog/x.html',
            'price' => $price,
            'price_checked_date' => $date,
        ]);
    }

    public function test_a_changed_store_price_gets_todays_date_per_row(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $product = $this->pick('Pick');
        $row = $this->merchantRow($product, $petsmart, '40.00', '2026-11-20');

        $this->save($product, [], ['merchants' => [[
            'id' => $row->id, 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '41.00', 'price_checked_date' => '',
        ]]])->assertOk();

        $this->assertSame('2026-12-06', $row->refresh()->price_checked_date?->format('Y-m-d'));
        $this->assertSame('41.00', (string) $row->price);
    }

    public function test_a_link_change_without_a_price_change_does_not_stamp_the_store(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $product = $this->pick('Pick');
        $row = $this->merchantRow($product, $petsmart, '40.00', '2026-11-20');

        $this->save($product, [], ['merchants' => [[
            'id' => $row->id, 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/other.html', 'price' => '40.00', 'price_checked_date' => '2026-11-20',
        ]]])->assertOk();

        $this->assertSame('2026-11-20', $row->refresh()->price_checked_date?->format('Y-m-d'));
    }

    public function test_a_new_store_with_a_price_is_stamped_and_a_typed_date_is_kept(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $product = $this->pick('Pick');

        $this->save($product, [], ['merchants' => [
            ['affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '40.99', 'price_checked_date' => ''],
        ]])->assertOk();

        $this->assertSame('2026-12-06', PickMerchant::query()->where('product_id', $product->id)->value('price_checked_date')?->format('Y-m-d'));

        $this->save($product, [], ['merchants' => [
            ['id' => PickMerchant::query()->where('product_id', $product->id)->value('id'), 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '42.00', 'price_checked_date' => '2026-12-01'],
        ]])->assertOk();

        $this->assertSame('2026-12-01', PickMerchant::query()->where('product_id', $product->id)->value('price_checked_date')?->format('Y-m-d'));
    }

    public function test_the_price_check_list_has_each_non_amazon_store_with_a_price_oldest_first(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $amazon = $this->network('amazon', 'Amazon');

        $dated = $this->pick('Dated', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-01')]);
        $undated = $this->pick('Undated', ['reference_price' => new Text('30.00')]);
        $amazonMain = $this->pick('Amazon main', ['reference_price' => new Text('25.00'), 'affiliate_network_slug' => new Text('amazon')], 'https://www.amazon.com/dp/B0EXAMPLE01');
        $shop = Product::query()->create([
            'product_type_id' => $this->type->id,
            'status' => 'published',
            'attribute_data' => ['name' => new Text('Shop'), 'reference_price' => new Text('12.00')],
        ]);
        $store = $this->merchantRow($undated, $petsmart, '40.99', null);
        $this->merchantRow($undated, $amazon, '39.00', '2026-12-01');
        $this->merchantRow($dated, $petsmart, null, null);

        $rows = $this->getJson('/api/admin/products/price-checks')->assertOk()->json('data');

        // Missing dates first; the stable sort keeps a Pick's own store ahead of its other stores.
        $this->assertSame(
            [[$undated->id, null, '30.00'], [$undated->id, $store->id, '40.99'], [$dated->id, null, '49.90']],
            array_map(fn (array $row): array => [$row['product_id'], $row['merchant_id'], $row['price']], $rows),
        );
        $this->assertNull($rows[0]['price_checked_date']);
        $this->assertSame('2026-11-01', $rows[2]['price_checked_date']);
        $this->assertSame('PetSmart', $rows[1]['store_name']);
        $this->assertNotContains($amazonMain->id, array_column($rows, 'product_id'));
        $this->assertNotContains($shop->id, array_column($rows, 'product_id'));
    }

    public function test_marking_stores_checked_stamps_only_the_ones_whose_price_is_unchanged(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $amazon = $this->network('amazon', 'Amazon');
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-01')]);
        $store = $this->merchantRow($product, $petsmart, '40.99', '2026-11-01');
        $amazonStore = $this->merchantRow($product, $amazon, '39.00', null);
        $other = $this->pick('Other', ['reference_price' => new Text('10.00')]);
        $shop = Product::query()->create(['product_type_id' => $this->type->id, 'status' => 'published', 'attribute_data' => ['name' => new Text('Shop'), 'reference_price' => new Text('12.00')]]);
        $empty = $this->pick('Empty', ['reference_price' => new Text('')]);

        $response = $this->postJson('/api/admin/products/price-checks', ['items' => [
            ['product_id' => $product->id, 'merchant_id' => null, 'price' => '49.90'],
            ['product_id' => $product->id, 'merchant_id' => $store->id, 'price' => '40.99'],
            ['product_id' => $product->id, 'merchant_id' => null, 'price' => '45.00'],
            ['product_id' => $product->id, 'merchant_id' => $amazonStore->id, 'price' => '39.00'],
            ['product_id' => $product->id, 'merchant_id' => 999999, 'price' => '40.99'],
            ['product_id' => $other->id, 'merchant_id' => $store->id, 'price' => '40.99'],
            ['product_id' => $shop->id, 'merchant_id' => null, 'price' => '12.00'],
            ['product_id' => $empty->id, 'merchant_id' => null, 'price' => '10.00'],
            ['product_id' => 999998, 'merchant_id' => null, 'price' => '1.00'],
        ]])->assertOk();

        $response->assertJsonPath('stamped', 2)
            ->assertJsonPath('skipped.0.reason', 'price_changed')
            ->assertJsonPath('skipped.1.reason', 'amazon')
            ->assertJsonPath('skipped.2.reason', 'store_not_found')
            ->assertJsonPath('skipped.3.reason', 'store_not_found')
            ->assertJsonPath('skipped.4.reason', 'not_a_pick')
            ->assertJsonPath('skipped.5.reason', 'no_price')
            ->assertJsonPath('skipped.6.reason', 'product_not_found');
        $this->assertCount(7, $response->json('skipped'));

        $this->assertSame('2026-12-06', $this->stored($product, 'price_checked_date'));
        $this->assertSame('49.90', $this->stored($product, 'reference_price'));
        $this->assertSame('2026-12-06', $store->refresh()->price_checked_date?->format('Y-m-d'));
        $this->assertSame('40.99', (string) $store->price);
        $this->assertNull($amazonStore->refresh()->price_checked_date);
    }

    public function test_a_price_check_post_needs_items(): void
    {
        $this->admin();

        $this->postJson('/api/admin/products/price-checks', ['items' => []])->assertUnprocessable();
        $this->postJson('/api/admin/products/price-checks', ['items' => [['product_id' => 1, 'merchant_id' => null]]])->assertUnprocessable();
    }

    public function test_the_price_check_routes_need_the_product_permissions(): void
    {
        $customer = User::factory()->create();
        $customer->assignRole('customer');
        Sanctum::actingAs($customer);
        $this->getJson('/api/admin/products/price-checks')->assertForbidden();
        $this->postJson('/api/admin/products/price-checks', ['items' => [['product_id' => 1, 'merchant_id' => null, 'price' => '1']]])->assertForbidden();

        $support = User::factory()->create();
        $support->assignRole('Support');
        Sanctum::actingAs($support);
        $this->postJson('/api/admin/products/price-checks', ['items' => [['product_id' => 1, 'merchant_id' => null, 'price' => '1']]])->assertForbidden();

        $manager = User::factory()->create();
        $manager->assignRole('Product Manager');
        Sanctum::actingAs($manager);
        $this->getJson('/api/admin/products/price-checks')->assertOk();
        $this->postJson('/api/admin/products/price-checks', ['items' => []])->assertUnprocessable();
    }

    public function test_the_editor_saves_the_out_of_stock_day_of_the_first_store_and_a_request_without_it_keeps_it(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'out_of_stock_date' => new Text('2026-12-01')]);

        $this->save($product, ['out_of_stock_date' => '2026-12-01'])->assertOk();
        $this->assertSame('2026-12-01', $this->stored($product, 'out_of_stock_date'));

        $this->save($product, ['reference_price' => '49.90'])->assertOk();
        $this->assertSame('2026-12-01', $this->stored($product, 'out_of_stock_date'));

        $this->save($product, ['out_of_stock_date' => ''])->assertOk();
        $this->assertNull($this->stored($product, 'out_of_stock_date'));
    }

    public function test_an_out_of_stock_day_in_the_future_beyond_the_price_tolerance_is_refused(): void
    {
        $this->admin();
        $product = $this->pick('Pick');

        $this->save($product, ['out_of_stock_date' => '2026-12-07'])->assertOk();
        $this->save($product, ['out_of_stock_date' => '2026-12-08'])->assertUnprocessable();
        $this->save($product, ['out_of_stock_date' => 'not a date'])->assertUnprocessable();
    }

    public function test_the_editor_saves_the_out_of_stock_day_of_another_store_and_leaves_it_alone_when_not_sent(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $product = $this->pick('Pick');
        $row = $this->merchantRow($product, $petsmart, '40.00', '2026-11-20');

        $this->save($product, [], ['merchants' => [[
            'id' => $row->id, 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '40.00', 'price_checked_date' => '2026-11-20', 'out_of_stock_date' => '2026-12-06',
        ]]])->assertOk();
        $this->assertSame('2026-12-06', $row->refresh()->out_of_stock_date?->format('Y-m-d'));

        $this->save($product, [], ['merchants' => [[
            'id' => $row->id, 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '40.00', 'price_checked_date' => '2026-11-20',
        ]]])->assertOk();
        $this->assertSame('2026-12-06', $row->refresh()->out_of_stock_date?->format('Y-m-d'));

        $this->save($product, [], ['merchants' => [[
            'id' => $row->id, 'affiliate_network_id' => $petsmart->id, 'url' => 'https://www.petsmart.com/dog/x.html', 'price' => '40.00', 'price_checked_date' => '2026-11-20', 'out_of_stock_date' => '',
        ]]])->assertOk();
        $this->assertNull($row->refresh()->out_of_stock_date);
    }

    public function test_the_price_check_list_has_a_store_marked_out_of_stock_even_without_a_price(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $amazon = $this->network('amazon', 'Amazon');
        $product = $this->pick('Pick', ['out_of_stock_date' => new Text('2026-12-01')]);
        $store = $this->merchantRow($product, $petsmart, null, null);
        $store->update(['out_of_stock_date' => '2026-12-02']);
        $this->merchantRow($product, $amazon, null, null)->update(['out_of_stock_date' => '2026-12-02']);

        $rows = $this->getJson('/api/admin/products/price-checks')->assertOk()->json('data');

        $this->assertSame(
            [[$product->id, null, null, '2026-12-01'], [$product->id, $store->id, null, '2026-12-02']],
            array_map(fn (array $row): array => [$row['product_id'], $row['merchant_id'], $row['price'], $row['out_of_stock_date']], $rows),
        );
    }

    public function test_marking_stores_out_of_stock_sets_today_and_changes_nothing_else(): void
    {
        $this->admin();
        $petsmart = $this->network('petsmart', 'PetSmart');
        $amazon = $this->network('amazon', 'Amazon');
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-01')]);
        $store = $this->merchantRow($product, $petsmart, null, null);
        $amazonStore = $this->merchantRow($product, $amazon, '39.00', null);

        $response = $this->postJson('/api/admin/products/price-checks', ['status' => 'out_of_stock', 'items' => [
            ['product_id' => $product->id, 'merchant_id' => null, 'price' => '49.90'],
            ['product_id' => $product->id, 'merchant_id' => $store->id, 'price' => null],
            ['product_id' => $product->id, 'merchant_id' => $amazonStore->id, 'price' => '39.00'],
        ]])->assertOk();

        $response->assertJsonPath('stamped', 2)->assertJsonPath('skipped.0.reason', 'amazon');
        $this->assertSame('2026-12-06', $this->stored($product, 'out_of_stock_date'));
        $this->assertSame('2026-11-01', $this->stored($product, 'price_checked_date'));
        $this->assertSame('49.90', $this->stored($product, 'reference_price'));
        $this->assertSame('2026-12-06', $store->refresh()->out_of_stock_date?->format('Y-m-d'));
        $this->assertNull($store->price_checked_date);
        $this->assertNull($amazonStore->refresh()->out_of_stock_date);
    }

    public function test_a_checked_price_clears_the_out_of_stock_day(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90'), 'price_checked_date' => new Text('2026-11-01'), 'out_of_stock_date' => new Text('2026-12-01')]);

        $this->postJson('/api/admin/products/price-checks', ['items' => [
            ['product_id' => $product->id, 'merchant_id' => null, 'price' => '49.90'],
        ]])->assertOk()->assertJsonPath('stamped', 1);

        $this->assertSame('2026-12-06', $this->stored($product, 'price_checked_date'));
        $this->assertNull($this->stored($product, 'out_of_stock_date'));
    }

    public function test_a_price_check_without_a_price_is_still_refused_and_an_out_of_stock_mark_needs_none(): void
    {
        $this->admin();
        $product = $this->pick('Pick', ['reference_price' => new Text('49.90')]);

        $this->postJson('/api/admin/products/price-checks', ['items' => [['product_id' => $product->id, 'merchant_id' => null]]])->assertUnprocessable();
        $this->postJson('/api/admin/products/price-checks', ['status' => 'maybe', 'items' => [['product_id' => $product->id, 'merchant_id' => null]]])->assertUnprocessable();
        $this->postJson('/api/admin/products/price-checks', ['status' => 'out_of_stock', 'items' => [['product_id' => $product->id, 'merchant_id' => null]]])->assertOk()->assertJsonPath('stamped', 1);
    }
}
