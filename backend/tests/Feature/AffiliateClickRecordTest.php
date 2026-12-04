<?php

namespace Tests\Feature;

use App\Models\AffiliateClick;
use App\Models\AffiliateNetwork;
use App\Models\BlogCategory;
use App\Models\PickMerchant;
use App\Models\Post;
use App\Models\Setting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Lunar\FieldTypes\Text;
use Lunar\Models\Currency;
use Lunar\Models\Language;
use Lunar\Models\Product;
use Lunar\Models\ProductType;
use Lunar\Models\TaxClass;
use Tests\TestCase;

/** The public click report of a buy button: POST /api/affiliate/clicks, a form body sent with navigator.sendBeacon. */
class AffiliateClickRecordTest extends TestCase
{
    use RefreshDatabase;

    private const CHEWY_URL = 'https://www.chewy.com/necoichi-raised-cat-bowl/dp/123456';

    private const AMAZON_URL = 'https://www.amazon.com/rabbitgoo-example/dp/B0EXAMPLE01';

    private const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36';

    public function test_a_beacon_from_the_storefront_is_counted_although_it_carries_no_csrf_token(): void
    {
        $post = $this->comparison([['product_name' => 'Bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);
        // As in production: the storefront is a Sanctum stateful domain, and CSRF is enforced (Laravel skips it only
        // while the environment is "testing").
        config(['sanctum.stateful' => ['petposture.com']]);
        $this->app['env'] = 'production';

        $response = $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0], [
            'Origin' => 'https://petposture.com',
            'Referer' => 'https://petposture.com/',
        ]);

        $this->app['env'] = 'testing';
        $response->assertNoContent();
        $this->assertSame([], $response->headers->getCookies(), 'a click must not start a session');
        $this->assertDatabaseCount('affiliate_clicks', 1);
    }

    private function comparison(array $items, string $status = 'published', ?string $publishedAt = null): Post
    {
        $category = BlogCategory::query()->firstOrCreate(['slug' => 'guides'], ['name' => 'Guides']);
        $post = Post::create([
            'blog_category_id' => $category->id,
            'type' => Post::TYPE_COMPARISON,
            'title' => 'Bowls compared',
            'slug' => 'bowls-compared-'.uniqid(),
            'content' => '<p>content</p>',
            'author' => 'Test Author',
            'status' => $status,
            'published_at' => $publishedAt ?? now()->subDay(),
        ]);
        $post->setMeta('comparison_items', $items, 'json');
        $post->save();

        return $post;
    }

    private function click(array $body, array $headers = []): TestResponse
    {
        return $this->post('/api/affiliate/clicks', $body, ['User-Agent' => self::BROWSER, ...$headers]);
    }

    private function pick(string $slug = 'necoichi-bowl', string $status = 'published'): Product
    {
        $currency = Currency::query()->firstOrCreate(['code' => 'USD'], [
            'name' => 'US Dollar', 'exchange_rate' => 1, 'decimal_places' => 2, 'enabled' => true, 'default' => true, 'sync_prices' => false,
        ]);
        $taxClass = TaxClass::query()->firstOrCreate(['name' => 'Default Tax'], ['default' => true]);
        $type = ProductType::query()->firstOrCreate(['name' => 'Pets']);
        $language = Language::query()->firstOrCreate(['code' => 'en'], ['name' => 'English', 'default' => true]);

        $product = Product::query()->create([
            'product_type_id' => $type->id,
            'status' => $status,
            'attribute_data' => [
                'name' => new Text('Necoichi bowl'),
                'external_url' => new Text(self::CHEWY_URL),
                'affiliate_network_slug' => new Text('chewy'),
            ],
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

    private function network(string $slug): AffiliateNetwork
    {
        return AffiliateNetwork::query()->firstOrCreate(['slug' => $slug], ['name' => ucfirst($slug), 'active' => true]);
    }

    public function test_a_comparison_click_is_recorded_and_answers_204_without_a_redirect(): void
    {
        $post = $this->comparison([['product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);

        $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0], ['Referer' => 'https://petposture.com/blog/bowls-compared'])
            ->assertNoContent();

        $this->assertDatabaseCount('affiliate_clicks', 1);
        $this->assertDatabaseHas('affiliate_clicks', [
            'post_id' => $post->id,
            'product_id' => null,
            'affiliate_network_id' => $this->network('chewy')->id,
            'product_name' => 'Necoichi bowl',
            'target_url' => self::CHEWY_URL,
            'referrer' => 'https://petposture.com/blog/bowls-compared',
        ]);
    }

    public function test_the_target_comes_from_the_server_and_never_from_the_request(): void
    {
        $post = $this->comparison([['product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);

        $this->click([
            'kind' => 'comparison', 'post' => $post->id, 'item' => 0,
            'url' => 'https://evil.example/steal', 'target_url' => 'https://evil.example/steal',
        ])->assertNoContent();

        $this->assertDatabaseHas('affiliate_clicks', ['target_url' => self::CHEWY_URL]);
        $this->assertDatabaseMissing('affiliate_clicks', ['target_url' => 'https://evil.example/steal']);
    }

    public function test_a_long_referrer_and_product_name_are_cut_to_their_column_size(): void
    {
        $post = $this->comparison([['product_name' => str_repeat('N', 300), 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);

        $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0], ['Referer' => 'https://petposture.com/'.str_repeat('r', 400)])
            ->assertNoContent();

        $click = AffiliateClick::query()->sole();
        $this->assertSame(255, mb_strlen($click->product_name));
        $this->assertSame(255, mb_strlen($click->referrer));
    }

    public function test_a_crawler_that_says_what_it_is_gets_204_but_is_not_counted(): void
    {
        $post = $this->comparison([['product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);

        $this->post('/api/affiliate/clicks', ['kind' => 'comparison', 'post' => $post->id, 'item' => 0], [
            'User-Agent' => 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        ])->assertNoContent();

        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_an_unknown_draft_scheduled_or_item_less_comparison_is_not_found(): void
    {
        $item = ['product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL];
        $draft = $this->comparison([$item], status: 'draft');
        $scheduled = $this->comparison([$item], publishedAt: now()->addDay()->toDateTimeString());
        $live = $this->comparison([$item]);

        $this->click(['kind' => 'comparison', 'post' => 999999, 'item' => 0])->assertNotFound();
        $this->click(['kind' => 'comparison', 'post' => $draft->id, 'item' => 0])->assertNotFound();
        $this->click(['kind' => 'comparison', 'post' => $scheduled->id, 'item' => 0])->assertNotFound();
        $this->click(['kind' => 'comparison', 'post' => $live->id, 'item' => 5])->assertNotFound();

        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_a_comparison_item_whose_link_is_not_a_public_address_is_not_found(): void
    {
        $post = $this->comparison([['product_name' => 'Local', 'retailer' => 'chewy', 'affiliate_url' => 'http://127.0.0.1:8001/x']]);

        $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0])->assertNotFound();
        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_a_pick_click_is_recorded_against_the_product_and_answers_204(): void
    {
        $product = $this->pick();

        $this->click(['kind' => 'pick', 'slug' => 'necoichi-bowl'])->assertNoContent();

        $this->assertDatabaseHas('affiliate_clicks', [
            'post_id' => null,
            'product_id' => $product->id,
            'target_url' => self::CHEWY_URL,
            'product_name' => 'Necoichi bowl',
        ]);
    }

    public function test_a_pick_click_for_another_store_records_that_store_and_its_link(): void
    {
        $product = $this->pick();
        $amazon = $this->network('amazon');
        $merchant = PickMerchant::create([
            'product_id' => $product->id, 'position' => 1, 'affiliate_network_id' => $amazon->id, 'url' => self::AMAZON_URL,
        ]);

        $this->click(['kind' => 'pick', 'slug' => 'necoichi-bowl', 'merchant' => $merchant->id])->assertNoContent();

        $this->assertDatabaseHas('affiliate_clicks', [
            'product_id' => $product->id,
            'affiliate_network_id' => $amazon->id,
            'target_url' => self::AMAZON_URL,
        ]);
    }

    public function test_a_pick_click_for_a_variant_records_the_variant_link_when_it_belongs_to_the_product(): void
    {
        $product = $this->pick();
        $variantLink = 'https://www.chewy.com/black/dp/2';
        $variant = $product->variants()->first();
        $variant->attribute_data = ['external_url' => new Text($variantLink)];
        $variant->save();

        $this->click(['kind' => 'pick', 'slug' => 'necoichi-bowl', 'variant' => $variant->id])->assertNoContent();
        $this->assertDatabaseHas('affiliate_clicks', ['target_url' => $variantLink]);

        // a variant of another product is not this product's link: the product's own link is counted instead
        $this->click(['kind' => 'pick', 'slug' => 'necoichi-bowl', 'variant' => 999999])->assertNoContent();
        $this->assertDatabaseHas('affiliate_clicks', ['target_url' => self::CHEWY_URL]);
    }

    public function test_an_unknown_or_unpublished_pick_is_not_found(): void
    {
        $this->pick('draft-bowl', status: 'draft');

        $this->click(['kind' => 'pick', 'slug' => 'does-not-exist'])->assertNotFound();
        $this->click(['kind' => 'pick', 'slug' => 'draft-bowl'])->assertNotFound();
        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_an_unknown_kind_or_a_missing_target_is_refused(): void
    {
        $this->click(['kind' => 'redirect', 'url' => self::CHEWY_URL])->assertUnprocessable();
        $this->click(['kind' => 'comparison'])->assertUnprocessable();
        $this->click(['kind' => 'pick'])->assertUnprocessable();
        $this->assertDatabaseCount('affiliate_clicks', 0);
    }

    public function test_the_buttons_report_is_limited_per_visitor_address(): void
    {
        $post = $this->comparison([['product_name' => 'Necoichi bowl', 'retailer' => 'chewy', 'affiliate_url' => self::CHEWY_URL]]);

        for ($i = 0; $i < 60; $i++) {
            $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0])->assertNoContent();
        }

        $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0])->assertStatus(429);
        $this->assertDatabaseCount('affiliate_clicks', 60);
    }

    public function test_a_click_on_an_amazon_item_records_the_tagged_link(): void
    {
        $this->setTag('petposture-20');
        $post = $this->comparison([['product_name' => 'Rabbitgoo', 'retailer' => 'amazon', 'affiliate_url' => 'https://www.amazon.com/dp/B0EXAMPLE01?tag=old-20&th=1']]);

        $this->click(['kind' => 'comparison', 'post' => $post->id, 'item' => 0])->assertNoContent();

        $this->assertDatabaseHas('affiliate_clicks', ['target_url' => 'https://www.amazon.com/dp/B0EXAMPLE01?th=1&tag=petposture-20']);
    }

    private function setTag(string $tag): void
    {
        Setting::set('amazon_associate_tag', $tag, 'string', 'general');
    }
}
