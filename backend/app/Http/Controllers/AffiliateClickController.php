<?php

namespace App\Http\Controllers;

use App\Models\AffiliateClick;
use App\Models\AffiliateNetwork;
use App\Models\Post;
use App\Support\AmazonAssociates;
use App\Support\PickMerchants;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Lunar\Models\Product;

class AffiliateClickController extends Controller
{
    /**
     * User agents of crawlers that say what they are: they are redirected like anyone else but not counted. A bot that
     * poses as a browser cannot be told apart here. "Cubot" is a phone maker, and the Facebook, Instagram and
     * Pinterest in-app browsers are readers, so only their crawlers are matched.
     */
    private const SELF_DECLARED_BOT = '/(?<!cu)bot\b|crawl|spider|slurp|webindexer|facebookexternalhit|meta-external|mediapartners-google|google-inspectiontool|googleother/i';

    /** The column sizes of affiliate_clicks: longer values are cut to fit rather than failing the insert. */
    private const PRODUCT_NAME_MAX = 255;

    private const REFERRER_MAX = 255;

    private const TARGET_URL_MAX = 2048;

    /**
     * The old link of a comparison item (kept so links already published keep working): counted, then redirected.
     * Counting and redirecting use the same target as the buttons do, so the count and the destination always agree.
     */
    public function redirect(Request $request, Post $post, int $item): RedirectResponse
    {
        $target = $this->comparisonTarget($post, $item);

        abort_unless($target !== null, 404);

        $this->countClick($request, $target);

        return redirect()->away($target['target_url']);
    }

    /** A click on a Pick's "Buy on ..." button (the old link): record it, then send the reader to the retailer. */
    public function redirectPick(Request $request, string $slug): RedirectResponse
    {
        $product = $this->publishedProduct($slug);

        // The button of one of the other stores (?merchant=<id>): its own link and its own network, never the first
        // retailer's link as a fallback. Without a valid store there is nowhere to send the reader. ?retailer=second is
        // the older form of the same thing, kept so links and cached pages that already carry it keep working: it means
        // the first of the other stores.
        $merchantId = $request->query('merchant');

        if ($request->query('retailer') === 'second' || is_numeric($merchantId)) {
            $target = $this->merchantTarget($product, is_numeric($merchantId) ? (int) $merchantId : null);
        } else {
            $target = $this->productTarget($product, $request->query('variant'));
        }

        abort_unless($target !== null, 404);

        $this->countClick($request, $target);

        return redirect()->away($target['target_url']);
    }

    /**
     * Where an old /go link of this site leads, or null when it leads nowhere. Used to replace such links found in
     * stored HTML; nothing is counted.
     *
     * @param  array<string, mixed>  $query
     */
    public function destinationOf(string $path, array $query): ?string
    {
        if (preg_match('#^/go/pick/([^/]+)/?$#', $path, $match)) {
            $product = $this->findPublishedProduct(rawurldecode($match[1]));

            if ($product === null) {
                return null;
            }

            $merchantId = is_numeric($query['merchant'] ?? null) ? (int) $query['merchant'] : null;
            $target = $merchantId !== null || ($query['retailer'] ?? null) === 'second'
                ? $this->merchantTarget($product, $merchantId)
                : $this->productTarget($product, $query['variant'] ?? null);

            return $target['target_url'] ?? null;
        }

        if (preg_match('#^/go/(\d+)/(\d+)/?$#', $path, $match)) {
            $post = Post::query()->live()->find((int) $match[1]);

            return $post ? ($this->comparisonTarget($post, (int) $match[2])['target_url'] ?? null) : null;
        }

        return null;
    }

    /**
     * The click report of the public buttons: a POST with a form body (navigator.sendBeacon), so it needs no preflight.
     * The target link is looked up here from the post or Pick, never taken from the request. Always 204 when the post
     * or Pick exists; a bot is not counted, as on the old links.
     */
    public function record(Request $request): Response
    {
        $validated = $request->validate([
            'kind' => ['required', Rule::in(['comparison', 'pick'])],
            'post' => ['required_if:kind,comparison', 'integer'],
            'item' => ['required_if:kind,comparison', 'integer', 'min:0'],
            'slug' => ['required_if:kind,pick', 'string', 'max:255'],
            'merchant' => ['nullable', 'integer'],
            'variant' => ['nullable', 'integer'],
        ]);

        if ($validated['kind'] === 'comparison') {
            $post = Post::query()->live()->find((int) $validated['post']);
            $target = $post ? $this->comparisonTarget($post, (int) $validated['item']) : null;
        } else {
            $product = $this->publishedProduct((string) $validated['slug']);
            $target = isset($validated['merchant'])
                ? $this->merchantTarget($product, (int) $validated['merchant'])
                : $this->productTarget($product, $validated['variant'] ?? null);
        }

        abort_unless($target !== null, 404);

        $this->countClick($request, $target);

        return response()->noContent();
    }

