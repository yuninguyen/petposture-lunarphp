<?php

namespace App\Services\Instagram;

use App\Models\InstagramImage;
use App\Models\InstagramPost;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Keeps a post's images in step with the ordered slides list the form sends. Originals are stored byte for byte
 * (no re-encoding, no resizing) on a private disk; list thumbnails are generated on upload.
 */
class InstagramImageStore
{
    public const THUMB_WIDTH = 184;

    public const THUMB_HEIGHT = 246;

    public function __construct(private readonly InstagramImageInspector $inspector) {}

    public function disk(): Filesystem
    {
        return Storage::disk((string) config('instagram.disk'));
    }

    /**
     * Applies the submitted slide order inside the caller's transaction. Existing images are kept by id and given
     * their new position; new files are stored and get a record; images left out are removed (replace = remove +
     * add at the same position). File paths to clean up are reported through $stored (written now, delete them if
     * the transaction fails) and $removed (delete them only after the transaction commits).
     *
     * @param  list<array{id?: mixed, file?: UploadedFile}>  $slides
     * @param  list<string>  $stored
     * @param  list<string>  $removed
     */
    public function sync(InstagramPost $post, array $slides, array &$stored, array &$removed): void
    {
        $existing = $post->images()->get()->keyBy('id');
        $keep = [];

        foreach ($slides as $slide) {
            if (! empty($slide['id'])) {
                $keep[] = (int) $slide['id'];
            }
        }

        foreach ($existing as $id => $image) {
            if (! in_array($id, $keep, true)) {
                array_push($removed, ...array_values(array_filter([$image->original_path, $image->thumbnailPath(), $image->derivative_path], 'is_string')));
                $image->forceDelete();
            }
        }

        foreach ($slides as $position => $slide) {
            if (! empty($slide['id'])) {
                $image = $existing[(int) $slide['id']];

                if ($image->sort_order !== $position) {
                    $image->update(['sort_order' => $position]);
                }

                continue;
            }

            $this->storeNew($post, $slide['file'], $position, $stored);
        }
    }

    /** @param  list<string>  $stored */
    private function storeNew(InstagramPost $post, UploadedFile $file, int $position, array &$stored): void
    {
        $meta = $this->inspector->inspect($file->getRealPath());
        $path = "instagram/{$post->id}/".Str::uuid().'.jpg';
        $thumbPath = InstagramImage::thumbnailPathFor($path);

        $thumbnail = $this->thumbnail($file->getRealPath(), $meta['orientation']);

        $stream = fopen($file->getRealPath(), 'rb');
        $this->disk()->put($path, $stream);
        $stored[] = $path;
        if (is_resource($stream)) {
            fclose($stream);
        }

        $this->disk()->put($thumbPath, $thumbnail);
        $stored[] = $thumbPath;

        $post->images()->create([
            'original_path' => $path,
            'width' => $meta['width'],
            'height' => $meta['height'],
            'mime' => $meta['mime'],
            'file_size' => $meta['size'],
            'sort_order' => $position,
        ]);
    }

    private function thumbnail(string $path, int $orientation): string
    {
        if (! function_exists('imagecreatefromjpeg')) {
            throw new InstagramImageException('Thumbnails need the PHP GD extension, which is not installed on this server.');
        }

        $source = @imagecreatefromjpeg($path);

        if ($source === false) {
            throw new InstagramImageException('The image is corrupted or unreadable.');
        }

        $source = $this->orient($source, $orientation);
        $target = imagecreatetruecolor(self::THUMB_WIDTH, self::THUMB_HEIGHT);
        imagecopyresampled($target, $source, 0, 0, 0, 0, self::THUMB_WIDTH, self::THUMB_HEIGHT, imagesx($source), imagesy($source));

        ob_start();
        imagejpeg($target, null, 82);
        $bytes = (string) ob_get_clean();

        imagedestroy($source);
        imagedestroy($target);

        return $bytes;
    }

    private function orient(\GdImage $image, int $orientation): \GdImage
    {
        $turn = fn (\GdImage $img, int $degrees): \GdImage => imagerotate($img, $degrees, 0) ?: $img;

        return match ($orientation) {
            2 => $this->flip($image, IMG_FLIP_HORIZONTAL),
            3 => $turn($image, 180),
            4 => $this->flip($image, IMG_FLIP_VERTICAL),
            5 => $turn($this->flip($image, IMG_FLIP_HORIZONTAL), 90),
            6 => $turn($image, -90),
            7 => $turn($this->flip($image, IMG_FLIP_HORIZONTAL), -90),
            8 => $turn($image, 90),
            default => $image,
        };
    }

    private function flip(\GdImage $image, int $mode): \GdImage
    {
        imageflip($image, $mode);

        return $image;
    }

    /** Deletes stored files, ignoring ones already gone. Only ever called after a successful save or a purge. */
    public function discard(array $paths): void
    {
        foreach (array_unique($paths) as $path) {
            try {
                $this->disk()->delete($path);
            } catch (Throwable) {
                // A file that cannot be removed is left behind rather than failing a save that already succeeded.
            }
        }
    }

    /** Permanent purge: removes the records and, only then, the physical files. Frees the permalink for reuse. */
    public function purge(InstagramPost $post): void
    {
        $paths = InstagramImage::withTrashed()->where('instagram_post_id', $post->id)->get()
            ->flatMap(fn (InstagramImage $image) => [$image->original_path, $image->thumbnailPath(), $image->derivative_path])
            ->filter()
            ->all();

        DB::transaction(function () use ($post): void {
            InstagramImage::withTrashed()->where('instagram_post_id', $post->id)->forceDelete();
            $post->forceDelete();
        });

        $this->discard($paths);
    }
}
