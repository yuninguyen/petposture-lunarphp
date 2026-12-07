<?php

namespace App\Services\Instagram;

use RuntimeException;

/** Publishing did not complete. The message is written for the admin who pressed the button. */
class InstagramPublishException extends RuntimeException
{
    /** @param  bool  $needsConfirmation  true when a retry is only safe after the owner checked Instagram */
    public function __construct(string $message, public readonly bool $needsConfirmation = false)
    {
        parent::__construct($message);
    }
}
