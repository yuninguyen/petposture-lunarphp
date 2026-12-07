<?php

return [
    // Phase 1 policy: Instagram caps posts at 5 hashtags. Meta's API docs still say 30; verify before Phase 2.
    'max_hashtags' => 5,
    'max_caption_length' => 2200,
    'max_title_length' => 100,

    // Carousel image count: Draft may hold 0-10, Ready/Posted need 2-10 (Meta allows 10 children).
    'min_images_published' => 2,
    'max_images' => 10,

    // 3:4 images, JPG only. Width is measured after EXIF orientation. 8 MB is Meta's per-image limit.
    'min_image_width' => 320,
    'max_image_bytes' => 8 * 1024 * 1024,
    'ratio_tolerance' => 4,

    // Private disk (never public): originals are served through an authenticated admin route only.
    'disk' => env('INSTAGRAM_DISK', 'local'),

    // Admin input/display timezone. Storage is always UTC, whatever app.timezone says.
    'timezone' => 'America/New_York',
];
