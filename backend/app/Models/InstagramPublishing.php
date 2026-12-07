<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Phase 2: one row per post, created only when API publishing is attempted. Not used in Phase 1. */
class InstagramPublishing extends Model
{
    protected $table = 'instagram_publishing';

    protected $fillable = [
        'instagram_post_id',
        'instagram_account_id',
        'ig_user_id',
        'ig_creation_id',
        'ig_media_id',
        'posting_method',
        'fbtrace_id',
    ];

    public function post(): BelongsTo
    {
        return $this->belongsTo(InstagramPost::class, 'instagram_post_id');
    }
}
