<?php

namespace App\Models;

use App\Casts\UtcDateTime;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Phase 2: one record per publishing attempt, so retries keep their own error code, subcode and message. */
class InstagramPublishingAttempt extends Model
{
    protected $fillable = [
        'instagram_post_id',
        'attempt_number',
        'status',
        'attempted_at',
        'error_code',
        'error_subcode',
        'error_message',
    ];

    protected function casts(): array
    {
        return ['attempted_at' => UtcDateTime::class];
    }

    public function post(): BelongsTo
    {
        return $this->belongsTo(InstagramPost::class, 'instagram_post_id');
    }
}
