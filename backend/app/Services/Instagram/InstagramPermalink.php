<?php

namespace App\Services\Instagram;

use App\Models\InstagramPost;

/**
 * Validates and normalises an Instagram post link by parsing the URL (a substring check would accept
 * https://instagram.com.attacker.com/p/x). HTTPS only; host exactly instagram.com or www.instagram.com;
 * path /p/{shortcode} or /reel/{shortcode}. Tracking query strings (?igsh=...) are accepted and stripped.
 */
final class InstagramPermalink
{
    /** @return string|null  https://www.instagram.com/{p|reel}/{shortcode}/ , or null when the link is not valid */
    public static function normalize(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $value = trim($value);

        if ($value === '' || preg_match('/[\x00-\x20\x7f]/', $value) === 1) {
            return null;
        }

        $parts = parse_url($value);

        if ($parts === false || ! isset($parts['scheme'], $parts['host'], $parts['path'])) {
            return null;
        }

        if (strtolower($parts['scheme']) !== 'https' || isset($parts['user']) || isset($parts['pass']) || isset($parts['port'])) {
            return null;
        }

        if (! in_array(strtolower($parts['host']), ['instagram.com', 'www.instagram.com'], true)) {
            return null;
        }

        if (preg_match('#^/(p|reel)/([A-Za-z0-9_-]+)/?$#', $parts['path'], $match) !== 1) {
            return null;
        }

        return "https://www.instagram.com/{$match[1]}/{$match[2]}/";
    }

    /**
     * One permalink identifies one live post, so a second admin record may not claim it. Soft-deleted posts keep
     * their permalink reserved (a restore would otherwise leave two records on one live post); a purge frees it.
     * Returns the error to show, or null when the link is free.
     */
    public static function duplicateMessage(string $normalized, ?int $exceptPostId = null): ?string
    {
        $other = InstagramPost::withTrashed()
            ->where('permalink', $normalized)
            ->when($exceptPostId, fn ($query, int $id) => $query->whereKeyNot($id))
            ->first(['id', 'title', 'deleted_at']);

        if (! $other) {
            return null;
        }

        return $other->trashed()
            ? "This permalink already exists in a deleted post (#{$other->id}). Restore or permanently purge that post first."
            : "This permalink is already used by the post \"{$other->title}\" (#{$other->id}).";
    }
}
