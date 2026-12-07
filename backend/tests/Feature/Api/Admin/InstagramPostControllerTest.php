<?php

declare(strict_types=1);

namespace Tests\Feature\Api\Admin;

use App\Enums\InstagramPostStatus;
use App\Models\BlogCategory;
use App\Models\InstagramPost;
use App\Models\Post;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;
use ZipArchive;

class InstagramPostControllerTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/admin/instagram-posts';

    private const PERMALINK = 'https://www.instagram.com/p/Dgli2lADofL/';

    private array $tempFiles = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        config(['instagram.disk' => 'local']);
        Storage::fake('local');
    }

    protected function tearDown(): void
    {
        foreach ($this->tempFiles as $file) {
            @unlink($file);
        }

        parent::tearDown();
    }

    private function actingAsRole(string $role = 'admin'): User
    {
        $user = User::factory()->create();
        $user->assignRole($role);
        Sanctum::actingAs($user);

        return $user;
    }

    private function jpeg(int $width = 360, int $height = 480): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, imagecolorallocate($image, random_int(0, 255), random_int(0, 255), random_int(0, 255)));
        $path = tempnam(sys_get_temp_dir(), 'igc').'.jpg';
        imagejpeg($image, $path, 80);
        imagedestroy($image);
        $this->tempFiles[] = $path;

        return new UploadedFile($path, 'slide.jpg', 'image/jpeg', null, true);
    }

    /** @return list<array{file: UploadedFile}> */
    private function files(int $count): array
    {
        return array_map(fn () => ['file' => $this->jpeg()], range(1, $count));
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'title' => 'Slow feeders for Frenchies',
            'caption' => "Does your Frenchie eat too fast?\n\n#frenchie #slowfeeder",
            'status' => 'draft',
        ], $overrides);
    }

    private function create(array $overrides = []): TestResponse
    {
        return $this->post(self::URL, $this->payload($overrides), ['Accept' => 'application/json']);
    }

    private function update(InstagramPost $post, array $overrides = []): TestResponse
    {
        return $this->post(self::URL.'/'.$post->id, $this->payload(['_method' => 'PUT'] + $overrides), ['Accept' => 'application/json']);
    }

    private function readyPost(array $overrides = []): InstagramPost
    {
        $this->actingAsRole();
        $id = $this->create($overrides + ['status' => 'ready', 'slides' => $this->files(2)])->assertCreated()->json('data.id');

        return InstagramPost::query()->findOrFail($id);
    }

    private function makeBlogPost(): Post
    {
        return Post::query()->create([
            'blog_category_id' => BlogCategory::factory()->create()->id,
            'type' => Post::TYPE_ARTICLE,
            'title' => 'Tilted Bowl vs Slow Feeder',
            'slug' => 'tilted-bowl-vs-slow-feeder',
            'content' => 'Body.',
            'status' => 'published',
            'published_at' => now(),
        ]);
    }

    // ---------------------------------------------------------------- who may use it

    public function test_a_visitor_is_not_logged_in(): void
    {
        $this->getJson(self::URL)->assertUnauthorized();
    }

    public function test_core_roles_may_use_it_and_business_roles_may_not(): void
    {
        foreach (['super_admin', 'admin', 'staff'] as $role) {
            $this->actingAsRole($role);
            $this->getJson(self::URL)->assertOk();
        }

        foreach (['Product Manager', 'Order Manager', 'Support', 'Content Writer'] as $role) {
            $this->actingAsRole($role);
            $this->getJson(self::URL)->assertForbidden();
            $this->create()->assertForbidden();
        }
    }

    // ---------------------------------------------------------------- create / validation

    public function test_a_draft_saves_with_no_images_and_no_caption(): void
    {
        $this->actingAsRole();

        $this->create(['caption' => null])->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.image_count', 0);
    }

    public function test_a_draft_with_an_invalid_image_is_still_rejected(): void
    {
        $this->actingAsRole();

        $this->create(['slides' => [['file' => $this->jpeg(400, 400)]]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['slides.0.file']);
    }

    public function test_title_is_required_and_capped_at_100_code_points(): void
    {
        $this->actingAsRole();

        $this->create(['title' => ''])->assertUnprocessable()->assertJsonValidationErrors(['title']);
        $this->create(['title' => str_repeat('🐾', 100)])->assertCreated();
        $this->create(['title' => str_repeat('🐾', 101)])->assertUnprocessable()->assertJsonValidationErrors(['title']);
    }

    public function test_caption_is_capped_at_2200_code_points_and_the_message_names_the_rule(): void
    {
        $this->actingAsRole();

        $this->create(['caption' => str_repeat('🐾', 2200)])->assertCreated();

        $this->create(['caption' => str_repeat('🐾', 2201)])
            ->assertUnprocessable()
            ->assertJsonPath('errors.caption.0', fn (string $message) => str_contains($message, '2,200') && str_contains($message, '2201'));
    }

    public function test_crlf_line_breaks_are_normalised_before_counting_and_storing(): void
    {
        $this->actingAsRole();

        // 700 x "aa\r\n" is 2800 raw characters (over the limit) but 2100 once normalised (within it).
        $caption = str_repeat("aa\r\n", 700);

        $id = $this->create(['caption' => $caption])->assertCreated()->json('data.id');

        // Laravel's TrimStrings middleware drops the trailing line break; the ones inside stay as single LF.
        $this->assertSame(rtrim(str_repeat("aa\n", 700)), InstagramPost::query()->findOrFail($id)->caption);
    }

    public function test_at_most_five_hashtags_duplicates_included(): void
    {
        $this->actingAsRole();

        $this->create(['caption' => '#a #b #c #d #e'])->assertCreated();
        $this->create(['caption' => '#a #b #c #d #e #f'])->assertUnprocessable()->assertJsonValidationErrors(['caption']);
        $this->create(['caption' => '#a #a #a #a #a #a'])->assertUnprocessable()->assertJsonValidationErrors(['caption']);
        $this->create(['caption' => '#a, #b, #c, #d, #e, #f,'])->assertUnprocessable()->assertJsonValidationErrors(['caption']);
    }

    public function test_the_hashtag_limit_is_read_from_config(): void
    {
        $this->actingAsRole();
        config(['instagram.max_hashtags' => 2]);

        $this->create(['caption' => '#a #b #c'])->assertUnprocessable()->assertJsonValidationErrors(['caption']);
    }

    public function test_failed_cannot_be_submitted_as_a_status(): void
    {
        $this->actingAsRole();

        $this->create(['status' => 'failed'])->assertUnprocessable()->assertJsonValidationErrors(['status']);
        $this->create(['status' => 'publishing'])->assertUnprocessable()->assertJsonValidationErrors(['status']);
    }

    public function test_ready_needs_a_caption_and_two_to_ten_images(): void
    {
        $this->actingAsRole();

        $this->create(['status' => 'ready', 'caption' => null, 'slides' => $this->files(2)])
            ->assertUnprocessable()->assertJsonValidationErrors(['caption']);

        $this->create(['status' => 'ready', 'slides' => $this->files(1)])
            ->assertUnprocessable()->assertJsonValidationErrors(['slides']);

        $this->create(['status' => 'ready'])
            ->assertUnprocessable()->assertJsonValidationErrors(['slides']);

        $this->create(['status' => 'ready', 'slides' => $this->files(10)])->assertCreated();
    }

    public function test_eleven_images_are_rejected_even_for_a_draft(): void
    {
        $this->actingAsRole();

        $this->create(['slides' => $this->files(11)])->assertUnprocessable()->assertJsonValidationErrors(['slides']);
        $this->assertSame(0, InstagramPost::query()->count());
    }

    public function test_an_image_that_is_not_a_jpg_is_rejected(): void
    {
        $this->actingAsRole();

        $image = imagecreatetruecolor(360, 480);
        $path = tempnam(sys_get_temp_dir(), 'igc').'.jpg';
        imagepng($image, $path);
        $this->tempFiles[] = $path;

        $this->create(['slides' => [['file' => new UploadedFile($path, 'fake.jpg', 'image/jpeg', null, true)]]])
            ->assertUnprocessable()->assertJsonValidationErrors(['slides.0.file']);
    }

    public function test_a_failed_save_leaves_no_files_behind(): void
    {
        $this->actingAsRole();

        // The second image is invalid, so the whole save fails and nothing is written.
        $this->create(['slides' => [['file' => $this->jpeg()], ['file' => $this->jpeg(400, 400)]]])->assertUnprocessable();

        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame(0, InstagramPost::query()->count());
    }

    // ---------------------------------------------------------------- permalink and Posted

    public function test_posted_needs_a_permalink_and_a_posted_time(): void
    {
        $this->actingAsRole();
        $base = ['status' => 'posted', 'slides' => $this->files(2)];

        $this->create($base + ['published_at' => '2026-12-05T19:15'])
            ->assertUnprocessable()->assertJsonValidationErrors(['permalink']);

        $this->create(['status' => 'posted', 'slides' => $this->files(2), 'permalink' => self::PERMALINK])
            ->assertUnprocessable()->assertJsonValidationErrors(['published_at']);
    }

    public function test_a_posted_post_is_stored_with_a_canonical_permalink_and_utc_time(): void
    {
        $this->actingAsRole();

        $id = $this->create([
            'status' => 'posted',
            'slides' => $this->files(2),
            'permalink' => 'https://instagram.com/p/Dgli2lADofL?igsh=tracking',
            'published_at' => '2026-12-05T19:15',
        ])->assertCreated()
            ->assertJsonPath('data.permalink', self::PERMALINK)
            ->assertJsonPath('data.published_at_local', '2026-12-05T19:15')
            ->assertJsonPath('data.posted_label', '5 Dec 2026, 19:15')
            ->json('data.id');

        $this->assertSame('2026-12-06 00:15:00', DB::table('instagram_posts')->where('id', $id)->value('published_at'));
    }

    public function test_utc_storage_does_not_depend_on_the_php_timezone(): void
    {
        $this->actingAsRole();
        $previous = date_default_timezone_get();
        date_default_timezone_set('America/New_York');

        try {
            $id = $this->create(['scheduled_date' => '2026-12-09', 'published_at' => '2026-12-05T19:15'])->assertCreated()->json('data.id');
        } finally {
            date_default_timezone_set($previous);
        }

        $this->assertSame('2026-12-09 05:00:00', DB::table('instagram_posts')->where('id', $id)->value('scheduled_at'));
        $this->assertSame('2026-12-06 00:15:00', DB::table('instagram_posts')->where('id', $id)->value('published_at'));
        $this->getJson(self::URL.'/'.$id)->assertJsonPath('data.scheduled_date', '2026-12-09');
    }

    public function test_an_invalid_permalink_is_rejected(): void
    {
        $this->actingAsRole();

        foreach (['https://instagram.com.attacker.com/p/example', 'http://www.instagram.com/p/abc/', 'https://www.instagram.com/stories/abc/'] as $link) {
            $this->create(['permalink' => $link])->assertUnprocessable()->assertJsonValidationErrors(['permalink']);
        }
    }

    public function test_a_duplicate_permalink_is_rejected(): void
    {
        $this->actingAsRole();
        $this->create(['permalink' => self::PERMALINK])->assertCreated();

        $this->create(['permalink' => 'https://instagram.com/p/Dgli2lADofL?igsh=x'])
            ->assertUnprocessable()->assertJsonValidationErrors(['permalink']);
    }

    public function test_a_soft_deleted_post_keeps_its_permalink_reserved_until_it_is_purged(): void
    {
        $this->actingAsRole();
        $id = $this->create(['permalink' => self::PERMALINK])->assertCreated()->json('data.id');
        $this->deleteJson(self::URL.'/'.$id)->assertNoContent();

        $this->create(['permalink' => self::PERMALINK])
            ->assertUnprocessable()
            ->assertJsonPath('errors.permalink.0', fn (string $message) => str_contains($message, 'deleted') && str_contains($message, 'purge'));

        $this->deleteJson(self::URL.'/'.$id.'/purge')->assertNoContent();

        $this->create(['permalink' => self::PERMALINK])->assertCreated();
    }

    public function test_the_database_itself_refuses_two_posts_with_one_permalink_but_allows_many_nulls(): void
    {
        InstagramPost::query()->create(['title' => 'A', 'permalink' => null]);
        InstagramPost::query()->create(['title' => 'B', 'permalink' => null]);
        InstagramPost::query()->create(['title' => 'C', 'permalink' => self::PERMALINK]);

        $this->expectException(UniqueConstraintViolationException::class);

        InstagramPost::query()->create(['title' => 'D', 'permalink' => self::PERMALINK]);
    }

    // ---------------------------------------------------------------- row actions

    public function test_mark_as_ready_runs_the_ready_rules_and_returns_the_errors(): void
    {
        $this->actingAsRole();
        $id = $this->create(['caption' => null])->assertCreated()->json('data.id');

        $this->postJson(self::URL."/{$id}/mark-ready")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['caption', 'slides']);

        $this->assertSame('draft', InstagramPost::query()->findOrFail($id)->status->value);
    }

    public function test_mark_as_ready_moves_a_complete_draft_to_ready(): void
    {
        $this->actingAsRole();
        $id = $this->create(['slides' => $this->files(3)])->assertCreated()->json('data.id');

        $this->postJson(self::URL."/{$id}/mark-ready")->assertOk()->assertJsonPath('data.status', 'ready');
    }

    public function test_mark_as_posted_needs_the_link_and_the_time_and_sets_posted(): void
    {
        $post = $this->readyPost();

        $this->postJson(self::URL."/{$post->id}/mark-posted", [])->assertUnprocessable()->assertJsonValidationErrors(['permalink', 'published_at']);
        $this->postJson(self::URL."/{$post->id}/mark-posted", ['permalink' => 'https://evil.com/p/abc/', 'published_at' => '2026-12-05T19:15'])
            ->assertUnprocessable()->assertJsonValidationErrors(['permalink']);

        $this->postJson(self::URL."/{$post->id}/mark-posted", ['permalink' => self::PERMALINK.'?igsh=1', 'published_at' => '2026-12-05T19:15'])
            ->assertOk()
            ->assertJsonPath('data.status', 'posted')
            ->assertJsonPath('data.permalink', self::PERMALINK)
            ->assertJsonPath('data.posted_label', '5 Dec 2026, 19:15');
    }

    public function test_only_a_ready_post_can_be_marked_as_posted_and_only_a_draft_as_ready(): void
    {
        $post = $this->readyPost();

        $this->postJson(self::URL."/{$post->id}/mark-ready")->assertUnprocessable();

        $this->actingAsRole();
        $draft = $this->create()->json('data.id');
        $this->postJson(self::URL."/{$draft}/mark-posted", ['permalink' => self::PERMALINK, 'published_at' => '2026-12-05T19:15'])->assertUnprocessable();
    }

    // ---------------------------------------------------------------- editing a Posted post

    private function postedPost(): InstagramPost
    {
        $post = $this->readyPost();
        $this->postJson(self::URL."/{$post->id}/mark-posted", ['permalink' => self::PERMALINK, 'published_at' => '2026-12-05T19:15'])->assertOk();

        return $post->refresh();
    }

    public function test_leaving_posted_needs_a_confirmation_and_keeps_the_permalink_and_time(): void
    {
        $post = $this->postedPost();
        $keep = ['permalink' => self::PERMALINK, 'published_at' => '2026-12-05T19:15'];

        $this->update($post, ['status' => 'ready'] + $keep)
            ->assertUnprocessable()->assertJsonValidationErrors(['confirm_posted_change']);

        $this->update($post, ['status' => 'ready', 'confirm_posted_change' => 1] + $keep)
            ->assertOk()
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.permalink', self::PERMALINK)
            ->assertJsonPath('data.posted_label', '5 Dec 2026, 19:15');
    }

    public function test_a_downgrade_that_does_not_send_the_link_or_time_keeps_them(): void
    {
        $post = $this->postedPost();

        $this->update($post, ['status' => 'draft', 'confirm_posted_change' => 1])->assertOk();

        $post->refresh();
        $this->assertSame(self::PERMALINK, $post->permalink);
        $this->assertNotNull($post->published_at);
    }

    public function test_clearing_the_link_is_possible_only_on_purpose(): void
    {
        $post = $this->postedPost();

        $this->update($post, ['status' => 'ready', 'confirm_posted_change' => 1, 'permalink' => '', 'published_at' => ''])->assertOk();

        $post->refresh();
        $this->assertNull($post->permalink);
        $this->assertNull($post->published_at);
    }

    public function test_changing_a_posted_caption_needs_a_confirmation(): void
    {
        $post = $this->postedPost();
        $keep = ['status' => 'posted', 'permalink' => self::PERMALINK, 'published_at' => '2026-12-05T19:15'];

        $this->update($post, $keep + ['caption' => 'New caption'])->assertUnprocessable()->assertJsonValidationErrors(['confirm_posted_change']);
        $this->update($post, $keep + ['caption' => 'New caption', 'confirm_posted_change' => 1])->assertOk();

        // Saving the same caption and the same images needs none.
        $this->update($post, $keep + ['caption' => 'New caption'])->assertOk();
    }

    public function test_the_status_dropdown_can_return_ready_to_draft_without_confirmation(): void
    {
        $post = $this->readyPost();

        $this->update($post, ['status' => 'draft'])->assertOk()->assertJsonPath('data.status', 'draft');
    }

    // ---------------------------------------------------------------- images

    public function test_images_can_be_reordered_replaced_and_removed_in_one_save(): void
    {
        $post = $this->readyPost(['slides' => $this->files(3)]);
        [$a, $b, $c] = $post->images()->get()->all();

        $this->update($post, ['status' => 'ready', 'slides' => [
            ['id' => $c->id],
            ['file' => $this->jpeg()],   // replaces b at position 2
            ['id' => $a->id],
        ]])->assertOk();

        $images = $post->images()->get();
        $this->assertCount(3, $images);
        $this->assertSame($c->id, $images[0]->id);
        $this->assertNotContains($b->id, $images->pluck('id')->all());
        $this->assertSame($a->id, $images[2]->id);
        $this->assertSame([0, 1, 2], $images->pluck('sort_order')->all());

        // The removed image's file is gone, the kept ones remain, and each has a thumbnail.
        Storage::disk('local')->assertMissing($b->original_path);
        Storage::disk('local')->assertMissing($b->thumbnailPath());
        Storage::disk('local')->assertExists($a->original_path);
        Storage::disk('local')->assertExists($c->thumbnailPath());
    }

    public function test_an_image_id_from_another_post_is_rejected(): void
    {
        $post = $this->readyPost();
        $other = $this->readyPost(['title' => 'Another']);

        $this->update($post, ['status' => 'ready', 'slides' => [
            ['id' => $other->images()->first()->id],
            ['id' => $post->images()->first()->id],
        ]])->assertUnprocessable()->assertJsonValidationErrors(['slides.0.id']);
    }

    public function test_an_image_is_served_through_the_authenticated_route_to_permitted_roles_only(): void
    {
        $post = $this->readyPost();
        $image = $post->images()->first();

        $this->get(self::URL."/{$post->id}/images/{$image->id}")->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get(self::URL."/{$post->id}/images/{$image->id}/thumb")->assertOk();

        $this->actingAsRole('Support');
        $this->getJson(self::URL."/{$post->id}/images/{$image->id}")->assertForbidden();
    }

    // ---------------------------------------------------------------- download

    public function test_download_gives_one_zip_of_numbered_jpgs_in_slide_order(): void
    {
        $post = $this->readyPost(['slides' => $this->files(3)]);
        $images = $post->images()->get();

        $response = $this->get(self::URL."/{$post->id}/download");
        $response->assertOk();
        $this->assertStringContainsString("instagram-post-{$post->id}.zip", (string) $response->headers->get('content-disposition'));

        // A file response is not "sent" in a test, so the temporary ZIP is still on disk to open.
        $temp = $response->baseResponse->getFile()->getPathname();
        $this->tempFiles[] = $temp;

        $zip = new ZipArchive;
        $this->assertTrue($zip->open($temp));
        $this->assertSame(['01.jpg', '02.jpg', '03.jpg'], [$zip->getNameIndex(0), $zip->getNameIndex(1), $zip->getNameIndex(2)]);
        $this->assertSame(Storage::disk('local')->get($images[1]->original_path), $zip->getFromName('02.jpg'));
        $zip->close();
    }

    public function test_download_fails_clearly_when_an_image_file_is_missing(): void
    {
        $post = $this->readyPost();
        Storage::disk('local')->delete($post->images()->first()->original_path);

        $this->getJson(self::URL."/{$post->id}/download")->assertUnprocessable();
    }

    public function test_download_of_a_post_without_images_is_refused(): void
    {
        $this->actingAsRole();
        $id = $this->create()->json('data.id');

        $this->getJson(self::URL."/{$id}/download")->assertUnprocessable();
    }

    // ---------------------------------------------------------------- delete, restore, purge

    public function test_deleting_is_soft_and_never_removes_the_image_files(): void
    {
        $post = $this->readyPost();
        $paths = $post->images()->get()->flatMap(fn ($image) => [$image->original_path, $image->thumbnailPath()])->all();

        $this->deleteJson(self::URL."/{$post->id}")->assertNoContent();

        $this->assertSoftDeleted('instagram_posts', ['id' => $post->id]);
        $this->assertSame(2, DB::table('instagram_images')->where('instagram_post_id', $post->id)->whereNotNull('deleted_at')->count());
        foreach ($paths as $path) {
            Storage::disk('local')->assertExists($path);
        }

        $this->getJson(self::URL)->assertJsonCount(0, 'data');
    }

    public function test_restoring_brings_the_images_back(): void
    {
        $post = $this->readyPost();
        $this->deleteJson(self::URL."/{$post->id}")->assertNoContent();

        $this->postJson(self::URL."/{$post->id}/restore")->assertOk()->assertJsonPath('data.image_count', 2);
    }

    public function test_a_purge_removes_the_records_and_the_files(): void
    {
        $post = $this->readyPost();
        $paths = $post->images()->get()->flatMap(fn ($image) => [$image->original_path, $image->thumbnailPath()])->all();
        $this->deleteJson(self::URL."/{$post->id}")->assertNoContent();

        $this->deleteJson(self::URL."/{$post->id}/purge")->assertNoContent();

        $this->assertDatabaseMissing('instagram_posts', ['id' => $post->id]);
        $this->assertSame(0, DB::table('instagram_images')->count());
        foreach ($paths as $path) {
            Storage::disk('local')->assertMissing($path);
        }
    }

    public function test_the_blog_post_link_is_cleared_when_the_blog_post_is_deleted(): void
    {
        $this->actingAsRole();
        $blog = $this->makeBlogPost();
        $id = $this->create(['blog_post_id' => $blog->id])->assertCreated()->json('data.id');

        $blog->delete();

        $this->assertNull(InstagramPost::query()->findOrFail($id)->blog_post_id);
    }

    // ---------------------------------------------------------------- list

    public function test_the_list_is_sorted_by_scheduled_date_descending_with_undated_posts_last(): void
    {
        $this->actingAsRole();
        $draft = $this->create(['title' => 'Draft, no date'])->json('data.id');
        $early = $this->create(['title' => 'Early', 'scheduled_date' => '2026-12-06'])->json('data.id');
        $late = $this->create(['title' => 'Late', 'scheduled_date' => '2026-12-09'])->json('data.id');

        $this->getJson(self::URL)->assertJsonPath('data.0.id', $late)->assertJsonPath('data.1.id', $early)->assertJsonPath('data.2.id', $draft);
    }

    public function test_the_list_filters_by_status_and_blog_post(): void
    {
        $this->actingAsRole();
        $blog = $this->makeBlogPost();
        $this->create(['title' => 'Linked', 'blog_post_id' => $blog->id]);
        $this->create(['title' => 'Plain']);

        $this->getJson(self::URL.'?status=ready')->assertJsonCount(0, 'data');
        $this->getJson(self::URL.'?status=draft')->assertJsonCount(2, 'data');
        $this->getJson(self::URL."?post_id={$blog->id}")->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Linked');
    }

    public function test_the_options_list_the_published_blog_posts(): void
    {
        $this->actingAsRole();
        $this->makeBlogPost();

        $this->getJson(self::URL.'/options')->assertOk()->assertJsonPath('data.posts.0.slug', 'tilted-bowl-vs-slow-feeder');
    }

    // ---------------------------------------------------------------- activity log

    public function test_create_update_status_change_and_delete_are_written_to_the_activity_log(): void
    {
        $post = $this->readyPost();
        $this->update($post, ['status' => 'draft', 'title' => 'Renamed'])->assertOk();
        $this->deleteJson(self::URL."/{$post->id}")->assertNoContent();

        $events = DB::table('activity_log')->where('subject_type', InstagramPost::class)->pluck('event')->all();

        foreach (['created', 'updated', 'status_changed', 'deleted'] as $event) {
            $this->assertContains($event, $events);
        }
    }

    public function test_status_enum_has_no_failed_in_the_settable_values(): void
    {
        $this->assertSame(['draft', 'ready', 'posted'], InstagramPostStatus::settable());
    }
}
