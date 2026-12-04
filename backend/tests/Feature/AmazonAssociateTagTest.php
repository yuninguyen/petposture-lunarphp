<?php

namespace Tests\Feature;

use App\Models\AffiliateNetwork;
use App\Models\BlogCategory;
use App\Models\PickMerchant;
use App\Models\Post;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Lunar\FieldTypes\Text;
use Lunar\Models\Currency;
use Lunar\Models\Language;
use Lunar\Models\Product;
use Lunar\Models\ProductType;
use Lunar\Models\TaxClass;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AmazonAssociateTagTest extends TestCase
{
    use RefreshDatabase;

    private const TAG = 'petposture-20';

    /** The day every check in this file is made on: the fixtures' 2026-11-14 dates are then stale, 2026-12-03 and later fresh. */
    private const TODAY = '2026-12-05 12:00:00';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(self::TODAY);
        Role::firstOrCreate(['name' => 'admin', 'guard_name' => 'web']);
        $admin = User::factory()->create();
        $admin->assignRole('admin');
        Sanctum::actingAs($admin);
        AffiliateNetwork::query()->firstOrCreate(['slug' => 'amazon'], ['name' => 'Amazon', 'active' => true]);
        AffiliateNetwork::query()->firstOrCreate(['slug' => 'chewy'], ['name' => 'Chewy', 'active' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public static function invalidTags(): array
    {
        return [['petposture'], ['petposture-2'], ['pet_posture-20'], ['-20'], ['petposture-2x'], ['<script>-20']];
    }

    #[DataProvider('invalidTags')]
    public function test_the_admin_refuses_a_tag_that_is_not_letters_digits_hyphens_and_two_digits(string $tag): void
    {
        $this->putJson('/api/admin/settings/general', ['amazon_associate_tag' => $tag])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('amazon_associate_tag');

        $this->assertDatabaseMissing('settings', ['key' => 'amazon_associate_tag']);
    }

    public function test_the_admin_saves_a_valid_tag_and_an_empty_one_clears_it(): void
    {
        $this->putJson('/api/admin/settings/general', ['amazon_associate_tag' => self::TAG])
            ->assertOk()
            ->assertJsonPath('data.amazon_associate_tag', self::TAG);
        $this->assertSame(self::TAG, Setting::get('amazon_associate_tag'));

        $this->putJson('/api/admin/settings/general', ['amazon_associate_tag' => ''])->assertOk();
        $this->assertNull(Setting::get('amazon_associate_tag'));
    }

    public function test_the_public_settings_say_only_whether_the_tag_is_set(): void
    {
        $this->getJson('/api/settings')->assertOk()->assertJsonPath('data.affiliate.amazon_associate_tag_set', false);

        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');

        $this->getJson('/api/settings')->assertOk()
            ->assertJsonPath('data.affiliate.amazon_associate_tag_set', true)
            ->assertJsonMissingPath('data.affiliate.amazon_associate_tag');
    }

    public function test_a_comparison_price_is_sent_with_its_date_only_for_a_retailer_that_is_not_amazon_and_a_rating_never(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $post = $this->comparison([
            [
                'product_name' => 'Rabbitgoo harness', 'retailer' => 'amazon', 'price_display' => '39.99', 'price_cents' => 3999,
                'rating' => 4.5, 'affiliate_url' => 'https://www.amazon.com/dp/B0EXAMPLE01?tag=someone-else-21&th=1',
                'metadata' => ['source_url' => 'https://www.amazon.com/dp/B0EXAMPLE01', 'checked_at' => '2026-12-04T10:00:00Z'],
            ],
            [
                'product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'price_display' => '64.99', 'price_cents' => 6499,
                'rating' => 4.0, 'affiliate_url' => 'https://www.chewy.com/dp/123',
                'metadata' => ['source_url' => 'https://www.chewy.com/dp/123', 'checked_at' => '2026-12-04T10:00:00Z'],
            ],
        ]);

        $items = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.comparison.items');

        // The Associate tag still applies to the Amazon link, and the link of the other retailer is served as typed.
        $this->assertSame('https://www.amazon.com/dp/B0EXAMPLE01?th=1&tag=petposture-20', $items[0]['affiliate_url']);
        $this->assertSame('https://www.chewy.com/dp/123', $items[1]['affiliate_url']);

        // Amazon: neither its price nor its date is sent, even with a fresh date
        $this->assertNull($items[0]['price_display']);
        $this->assertNull($items[0]['price_cents']);
        $this->assertArrayNotHasKey('metadata', $items[0]);

        // Another retailer with a fresh date: the price and the date it was checked are sent, never the page it came from
        $this->assertSame('64.99', $items[1]['price_display']);
        $this->assertSame(6499, $items[1]['price_cents']);
        $this->assertSame(['checked_at' => '2026-12-04T10:00:00Z'], $items[1]['metadata']);

        foreach ($items as $item) {
            $this->assertNull($item['rating']);
            $this->assertArrayNotHasKey('redirect_url', $item);
        }
    }

    public function test_a_comparison_price_of_any_retailer_is_hidden_without_a_date_or_with_a_stale_one(): void
    {
        $post = $this->comparison([
            ['product_name' => 'No date', 'retailer' => 'chewy', 'price_display' => '10', 'price_cents' => 1000, 'affiliate_url' => 'https://www.chewy.com/dp/1'],
            ['product_name' => 'Stale', 'retailer' => 'chewy', 'price_display' => '11', 'price_cents' => 1100, 'affiliate_url' => 'https://www.chewy.com/dp/2',
                'metadata' => ['checked_at' => '2026-11-27T10:00:00Z']],
            ['product_name' => 'Future', 'retailer' => 'chewy', 'price_display' => '12', 'price_cents' => 1200, 'affiliate_url' => 'https://www.chewy.com/dp/3',
                'metadata' => ['checked_at' => '2026-12-07T10:00:00Z']],
        ]);

        $items = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.comparison.items');

        foreach ($items as $item) {
            $this->assertNull($item['price_display'], $item['product_name']);
            $this->assertNull($item['price_cents'], $item['product_name']);
            $this->assertArrayNotHasKey('metadata', $item);
        }
    }

    public function test_an_amazon_store_of_another_domain_or_a_lookalike_is_not_tagged_and_shows_no_figures(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $post = $this->comparison([
            ['product_name' => 'UK', 'retailer' => 'chewy', 'price_display' => '20', 'affiliate_url' => 'https://www.amazon.co.uk/dp/B0'],
            ['product_name' => 'Lookalike', 'retailer' => 'chewy', 'price_display' => '21', 'affiliate_url' => 'https://amazon.com.example.net/dp/B0'],
        ]);

        $items = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.comparison.items');

        // Neither link is one this tag applies to, and neither typed-in price is sent.
        $this->assertSame('https://www.amazon.co.uk/dp/B0', $items[0]['affiliate_url']);
        $this->assertNull($items[0]['price_display']);
        $this->assertSame('https://amazon.com.example.net/dp/B0', $items[1]['affiliate_url']);
        $this->assertNull($items[1]['price_display']);
    }

    public function test_without_a_tag_an_amazon_link_is_served_as_it_was_typed_but_its_price_is_still_hidden(): void
    {
        $post = $this->comparison([[
            'product_name' => 'Rabbitgoo', 'retailer' => 'amazon', 'price_display' => '39.99', 'price_cents' => 3999,
            'affiliate_url' => 'https://www.amazon.com/dp/B0EXAMPLE01?th=1',
        ]]);

        $item = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.comparison.items.0');

        $this->assertSame('https://www.amazon.com/dp/B0EXAMPLE01?th=1', $item['affiliate_url']);
        $this->assertNull($item['price_display']);
    }

    public function test_the_admin_editor_still_gets_the_stored_link_and_figures_untouched(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $post = $this->comparison([[
            'product_name' => 'Rabbitgoo harness', 'retailer' => 'amazon', 'price_display' => '39.99', 'price_cents' => 3999,
            'rating' => 4.5, 'affiliate_url' => 'https://www.amazon.com/dp/B0EXAMPLE01',
            'metadata' => ['source_url' => 'https://www.amazon.com/dp/B0EXAMPLE01', 'checked_at' => '2026-11-14T10:00:00Z'],
        ]]);

        $item = $this->getJson("/api/admin/posts/{$post->id}")->assertOk()->json('data.comparison.items.0');

        // The editor must show, and on save write back, exactly what was typed: no tag, no hidden figures.
        $this->assertSame('https://www.amazon.com/dp/B0EXAMPLE01', $item['affiliate_url']);
        $this->assertSame('39.99', $item['price_display']);
        $this->assertSame(3999, $item['price_cents']);
        $this->assertSame(4.5, $item['rating']);
        $this->assertSame('2026-11-14T10:00:00Z', $item['metadata']['checked_at']);
    }

    public function test_a_comparison_link_that_is_not_public_is_not_served(): void
    {
        $post = $this->comparison([[
            'product_name' => 'Local', 'retailer' => 'chewy', 'price_display' => '5', 'affiliate_url' => 'http://127.0.0.1:8001/go/x',
        ]]);

        $item = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.comparison.items.0');

        $this->assertNull($item['affiliate_url']);
    }

    public function test_a_pick_on_amazon_gets_the_tag_and_no_price_or_check_date_but_keeps_our_review_average(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick(['external_url' => 'https://www.amazon.com/dp/B0EXAMPLE01', 'affiliate_network_slug' => 'amazon', 'reference_price' => '39.99', 'price_checked_date' => '2026-11-21']);

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0');

        $this->assertSame('https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20', $pick['pick']['url']);
        $this->assertNull($pick['pick']['referencePrice']);
        $this->assertNull($pick['pick']['priceCheckedDate']);
        // Our own review average is not Amazon data, so it stays.
        $this->assertSame(0.0, (float) $pick['rating']);
        // Neither the typed-in Amazon price nor the Lunar price of the Pick (22.71) is sent anywhere.
        $this->assertNull($pick['price']);
        $this->assertNull($pick['comparePrice']);
        $this->assertNull($pick['variants'][0]['price']);
        $this->assertStringNotContainsString('39.99', json_encode($pick));
        $this->assertStringNotContainsString('22.71', json_encode($pick));
    }

    public function test_a_pick_on_another_store_sends_no_product_price_while_its_checked_date_is_stale(): void
    {
        $this->pick();

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0');

        // The Lunar price of a Pick (22.71) is a manual entry like any other affiliate figure: with a stale date it is not sent.
        $this->assertNull($pick['price']);
        $this->assertNull($pick['comparePrice']);
        $this->assertNull($pick['variants'][0]['price']);
        $this->assertNull($pick['variants'][0]['comparePrice']);
        $this->assertStringNotContainsString('22.71', json_encode($pick));
    }

    public function test_an_amazon_short_link_counts_as_amazon_and_is_not_tagged(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick(['external_url' => 'https://amzn.to/3abcdef', 'affiliate_network_slug' => '']);

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0.pick');

        $this->assertSame('https://amzn.to/3abcdef', $pick['url']);
        $this->assertNull($pick['referencePrice']);
    }

    public function test_saving_another_general_setting_keeps_the_tag(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');

        $this->putJson('/api/admin/settings/general', ['shop_name' => 'Renamed'])
            ->assertOk()
            ->assertJsonPath('data.amazon_associate_tag', self::TAG);

        $this->assertSame(self::TAG, Setting::get('amazon_associate_tag'));
    }

    public function test_changing_the_tag_changes_the_served_links_at_once_even_with_the_product_list_cached(): void
    {
        $this->pick(['external_url' => 'https://www.amazon.com/dp/B0EXAMPLE01', 'affiliate_network_slug' => 'amazon']);
        $this->getJson('/api/products')->assertJsonPath('data.0.pick.url', 'https://www.amazon.com/dp/B0EXAMPLE01');

        $this->putJson('/api/admin/settings/general', ['amazon_associate_tag' => self::TAG])->assertOk();

        $this->getJson('/api/products')->assertJsonPath('data.0.pick.url', 'https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20');
    }

    public function test_links_stored_in_an_article_become_direct_tagged_sponsored_links(): void
    {
        config(['app.url' => 'https://api.petposture.com', 'app.frontend_url' => 'https://petposture.com']);
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick();
        $post = $this->comparison([['product_name' => 'Bowl', 'retailer' => 'chewy', 'affiliate_url' => 'https://www.chewy.com/dp/123']]);
        $stored = '<p><a href="https://www.amazon.com/dp/RAW1?tag=other-21&amp;th=1" rel="noopener noreferrer" target="_blank">a</a> '
            ."<a class=\"pp-cta-primary\" href=\"https://api.petposture.com/go/{$post->id}/0\">b</a> "
            .'<a href="/go/pick/necoichi-bowl">c</a> <a href="http://127.0.0.1:8001/go/pick/necoichi-bowl">d</a> '
            .'<a href="/go/pick/gone">e</a> <a href="/dogs/pug">f</a> <a href="https://www.priorpet.com/x" rel="noopener noreferrer">g</a></p>';
        $post->update(['content' => $stored]);

        $content = $this->getJson("/api/posts/{$post->slug}")->assertOk()->json('data.content');

        $sponsored = 'rel="sponsored nofollow noopener" target="_blank"';
        $this->assertSame(
            '<p><a href="https://www.amazon.com/dp/RAW1?th=1&amp;tag=petposture-20" '.$sponsored.'>a</a> '
            .'<a href="https://www.chewy.com/dp/123" '.$sponsored.' class="pp-cta-primary">b</a> '
            .'<a href="https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456" '.$sponsored.'>c</a> '
            .'<a href="https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456" '.$sponsored.'>d</a> '
            .'<a>e</a> <a href="/dogs/pug">f</a> <a href="https://www.priorpet.com/x" rel="noopener noreferrer">g</a></p>',
            $content,
        );
        // The editor still gets what was typed.
        $this->getJson("/api/admin/posts/{$post->id}")->assertOk()->assertJsonPath('data.content', $post->fresh()->content);
        $this->assertStringContainsString('/go/pick/necoichi-bowl', $post->fresh()->content);
        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_a_pick_on_another_store_with_a_stale_date_sends_no_reference_price_and_gets_no_tag_but_keeps_our_review_average(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick();

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0');

        $this->assertSame('https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456', $pick['pick']['url']);
        $this->assertNull($pick['pick']['referencePrice']);
        $this->assertNull($pick['pick']['priceCheckedDate']);
        // Our own review average is not retailer data, so it stays.
        $this->assertSame(0.0, (float) $pick['rating']);
    }

    public function test_a_pick_on_another_store_with_a_fresh_date_sends_its_price_and_date_and_no_tag(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick(['reference_price' => '49.96', 'price_checked_date' => '2026-12-03']);

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0.pick');

        $this->assertSame('https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456', $pick['url']);
        $this->assertSame(49.96, $pick['referencePrice']);
        $this->assertSame('2026-12-03', $pick['priceCheckedDate']);
    }

    public function test_an_amazon_store_of_a_pick_gets_the_tag_and_no_price_or_check_date(): void
    {
        Setting::set('amazon_associate_tag', self::TAG, 'string', 'general');
        $this->pick(['affiliate_network_slug' => 'chewy', 'reference_price' => '49.96', 'price_checked_date' => '2026-11-14']);
        $product = Product::query()->sole();
        PickMerchant::create([
            'product_id' => $product->id, 'position' => 1, 'affiliate_network_id' => AffiliateNetwork::query()->where('slug', 'amazon')->value('id'),
            'url' => 'https://www.amazon.com/dp/B0EXAMPLE01', 'price' => 42.5, 'price_checked_date' => '2026-11-18',
        ]);

        $pick = $this->getJson('/api/products?per_page=100')->assertOk()->json('data.0.pick');

        $this->assertSame('amazon', $pick['merchants'][0]['retailer']);
        $this->assertSame('https://www.amazon.com/dp/B0EXAMPLE01?tag=petposture-20', $pick['merchants'][0]['url']);
        $this->assertNull($pick['merchants'][0]['price']);
        $this->assertNull($pick['merchants'][0]['priceCheckedDate']);
    }

    private function comparison(array $items): Post
    {
        $category = BlogCategory::query()->firstOrCreate(['slug' => 'guides'], ['name' => 'Guides']);
        $post = Post::create([
            'blog_category_id' => $category->id,
            'type' => Post::TYPE_COMPARISON,
            'title' => 'Bowls compared',
            'slug' => 'bowls-compared',
            'content' => '<p>content</p>',
            'author' => 'Test Author',
            'status' => 'published',
            'published_at' => now()->subDay(),
        ]);
        $post->setMeta('comparison_items', $items, 'json');
        $post->save();

        return $post;
    }

    private function pick(array $fields = []): Product
    {
        $currency = Currency::query()->firstOrCreate(['code' => 'USD'], [
            'name' => 'US Dollar', 'exchange_rate' => 1, 'decimal_places' => 2, 'enabled' => true, 'default' => true, 'sync_prices' => false,
        ]);
        $taxClass = TaxClass::query()->firstOrCreate(['name' => 'Default Tax'], ['default' => true]);
        $type = ProductType::query()->firstOrCreate(['name' => 'Pets']);
        $language = Language::query()->firstOrCreate(['code' => 'en'], ['name' => 'English', 'default' => true]);

        $defaults = [
            'name' => 'Necoichi bowl',
            'external_url' => 'https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456',
            'affiliate_network_slug' => 'chewy',
            'reference_price' => '49.96',
            'price_checked_date' => '2026-11-14',
        ];
        $attributes = [];
        foreach (array_merge($defaults, $fields) as $handle => $value) {
            $attributes[$handle] = new Text($value);
        }

        $product = Product::query()->create(['product_type_id' => $type->id, 'status' => 'published', 'attribute_data' => $attributes]);
        $product->urls()->delete();
        $product->urls()->create(['language_id' => $language->id, 'slug' => 'necoichi-bowl', 'default' => true]);
        $variant = $product->variants()->create([
            'tax_class_id' => $taxClass->id, 'sku' => 'SKU-1', 'stock' => 5, 'backorder' => 0,
            'purchasable' => 'always', 'unit_quantity' => 1, 'min_quantity' => 1, 'quantity_increment' => 1,
            'shippable' => true, 'attribute_data' => [],
        ]);
        $variant->prices()->create(['currency_id' => $currency->id, 'customer_group_id' => null, 'min_quantity' => 1, 'price' => 2271]);

        return $product;
    }
}
