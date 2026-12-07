<?php

namespace App\Services\Instagram;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * The only place that talks to the Instagram API. The token is sent in a header and is never logged or put in an
 * error message.
 */
class InstagramClient
{
    private const TIMEOUT_SECONDS = 30;

    /** A token and account id that are being tried out and are not saved yet (see using()). */
    private ?array $candidate = null;

    public function __construct(private readonly InstagramCredentials $credentials) {}

    /** A copy of this client that talks to Instagram with the given details, to check them before they are saved. */
    public function using(string $accountId, string $accessToken): static
    {
        $copy = clone $this;
        $copy->candidate = ['account_id' => $accountId, 'access_token' => $accessToken];

        return $copy;
    }

    public function isConfigured(): bool
    {
        return $this->candidate !== null || $this->credentials->isConfigured();
    }

    public function accountId(): string
    {
        return $this->candidate['account_id'] ?? (string) $this->credentials->accountId();
    }

    /** A read-only call that proves the token and the account id work. */
    public function me(): array
    {
        return $this->send('get', '/'.$this->accountId(), ['fields' => 'username']);
    }

    public function createImageContainer(string $imageUrl): string
    {
        $data = $this->send('post', '/'.$this->accountId().'/media', [
            'image_url' => $imageUrl,
            'is_carousel_item' => 'true',
        ]);

        return $this->requireId($data, 'image container');
    }

    /** @param  list<string>  $childIds */
    public function createCarouselContainer(array $childIds, string $caption): string
    {
        $data = $this->send('post', '/'.$this->accountId().'/media', [
            'media_type' => 'CAROUSEL',
            'children' => implode(',', $childIds),
            'caption' => $caption,
        ]);

        return $this->requireId($data, 'carousel container');
    }

    /** @return array{status_code: string} */
    public function containerStatus(string $containerId): array
    {
        $data = $this->send('get', '/'.$containerId, ['fields' => 'status_code']);

        return ['status_code' => (string) ($data['status_code'] ?? '')];
    }

    /** Publishes a finished container. The only call after which the post may be live on Instagram. */
    public function publish(string $creationId): string
    {
        $data = $this->send('post', '/'.$this->accountId().'/media_publish', ['creation_id' => $creationId]);

        return $this->requireId($data, 'published media');
    }

    public function permalink(string $mediaId): ?string
    {
        $data = $this->send('get', '/'.$mediaId, ['fields' => 'permalink']);

        return isset($data['permalink']) && is_string($data['permalink']) ? $data['permalink'] : null;
    }

    private function request(): PendingRequest
    {
        return Http::baseUrl((string) config('services.instagram.api_base'))
            ->withToken($this->candidate['access_token'] ?? (string) $this->credentials->accessToken())
            ->acceptJson()
            ->asForm()
            ->timeout(self::TIMEOUT_SECONDS);
    }

    private function send(string $method, string $path, array $params): array
    {
        try {
            $response = $method === 'get'
                ? $this->request()->get($path, $params)
                : $this->request()->post($path, $params);
        } catch (ConnectionException) {
            throw new InstagramApiException('Could not reach Instagram (the connection failed or timed out).', outcomeUnknown: true);
        }

        if ($response->failed()) {
            throw $this->exceptionFrom($response);
        }

        $json = $response->json();

        return is_array($json) ? $json : [];
    }

    private function exceptionFrom(Response $response): InstagramApiException
    {
        $error = $response->json('error');
        $error = is_array($error) ? $error : [];

        $message = isset($error['error_user_msg']) && is_string($error['error_user_msg']) && $error['error_user_msg'] !== ''
            ? $error['error_user_msg']
            : (is_string($error['message'] ?? null) ? $error['message'] : 'Instagram returned an error (HTTP '.$response->status().').');

        return new InstagramApiException(
            $message,
            isset($error['code']) ? (string) $error['code'] : null,
            isset($error['error_subcode']) ? (string) $error['error_subcode'] : null,
            is_string($error['fbtrace_id'] ?? null) ? $error['fbtrace_id'] : null,
            // A server error without an API error body says nothing about whether the call was applied.
            outcomeUnknown: $response->serverError() && $error === [],
        );
    }

    private function requireId(array $data, string $what): string
    {
        $id = $data['id'] ?? null;

        if (! is_string($id) && ! is_int($id)) {
            throw new InstagramApiException("Instagram did not return an id for the {$what}.", outcomeUnknown: true);
        }

        return (string) $id;
    }
}