    /**
     * @return array{post_id: ?int, product_id: ?int, affiliate_network_id: ?int, product_name: ?string, target_url: string}|null
     */
    private function comparisonTarget(Post $post, int $index): ?array
    {
        $item = collect($post->getAllMeta()->get('comparison_items', []))->values()->get($index);
        $url = AmazonAssociates::forVisitors($item['affiliate_url'] ?? null);

        if (! is_array($item) || $url === null) {
            return null;
        }

        $network = AffiliateNetwork::where('slug', $item['retailer'] ?? null)->first();

        return [
            'post_id' => $post->id,
            'product_id' => null,
            'affiliate_network_id' => $network?->id,
            'product_name' => $item['product_name'] ?? null,
            'target_url' => $url,
        ];
    }

    /** A Pick's first store: a variant's own retailer page when it has one, otherwise the product's. */
    private function productTarget(Product $product, mixed $variantId): ?array
    {
        // A variant of this product may have its own retailer page (e.g. another colour). A missing, unknown or
        // foreign variant id, or one without its own link, falls back to the product's link.
        $variant = is_numeric($variantId)
            ? $product->variants()->whereKey((int) $variantId)->with('values')->first()
            : null;

        $url = ($variant ? AmazonAssociates::forVisitors($variant->translateAttribute('external_url')) : null)
            ?? AmazonAssociates::forVisitors($product->translateAttribute('external_url'));

        if ($url === null) {
            return null;
        }

        $variantLabel = $variant ? $variant->values->map(fn ($value) => $value->translate('name'))->implode(', ') : '';

        $networkSlug = trim((string) $product->translateAttribute('affiliate_network_slug'));
        $network = $networkSlug === '' ? null : AffiliateNetwork::where('slug', $networkSlug)->first();

        return [
            'post_id' => null,
            'product_id' => $product->id,
            'affiliate_network_id' => $network?->id,
            'product_name' => (string) $product->translateAttribute('name').($variantLabel !== '' ? " ({$variantLabel})" : ''),
            'target_url' => $url,
        ];
    }

    /** Another store of a Pick, by its id (or the first of them when there is no id). */
    private function merchantTarget(Product $product, ?int $merchantId): ?array
    {
        $merchants = PickMerchants::of($product);
        $merchant = $merchantId === null ? $merchants->first() : $merchants->firstWhere('id', $merchantId);

        if ($merchant === null) {
            return null;
        }

        return [
            'post_id' => null,
            'product_id' => $product->id,
            'affiliate_network_id' => $merchant->network->id,
            'product_name' => (string) $product->translateAttribute('name'),
            'target_url' => AmazonAssociates::forVisitors($merchant->url),
        ];
    }

    private function publishedProduct(string $slug): Product
    {
        $product = $this->findPublishedProduct($slug);

        abort_unless($product, 404);

        return $product;
    }

    private function findPublishedProduct(string $slug): ?Product
    {
        return Product::query()
            ->where('status', 'published')
            ->whereHas('urls', fn ($query) => $query->where('slug', $slug))
            ->first();
    }

    /** Records the click unless the visitor is a crawler that says what it is. */
    private function countClick(Request $request, array $target): void
    {
        if ($this->isSelfDeclaredBot($request)) {
            return;
        }

        AffiliateClick::create([
            'post_id' => $target['post_id'],
            'product_id' => $target['product_id'],
            'affiliate_network_id' => $target['affiliate_network_id'],
            'product_name' => $this->truncate($target['product_name'], self::PRODUCT_NAME_MAX),
            'target_url' => $this->truncate($target['target_url'], self::TARGET_URL_MAX),
            'referrer' => $this->truncate($request->headers->get('referer'), self::REFERRER_MAX),
        ]);
    }

    private function truncate(?string $value, int $max): ?string
    {
        return $value === null ? null : mb_substr($value, 0, $max);
    }

    private function isSelfDeclaredBot(Request $request): bool
    {
        return preg_match(self::SELF_DECLARED_BOT, (string) $request->userAgent()) === 1;
    }
}
