<?php

namespace App\Models;

use App\Casts\UtcDateTime;
use App\Enums\InstagramPostStatus;
use App\Enums\InstagramPostType;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * An Instagram carousel prepared in the admin and posted by hand (Phase 1).
 * "Posted at" in the UI is `published_at`. All datetimes are stored in UTC.
 *
 * @property int $id
 * @property string $title
 * @property string|null $caption
 * @property int|null $blog_post_id
 * @property InstagramPostStatus $status
 * @property InstagramPostType $post_type
 * @property Carbon|null $scheduled_at
 * @property Carbon|null $published_at
 * @property string|null $permalink
 * @property int|null $created_by
 * @property int|null $updated_by
 */
class InstagramPost extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'title',
        'caption',
        'blog_post_id',
        'status',
        'post_type',
        'scheduled_at',
        'published_at',
        'permalink',
    ];

    protected $attributes = [
        'status' => 'draft',
        'post_type' => 'carousel',
    ];

    protected function casts(): array
    {
        return [
            'status' => InstagramPostStatus::class,
            'post_type' => InstagramPostType::class,
            'scheduled_at' => UtcDateTime::class,
            'published_at' => UtcDateTime::class,
        ];
    }

    protected static function booted(): void
    {
        // A soft delete only marks the images deleted: their files are never touched (only a purge removes files).
        static::deleting(function (InstagramPost $post): void {
            if (! $post->isForceDeleting()) {
                InstagramImage::query()->where('instagram_post_id', $post->id)->delete();
            }
        });

        static::restoring(function (InstagramPost $post): void {
            InstagramImage::onlyTrashed()->where('instagram_post_id', $post->id)->restore();
        });
    }

    public function images(): HasMany
    {
        return $this->hasMany(InstagramImage::class)->orderBy('sort_order')->orderBy('id');
    }

    public function blogPost(): BelongsTo
    {
        return $this->belongsTo(Post::class, 'blog_post_id');
    }

    public function publishing(): HasOne
    {
        return $this->hasOne(InstagramPublishing::class);
    }

    public function attempts(): HasMany
    {
        return $this->hasMany(InstagramPublishingAttempt::class);
    }
}
