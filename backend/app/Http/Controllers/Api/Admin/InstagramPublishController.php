<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\Admin\InstagramPostResource;
use App\Models\InstagramPost;
use App\Services\Instagram\InstagramPublishException;
use App\Services\Instagram\InstagramPublisher;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Publishes a Ready Instagram post through the API. Owner roles only (the route's role middleware). */
class InstagramPublishController extends Controller
{
    public function __construct(private readonly InstagramPublisher $publisher) {}

    public function publish(Request $request, InstagramPost $instagramPost): JsonResponse|InstagramPostResource
    {
        $validated = $request->validate(['confirm_not_posted' => ['nullable', 'boolean']]);

        try {
            $post = $this->publisher->publish($instagramPost, $request->user(), (bool) ($validated['confirm_not_posted'] ?? false));
        } catch (InstagramPublishException $exception) {
            activity()
                ->causedBy($request->user())
                ->performedOn($instagramPost)
                ->event('publish_failed')
                ->withProperties(['message' => $exception->getMessage()])
                ->log('publish_failed');

            return response()->json([
                'message' => $exception->getMessage(),
                'needs_confirmation' => $exception->needsConfirmation,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        activity()
            ->causedBy($request->user())
            ->performedOn($post)
            ->event('published')
            ->withProperties(['permalink' => $post->permalink])
            ->log('published');

        return new InstagramPostResource($post->load(['blogPost:id,title,slug', 'images']));
    }
}
