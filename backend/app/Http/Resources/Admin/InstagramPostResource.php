<?php

namespace App\Http\Resources\Admin;

use App\Models\InstagramImage;
use App\Models\InstagramPost;
use App\Services\Instagram\InstagramTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin InstagramPost
 */
class InstagramPostResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $blogPost = $this->relationLoaded('blogPost') ? $this->blogPost : $this->blogPost()->first();
        $images = $this->relationLoaded('images') ? $this->images : $this->images()->get();
        $publishedLocal = InstagramTime::toLocal($this->published_at);
        $scheduledLocal = InstagramTime::toLocal($this->scheduled_at);

        return [
            'id' => $this->id,
            'title' => $this->title,
            'caption' => $this->caption,
            'blog_post_id' => $this->blog_post_id,
            'post' => $blogPost ? ['id' => $blogPost->id, 'title' => $blogPost->title, 'slug' => $blogPost->slug] : null,
            'status' => $this->status->value,
            'post_type' => $this->post_type->value,
            // The date in America/New_York, as the date input shows it.
            'scheduled_date' => $scheduledLocal?->toDateString(),
            // Stored in UTC; the New York wall-clock value is what the datetime input is prefilled with.
            'published_at' => $this->published_at?->toISOString(),
            'published_at_local' => $publishedLocal?->format('Y-m-d\TH:i'),
            'posted_label' => $publishedLocal?->format('j M Y, H:i'),
            'permalink' => $this->permalink,
            'image_count' => $images->count(),
            'images' => $images->map(fn (InstagramImage $image) => [
                'id' => $image->id,
                'sort_order' => $image->sort_order,
                'width' => $image->width,
                'height' => $image->height,
                'alt_text' => $image->alt_text,
                'url' => route('admin.instagram-posts.image', ['instagramPost' => $this->id, 'imageId' => $image->id]),
                'thumb_url' => route('admin.instagram-posts.image.thumb', ['instagramPost' => $this->id, 'imageId' => $image->id]),
            ])->values(),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
            'deleted_at' => $this->deleted_at?->toISOString(),
        ];
    }
}
