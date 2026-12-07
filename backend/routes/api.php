<?php

use App\Http\Controllers\AffiliateClickController;
use App\Http\Controllers\Api\Admin\ActivityLogController;
use App\Http\Controllers\Api\Admin\AdminSettingsController;
use App\Http\Controllers\Api\Admin\AffiliateNetworkController;
use App\Http\Controllers\Api\Admin\AffiliateNetworkManagementController;
use App\Http\Controllers\Api\Admin\AffiliateReportController;
use App\Http\Controllers\Api\Admin\AiSeoController;
use App\Http\Controllers\Api\Admin\BlogCategoryController;
use App\Http\Controllers\Api\Admin\BlogTagController;
use App\Http\Controllers\Api\Admin\BrandController as AdminBrandController;
use App\Http\Controllers\Api\Admin\CollectionController;
use App\Http\Controllers\Api\Admin\CollectionGroupController;
use App\Http\Controllers\Api\Admin\CustomerController;
use App\Http\Controllers\Api\Admin\CustomFieldController;
use App\Http\Controllers\Api\Admin\DashboardConversionController;
use App\Http\Controllers\Api\Admin\DashboardSalesController;
use App\Http\Controllers\Api\Admin\DiscountController;
use App\Http\Controllers\Api\Admin\GoalsController;
use App\Http\Controllers\Api\Admin\InstagramConnectionController;
use App\Http\Controllers\Api\Admin\InstagramPostController;
use App\Http\Controllers\Api\Admin\InstagramPublishController;
use App\Http\Controllers\Api\Admin\MediaController;
use App\Http\Controllers\Api\Admin\MediaLibraryController;
use App\Http\Controllers\Api\Admin\NotificationController;
use App\Http\Controllers\Api\Admin\PageController;
use App\Http\Controllers\Api\Admin\PaymentMethodController;
use App\Http\Controllers\Api\Admin\PinterestConnectionController;
use App\Http\Controllers\Api\Admin\PinterestPinController;
use App\Http\Controllers\Api\Admin\ProductAssociationController;
use App\Http\Controllers\Api\Admin\ProductController as AdminProductController;
use App\Http\Controllers\Api\Admin\ProductImportController as AdminProductImportController;
use App\Http\Controllers\Api\Admin\ProductOptionController;
use App\Http\Controllers\Api\Admin\ProductTypeController;
use App\Http\Controllers\Api\Admin\ProductVariantController as AdminProductVariantController;
use App\Http\Controllers\Api\Admin\ProfileController;
use App\Http\Controllers\Api\Admin\ReviewController as AdminReviewController;
use App\Http\Controllers\Api\Admin\RoleController;
use App\Http\Controllers\Api\Admin\SecureSettingsController;
use App\Http\Controllers\Api\Admin\SeoSocialController;
use App\Http\Controllers\Api\Admin\SessionController;
use App\Http\Controllers\Api\Admin\ShippingMethodController;
use App\Http\Controllers\Api\Admin\SystemUserController;
use App\Http\Controllers\Api\Admin\UserController;
use App\Http\Controllers\Api\AfterShipWebhookController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BrandController;
use App\Http\Controllers\Api\BreedController;
use App\Http\Controllers\Api\CartController;
use App\Http\Controllers\Api\CheckoutController;
use App\Http\Controllers\Api\CommentController;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\ContentController;
use App\Http\Controllers\Api\InstagramMediaController;
use App\Http\Controllers\Api\NewsletterController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Controllers\Api\PostController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ReturnRequestController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\SiteMediaController;
use App\Http\Controllers\Api\SolutionController;
use App\Http\Controllers\Api\UserAddressController;
use App\Http\Controllers\Api\WishlistController;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

// Health check — used by uptime monitors and CI readiness probes
Route::get('/health', function () {
    $allOk = true;

    // Database
    try {
        DB::connection()->getPdo();
    } catch (Exception $e) {
        $allOk = false;
    }

    // Cache
    try {
        Cache::put('_health_check', 1, 5);
        if ((int) Cache::get('_health_check') !== 1) {
            $allOk = false;
        }
    } catch (Exception $e) {
        $allOk = false;
    }

    return response()->json([
        'status' => $allOk ? 'ok' : 'degraded',
        'ts' => now()->toIso8601String(),
    ], $allOk ? 200 : 503);
});

// Public Routes
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:auth');
Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth');

