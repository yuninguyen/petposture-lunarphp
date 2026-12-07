<?php

namespace App\Services\Instagram;

use App\Enums\InstagramPostStatus;

/**
 * The required-fields-by-status table, in one place so the modal, "Mark as ready" and "Mark as posted" all run
 * the same rules on the post's final state.
 */
final class InstagramPostRules
{
    /**
     * @param  array{title?: ?string, caption?: ?string, image_count: int, permalink?: ?string, published_at?: mixed}  $state
     * @return array<string, string> errors keyed by form field
     */
    public static function errorsFor(InstagramPostStatus|string $status, array $state): array
    {
        $status = $status instanceof InstagramPostStatus ? $status : InstagramPostStatus::from($status);
        $errors = [];

        if (blank($state['title'] ?? null)) {
            $errors['title'] = 'Title is required.';
        }

        if ($status === InstagramPostStatus::Draft) {
            return $errors;
        }

        if (blank($state['caption'] ?? null)) {
            $errors['caption'] = 'Caption is required when the status is Ready or Posted.';
        }

        $min = (int) config('instagram.min_images_published');
        $max = (int) config('instagram.max_images');

        if ($state['image_count'] < $min || $state['image_count'] > $max) {
            $errors['slides'] = "A Ready or Posted post needs {$min}–{$max} images; this one has {$state['image_count']}.";
        }

        if ($status === InstagramPostStatus::Posted) {
            if (blank($state['permalink'] ?? null)) {
                $errors['permalink'] = 'Instagram permalink is required when the status is Posted.';
            }

            if (empty($state['published_at'])) {
                $errors['published_at'] = 'Posted at is required when the status is Posted.';
            }
        }

        return $errors;
    }
}
