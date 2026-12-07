<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Instagram\InstagramImageException;
use App\Services\Instagram\InstagramImageInspector;
use App\Services\Instagram\InstagramPermalink;
use App\Services\Instagram\InstagramText;
use App\Services\Instagram\InstagramTime;
use Tests\TestCase;

/** The pure rules of the Instagram section: counting, hashtags, permalinks, time zones and image content checks. */
class InstagramRulesTest extends TestCase
{
    private array $tempFiles = [];

    protected function tearDown(): void
    {
        foreach ($this->tempFiles as $file) {
            @unlink($file);
        }

        parent::tearDown();
    }

    private function jpegFile(int $width, int $height, ?callable $mutate = null): string
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, imagecolorallocate($image, 200, 120, 60));
        $path = tempnam(sys_get_temp_dir(), 'igr').'.jpg';
        imagejpeg($image, $path, 80);
        imagedestroy($image);

        if ($mutate) {
            file_put_contents($path, $mutate((string) file_get_contents($path)));
        }

        return $this->tempFiles[] = $path;
    }

    // ------------------------------------------------------------ counting

    public function test_a_paw_emoji_counts_as_one_code_point(): void
    {
        $this->assertSame(1, InstagramText::length('🐾'));
        $this->assertSame(2, InstagramText::length('a🐾'));
        $this->assertGreaterThan(1, strlen('🐾'));
    }

    public function test_a_multi_code_point_emoji_counts_as_several(): void
    {
        $this->assertSame(5, InstagramText::length('👨‍👩‍👧'));
    }

    public function test_crlf_line_breaks_are_normalised_so_they_count_once(): void
    {
        $lf = "one\ntwo\nthree";
        $crlf = "one\r\ntwo\r\nthree";

        $this->assertSame(13, InstagramText::length($lf));
        $this->assertSame(15, InstagramText::length($crlf));
        $this->assertSame($lf, InstagramText::normalizeLineBreaks($crlf));
        $this->assertSame($lf, InstagramText::normalizeLineBreaks("one\rtwo\rthree"));
    }

    public function test_the_article_4_caption_counts_588_code_points_in_lf_and_crlf(): void
    {
        $file = base_path('tests/Fixtures/instagram/article4-caption.txt');

        if (! is_file($file)) {
            $this->markTestSkipped('Drop the Article 4 caption (the textarea text from the mockup Edit modal) into tests/Fixtures/instagram/article4-caption.txt to run this check.');
        }

        $lf = InstagramText::normalizeLineBreaks((string) file_get_contents($file));
        $crlf = str_replace("\n", "\r\n", $lf);

        $this->assertSame(588, InstagramText::length($lf));
        $this->assertSame(588, InstagramText::length(InstagramText::normalizeLineBreaks($crlf)));
    }

    // ------------------------------------------------------------ hashtags

    public function test_hashtags_are_counted_per_occurrence_including_duplicates(): void
    {
        $this->assertSame(0, InstagramText::hashtagCount('No tags here, just a # sign and C#'));
        $this->assertSame(3, InstagramText::hashtagCount('#dog #dog #Dachshund'));
    }

    public function test_a_hashtag_followed_by_punctuation_still_counts_once(): void
    {
        $this->assertSame(1, InstagramText::hashtagCount('Love this #tag, really'));
        $this->assertSame(2, InstagramText::hashtagCount("#one\n#two."));
    }

    public function test_a_hash_glued_to_a_word_or_ampersand_is_not_a_hashtag(): void
    {
        $this->assertSame(0, InstagramText::hashtagCount('abc#def'));
        $this->assertSame(0, InstagramText::hashtagCount('&#39;'));
    }

    public function test_hashtags_match_unicode_letters(): void
    {
        $this->assertSame(2, InstagramText::hashtagCount('#chó #Dachshund_love'));
    }

    // ------------------------------------------------------------ permalink

    public function test_a_permalink_is_normalised_to_its_canonical_form(): void
    {
        $this->assertSame('https://www.instagram.com/p/Dgli2lADofL/', InstagramPermalink::normalize('https://www.instagram.com/p/Dgli2lADofL/'));
        $this->assertSame('https://www.instagram.com/p/Dgli2lADofL/', InstagramPermalink::normalize('https://instagram.com/p/Dgli2lADofL'));
        $this->assertSame('https://www.instagram.com/p/Dgli2lADofL/', InstagramPermalink::normalize('https://www.instagram.com/p/Dgli2lADofL/?igsh=abc123'));
        $this->assertSame('https://www.instagram.com/reel/Ab_-9/', InstagramPermalink::normalize('  https://INSTAGRAM.com/reel/Ab_-9?utm_source=x  '));
    }

    public function test_look_alike_hosts_paths_and_schemes_are_rejected(): void
    {
        foreach ([
            'https://instagram.com.attacker.com/p/example',
            'https://attacker.com/instagram.com/p/example',
            'https://www.instagram.com.evil.io/p/abc/',
            'https://user@www.instagram.com/p/abc/',
            'https://www.instagram.com:8443/p/abc/',
            'http://www.instagram.com/p/abc/',
            'https://www.instagram.com/stories/abc/',
            'https://www.instagram.com/p/',
            'https://www.instagram.com/p/abc/extra',
            'https://www.instagram.com/p/a b/',
            'https://m.instagram.com/p/abc/',
            'instagram.com/p/abc/',
            '',
        ] as $link) {
            $this->assertNull(InstagramPermalink::normalize($link), $link);
        }

        $this->assertNull(InstagramPermalink::normalize(null));
    }

    // ------------------------------------------------------------ time zones

    public function test_posted_at_is_read_as_new_york_time_and_stored_as_utc(): void
    {
        // December: EST, UTC-5.
        $this->assertSame('2026-12-06 00:15:00', InstagramTime::localToUtc('2026-12-05T19:15')->format('Y-m-d H:i:s'));
        // July: EDT, UTC-4.
        $this->assertSame('2026-07-01 23:15:00', InstagramTime::localToUtc('2026-07-01T19:15')->format('Y-m-d H:i:s'));
    }

    public function test_a_scheduled_date_is_the_start_of_that_day_in_new_york(): void
    {
        $this->assertSame('2026-12-09 05:00:00', InstagramTime::dateToUtcStartOfDay('2026-12-09')->format('Y-m-d H:i:s'));
        $this->assertSame('2026-07-01 04:00:00', InstagramTime::dateToUtcStartOfDay('2026-07-01')->format('Y-m-d H:i:s'));
    }

    public function test_utc_converts_back_to_new_york_for_prefilling_a_form(): void
    {
        $utc = InstagramTime::localToUtc('2026-12-05T19:15');

        $this->assertSame('2026-12-05T19:15', InstagramTime::toLocal($utc)->format('Y-m-d\TH:i'));
    }

    public function test_an_impossible_date_is_not_a_local_datetime(): void
    {
        $this->assertNull(InstagramTime::localToUtc('2026-02-30T10:00'));
        $this->assertNull(InstagramTime::localToUtc('not a date'));
        $this->assertNull(InstagramTime::localToUtc(null));
    }

    // ------------------------------------------------------------ image content

    public function test_a_standard_3_by_4_jpeg_is_accepted(): void
    {
        $result = (new InstagramImageInspector)->inspect($this->jpegFile(360, 480));

        $this->assertSame([360, 480, 'image/jpeg'], [$result['width'], $result['height'], $result['mime']]);
    }

    public function test_the_ratio_may_be_one_pixel_off(): void
    {
        // 3 x 1441 - 4 x 1080 = 3 : within the tolerance of 4.
        $result = (new InstagramImageInspector)->inspect($this->jpegFile(1080, 1441));

        $this->assertSame(1441, $result['height']);
    }

    public function test_a_wrong_ratio_is_rejected(): void
    {
        $this->expectException(InstagramImageException::class);
        $this->expectExceptionMessage('3:4');

        (new InstagramImageInspector)->inspect($this->jpegFile(400, 400));
    }

    public function test_an_image_narrower_than_320_px_is_rejected(): void
    {
        $this->expectException(InstagramImageException::class);
        $this->expectExceptionMessage('minimum');

        (new InstagramImageInspector)->inspect($this->jpegFile(300, 400));
    }

    public function test_a_png_renamed_to_jpg_is_rejected_by_content(): void
    {
        $image = imagecreatetruecolor(360, 480);
        $path = tempnam(sys_get_temp_dir(), 'igr').'.jpg';
        imagepng($image, $path);
        imagedestroy($image);
        $this->tempFiles[] = $path;

        $this->expectException(InstagramImageException::class);

        (new InstagramImageInspector)->inspect($path);
    }

    public function test_a_corrupted_file_is_rejected(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'igr').'.jpg';
        file_put_contents($path, "\xFF\xD8\xFF\xE0garbage that is not a picture");
        $this->tempFiles[] = $path;

        $this->expectException(InstagramImageException::class);

        (new InstagramImageInspector)->inspect($path);
    }

    public function test_an_mpo_file_is_rejected_by_its_mpf_marker(): void
    {
        // An APP2 segment starting "MPF\0" right after the SOI marks a Multi-Picture Format (MPO) file.
        $path = $this->jpegFile(360, 480, function (string $bytes): string {
            $segment = "\xFF\xE2".pack('n', 2 + 8)."MPF\0".str_repeat("\0", 4);

            return substr($bytes, 0, 2).$segment.substr($bytes, 2);
        });

        $this->expectException(InstagramImageException::class);
        $this->expectExceptionMessage('MPO');

        (new InstagramImageInspector)->inspect($path);
    }

    public function test_a_jps_file_is_rejected_by_its_jps_marker(): void
    {
        $path = $this->jpegFile(360, 480, function (string $bytes): string {
            $segment = "\xFF\xE3".pack('n', 2 + 8).'_JPSJPS_';

            return substr($bytes, 0, 2).$segment.substr($bytes, 2);
        });

        $this->expectException(InstagramImageException::class);

        (new InstagramImageInspector)->inspect($path);
    }

    public function test_a_file_over_8_mb_is_rejected(): void
    {
        $path = $this->jpegFile(360, 480, fn (string $bytes): string => $bytes.str_repeat("\0", 8 * 1024 * 1024 + 1));

        $this->expectException(InstagramImageException::class);
        $this->expectExceptionMessage('8 MB');

        (new InstagramImageInspector)->inspect($path);
    }
}
