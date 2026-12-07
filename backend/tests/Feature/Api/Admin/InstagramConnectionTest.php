<?php

declare(strict_types=1);

namespace Tests\Feature\Api\Admin;

use App\Models\Setting;
use App\Models\User;
use App\Services\Instagram\InstagramClient;
use App\Services\Instagram\InstagramCredentials;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class InstagramConnectionTest extends TestCase
{
    use RefreshDatabase;

    private const ACCOUNT = '17841433652650312';

    private const TOKEN = 'EAAtesttokenvalue1234567890abcdef';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        config([
            'services.instagram.access_token' => null,
            'services.instagram.account_id' => null,
            'services.instagram.api_base' => 'https://graph.example.test/v27.0',
        ]);
    }

    private function actingAsRole(string $role = 'admin'): User
    {
        $user = User::factory()->create();
        $user->assignRole($role);
        Sanctum::actingAs($user);

        return $user;
    }

    private function fakeInstagram(bool $accept = true): void
    {
        Http::fake(fn (Request $request) => $accept
            ? Http::response(['username' => 'petposture', 'id' => self::ACCOUNT])
            : Http::response(['error' => ['message' => 'Invalid OAuth access token.', 'code' => 190]], 401));
    }

    private function connect(array $overrides = [])
    {
        return $this->putJson('/api/admin/instagram/connection', array_merge([
            'account_id' => self::ACCOUNT,
            'access_token' => self::TOKEN,
        ], $overrides));
    }

    public function test_connecting_checks_instagram_then_saves_the_token_encrypted(): void
    {
        $user = $this->actingAsRole('admin');
        $this->fakeInstagram();

        $this->connect()
            ->assertOk()
            ->assertJsonPath('data.connected', true)
            ->assertJsonPath('data.source', 'admin')
            ->assertJsonPath('data.username', 'petposture')
            ->assertJsonPath('data.account_id', self::ACCOUNT);

        Http::assertSent(fn (Request $request) => $request->hasHeader('Authorization', 'Bearer '.self::TOKEN)
            && ! str_contains($request->url(), self::TOKEN));

        $raw = Setting::query()->where('key', 'instagram.access_token')->value('value');
        $this->assertNotSame(self::TOKEN, $raw);
        $this->assertStringNotContainsString(self::TOKEN, (string) $raw);
        $this->assertSame(self::TOKEN, app(InstagramCredentials::class)->accessToken());

        $log = Activity::query()->where('event', 'instagram_connected')->firstOrFail();
        $this->assertSame($user->id, $log->causer_id);
        $this->assertStringNotContainsString(self::TOKEN, json_encode($log->properties));
    }

    public function test_the_token_is_never_returned_by_any_endpoint(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram();

        $responses = [
            $this->connect()->getContent(),
            $this->getJson('/api/admin/instagram/connection')->getContent(),
            $this->postJson('/api/admin/instagram/connection/check')->getContent(),
        ];

        foreach ($responses as $body) {
            $this->assertStringNotContainsString(self::TOKEN, $body);
            $this->assertStringNotContainsString('access_token', $body);
        }
    }

    public function test_a_token_instagram_refuses_is_not_saved(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram(accept: false);

        $this->connect()->assertStatus(422);

        $this->assertSame(0, Setting::query()->where('key', 'like', 'instagram.%')->count());
        $this->assertFalse(app(InstagramCredentials::class)->isConfigured());
    }

    public function test_the_details_are_validated(): void
    {
        $this->actingAsRole('admin');
        Http::fake();

        $this->connect(['account_id' => 'abc'])->assertStatus(422)->assertJsonValidationErrors('account_id');
        $this->connect(['access_token' => 'short'])->assertStatus(422)->assertJsonValidationErrors('access_token');
        $this->connect(['access_token' => 'has a space in it, long enough here'])->assertStatus(422)->assertJsonValidationErrors('access_token');

        Http::assertNothingSent();
    }

    public function test_the_connection_shows_as_not_connected_with_nothing_saved(): void
    {
        $this->actingAsRole('admin');

        $this->getJson('/api/admin/instagram/connection')
            ->assertOk()
            ->assertJsonPath('data.connected', false)
            ->assertJsonPath('data.source', null);
    }

    public function test_the_env_token_still_works_and_is_reported_as_env(): void
    {
        $this->actingAsRole('admin');
        config(['services.instagram.access_token' => 'env-token', 'services.instagram.account_id' => self::ACCOUNT]);

        $this->getJson('/api/admin/instagram/connection')
            ->assertOk()
            ->assertJsonPath('data.connected', true)
            ->assertJsonPath('data.source', 'env');
    }

    public function test_a_saved_connection_wins_over_the_env_token(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram();
        config(['services.instagram.access_token' => 'env-token', 'services.instagram.account_id' => '999999999']);

        $this->connect()->assertOk();

        $this->assertSame(self::TOKEN, app(InstagramCredentials::class)->accessToken());
        $this->assertSame(self::ACCOUNT, app(InstagramCredentials::class)->accountId());
    }

    public function test_disconnecting_removes_the_token_and_switches_instagram_off_even_with_an_env_token(): void
    {
        $user = $this->actingAsRole('admin');
        $this->fakeInstagram();
        config(['services.instagram.access_token' => 'env-token', 'services.instagram.account_id' => self::ACCOUNT]);
        $this->connect()->assertOk();

        $this->deleteJson('/api/admin/instagram/connection')
            ->assertOk()
            ->assertJsonPath('data.connected', false);

        $this->assertSame(0, Setting::query()->whereIn('key', ['instagram.access_token', 'instagram.account_id'])->count());
        $this->assertFalse(app(InstagramCredentials::class)->isConfigured());
        $this->assertSame($user->id, Activity::query()->where('event', 'instagram_disconnected')->firstOrFail()->causer_id);

        // Connecting again turns it back on.
        $this->connect()->assertOk()->assertJsonPath('data.connected', true);
    }

    public function test_check_reports_the_account_and_fails_when_not_connected(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram();

        $this->postJson('/api/admin/instagram/connection/check')->assertStatus(422);

        $this->connect()->assertOk();

        $this->postJson('/api/admin/instagram/connection/check')
            ->assertOk()
            ->assertJsonPath('data.checked_username', 'petposture');
    }

    public function test_an_unreadable_saved_token_counts_as_not_connected(): void
    {
        Setting::set('instagram.account_id', self::ACCOUNT, 'string', 'instagram');
        Setting::set('instagram.access_token', 'not-an-encrypted-value', 'string', 'instagram');

        $this->assertFalse(app(InstagramCredentials::class)->isConfigured());
    }

    public function test_only_owner_roles_can_use_it(): void
    {
        Http::fake();

        $this->getJson('/api/admin/instagram/connection')->assertUnauthorized();

        foreach (['staff', 'Content Writer'] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/admin/instagram/connection')->assertForbidden();
            $this->connect()->assertForbidden();
            $this->postJson('/api/admin/instagram/connection/check')->assertForbidden();
            $this->deleteJson('/api/admin/instagram/connection')->assertForbidden();
        }

        Http::assertNothingSent();
        $this->assertSame(0, Setting::query()->where('key', 'like', 'instagram.%')->count());
    }

    public function test_publishing_uses_the_connection_saved_in_the_admin(): void
    {
        $this->actingAsRole('admin');
        Setting::set('instagram.account_id', self::ACCOUNT, 'string', 'instagram');
        Setting::set('instagram.access_token', Crypt::encryptString(self::TOKEN), 'string', 'instagram');

        $this->assertTrue(app(InstagramClient::class)->isConfigured());
        $this->assertSame(self::ACCOUNT, app(InstagramClient::class)->accountId());
    }
}