// Meta fetches a slide here while an Instagram post is being published. Only a fresh signed link works.
Route::get('/instagram-media/{imageId}/{expires}/{signature}', [InstagramMediaController::class, 'show'])
    ->whereNumber(['imageId', 'expires'])
    ->where('signature', '[a-f0-9]{64}')
    ->name('instagram.media');

Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/facets', [ProductController::class, 'facets']);
Route::get('/products/{slug}', [ProductController::class, 'show'])->name('products.show');
Route::get('/products/{slug}/reviews', [ProductController::class, 'reviews']);
Route::get('/products/{slug}/related', [ProductController::class, 'related']);
Route::get('/brands', [BrandController::class, 'index']);
Route::get('/brands/{id}/products', [BrandController::class, 'products']);
Route::get('/breeds', [BreedController::class, 'index']);
Route::get('/breeds/{slug}', [BreedController::class, 'show']);
Route::get('/solutions', [SolutionController::class, 'index']);
Route::get('/solutions/{slug}', [SolutionController::class, 'show']);
Route::post('/products/{slug}/reviews', [ProductController::class, 'storeReview'])->middleware('throttle:review-submit');
Route::post('/orders/track', [OrderController::class, 'track'])->middleware('throttle:order-public');
Route::post('/orders/resend-tracking-link', [OrderController::class, 'resendTrackingLink'])->middleware('throttle:order-public');
Route::get('/orders/by-payment-session', [OrderController::class, 'byPaymentSession'])->middleware('throttle:order-public');
Route::post('/orders/retry-payment', [OrderController::class, 'retryPayment'])->middleware('throttle:order-public');
Route::post('/orders/return-requests/options', [ReturnRequestController::class, 'options'])->middleware('throttle:order-public');
Route::post('/orders/return-requests', [ReturnRequestController::class, 'store'])->middleware('throttle:order-public');
Route::post('/orders/return-requests/preview', [ReturnRequestController::class, 'preview'])->middleware('throttle:order-public');
Route::get('/api-test', function () {
    return ['status' => 'ok', 'v' => 3];
});
Route::post('/apply-coupon', [CheckoutController::class, 'applyCoupon'])->middleware('throttle:api-write');
Route::post('/newsletter/subscribe', [NewsletterController::class, 'subscribe'])->middleware('throttle:api-write');
// Click count of a public buy button (sent with navigator.sendBeacon): no redirect, so the button links straight to the retailer.
// A beacon from the storefront cannot send the CSRF header, so this one route skips Sanctum's session and CSRF layer.
// It reads no session and no account: all it can do is count a click on a link already stored here.
Route::post('/affiliate/clicks', [AffiliateClickController::class, 'record'])
    ->middleware('throttle:affiliate-click')
    ->withoutMiddleware(EnsureFrontendRequestsAreStateful::class);
Route::post('/contact', [ContactController::class, 'submit'])->middleware('throttle:api-write');
Route::post('/auth/forgot-password', [PasswordResetController::class, 'sendResetLink'])->middleware('throttle:auth');
Route::post('/auth/reset-password', [PasswordResetController::class, 'resetPassword'])->middleware('throttle:auth');
Route::get('/checkout/payment-methods', [CheckoutController::class, 'paymentMethods']);
Route::get('/checkout/shipping-rates', [CheckoutController::class, 'shippingRates']);
Route::post('/checkout/session', [CheckoutController::class, 'upsertSession'])->middleware('throttle:api-write');
Route::get('/checkout/session/{token}', [CheckoutController::class, 'showSession'])->middleware('throttle:api-write');
Route::post('/checkout/session/{token}/payment-intent', [CheckoutController::class, 'prepareSessionPaymentIntent'])->middleware('throttle:api-write');
Route::post('/checkout/session/{token}/confirm', [CheckoutController::class, 'confirmSession'])->middleware('throttle:api-write');
Route::post('/checkout/payment-intent', [CheckoutController::class, 'preparePaymentIntent'])->middleware('throttle:api-write');
Route::post('/checkout/stripe-alt-session', [CheckoutController::class, 'prepareStripeAltSession'])->middleware('throttle:api-write');
Route::post('/checkout/paypal-order', [CheckoutController::class, 'preparePayPalOrder'])->middleware('throttle:api-write');
Route::post('/checkout/paypal-order/amount', [CheckoutController::class, 'updatePayPalOrderAmount'])->middleware('throttle:api-write');
Route::post('/checkout/paypal-order/shipping', [CheckoutController::class, 'getPayPalOrderShipping'])->middleware('throttle:api-write');
Route::post('/checkout/paypal-capture', [CheckoutController::class, 'capturePayPalOrder'])->middleware('throttle:api-write');
Route::post('/checkout/tax-quote', [CheckoutController::class, 'taxQuote'])->middleware('throttle:api-write');
Route::post('/checkout/airwallex-session', [CheckoutController::class, 'prepareAirwallexSession'])->middleware('throttle:api-write');
Route::post('/checkout/airwallex-confirm', [CheckoutController::class, 'confirmAirwallexPayment'])->middleware('throttle:api-write');
Route::post('/checkout/payoneer-session', [CheckoutController::class, 'preparePayoneerSession'])->middleware('throttle:api-write');
Route::post('/checkout/pingpong-session', [CheckoutController::class, 'preparePingPongSession'])->middleware('throttle:api-write');
Route::post('/checkout/paypal-session', [CheckoutController::class, 'preparePayPalSession'])->middleware('throttle:api-write');
Route::post('/webhooks/stripe', [CheckoutController::class, 'stripeWebhook']);
Route::post('/webhooks/paypal', [CheckoutController::class, 'paypalWebhook']);
Route::post('/webhooks/airwallex', [CheckoutController::class, 'airwallexWebhook']);
Route::post('/webhooks/payoneer', [CheckoutController::class, 'payoneerWebhook']);
Route::post('/webhooks/pingpong', [CheckoutController::class, 'pingpongWebhook']);
Route::post('/webhooks/aftership', [AfterShipWebhookController::class, 'handle']);

