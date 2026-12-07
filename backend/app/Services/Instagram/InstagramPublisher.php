<?php

namespace App\Services\Instagram;

use App\Enums\InstagramPostStatus;
use App\Models\InstagramImage;
use App\Models\InstagramPost;
use App\Models\InstagramPublishing;
use App\Models\InstagramPublishingAttempt;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Cache;

/**
 * Posts a Ready carousel to the owner's Instagram account through the API. Every attempt is recorded. The post
 * is never marked Posted unless Instagram confirmed the publish and returned its link; anything unclear leaves
 * it Ready and asks the owner to look at Instagram first, so a post can never go out twice by accident.
 */
class InstagramPublisher
{
    private const LOCK_SECONDS = 240;

    public function __construct(
        private readonly InstagramClient $client,
        private readonly InstagramImageStore $images,
    ) {}

    /** @throws InstagramPublishException */
    public function publish(InstagramPost $post, ?User $user, bool $confirmedNotPosted = false): InstagramPost
    {
        if (! $this->client->isConfigured()) {
            throw new InstagramPublishException('Instagram publishing is not set up on the server: the access token or account id is missing.');
        }

        if ($post->status !== InstagramPostStatus::Ready) {
            throw new InstagramPublishException('Only a Ready post can be published to Instagram.');
        }

        $images = $post->images()->get();

        $errors = InstagramPostRules::errorsFor(InstagramPostStatus::Ready, [
            'title' => $post->title,
            'caption' => $post->caption,
            'image_count' => $images->count(),
        ]);

        if ($errors !== []) {
            throw new InstagramPublishException(implode(' ', $errors));
        }

        foreach ($images->values() as $index => $image) {
            if (! $this->images->disk()->exists($image->original_path)) {
                throw new InstagramPublishException('Image '.($index + 1).' is missing from storage, so nothing was sent to Instagram.');
            }
        }

        $lock = Cache::lock('instagram-publish:'.$post->id, self::LOCK_SECONDS);

        if (! $lock->get()) {
            throw new InstagramPublishException('This post is already being published. Wait a minute and reload the list.');
        }

        try {
            return $this->run($post, $user, $images->all(), $confirmedNotPosted);
        } finally {
            $lock->release();
        }
    }

    /** @param  list<InstagramImage>  $images */
    private function run(InstagramPost $post, ?User $user, array $images, bool $confirmedNotPosted): InstagramPost
    {
        $publishing = InstagramPublishing::query()->firstOrCreate(
            ['instagram_post_id' => $post->id],
            ['posting_method' => 'api'],
        );

        if (filled($publishing->ig_media_id)) {
            throw new InstagramPublishException('Instagram already has this post (media id '.$publishing->ig_media_id.'). Open it on Instagram and use "Mark as posted" with its link.');
        }

        $last = $post->attempts()->orderByDesc('attempt_number')->first();

        if ($last && in_array($last->status, ['in_progress', 'publishing', 'unknown'], true) && ! $confirmedNotPosted) {
            throw new InstagramPublishException(
                'A previous attempt may already have reached Instagram. Open the PetPosture Instagram profile and check. If the post is there, use "Mark as posted" with its link. If it is not there, confirm to try again.',
                needsConfirmation: true,
            );
        }

        $attempt = InstagramPublishingAttempt::query()->create([
            'instagram_post_id' => $post->id,
            'attempt_number' => ((int) $post->attempts()->max('attempt_number')) + 1,
            'status' => 'in_progress',
            'attempted_at' => now(),
        ]);

        $publishing->forceFill(['ig_user_id' => $this->client->accountId(), 'ig_creation_id' => null, 'posting_method' => 'api'])->save();

        $deadline = microtime(true) + (int) config('services.instagram.publish_deadline', 150);

        try {
            $childIds = [];

            foreach ($images as $image) {
                $containerId = $this->client->createImageContainer(InstagramMediaLink::make($image));
                $image->forceFill(['ig_container_id' => $containerId])->save();
                $childIds[] = $containerId;
            }

            foreach ($childIds as $containerId) {
                $this->waitUntilFinished($containerId, $deadline);
            }

            $creationId = $this->client->createCarouselContainer($childIds, (string) $post->caption);
            $publishing->forceFill(['ig_creation_id' => $creationId])->save();
            $this->waitUntilFinished($creationId, $deadline);
        } catch (InstagramApiException $exception) {
            $this->recordFailure($attempt, $publishing, 'failed', $exception);

            throw new InstagramPublishException('Instagram did not accept the post, and nothing was published. '.$exception->getMessage());
        }

        // From here on the post may be live on Instagram.
        $attempt->forceFill(['status' => 'publishing'])->save();

        try {
            $mediaId = $this->client->publish($creationId);
        } catch (InstagramApiException $exception) {
            $this->recordFailure($attempt, $publishing, $exception->outcomeUnknown ? 'unknown' : 'failed', $exception);

            if ($exception->outcomeUnknown) {
                throw new InstagramPublishException(
                    'The answer from Instagram was lost, so we do not know whether the post went out. Open the PetPosture Instagram profile and check before doing anything else.',
                    needsConfirmation: true,
                );
            }

            throw new InstagramPublishException('Instagram refused to publish the post, and nothing was published. '.$exception->getMessage());
        }

        $publishing->forceFill(['ig_media_id' => $mediaId])->save();
        $attempt->forceFill(['status' => 'published'])->save();

        return $this->markPosted($post, $user, $mediaId);
    }

    private function markPosted(InstagramPost $post, ?User $user, string $mediaId): InstagramPost
    {
        $permalink = null;

        try {
            $permalink = InstagramPermalink::normalize($this->client->permalink($mediaId));
        } catch (InstagramApiException) {
            // Handled below: the post is live, only its link could not be read.
        }

        if ($permalink === null) {
            throw new InstagramPublishException('The post is live on Instagram (media id '.$mediaId.'), but its link could not be read. Open it on Instagram and use "Mark as posted" with its link.');
        }

        $post->fill([
            'status' => InstagramPostStatus::Posted,
            'permalink' => $permalink,
            'published_at' => now(),
        ]);
        $post->updated_by = $user?->id;

        try {
            $post->save();
        } catch (UniqueConstraintViolationException) {
            throw new InstagramPublishException('The post is live on Instagram ('.$permalink.'), but that link is already used by another post here. Check the other post, then use "Mark as posted".');
        }

        return $post;
    }

    private function waitUntilFinished(string $containerId, float $deadline): void
    {
        $interval = (int) config('services.instagram.poll_interval', 2);

        while (true) {
            $status = $this->client->containerStatus($containerId)['status_code'];

            if (in_array($status, ['FINISHED', 'PUBLISHED'], true)) {
                return;
            }

            if (in_array($status, ['ERROR', 'EXPIRED'], true)) {
                throw new InstagramApiException("Instagram could not process the images (status {$status}).");
            }

            if (microtime(true) >= $deadline) {
                throw new InstagramApiException('Instagram took too long to process the images.');
            }

            if ($interval > 0) {
                sleep($interval);
            }
        }
    }

    private function recordFailure(InstagramPublishingAttempt $attempt, InstagramPublishing $publishing, string $status, InstagramApiException $exception): void
    {
        $attempt->forceFill([
            'status' => $status,
            'error_code' => $exception->apiCode,
            'error_subcode' => $exception->apiSubcode,
            'error_message' => mb_substr($exception->getMessage(), 0, 2000),
        ])->save();

        if ($exception->fbtraceId !== null) {
            $publishing->forceFill(['fbtrace_id' => $exception->fbtraceId])->save();
        }
    }
}
