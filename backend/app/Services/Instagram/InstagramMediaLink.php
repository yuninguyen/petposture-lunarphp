<?php

namespace App\Services\Instagram;

use App\Models\InstagramImage;

/**
 * The short-lived public link Meta fetches a slide from. Images live on a private disk, so each link carries an
 * expiry and an HMAC of (image id, expiry) made with the app key. It does not depend on the request scheme, so it
 * stays valid behind any proxy, and it is useless once it has expired.
 */
final class InstagramMediaLink
{
    public static function make(InstagramImage $image, ?int $expiresAt = null): string
    {
        $expiresAt ??= now()->addMinutes((int) config('services.instagram.media_url_ttl_minutes', 30))->getTimestamp();

        return route('instagram.media', [
            'imageId' => $image->id,
            'expires' => $expiresAt,
            'signature' => self::signature($image->id, $expiresAt),
        ]);
    }

    public static function isValid(int $imageId, int $expires, string $signature): bool
    {
        return $expires >= now()->getTimestamp() && hash_equals(self::signature($imageId, $expires), $signature);
    }

    private static function signature(int $imageId, int $expires): string
    {
        return hash_hmac('sha256', "instagram-media|{$imageId}|{$expires}", (string) config('app.key'));
    }
}
