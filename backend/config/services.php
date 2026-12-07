<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'stripe' => [
        'key' => env('STRIPE_KEY'),
        'secret' => env('STRIPE_SECRET'),
        'webhook_secret' => env('STRIPE_WEBHOOK_SECRET'),
        // Read which payment methods are on in the Stripe dashboard (read-only) so the
        // admin can show it and checkout can hide methods Stripe has turned off.
        'method_status_sync' => (bool) env('STRIPE_PAYMENT_METHOD_SYNC', true),
        'alt_methods' => array_values(array_filter(array_map(
            static fn (string $method): string => strtolower(trim($method)),
            explode(',', (string) env('STRIPE_ALT_PAYMENT_METHODS', '')),
        ), static fn (string $method): bool => $method !== '')),
        'tax' => [
            'default_product_tax_code' => env('STRIPE_TAX_DEFAULT_PRODUCT_TAX_CODE', 'txcd_99999999'),
        ],
    ],

    'paypal' => [
        'mode' => env('PAYPAL_MODE', 'sandbox'),
        'client_id' => env('PAYPAL_CLIENT_ID'),
        'client_secret' => env('PAYPAL_CLIENT_SECRET'),
        'webhook_id' => env('PAYPAL_WEBHOOK_ID'),
    ],

    'airwallex' => [
        'mode' => env('AIRWALLEX_MODE', 'sandbox'),
        'client_id' => env('AIRWALLEX_CLIENT_ID'),
        'api_key' => env('AIRWALLEX_API_KEY'),
        'webhook_secret' => env('AIRWALLEX_WEBHOOK_SECRET'),
        // Airwallex account id ("acct_..."), public: Google Pay needs it as gatewayMerchantId. Differs per mode.
        'merchant_id' => env('AIRWALLEX_MERCHANT_ID'),
        // The storefront only offers Airwallex once this is switched on (after the webhook is registered).
        'checkout_enabled' => (bool) env('AIRWALLEX_CHECKOUT_ENABLED', false),
        // Read (never write) which payment method types the account can offer, for the admin.
        'method_status_sync' => (bool) env('AIRWALLEX_PAYMENT_METHOD_SYNC', true),
    ],

    'payoneer' => [
        'mode' => env('PAYONEER_MODE', 'sandbox'),
        'merchant_code' => env('PAYONEER_MERCHANT_CODE'),
        'api_key' => env('PAYONEER_API_KEY'),
        'api_secret' => env('PAYONEER_API_SECRET'),
        'webhook_secret' => env('PAYONEER_WEBHOOK_SECRET'),
    ],

    // Posting pins to the owner's own Pinterest business account (API v5). App id/secret come from the app on
    // developers.pinterest.com; the secret belongs in .env only. Use PINTEREST_API_BASE=https://api-sandbox.pinterest.com/v5
    // while the app only has Trial access.
    'pinterest' => [
        'app_id' => env('PINTEREST_APP_ID'),
        'app_secret' => env('PINTEREST_APP_SECRET'),
        'redirect_uri' => env('PINTEREST_REDIRECT_URI'),
        'api_base' => rtrim((string) env('PINTEREST_API_BASE', 'https://api.pinterest.com/v5'), '/'),
        'oauth_url' => env('PINTEREST_OAUTH_URL', 'https://www.pinterest.com/oauth/'),
        // boards:write is only for the "Create a board" button (a new account, or the sandbox, has no boards yet).
        'scopes' => ['boards:read', 'boards:write', 'pins:read', 'pins:write', 'user_accounts:read'],
    ],

    'pingpong' => [
        'mode' => env('PINGPONG_MODE', 'sandbox'),
        'app_id' => env('PINGPONG_APP_ID'),
        'private_key' => env('PINGPONG_PRIVATE_KEY'),
        'public_key' => env('PINGPONG_PUBLIC_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'aftership' => [
        'api_key' => env('AFTERSHIP_API_KEY'),
        'webhook_secret' => env('AFTERSHIP_WEBHOOK_SECRET'),
    ],

    // Runtime/server-only. Provision outside both Docker build contexts.
    'storefront' => [
        'internal_url' => env('STOREFRONT_INTERNAL_URL'),
        'backend_internal_url' => env('STOREFRONT_BACKEND_INTERNAL_URL'),
        'revalidation_secret' => env('STOREFRONT_REVALIDATION_SECRET'),
    ],

    'cloudflare' => [
        'api_token' => env('CLOUDFLARE_API_TOKEN'),
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        'turnstile_secret' => env('TURNSTILE_SECRET_KEY'),
    ],

    'background_removal' => [
        'url' => env('BACKGROUND_REMOVAL_URL', 'http://127.0.0.1:8002'),
    ],

    'anthropic' => [
        'key' => env('ANTHROPIC_API_KEY'),
        'model' => env('ANTHROPIC_MODEL'),
    ],

    'openai' => [
        'key' => env('OPENAI_API_KEY'),
        'model' => env('OPENAI_MODEL'),
        'base_url' => env('OPENAI_BASE_URL'),
    ],

    'xai' => [
        'key' => env('XAI_API_KEY'),
        'model' => env('XAI_MODEL'),
    ],

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL'),
    ],

    // Posting carousels to the owner's own Instagram professional account (Instagram API, Unified Login).
    // The long-lived system-user token and the account id belong in .env only, never in the database or git.
    'instagram' => [
        'access_token' => env('INSTAGRAM_ACCESS_TOKEN'),
        'account_id' => env('INSTAGRAM_ACCOUNT_ID'),
        'api_base' => rtrim((string) env('INSTAGRAM_API_BASE', 'https://graph.facebook.com/v27.0'), '/'),
        // Seconds between status checks and the most we wait for Meta to process one container.
        'poll_interval' => (int) env('INSTAGRAM_POLL_INTERVAL', 2),
        'publish_deadline' => (int) env('INSTAGRAM_PUBLISH_DEADLINE', 150),
        // How long the link Meta fetches an image from stays valid.
        'media_url_ttl_minutes' => 30,
    ],

];
