<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InstagramImage;
use App\Services\Instagram\InstagramImageStore;
use App\Services\Instagram\InstagramMediaLink;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Serves one slide to Meta while a post is being published. Public, but only with an unexpired link made by
 * InstagramMediaLink; anything else is a plain 404 so the route reveals nothing.
 */
class InstagramMediaController extends Controller
{
    public function __construct(private readonly InstagramImageStore $images) {}

    public function show(int $imageId, int $expires, string $signature): StreamedResponse
    {
        abort_unless(InstagramMediaLink::isValid($imageId, $expires, $signature), Response::HTTP_NOT_FOUND);

        $image = InstagramImage::query()->find($imageId);

        abort_if($image === null || ! $this->images->disk()->exists($image->original_path), Response::HTTP_NOT_FOUND);

        return $this->images->disk()->response($image->original_path, null, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'private, max-age=60',
            'X-Robots-Tag' => 'noindex',
        ]);
    }
}
