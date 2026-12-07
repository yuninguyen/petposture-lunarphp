<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * One slide of a carousel. `original_path` is a path on the private instagram disk and is never overwritten;
 * the Phase 2 API-compatible derivative lives at `derivative_path`.
 *
 * @property int $id
 * @property int $instagram_post_id
 * @property string $original_path
 * @property string|null $derivative_path
 * @property int $width
 * @property int $height
 * @property int|null $api_width
 * @property int|null $api_height
 * @property string $mime
 * @property int $file_size
 * @property int $sort_order
 * @property string|null $alt_text
 * @property string|null $ig_container_id
 */
class InstagramImage extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'instagram_post_id',
        'original_path',
        'derivative_path',
        'width',
        'height',
        'api_width',
        'api_height',
        'mime',
        'file_size',
        'sort_order',
        'alt_text',
        'ig_container_id',
    ];

    public function post(): BelongsTo
    {
        return $this->belongsTo(InstagramPost::class, 'instagram_post_id');
    }

    /** The list thumbnail sits beside the original, in a thumbs/ folder, under the same file name. */
    public function thumbnailPath(): string
    {
        return self::thumbnailPathFor($this->original_path);
    }

    public static function thumbnailPathFor(string $originalPath): string
    {
        return dirname($originalPath).'/thumbs/'.basename($originalPath);
    }
}
