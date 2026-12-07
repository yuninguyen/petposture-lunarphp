<?php

declare(strict_types=1);

namespace Tests\Feature\Api\Admin;

use App\Enums\InstagramPostStatus;
use App\Models\InstagramImage;
use App\Models\InstagramPost;
use App\Models\User;
use App\Services\Instagram\InstagramMediaLink;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InstagramPublishTest extends TestCase
{
    use RefreshDatabase;

    private const PERMALINK = 'https://www.instagram.com/p/Dgli2lADofL/';

    private const ACCOUNT = '17841433652650312';

    /** Switches for the fake Instagram API. */
    private array $api = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        config([
            'instagram.disk' => 'local',
            'services.instagram.access_token' => 'test-token',
            'services.instagram.account_id' => self::ACCOUNT,
            'services.instagram.poll_interval' => 0,
        ]);
        Storage::fake('local');
        $this->api = [];
    }

    private function actingAsRole(string $role = 'admin'): User
    {
        $user = User::factory()->create();
        $user->assignRole($role);
        Sanctum::actingAs($user);

        return $user;
    }

    private function readyPost(int $images = 2, string $status = 'ready'): InstagramPost
    {
        $post = InstagramPost::query()->create([
            'title' => 'Slow feeders for Frenchies',
            'caption' => "Does your Frenchie eat too fast?\n\n#frenchie #dogfeeding",
            'status' => $status,
        ]);

        for ($i = 1; $i <= $images; $i++) {
            $path = "instagram/{$post->id}/{$i}.jpg";
            $canvas = imagecreatetruecolor(360, 480);
            ob_start();
            imagejpeg($canvas, null, 80);
            $bytes = (string) ob_get_clean();
            imagedestroy($canvas);
            Storage::disk('local')->put($path, $bytes);

            InstagramImage::query()->create([
                'instagram_post_id' => $post->id,
                'original_path' => $path,
                'width' => 360,
                'height' => 480,
                'mime' => 'image/jpeg',
                'file_size' => strlen($bytes),
                'sort_order' => $i,
            ]);
        }

        return $post;
    }

    /** A fake Instagram API that behaves like the real one unless a switch in $this->api says otherwise. */
    private function fakeInstagram(): void
    {
        $count = 0;

        Http::fake(function (Request $request) use (&$count) {
            $url = $request->url();
            $data = $request->data();

            if ($request->method() === 'POST' && str_ends_with($url, '/'.self::ACCOUNT.'/media_publish')) {
                if ($this->api['publish_times_out'] ?? false) {
                    throw new ConnectionException('timed out');
                }

                return Http::response(['id' => 'media-9']);
            }

            if ($request->method() === 'POST' && str_ends_with($url, '/'.self::ACCOUNT.'/media')) {
                if (($this->api['container_error'] ?? false) && isset($data['is_carousel_item'])) {
                    return Http::response(['error' => [
                        'message' => 'Invalid parameter',
                        'error_user_msg' => 'The image could not be fetched.',
                        'code' => 9004,
                        'error_subcode' => 2207052,
                        'fbtrace_id' => 'trace-1',
                    ]], 400);
                }

                return Http::response(['id' => ($data['media_type'] ?? null) === 'CAROUSEL' ? 'carousel-1' : 'child-'.(++$count)]);
            }

            if ($request->method() === 'GET' && str_contains($url, 'fields=status_code')) {
                return Http::response(['status_code' => $this->api['status'] ?? 'FINISHED']);
            }

            if ($request->method() === 'GET' && str_contains($url, 'fields=permalink')) {
                return ($this->api['no_permalink'] ?? false)
                    ? Http::response(['error' => ['message' => 'nope', 'code' => 100]], 400)
                    : Http::response(['permalink' => self::PERMALINK]);
            }

            if ($request->method() === 'GET' && str_contains($url, 'fields=username')) {
                return Http::response(['username' => 'petposture', 'id' => self::ACCOUNT]);
            }

            return Http::response(['error' => ['message' => 'unexpected call']], 500);
        });
    }

    private function publish(InstagramPost $post, array $body = [])
    {
        return $this->postJson("/api/admin/instagram-posts/{$post->id}/publish", $body);
    }

    public function test_publishing_posts_the_carousel_and_marks_the_post_posted(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram();
        $post = $this->readyPost(2);

        $response = $this->publish($post);

        $response->assertOk()->assertJsonPath('data.status', 'posted')->assertJsonPath('data.permalink', self::PERMALINK);

        $post->refresh();
        $this->assertSame(InstagramPostStatus::Posted, $post->status);
        $this->assertNotNull($post->published_at);
        $this->assertSame('media-9', $post->publishing->ig_media_id);
        $this->assertSame('carousel-1', $post->publishing->ig_creation_id);
        $this->assertSame('api', $post->publishing->posting_method);
        $this->assertSame(['published'], $post->attempts()->pluck('status')->all());
        $this->assertSame(['child-1', 'child-2'], $post->images()->pluck('ig_container_id')->all());

        Http::assertSent(fn (Request $request) => $request->hasHeader('Authorization', 'Bearer test-token')
            && str_ends_with($request->url(), '/media_publish'));
        Http::assertSent(function (Request $request) {
            $data = $request->data();

            return ($data['media_type'] ?? null) === 'CAROUSEL'
                && $data['children'] === 'child-1,child-2'
                && str_contains($data['caption'], 'Does your Frenchie eat too fast?');
        });
        Http::assertSent(fn (Request $request) => isset($request->data()['image_url'])
            && str_contains($request->data()['image_url'], '/api/instagram-media/'));
    }

    public function test_the_token_is_never_sent_in_the_url_or_the_body(): void
    {
        $this->actingAsRole('admin');
        $this->fakeInstagram();

        $this->publish($this->readyPost(2))->assertOk();

        Http::assertNotSent(fn (Request $request) => str_contains($request->url(), 'test-token')
            || str_contains(json_encode($request->data()), 'test-token'));
    }

    public function test_it_refuses_when_instagram_is_not_configured(): void
    {
        $this->actingAsRole('admin');
        Http::fake();
        config(['services.instagram.access_token' => null]);

        $this->publish($this->readyPost())->assertStatus(422)->assertJsonPath('needs_confirmation', false);

        Http::assertNothingSent();
    }

    public function test_only_a_ready_post_can_be_published(): void
    {
        $this->actingAsRole('admin');
        Http::fake();

        $this->publish($this->readyPost(2, 'draft'))->assertStatus(422);
        $this->publish($this->readyPost(2, 'posted'))->assertStatus(422);

        Http::assertNothingSent();
    }

    public function test_the_ready_rules_are_checked_again_before_publishing(): void
    {
        $this->actingAsRole('admin');
        Http::fake();

        $this->publish($this->readyPost(1))->assertStatus(422);

        Http::assertNothingSent();
    }

    public function test_a_missing_image_file_stops_everything_before_instagram_is_called(): void
    {
        $this->actingAsRole('admin');
        Http::fake();
        $post = $this->readyPost(2);
        Storage::disk('local')->delete($post->images()->first()->original_path);

        $this->publish($post)->assertStatus(422);

        Http::assertNothingSent();
        $this->assertSame(0, $post->attempts()->count());
    }

    public function test_staff_and_content_writers_cannot_publish(): void
    {
        $this->fakeInstagram();
        $post = $this->readyPost();

        $this->actingAsRole('staff');
        $this->publish($post)->assertForbidden();

        $this->actingAsRole('Content Writer');
        $this->publish($post)->assertForbidden();

        Http::assertNothingSent();
        $this->assertSame(InstagramPostStatus::Ready, $post->fresh()->status);
    }

    public function test_guests_cannot_publish(): void
    {
        $this->publish($this->readyPost())->assertUnauthorized();
    }

    public function test_an_instagram_error_keeps_the_post_ready_and_records_the_attempt(): void
    {
        $this->actingAsRole('admin');
        $this->api['container_error'] = true;
        $this->fakeInstagram();
        $post = $this->readyPost();

        $this->publish($post)
            ->assertStatus(422)
            ->assertJsonPath('needs_confirmation', false)
            ->assertJsonFragment(['message' => 'Instagram did not accept the post, and nothing was published. The image could not be fetched.']);

        $post->refresh();
        $this->assertSame(InstagramPostStatus::Ready, $post->status);
        $attempt = $post->attempts()->first();
        $this->assertSame('failed', $attempt->status);
        $this->assertSame('9004', $attempt->error_code);
        $this->assertSame('2207052', $attempt->error_subcode);
        $this->assertSame('trace-1', $post->publishing->fbtrace_id);

        Http::assertNotSent(fn (Request $request) => str_ends_with($request->url(), '/media_publish'));
    }

    public function test_a_container_that_fails_processing_stops_before_publishing(): void
    {
        $this->actingAsRole('admin');
        $this->api['status'] = 'ERROR';
        $this->fakeInstagram();
        $post = $this->readyPost();

        $this->publish($post)->assertStatus(422);

        $this->assertSame(InstagramPostStatus::Ready, $post->fresh()->status);
        $this->assertSame('failed', $post->attempts()->first()->status);
        Http::assertNotSent(fn (Request $request) => str_ends_with($request->url(), '/media_publish'));
    }

    public function test_a_lost_answer_to_the_publish_call_blocks_a_second_post_until_the_owner_confirms(): void
    {
        $this->actingAsRole('admin');
        $this->api['publish_times_out'] = true;
        $this->fakeInstagram();
        $post = $this->readyPost();

        $this->publish($post)->assertStatus(422)->assertJsonPath('needs_confirmation', true);

        $this->assertSame(InstagramPostStatus::Ready, $post->fresh()->status);
        $this->assertSame('unknown', $post->attempts()->first()->status);

        // Pressing the button again does nothing until the owner says it is not on Instagram.
        $before = count(Http::recorded());
        $this->publish($post)->assertStatus(422)->assertJsonPath('needs_confirmation', true);
        $this->assertCount($before, Http::recorded());

        $this->api['publish_times_out'] = false;
        $this->publish($post, ['confirm_not_posted' => true])->assertOk()->assertJsonPath('data.status', 'posted');

        $this->assertSame(['unknown', 'published'], $post->attempts()->orderBy('attempt_number')->pluck('status')->all());
    }

    public function test_a_post_instagram_already_has_is_never_published_again(): void
    {
        $this->actingAsRole('admin');
        $this->api['no_permalink'] = true;
        $this->fakeInstagram();
        $post = $this->readyPost();

        // The publish call worked but the link could not be read: the post is live, so it stays Ready for "Mark as posted".
        $this->publish($post)->assertStatus(422)->assertJsonFragment(['message' => 'The post is live on Instagram (media id media-9), but its link could not be read. Open it on Instagram and use "Mark as posted" with its link.']);
        $this->assertSame(InstagramPostStatus::Ready, $post->fresh()->status);

        $before = count(Http::recorded());
        $this->publish($post, ['confirm_not_posted' => true])->assertStatus(422);

        $this->assertCount($before, Http::recorded());
        $this->assertSame(1, $post->attempts()->count());
    }

    public function test_the_media_link_serves_the_slide_to_meta_only_while_it_is_fresh(): void
    {
        $post = $this->readyPost(1);
        $image = $post->images()->first();

        $this->get(InstagramMediaLink::make($image))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/jpeg');

        $expired = InstagramMediaLink::make($image, now()->subMinute()->getTimestamp());
        $this->get($expired)->assertNotFound();

        $tampered = preg_replace('#/instagram-media/\d+/#', '/instagram-media/'.($image->id + 999).'/', InstagramMediaLink::make($image));
        $this->get($tampered)->assertNotFound();

        $this->get("/api/instagram-media/{$image->id}/".now()->addHour()->getTimestamp().'/'.str_repeat('a', 64))->assertNotFound();
    }

    public function test_the_check_command_reports_the_account_without_posting(): void
    {
        $this->fakeInstagram();

        $this->artisan('instagram:check')
            ->expectsOutputToContain('@petposture')
            ->assertSuccessful();

        Http::assertNotSent(fn (Request $request) => $request->method() === 'POST');
    }

    public function test_the_check_command_fails_clearly_when_not_configured(): void
    {
        Http::fake();
        config(['services.instagram.account_id' => null]);

        $this->artisan('instagram:check')->assertFailed();

        Http::assertNothingSent();
    }
}