Route::get('/posts', [ContentController::class, 'posts']);
Route::get('/posts/{slug}', [ContentController::class, 'post'])->name('posts.show');
Route::get('/posts/{slug}/comments', [CommentController::class, 'index']);
Route::post('/posts/{slug}/comments', [CommentController::class, 'store'])->middleware('throttle:api-write');
Route::get('/categories', [ContentController::class, 'categories']);
Route::get('/blog/categories', [ContentController::class, 'categories']);
Route::get('/pages/{slug}', [ContentController::class, 'page']);

Route::get('/settings', [SettingsController::class, 'index']);
Route::get('/site-media', [SiteMediaController::class, 'index']);

// Cart — works for both guest (X-Cart-Token header) and auth users
Route::get('/cart', [CartController::class, 'show']);
Route::post('/cart/lines', [CartController::class, 'addLine'])->middleware('throttle:api-write');
Route::put('/cart/lines/{lineId}', [CartController::class, 'updateLine'])->middleware('throttle:api-write');
Route::delete('/cart/lines/{lineId}', [CartController::class, 'removeLine'])->middleware('throttle:api-write');
Route::delete('/cart', [CartController::class, 'clear'])->middleware('throttle:api-write');

Route::prefix('/admin')
    ->middleware(['auth:sanctum', 'role:super_admin|admin|staff|Product Manager|Order Manager|Support|Content Writer', 'admin.permission'])
    ->group(function () {
        Route::get('/dashboard/sales', [DashboardSalesController::class, 'index']);
        Route::get('/dashboard/conversion', [DashboardConversionController::class, 'index']);
        Route::get('/goals', [GoalsController::class, 'index']);
        Route::put('/goals', [GoalsController::class, 'update']);
        Route::get('/session', [SessionController::class, 'show']);
        Route::get('/profile', [ProfileController::class, 'show']);
        Route::put('/profile', [ProfileController::class, 'update']);
        Route::put('/profile/password', [ProfileController::class, 'updatePassword']);
        Route::apiResource('system/users', SystemUserController::class)->parameters(['users' => 'user']);
        Route::get('/system/media', [MediaLibraryController::class, 'index']);
        Route::delete('/system/media/{source}/{id}', [MediaLibraryController::class, 'destroy'])
            ->where('source', 'curator|spatie');
        Route::get('/system/roles', [RoleController::class, 'index']);
        Route::put('/system/roles/{role}', [RoleController::class, 'updatePermissions']);
        Route::get('/system/activity-logs', [ActivityLogController::class, 'index']);
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::patch('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);
        Route::post('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
        Route::get('/affiliate/reports', [AffiliateReportController::class, 'index']);
        Route::get('/affiliate/networks', [AffiliateNetworkManagementController::class, 'index']);
        Route::post('/affiliate/networks', [AffiliateNetworkManagementController::class, 'store']);
        Route::get('/affiliate/networks/{network}', [AffiliateNetworkManagementController::class, 'show']);
        Route::put('/affiliate/networks/{network}', [AffiliateNetworkManagementController::class, 'update']);
        Route::delete('/affiliate/networks/{network}', [AffiliateNetworkManagementController::class, 'destroy']);
        Route::post('/affiliate/networks/{network}/sync', [AffiliateNetworkManagementController::class, 'sync']);
        Route::get('/brands', [AdminBrandController::class, 'index']);
        Route::post('/brands', [AdminBrandController::class, 'store']);
        Route::get('/brands/{brand}', [AdminBrandController::class, 'show']);
        Route::put('/brands/{brand}', [AdminBrandController::class, 'update']);
        Route::delete('/brands/{brand}', [AdminBrandController::class, 'destroy']);

        // The Pinterest connection: who is connected, the boards to choose from, and the automatic-posting switches.
        Route::get('/pinterest/connection', [PinterestConnectionController::class, 'show']);
        Route::post('/pinterest/connect', [PinterestConnectionController::class, 'authorizeUrl']);
        Route::post('/pinterest/callback', [PinterestConnectionController::class, 'callback']);
        Route::delete('/pinterest/connection', [PinterestConnectionController::class, 'disconnect']);
        Route::get('/pinterest/boards', [PinterestConnectionController::class, 'boards']);
        Route::post('/pinterest/boards', [PinterestConnectionController::class, 'createBoard']);
        Route::delete('/pinterest/boards/{boardId}', [PinterestConnectionController::class, 'deleteBoard'])->where('boardId', '[0-9]+');
        Route::post('/pinterest/pins/{pinterestPin}/publish', [PinterestConnectionController::class, 'publishPin'])->whereNumber('pinterestPin');
        Route::delete('/pinterest/pins/{pinterestPin}', [PinterestConnectionController::class, 'deletePin'])->whereNumber('pinterestPin');
        Route::put('/pinterest/settings', [PinterestConnectionController::class, 'updateSettings']);
        Route::put('/pinterest/credentials', [PinterestConnectionController::class, 'updateCredentials']);

        // Pinterest pins are prepared here and posted by hand or by the posting job. Admin only: there is no public route for them.
        Route::get('/pinterest-pins/options', [PinterestPinController::class, 'options']);
        Route::get('/pinterest-pins', [PinterestPinController::class, 'index']);
        Route::post('/pinterest-pins', [PinterestPinController::class, 'store']);
        Route::get('/pinterest-pins/{pinterestPin}', [PinterestPinController::class, 'show'])->whereNumber('pinterestPin');
        Route::get('/pinterest-pins/{pinterestPin}/download', [PinterestPinController::class, 'download'])->whereNumber('pinterestPin');
        Route::put('/pinterest-pins/{pinterestPin}', [PinterestPinController::class, 'update'])->whereNumber('pinterestPin');
        Route::delete('/pinterest-pins/{pinterestPin}', [PinterestPinController::class, 'destroy'])->whereNumber('pinterestPin');

        // The Instagram connection (account id + access token, checked and stored encrypted). Owner roles only.
        Route::get('/instagram/connection', [InstagramConnectionController::class, 'show'])->middleware('role:super_admin|admin');
        Route::put('/instagram/connection', [InstagramConnectionController::class, 'connect'])->middleware(['role:super_admin|admin', 'throttle:10,1']);
        Route::post('/instagram/connection/check', [InstagramConnectionController::class, 'check'])->middleware(['role:super_admin|admin', 'throttle:20,1']);
        Route::delete('/instagram/connection', [InstagramConnectionController::class, 'disconnect'])->middleware('role:super_admin|admin');

        // Instagram posts: carousels prepared here, posted by hand (Phase 1) or published through the API (Phase 2, owner roles only).
        Route::get('/instagram-posts/options', [InstagramPostController::class, 'options']);
        Route::get('/instagram-posts', [InstagramPostController::class, 'index']);
        Route::post('/instagram-posts', [InstagramPostController::class, 'store']);
        Route::get('/instagram-posts/{instagramPost}', [InstagramPostController::class, 'show'])->whereNumber('instagramPost');
        // The form is multipart (files), which PHP only parses on POST: the admin sends POST with _method=PUT.
        Route::put('/instagram-posts/{instagramPost}', [InstagramPostController::class, 'update'])->whereNumber('instagramPost');
        Route::delete('/instagram-posts/{instagramPost}', [InstagramPostController::class, 'destroy'])->whereNumber('instagramPost');
        Route::post('/instagram-posts/{instagramPost}/mark-ready', [InstagramPostController::class, 'markReady'])->whereNumber('instagramPost');
        Route::post('/instagram-posts/{instagramPost}/mark-posted', [InstagramPostController::class, 'markPosted'])->whereNumber('instagramPost');
        Route::post('/instagram-posts/{instagramPost}/publish', [InstagramPublishController::class, 'publish'])->whereNumber('instagramPost')->middleware('role:super_admin|admin');
        Route::get('/instagram-posts/{instagramPost}/download', [InstagramPostController::class, 'download'])->whereNumber('instagramPost');
        Route::get('/instagram-posts/{instagramPost}/images/{imageId}', [InstagramPostController::class, 'image'])->whereNumber(['instagramPost', 'imageId'])->name('admin.instagram-posts.image');
        Route::get('/instagram-posts/{instagramPost}/images/{imageId}/thumb', [InstagramPostController::class, 'thumbnail'])->whereNumber(['instagramPost', 'imageId'])->name('admin.instagram-posts.image.thumb');
        Route::post('/instagram-posts/{instagramPostId}/restore', [InstagramPostController::class, 'restore'])->whereNumber('instagramPostId');
        Route::delete('/instagram-posts/{instagramPostId}/purge', [InstagramPostController::class, 'purge'])->whereNumber('instagramPostId');

        Route::get('/collection-groups', [CollectionGroupController::class, 'index']);
        Route::post('/collection-groups', [CollectionGroupController::class, 'store']);
        Route::get('/collection-groups/{collectionGroup}', [CollectionGroupController::class, 'show']);
        Route::put('/collection-groups/{collectionGroup}', [CollectionGroupController::class, 'update']);
        Route::delete('/collection-groups/{collectionGroup}', [CollectionGroupController::class, 'destroy']);

        Route::get('/collections', [CollectionController::class, 'index']);
        Route::post('/collections', [CollectionController::class, 'store']);
        Route::get('/collections/{collection}', [CollectionController::class, 'show']);
        Route::put('/collections/{collection}', [CollectionController::class, 'update']);
        Route::delete('/collections/{collection}', [CollectionController::class, 'destroy']);
        Route::post('/collections/{collection}/reorder', [CollectionController::class, 'reorder']);
        Route::post('/collections/{collection}/move', [CollectionController::class, 'move']);
        Route::get('/collections/{collection}/products', [CollectionController::class, 'products']);
        Route::put('/collections/{collection}/products', [CollectionController::class, 'syncProducts']);

        Route::get('/products', [AdminProductController::class, 'index']);
        Route::post('/products', [AdminProductController::class, 'store']);
        Route::post('/products/import/preview', [AdminProductImportController::class, 'preview'])->middleware('throttle:30,1');
        Route::post('/products/import', [AdminProductImportController::class, 'store'])->middleware('throttle:10,1');
        Route::post('/products/bulk-delete', [AdminProductController::class, 'bulkDestroy']);
        Route::post('/products/bulk-status', [AdminProductController::class, 'bulkStatus']);
        Route::get('/products/price-checks', [AdminProductController::class, 'priceChecks']);
        Route::post('/products/price-checks', [AdminProductController::class, 'markPriceChecked']);
        Route::get('/products/{product}', [AdminProductController::class, 'show']);
        Route::get('/products/{product}/preview-url', [AdminProductController::class, 'previewUrl']);
        Route::put('/products/{product}', [AdminProductController::class, 'update']);
        Route::delete('/products/{product}', [AdminProductController::class, 'destroy']);
        Route::get('/products/{product}/associations', [ProductAssociationController::class, 'index']);
        Route::post('/products/{product}/associations', [ProductAssociationController::class, 'store']);
        Route::delete('/products/{product}/associations/{association}', [ProductAssociationController::class, 'destroy']);
        Route::post('/products/{product}/options', [ProductOptionController::class, 'store']);
        Route::post('/products/{product}/variants/generate', [AdminProductVariantController::class, 'generate']);
        Route::put('/products/{product}/variants/{variant}', [AdminProductVariantController::class, 'update']);
        Route::delete('/products/{product}/variants/{variant}', [AdminProductVariantController::class, 'destroy']);

        Route::get('/product-types', [ProductTypeController::class, 'index']);
        Route::post('/product-types', [ProductTypeController::class, 'store']);
        Route::get('/product-types/{product_type}', [ProductTypeController::class, 'show']);
        Route::put('/product-types/{product_type}', [ProductTypeController::class, 'update']);
        Route::delete('/product-types/{product_type}', [ProductTypeController::class, 'destroy']);

        Route::get('/custom-fields', [CustomFieldController::class, 'index']);
        Route::post('/custom-fields', [CustomFieldController::class, 'store']);
        Route::get('/custom-fields/{attribute}', [CustomFieldController::class, 'show']);
        Route::put('/custom-fields/{attribute}', [CustomFieldController::class, 'update']);
        Route::delete('/custom-fields/{attribute}', [CustomFieldController::class, 'destroy']);

        Route::get('/posts', [PostController::class, 'index']);
        Route::post('/posts', [PostController::class, 'store']);
        Route::get('/posts/pick-options', [PostController::class, 'pickOptions']);
        Route::get('/posts/{post}', [PostController::class, 'show']);
        Route::get('/posts/{post}/preview-url', [PostController::class, 'previewUrl']);
        Route::put('/posts/{post}', [PostController::class, 'update']);
        Route::patch('/posts/{post}', [PostController::class, 'update']);
        Route::delete('/posts/{post}', [PostController::class, 'destroy']);
        Route::post('/posts/bulk-delete', [PostController::class, 'bulkDestroy']);
        Route::post('/posts/{post}/duplicate', [PostController::class, 'duplicate']);
        Route::post('/posts/generate-seo', [AiSeoController::class, 'generate']);
        Route::post('/blog/categories/bulk-delete', [BlogCategoryController::class, 'bulkDestroy']);
        Route::get('/blog/categories', [BlogCategoryController::class, 'index']);
        Route::post('/blog/categories', [BlogCategoryController::class, 'store']);
        Route::get('/blog/categories/{blogCategory}', [BlogCategoryController::class, 'show']);
        Route::put('/blog/categories/{blogCategory}', [BlogCategoryController::class, 'update']);
        Route::patch('/blog/categories/{blogCategory}', [BlogCategoryController::class, 'update']);
        Route::delete('/blog/categories/{blogCategory}', [BlogCategoryController::class, 'destroy']);

        Route::post('/breeds/bulk-delete', [App\Http\Controllers\Api\Admin\BreedController::class, 'bulkDestroy']);
        Route::get('/breeds', [App\Http\Controllers\Api\Admin\BreedController::class, 'index']);
        Route::post('/breeds', [App\Http\Controllers\Api\Admin\BreedController::class, 'store']);
        Route::get('/breeds/{breed}', [App\Http\Controllers\Api\Admin\BreedController::class, 'show']);
        Route::put('/breeds/{breed}', [App\Http\Controllers\Api\Admin\BreedController::class, 'update']);
        Route::patch('/breeds/{breed}', [App\Http\Controllers\Api\Admin\BreedController::class, 'update']);
        Route::delete('/breeds/{breed}', [App\Http\Controllers\Api\Admin\BreedController::class, 'destroy']);

        Route::post('/solutions/bulk-delete', [App\Http\Controllers\Api\Admin\SolutionController::class, 'bulkDestroy']);
        Route::get('/solutions', [App\Http\Controllers\Api\Admin\SolutionController::class, 'index']);
        Route::post('/solutions', [App\Http\Controllers\Api\Admin\SolutionController::class, 'store']);
        Route::get('/solutions/{solution}', [App\Http\Controllers\Api\Admin\SolutionController::class, 'show']);
        Route::put('/solutions/{solution}', [App\Http\Controllers\Api\Admin\SolutionController::class, 'update']);
        Route::patch('/solutions/{solution}', [App\Http\Controllers\Api\Admin\SolutionController::class, 'update']);
        Route::delete('/solutions/{solution}', [App\Http\Controllers\Api\Admin\SolutionController::class, 'destroy']);

        Route::get('/reviews/products', [AdminReviewController::class, 'products']);
        Route::get('/reviews', [AdminReviewController::class, 'index']);
        Route::get('/reviews/{review}', [AdminReviewController::class, 'show']);
        Route::put('/reviews/{review}', [AdminReviewController::class, 'update']);
        Route::patch('/reviews/{review}', [AdminReviewController::class, 'update']);
        Route::delete('/reviews/{review}', [AdminReviewController::class, 'destroy']);

        Route::post('/comments/bulk-delete', [App\Http\Controllers\Api\Admin\CommentController::class, 'bulkDestroy']);
        Route::post('/comments/{comment}/approve', [App\Http\Controllers\Api\Admin\CommentController::class, 'approve']);
        Route::get('/comments', [App\Http\Controllers\Api\Admin\CommentController::class, 'index']);
        Route::post('/comments', [App\Http\Controllers\Api\Admin\CommentController::class, 'store']);
        Route::get('/comments/{comment}', [App\Http\Controllers\Api\Admin\CommentController::class, 'show']);
        Route::put('/comments/{comment}', [App\Http\Controllers\Api\Admin\CommentController::class, 'update']);
        Route::patch('/comments/{comment}', [App\Http\Controllers\Api\Admin\CommentController::class, 'update']);
        Route::delete('/comments/{comment}', [App\Http\Controllers\Api\Admin\CommentController::class, 'destroy']);

        Route::post('/blog/tags/bulk-delete', [BlogTagController::class, 'bulkDestroy']);
        Route::get('/blog/tags', [BlogTagController::class, 'index']);
        Route::post('/blog/tags', [BlogTagController::class, 'store']);
        Route::get('/blog/tags/{blogTag}', [BlogTagController::class, 'show']);
        Route::put('/blog/tags/{blogTag}', [BlogTagController::class, 'update']);
        Route::patch('/blog/tags/{blogTag}', [BlogTagController::class, 'update']);
        Route::delete('/blog/tags/{blogTag}', [BlogTagController::class, 'destroy']);
        Route::get('/users', [UserController::class, 'index']);
        Route::get('/orders', [OrderController::class, 'index']);
        Route::post('/orders', [OrderController::class, 'create']);
        Route::get('/orders/product-picker', [AdminProductController::class, 'orderProductPicker']);
        Route::get('/orders/product-picker/{product}/variants', [AdminProductController::class, 'variants']);
        Route::get('/orders/shipping-methods', [ShippingMethodController::class, 'picker']);
        Route::get('/orders/{id}', [OrderController::class, 'show']);
        Route::post('/orders/{id}/refund', [OrderController::class, 'refund']);
        Route::post('/orders/{id}/return', [OrderController::class, 'return']);
        Route::get('/return-requests', [ReturnRequestController::class, 'index']);
        Route::get('/return-requests/{id}', [ReturnRequestController::class, 'show']);
        Route::post('/return-requests/{id}/approve', [ReturnRequestController::class, 'approve']);
        Route::post('/return-requests/{id}/reject', [ReturnRequestController::class, 'reject']);
        Route::post('/return-requests/{id}/complete', [ReturnRequestController::class, 'complete']);
        Route::post('/return-requests/{id}/tracking', [ReturnRequestController::class, 'addTracking']);
        Route::post('/return-requests/{id}/approve-low-value-waiver', [ReturnRequestController::class, 'approveLowValueWaiver']);
        Route::post('/return-requests/{id}/preview', [ReturnRequestController::class, 'adminPreview']);
        Route::get('/media', [MediaController::class, 'index']);
        Route::post('/media', [MediaController::class, 'store'])->middleware('throttle:api-write');
        Route::patch('/media/{media}', [MediaController::class, 'update'])->middleware('throttle:api-write');
        Route::get('/affiliate-networks', [AffiliateNetworkController::class, 'index']);

        Route::get('/seo-social', [SeoSocialController::class, 'index']);
        Route::post('/seo-social', [SeoSocialController::class, 'store']);

        Route::post('/pages/bulk-delete', [PageController::class, 'bulkDestroy']);
        Route::get('/pages', [PageController::class, 'index']);
        Route::post('/pages', [PageController::class, 'store']);
        Route::get('/pages/{page}', [PageController::class, 'show']);
        Route::put('/pages/{page}', [PageController::class, 'update']);
        Route::patch('/pages/{page}', [PageController::class, 'update']);
        Route::delete('/pages/{page}', [PageController::class, 'destroy']);

        Route::get('/customers', [CustomerController::class, 'index']);
        Route::get('/customers/{customer}/orders', [CustomerController::class, 'orders']);
        Route::get('/customers/{customer}/addresses', [CustomerController::class, 'addresses']);
        Route::get('/customers/{customer}/login-accounts', [CustomerController::class, 'loginAccounts']);
        Route::match(['put', 'patch'], '/customers/{customer}/login-accounts/{user}', [CustomerController::class, 'updateLoginAccount']);
        Route::match(['put', 'patch'], '/customers/{customer}/addresses/{address}', [CustomerController::class, 'updateAddress']);
        Route::delete('/customers/{customer}/addresses/{address}', [CustomerController::class, 'destroyAddress']);
        Route::get('/customers/{customer}', [CustomerController::class, 'show']);
        Route::match(['put', 'patch'], '/customers/{customer}', [CustomerController::class, 'update']);

        Route::get('/settings/general', [AdminSettingsController::class, 'general']);
        Route::put('/settings/general', [AdminSettingsController::class, 'updateGeneral']);
        Route::get('/settings/branding', [AdminSettingsController::class, 'branding']);
        Route::put('/settings/branding', [AdminSettingsController::class, 'updateBranding']);
        Route::get('/settings/analytics', [AdminSettingsController::class, 'analytics']);
        Route::put('/settings/analytics', [AdminSettingsController::class, 'updateAnalytics']);
        Route::get('/settings/smtp', [SecureSettingsController::class, 'smtp']);
        Route::put('/settings/smtp', [SecureSettingsController::class, 'updateSmtp']);
        Route::post('/settings/smtp/test', [SecureSettingsController::class, 'testSmtp']);
        Route::get('/settings/ai', [SecureSettingsController::class, 'ai']);
        Route::put('/settings/ai', [SecureSettingsController::class, 'updateAi']);
        Route::post('/settings/ai/fetch-models', [SecureSettingsController::class, 'fetchAiModels']);
        Route::get('/settings/ai/reveal/{field}', [SecureSettingsController::class, 'revealAiSecret'])->middleware('throttle:30,1');

        Route::get('/finance/payment-methods', [PaymentMethodController::class, 'index']);
        Route::put('/finance/payment-methods/cod', [PaymentMethodController::class, 'updateCod']);
        Route::put('/finance/payment-methods/methods/{method}', [PaymentMethodController::class, 'updateMethod']);
        Route::put('/finance/payment-methods/card-brands', [PaymentMethodController::class, 'updateCardBrands']);
        Route::post('/finance/payment-methods/stripe-sync', [PaymentMethodController::class, 'refreshStripeSync']);
        Route::post('/finance/payment-methods/airwallex-sync', [PaymentMethodController::class, 'refreshAirwallexSync']);
        Route::put('/finance/payment-methods/{gateway}', [PaymentMethodController::class, 'update'])
            ->where('gateway', 'stripe|paypal|airwallex|payoneer');
        Route::post('/finance/payment-methods/{gateway}/test', [PaymentMethodController::class, 'test'])
            ->where('gateway', 'stripe|paypal|airwallex|payoneer');

        Route::get('/shipping-methods', [ShippingMethodController::class, 'index']);
        Route::post('/shipping-methods', [ShippingMethodController::class, 'store']);
        Route::get('/shipping-methods/{shippingMethod}', [ShippingMethodController::class, 'show']);
        Route::put('/shipping-methods/{shippingMethod}', [ShippingMethodController::class, 'update']);
        Route::patch('/shipping-methods/{shippingMethod}', [ShippingMethodController::class, 'update']);
        Route::delete('/shipping-methods/{shippingMethod}', [ShippingMethodController::class, 'destroy']);

        Route::get('/discounts', [DiscountController::class, 'index']);
        Route::post('/discounts', [DiscountController::class, 'store']);
        Route::get('/discounts/{discount}', [DiscountController::class, 'show']);
        Route::put('/discounts/{discount}', [DiscountController::class, 'update']);
        Route::patch('/discounts/{discount}', [DiscountController::class, 'update']);
        Route::delete('/discounts/{discount}', [DiscountController::class, 'destroy']);
    });

// Session-status check — intentionally outside auth:sanctum so anonymous
// visitors get 200 {data: null} instead of a 401 (avoids a benign but
// PageSpeed-flagged console error on every page load for logged-out users).
Route::get('/me', [AuthController::class, 'me']);

// Protected Routes
Route::group(['middleware' => ['auth:sanctum']], function () {
    Route::post('/logout', [AuthController::class, 'logout']);

    // Address book
    Route::get('/me/addresses', [UserAddressController::class, 'index']);
    Route::post('/me/addresses', [UserAddressController::class, 'store']);
    Route::put('/me/addresses/{id}', [UserAddressController::class, 'update']);
    Route::patch('/me/addresses/{id}', [UserAddressController::class, 'update']);
    Route::delete('/me/addresses/{id}', [UserAddressController::class, 'destroy']);

    // Wishlist
    Route::get('/me/wishlist', [WishlistController::class, 'index']);
    Route::post('/me/wishlist', [WishlistController::class, 'store']);
    Route::delete('/me/wishlist/{productId}', [WishlistController::class, 'destroy']);

    // Checkout & Orders
    Route::get('/orders', [OrderController::class, 'customerIndex']);
    Route::post('/orders/{id}/tracking-access', [OrderController::class, 'trackingAccess']);
    Route::get('/orders/{id}', [OrderController::class, 'customerShow']);
    Route::patch('/orders/{id}', [OrderController::class, 'update']);
    Route::post('/orders/{id}/actions/{action}', [OrderController::class, 'performAction']);
    Route::post('/orders/{id}/shipments', [OrderController::class, 'createShipment']);
});
Route::post('/checkout/place-order', [CheckoutController::class, 'placeOrder'])->middleware('throttle:api-write');
