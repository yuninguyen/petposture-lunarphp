<?php

namespace App\Services\Instagram;

use App\Models\Setting;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;

/**
 * The Instagram account the admin is connected to. What the owner saved in the admin wins; with nothing saved, the
 * `.env` values in config/services.php are used, so a server configured the old way keeps working. Disconnecting in
 * the admin switches Instagram off even if `.env` still holds a token, until the owner connects again.
 *
 * The access token is stored encrypted, can be replaced but never read back, and is never part of any response.
 */
class InstagramCredentials
{
    public const SOURCE_ADMIN = 'admin';

    public const SOURCE_ENV = 'env';

    private const GROUP = 'instagram';

    private const KEYS = ['account_id', 'access_token', 'username', 'connected_at', 'disabled'];

    public function accountId(): ?string
    {
        if ($this->disabled()) {
            return null;
        }

        return $this->stored('account_id') ?? $this->fromConfig('account_id');
    }

    public function accessToken(): ?string
    {
        if ($this->disabled()) {
            return null;
        }

        $stored = $this->stored('access_token');

        if ($stored !== null) {
            try {
                return Crypt::decryptString($stored);
            } catch (DecryptException) {
                // Unreadable (the app key changed): treated as not connected, so the owner connects again.
                return null;
            }
        }

        return $this->fromConfig('access_token');
    }

    public function isConfigured(): bool
    {
        return filled($this->accountId()) && filled($this->accessToken());
    }

    /** Where the working credentials come from: the admin, the server's `.env`, or nowhere. */
    public function source(): ?string
    {
        if (! $this->isConfigured()) {
            return null;
        }

        return $this->stored('access_token') !== null ? self::SOURCE_ADMIN : self::SOURCE_ENV;
    }

    /** The handle seen the last time the connection was checked. */
    public function username(): ?string
    {
        return $this->isConfigured() ? $this->stored('username') : null;
    }

    public function connectedAt(): ?string
    {
        return $this->isConfigured() ? $this->stored('connected_at') : null;
    }

    /** Saves a connection that was already checked against Instagram. */
    public function connect(string $accountId, string $accessToken, ?string $username): void
    {
        Setting::set('instagram.account_id', trim($accountId), 'string', self::GROUP);
        Setting::set('instagram.access_token', Crypt::encryptString(trim($accessToken)), 'string', self::GROUP);
        Setting::set('instagram.username', (string) $username, 'string', self::GROUP);
        Setting::set('instagram.connected_at', now()->toIso8601String(), 'string', self::GROUP);
        Setting::set('instagram.disabled', '0', 'boolean', self::GROUP);
    }

    public function rememberUsername(?string $username): void
    {
        if ($this->stored('access_token') !== null) {
            Setting::set('instagram.username', (string) $username, 'string', self::GROUP);
        }
    }

    /** Removes what the admin saved and blocks the `.env` fallback until the next connect. */
    public function disconnect(): void
    {
        foreach (['account_id', 'access_token', 'username', 'connected_at'] as $key) {
            Setting::query()->where('key', "instagram.{$key}")->get()->each->delete();
        }

        Setting::set('instagram.disabled', '1', 'boolean', self::GROUP);
    }

    private function disabled(): bool
    {
        return (bool) Setting::get('instagram.disabled', false);
    }

    private function stored(string $key): ?string
    {
        $value = Setting::get("instagram.{$key}");

        return filled($value) ? (string) $value : null;
    }

    private function fromConfig(string $key): ?string
    {
        $value = config("services.instagram.{$key}");

        return filled($value) ? (string) $value : null;
    }
}
