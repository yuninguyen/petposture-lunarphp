<?php

namespace App\Http\Controllers\Api\Admin;

use App\Enums\InstagramPostStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\InstagramPostRequest;
use App\Http\Requests\Admin\MarkInstagramPostPostedRequest;
use App\Http\Resources\Admin\InstagramPostResource;
use App\Models\InstagramPost;
use App\Models\Post;
use App\Models\User;
use App\Services\Instagram\InstagramImageException;
use App\Services\Instagram\InstagramImageStore;
use App\Services\Instagram\InstagramPermalink;
use App\Services\Instagram\InstagramPostRules;
use App\Services\Instagram\InstagramTime;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;
use ZipArchive;

/**
 * Instagram carousels prepared in the admin and posted on Instagram by hand (Phase 1). Nothing here talks to
 * Instagram or Meta: there is deliberately no publish action.
 */
class InstagramPostController extends Controller
{
    public function __construct(private readonly InstagramImageStore $images) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $validated = $request->validate([
            'status' => ['nullable', Rule::in(array_column(InstagramPostStatus::cases(), 'value'))],
            'post_id' => ['nullable', 'integer'],
        ]);

        $posts = InstagramPost::query()
            ->with(['blogPost:id,title,slug', 'images'])
            ->when($validated['status'] ?? null, fn ($query, string $status) => $query->where('status', $status))
            ->when($validated['post_id'] ?? null, fn ($query, int $postId) => $query->where('blog_post_id', $postId))
            // Scheduled date descending, posts without a date last, then newest first. No pagination.
            ->orderByRaw('scheduled_at IS NULL')
            ->orderByDesc('scheduled_at')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        return InstagramPostResource::collection($posts);
    }

    /** The blog posts the form offers: the same query as the Pinterest pin form. */
    public function options(): JsonResponse
    {
        $posts = Post::query()
            ->where('status', 'published')
            ->latest('published_at')
            ->latest('id')
            ->limit(200)
            ->get(['id', 'title', 'slug'])
            ->map(fn (Post $post) => ['id' => $post->id, 'title' => $post->title, 'slug' => $post->slug])
            ->values();

        return response()->json(['data' => ['posts' => $posts]]);
    }

    public function store(InstagramPostRequest $request): JsonResponse
    {
        $post = new InstagramPost($request->attributesForSave());
        $post->created_by = $request->user()?->id;
        $post->updated_by = $request->user()?->id;

        $this->persist($post, $request);

        activity()
            ->causedBy($request->user())
            ->performedOn($post)
            ->event('created')
            ->withProperties(['title' => $post->title, 'status' => $post->status->value])
            ->log('created');

        return (new InstagramPostResource($post->load(['blogPost:id,title,slug', 'images'])))
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }

    public function show(InstagramPost $instagramPost): InstagramPostResource
    {
        return new InstagramPostResource($instagramPost->load(['blogPost:id,title,slug', 'images']));
    }

    public function update(InstagramPostRequest $request, InstagramPost $instagramPost): InstagramPostResource
    {
        $before = $instagramPost->status;

        $instagramPost->fill($request->attributesForSave());
        $instagramPost->updated_by = $request->user()?->id;
        $changed = array_keys($instagramPost->getDirty());

        $this->persist($instagramPost, $request);

        $this->logChange($request->user(), $instagramPost, $before, $changed, $request->slides() !== null);

        return new InstagramPostResource($instagramPost->load(['blogPost:id,title,slug', 'images']));
    }

    /** Draft → Ready from the row button. Runs the Ready rules on the saved post and returns the errors if they fail. */
    public function markReady(Request $request, InstagramPost $instagramPost): InstagramPostResource
    {
        if ($instagramPost->status !== InstagramPostStatus::Draft) {
            throw ValidationException::withMessages(['status' => 'Only a Draft post can be marked as ready.']);
        }

        $this->failUnless(InstagramPostStatus::Ready, $instagramPost);

        $before = $instagramPost->status;
        $instagramPost->status = InstagramPostStatus::Ready;
        $instagramPost->updated_by = $request->user()?->id;
        $instagramPost->save();

        $this->logChange($request->user(), $instagramPost, $before, ['status'], false);

        return new InstagramPostResource($instagramPost->load(['blogPost:id,title,slug', 'images']));
    }

    /** Ready → Posted from the "Mark as posted" dialog: the link and the real posted time are both required. */
    public function markPosted(MarkInstagramPostPostedRequest $request, InstagramPost $instagramPost): InstagramPostResource
    {
        if ($instagramPost->status !== InstagramPostStatus::Ready) {
            throw ValidationException::withMessages(['status' => 'Only a Ready post can be marked as posted.']);
        }

        $before = $instagramPost->status;
        $instagramPost->fill([
            'status' => InstagramPostStatus::Posted,
            'permalink' => InstagramPermalink::normalize($request->input('permalink')),
            'published_at' => InstagramTime::localToUtc($request->input('published_at')),
        ]);
        $instagramPost->updated_by = $request->user()?->id;

        $this->failUnless(InstagramPostStatus::Posted, $instagramPost);

        try {
            $instagramPost->save();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['permalink' => 'This permalink is already used by another post.']);
        }

        $this->logChange($request->user(), $instagramPost, $before, ['status', 'permalink', 'published_at'], false);

        return new InstagramPostResource($instagramPost->load(['blogPost:id,title,slug', 'images']));
    }

    /**
     * Soft delete: marks the post and its image records as deleted. Never deletes the image files and never touches
     * the live Instagram post. Its permalink stays reserved until the post is purged.
     */
    public function destroy(Request $request, InstagramPost $instagramPost): Response
    {
        $instagramPost->delete();

        activity()
            ->causedBy($request->user())
            ->performedOn($instagramPost)
            ->event('deleted')
            ->withProperties(['title' => $instagramPost->title, 'status' => $instagramPost->status->value])
            ->log('deleted');

        return response()->noContent();
    }

    public function restore(Request $request, int $instagramPostId): InstagramPostResource
    {
        $post = InstagramPost::onlyTrashed()->findOrFail($instagramPostId);
        $post->restore();

        activity()->causedBy($request->user())->performedOn($post)->event('restored')->log('restored');

        return new InstagramPostResource($post->load(['blogPost:id,title,slug', 'images']));
    }

    /** Permanent purge (force delete): removes the records and the image files, and frees the permalink for reuse. */
    public function purge(Request $request, int $instagramPostId): Response
    {
        $post = InstagramPost::withTrashed()->findOrFail($instagramPostId);

        activity()
            ->causedBy($request->user())
            ->performedOn($post)
            ->event('purged')
            ->withProperties(['title' => $post->title, 'permalink' => $post->permalink])
            ->log('purged');

        $this->images->purge($post);

        return response()->noContent();
    }

    /** All the post's images in one ZIP: 01.jpg, 02.jpg, … in slide order, stored without compression. */
    public function download(InstagramPost $instagramPost): BinaryFileResponse
    {
        $images = $instagramPost->images()->get();

        abort_if($images->isEmpty(), Response::HTTP_UNPROCESSABLE_ENTITY, 'This post has no images to download.');

        $disk = $this->images->disk();
        $temp = tempnam(sys_get_temp_dir(), 'igzip');

        try {
            $zip = new ZipArchive;

            if ($zip->open($temp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('Could not create the ZIP file.');
            }

            // Entries come from the database records in slide order, never from user-supplied names or paths.
            foreach ($images->values() as $index => $image) {
                $name = sprintf('%02d.jpg', $index + 1);

                if (! $disk->exists($image->original_path)) {
                    $zip->close();

                    throw new RuntimeException("Image {$name} is missing from storage, so no ZIP was made.");
                }

                // Local disks are added by path so the files are not all held in memory at once.
                $local = method_exists($disk, 'path') ? $disk->path($image->original_path) : null;

                if ($local !== null && is_readable($local)) {
                    $zip->addFile($local, $name);
                } else {
                    $zip->addFromString($name, (string) $disk->get($image->original_path));
                }

                $zip->setCompressionName($name, ZipArchive::CM_STORE);
            }

            if (! $zip->close()) {
                throw new RuntimeException('Could not write the ZIP file.');
            }
        } catch (Throwable $exception) {
            @unlink($temp);

            abort(Response::HTTP_UNPROCESSABLE_ENTITY, 'The ZIP could not be created: '.$exception->getMessage());
        }

        return response()
            ->download($temp, "instagram-post-{$instagramPost->id}.zip", ['Content-Type' => 'application/zip'])
            ->deleteFileAfterSend(true);
    }

    public function image(InstagramPost $instagramPost, int $imageId): StreamedResponse
    {
        $image = $instagramPost->images()->whereKey($imageId)->firstOrFail();

        return $this->imageResponse($image->original_path);
    }

    public function thumbnail(InstagramPost $instagramPost, int $imageId): StreamedResponse
    {
        $image = $instagramPost->images()->whereKey($imageId)->firstOrFail();

        return $this->imageResponse($image->thumbnailPath());
    }

    private function imageResponse(string $path): StreamedResponse
    {
        abort_unless($this->images->disk()->exists($path), Response::HTTP_NOT_FOUND, 'The image file is missing.');

        return $this->images->disk()->response($path, null, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'private, max-age=3600',
        ]);
    }

    /**
     * Saves the post and reconciles its images in one transaction. Files written for a failed save are deleted;
     * files of removed images are deleted only after the save succeeded.
     */
    private function persist(InstagramPost $post, InstagramPostRequest $request): void
    {
        $slides = $request->slides();
        $stored = [];
        $removed = [];

        try {
            DB::transaction(function () use ($post, $slides, &$stored, &$removed): void {
                $post->save();

                if ($slides !== null) {
                    $this->images->sync($post, $slides, $stored, $removed);
                }
            });
        } catch (UniqueConstraintViolationException) {
            $this->images->discard($stored);

            throw ValidationException::withMessages(['permalink' => 'This permalink is already used by another post (possibly a deleted one).']);
        } catch (InstagramImageException $exception) {
            $this->images->discard($stored);

            throw ValidationException::withMessages(['slides' => $exception->getMessage()]);
        } catch (Throwable $exception) {
            $this->images->discard($stored);

            throw $exception;
        }

        $this->images->discard($removed);
    }

    private function failUnless(InstagramPostStatus $status, InstagramPost $post): void
    {
        $errors = InstagramPostRules::errorsFor($status, [
            'title' => $post->title,
            'caption' => $post->caption,
            'image_count' => $post->images()->count(),
            'permalink' => $post->permalink,
            'published_at' => $post->published_at,
        ]);

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    /** @param  list<string>  $changed */
    private function logChange(?User $user, InstagramPost $post, InstagramPostStatus $before, array $changed, bool $imagesTouched): void
    {
        if ($before !== $post->status) {
            activity()
                ->causedBy($user)
                ->performedOn($post)
                ->event('status_changed')
                ->withProperties(['from' => $before->value, 'to' => $post->status->value])
                ->log('status_changed');
        }

        $fields = array_values(array_diff($changed, ['updated_by', 'updated_at']));

        if ($imagesTouched) {
            $fields[] = 'images';
        }

        if ($fields !== [] && array_diff($fields, ['status']) !== []) {
            activity()
                ->causedBy($user)
                ->performedOn($post)
                ->event('updated')
                ->withProperties(['fields' => $fields])
                ->log('updated');
        }
    }
}
