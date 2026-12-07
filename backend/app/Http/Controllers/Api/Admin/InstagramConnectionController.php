<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Services\Instagram\InstagramApiException;
use App\Services\Instagram\InstagramClient;
use App\Services\Instagram\InstagramCredentials;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Connects the PetPosture Instagram account from the admin. Owner roles only (the routes' role middleware). The access
 * token is checked against Instagram before it is saved, is stored encrypted, and is never returned or logged.
 */
class InstagramConnectionController extends Controller
{
    public function __construct(
        private readonly InstagramCredentials $credentials,
        private readonly InstagramClient $client,
    ) {}

    public function show(): JsonResponse
    {
        return response()->json(['data' => $this->state()]);
    }

    public function connect(Request $request): JsonResponse
    {
        $data = $request->validate([
            'account_id' => ['required', 'string', 'regex:/^\d{5,32}$/'],
            'access_token' => ['required', 'string', 'min:20', 'max:1024', 'regex:/^\S+$/'],
        ], [
            'account_id.regex' => 'The account id is the number shown for the Instagram account in the Meta app (digits only).',
            'access_token.regex' => 'The access token has no spaces. Paste it again without any.',
        ]);

        $accountId = trim($data['account_id']);
        $token = trim($data['access_token']);

        try {
            $account = $this->client->using($accountId, $token)->me();
        } catch (InstagramApiException $exception) {
            return response()->json([
                'message' => 'Instagram refused these details: '.$exception->getMessage(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $username = is_string($account['username'] ?? null) ? $account['username'] : null;

        if ($username === null) {
            return response()->json([
                'message' => 'Instagram answered, but did not name an account. Check the account id.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $this->credentials->connect($accountId, $token, $username);

        activity()
            ->causedBy($request->user())
            ->event('instagram_connected')
            ->withProperties(['account_id' => $accountId, 'username' => $username])
            ->log('instagram_connected');

        return response()->json(['data' => $this->state()]);
    }

    /** Read-only: asks Instagram who the saved token belongs to. */
    public function check(): JsonResponse
    {
        if (! $this->credentials->isConfigured()) {
            return response()->json(['message' => 'Instagram is not connected.'], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        try {
            $account = $this->client->me();
        } catch (InstagramApiException $exception) {
            return response()->json([
                'message' => 'Instagram refused the check: '.$exception->getMessage(),
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $this->credentials->rememberUsername(is_string($account['username'] ?? null) ? $account['username'] : null);

        return response()->json(['data' => $this->state() + ['checked_username' => $account['username'] ?? null]]);
    }

    public function disconnect(Request $request): JsonResponse
    {
        $this->credentials->disconnect();

        activity()
            ->causedBy($request->user())
            ->event('instagram_disconnected')
            ->log('instagram_disconnected');

        return response()->json(['data' => $this->state()]);
    }

    /** What the screen needs. Never includes the token. */
    private function state(): array
    {
        return [
            'connected' => $this->credentials->isConfigured(),
            'source' => $this->credentials->source(),
            'account_id' => $this->credentials->accountId(),
            'username' => $this->credentials->username(),
            'connected_at' => $this->credentials->connectedAt(),
        ];
    }
}
