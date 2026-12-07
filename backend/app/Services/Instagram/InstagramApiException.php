<?php

namespace App\Services\Instagram;

use RuntimeException;

/**
 * A failed call to the Instagram API. `outcomeUnknown` is true when we cannot tell whether Meta acted on the call
 * (a timeout or a lost connection), which matters for the publish call: the post may already be live.
 */
class InstagramApiException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly ?string $apiCode = null,
        public readonly ?string $apiSubcode = null,
        public readonly ?string $fbtraceId = null,
        public readonly bool $outcomeUnknown = false,
    ) {
        parent::__construct($message);
    }
}
