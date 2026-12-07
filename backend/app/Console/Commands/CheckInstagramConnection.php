<?php

namespace App\Console\Commands;

use App\Services\Instagram\InstagramApiException;
use App\Services\Instagram\InstagramClient;
use Illuminate\Console\Command;

class CheckInstagramConnection extends Command
{
    protected $signature = 'instagram:check';

    protected $description = 'Read-only check that the Instagram token and account id work. Posts nothing.';

    public function handle(InstagramClient $client): int
    {
        if (! $client->isConfigured()) {
            $this->error('Instagram is not connected: connect it on the Instagram Posts page, or set INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_ACCOUNT_ID in the environment.');

            return self::FAILURE;
        }

        try {
            $account = $client->me();
        } catch (InstagramApiException $exception) {
            $this->error('Instagram refused the check: '.$exception->getMessage());

            return self::FAILURE;
        }

        $this->info('Connected to Instagram account: @'.($account['username'] ?? 'unknown').' (id '.$client->accountId().')');

        return self::SUCCESS;
    }
}
