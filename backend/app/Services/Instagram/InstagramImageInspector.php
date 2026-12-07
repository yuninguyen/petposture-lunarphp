<?php

namespace App\Services\Instagram;

/**
 * Checks an uploaded image by its real content, not its file name: JPEG only (baseline or progressive), no MPO or
 * JPS extensions, readable, within the size limit, 3:4 after EXIF orientation, wide enough.
 */
final class InstagramImageInspector
{
    /**
     * @return array{width: int, height: int, mime: string, size: int, orientation: int}
     *
     * @throws InstagramImageException
     */
    public function inspect(string $path): array
    {
        $size = @filesize($path);

        if ($size === false || $size === 0) {
            throw new InstagramImageException('The image file is empty or could not be read.');
        }

        $maxBytes = (int) config('instagram.max_image_bytes');

        if ($size > $maxBytes) {
            throw new InstagramImageException('The image is larger than '.($maxBytes / 1024 / 1024).' MB (Meta\'s limit).');
        }

        $head = (string) @file_get_contents($path, false, null, 0, 524288);

        if (strlen($head) < 4 || strncmp($head, "\xFF\xD8\xFF", 3) !== 0) {
            throw new InstagramImageException('The image must be a JPG file (the content is not a JPEG).');
        }

        $mime = function_exists('finfo_open') ? (string) (new \finfo(FILEINFO_MIME_TYPE))->file($path) : 'image/jpeg';

        if ($mime !== 'image/jpeg') {
            throw new InstagramImageException('The image must be a JPG file.');
        }

        if ($this->hasExtendedJpegMarker($head)) {
            throw new InstagramImageException('This is an extended JPEG (MPO or JPS, for example a depth or 3D photo). Export it as a standard JPG and upload again.');
        }

        $info = @getimagesize($path);

        if ($info === false || ($info[2] ?? null) !== IMAGETYPE_JPEG || ($info[0] ?? 0) < 1 || ($info[1] ?? 0) < 1) {
            throw new InstagramImageException('The image is corrupted or unreadable.');
        }

        [$width, $height] = [(int) $info[0], (int) $info[1]];
        $orientation = $this->exifOrientation($path);

        // Phone photos can report rotated dimensions: orientations 5-8 turn the picture a quarter turn.
        if ($orientation >= 5 && $orientation <= 8) {
            [$width, $height] = [$height, $width];
        }

        if ($width < (int) config('instagram.min_image_width')) {
            throw new InstagramImageException('The image is '.$width.' px wide; the minimum is '.config('instagram.min_image_width').' px.');
        }

        if (abs(3 * $height - 4 * $width) > (int) config('instagram.ratio_tolerance')) {
            throw new InstagramImageException("The image is {$width} × {$height} px; it must be 3:4 (for example 1080 × 1440).");
        }

        return ['width' => $width, 'height' => $height, 'mime' => 'image/jpeg', 'size' => (int) $size, 'orientation' => $orientation];
    }

    /** Walks the JPEG segments before the image data: APP2 "MPF\0" is Multi-Picture Format (MPO), APP3 "_JPSJPS_" is JPS. */
    private function hasExtendedJpegMarker(string $bytes): bool
    {
        $length = strlen($bytes);
        $pos = 2;

        while ($pos + 4 <= $length) {
            if ($bytes[$pos] !== "\xFF") {
                $pos++;

                continue;
            }

            $marker = ord($bytes[$pos + 1]);

            if ($marker === 0xFF) {
                $pos++;

                continue;
            }

            if ($marker === 0xD9 || $marker === 0xDA) {
                return false;
            }

            if ($marker === 0x01 || ($marker >= 0xD0 && $marker <= 0xD8)) {
                $pos += 2;

                continue;
            }

            $segmentLength = (ord($bytes[$pos + 2]) << 8) | ord($bytes[$pos + 3]);
            $payload = substr($bytes, $pos + 4, min(8, max(0, $segmentLength - 2)));

            if (($marker === 0xE2 && str_starts_with($payload, "MPF\0")) || ($marker === 0xE3 && str_starts_with($payload, '_JPSJPS_'))) {
                return true;
            }

            if ($segmentLength < 2) {
                return false;
            }

            $pos += 2 + $segmentLength;
        }

        return false;
    }

    private function exifOrientation(string $path): int
    {
        if (! function_exists('exif_read_data')) {
            return 1;
        }

        $exif = @exif_read_data($path);

        return is_array($exif) && isset($exif['Orientation']) ? (int) $exif['Orientation'] : 1;
    }
}
