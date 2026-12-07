<?php

namespace App\Http\Requests\Admin;

use App\Enums\InstagramPostStatus;
use App\Models\InstagramPost;
use App\Services\Instagram\InstagramImageException;
use App\Services\Instagram\InstagramImageInspector;
use App\Services\Instagram\InstagramPermalink;
use App\Services\Instagram\InstagramPostRules;
use App\Services\Instagram\InstagramText;
use App\Services\Instagram\InstagramTime;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;

/**
 * Create and update of an Instagram post (the "New post" / "Edit post" modal). The server is authoritative: counts
 * are by Unicode code point, status rules run on the post's final state, and images are checked by content.
 *
 * Images arrive as an ordered `slides` list. Each slide is either `{id}` (an existing image to keep) or `{file}`
 * (a new upload); the list decides which images remain and in what order. Send `slides_sent=1` to empty the list.
 */
class InstagramPostRequest extends FormRequest
{
    public function authorize(): bool
    {
        // Access is decided by the admin.permission middleware on the route.
        return true;
    }

    protected function prepareForValidation(): void
    {
        // Browsers submit textarea line breaks as \r\n, which mb_strlen would count as 2 per break.
        $this->merge([
            'title' => InstagramText::normalizeLineBreaks($this->input('title')),
            'caption' => InstagramText::normalizeLineBreaks($this->input('caption')),
        ]);

        if ($this->isMethod('post') && ! $this->has('status')) {
            $this->merge(['status' => InstagramPostStatus::Draft->value]);
        }
    }

    public function currentPost(): ?InstagramPost
    {
        $post = $this->route('instagramPost');

        return $post instanceof InstagramPost ? $post : null;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        $maxTitle = (int) config('instagram.max_title_length');
        $maxCaption = (int) config('instagram.max_caption_length');
        $maxHashtags = (int) config('instagram.max_hashtags');
        $maxImages = (int) config('instagram.max_images');

        return [
            'title' => ['required', 'string', function (string $attribute, mixed $value, \Closure $fail) use ($maxTitle): void {
                $length = InstagramText::length($value);
                if ($length > $maxTitle) {
                    $fail("Title must be at most {$maxTitle} characters (counted by Unicode code point); this one has {$length}.");
                }
            }],
            'caption' => ['nullable', 'string', function (string $attribute, mixed $value, \Closure $fail) use ($maxCaption, $maxHashtags): void {
                $length = InstagramText::length($value);
                if ($length > $maxCaption) {
                    $fail('Caption must be at most '.number_format($maxCaption)." characters (counted by Unicode code point); this one has {$length}.");

                    return;
                }

                $hashtags = InstagramText::hashtagCount($value);
                if ($hashtags > $maxHashtags) {
                    $fail("Caption has {$hashtags} hashtags; the maximum is {$maxHashtags}.");
                }
            }],
            'blog_post_id' => ['nullable', 'integer', 'exists:posts,id'],
            'status' => ['required', 'string', function (string $attribute, mixed $value, \Closure $fail): void {
                if ($value === InstagramPostStatus::Failed->value || $value === InstagramPostStatus::Publishing->value) {
                    $fail('Failed and Publishing are set by the system only; choose Draft, Ready or Posted.');
                } elseif (! in_array($value, InstagramPostStatus::settable(), true)) {
                    $fail('Status must be Draft, Ready or Posted.');
                }
            }],
            'permalink' => ['nullable', 'string', 'max:2048'],
            'scheduled_date' => ['nullable', 'date_format:Y-m-d'],
            'published_at' => ['nullable', 'string', function (string $attribute, mixed $value, \Closure $fail): void {
                if (! InstagramTime::isLocalDateTime((string) $value)) {
                    $fail('Posted at must be a valid date and time.');
                }
            }],
            'slides' => ['nullable', 'array', 'max:'.$maxImages],
            'slides.*' => ['array'],
            'slides.*.id' => ['nullable', 'integer'],
            'slides.*.file' => ['nullable', 'file'],
            'confirm_posted_change' => ['nullable', 'boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'slides.max' => 'A post can have at most '.config('instagram.max_images').' images.',
            'slides.*.file.file' => 'An image could not be uploaded. It may exceed the server upload limit.',
            'scheduled_date.date_format' => 'Scheduled date must be a valid date.',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $post = $this->currentPost();
            $slides = $this->slides();
            $permalinkInput = $this->has('permalink') ? $this->input('permalink') : null;

            // Permalink: valid form and not used by any other record (soft-deleted ones keep theirs reserved).
            $permalink = $post?->permalink;
            if ($this->has('permalink')) {
                $permalink = null;

                if (filled($permalinkInput)) {
                    $permalink = InstagramPermalink::normalize($permalinkInput);

                    if ($permalink === null) {
                        $validator->errors()->add('permalink', 'Instagram permalink must be an https://instagram.com/p/… or /reel/… link.');
                    } elseif ($duplicate = InstagramPermalink::duplicateMessage($permalink, $post?->id)) {
                        $validator->errors()->add('permalink', $duplicate);
                    }
                }
            }

            $this->validateSlides($validator, $slides, $post);

            $publishedAt = $post?->published_at;
            if ($this->has('published_at')) {
                $publishedAt = InstagramTime::localToUtc($this->input('published_at'));
            }

            $imageCount = $slides !== null ? count($slides) : ($post?->images()->count() ?? 0);

            $errors = InstagramPostRules::errorsFor((string) $this->input('status'), [
                'title' => $this->input('title'),
                'caption' => $this->input('caption'),
                'image_count' => $imageCount,
                'permalink' => $permalink,
                'published_at' => $publishedAt,
            ]);

            foreach ($errors as $field => $message) {
                if (! $validator->errors()->has($field)) {
                    $validator->errors()->add($field, $message);
                }
            }

            if ($validator->errors()->isEmpty()) {
                $this->requirePostedChangeConfirmation($validator, $post, $slides);
            }
        });
    }

    /**
     * @return list<array{id?: mixed, file?: UploadedFile}>|null null when the request does not touch the images
     */
    public function slides(): ?array
    {
        if (! $this->has('slides') && ! $this->boolean('slides_sent')) {
            return null;
        }

        $slides = [];

        foreach ((array) ($this->all()['slides'] ?? []) as $index => $slide) {
            $file = $this->file("slides.{$index}.file");

            $slides[] = $file instanceof UploadedFile ? ['file' => $file] : ['id' => $slide['id'] ?? null];
        }

        return $slides;
    }

    /** @param  list<array{id?: mixed, file?: UploadedFile}>|null  $slides */
    private function validateSlides(Validator $validator, ?array $slides, ?InstagramPost $post): void
    {
        if ($slides === null) {
            return;
        }

        $ownIds = $post ? $post->images()->pluck('id')->all() : [];
        $inspector = app(InstagramImageInspector::class);
        $seen = [];

        foreach ($slides as $index => $slide) {
            $number = $index + 1;

            if (isset($slide['file'])) {
                try {
                    $inspector->inspect($slide['file']->getRealPath());
                } catch (InstagramImageException $exception) {
                    $validator->errors()->add("slides.{$index}.file", "Image {$number}: ".$exception->getMessage());
                }

                continue;
            }

            $id = (int) ($slide['id'] ?? 0);

            if ($id === 0 || ! in_array($id, $ownIds, true) || in_array($id, $seen, true)) {
                $validator->errors()->add("slides.{$index}.id", "Image {$number} is not an image of this post.");
            }

            $seen[] = $id;
        }
    }

    /**
     * Editing a Posted post's caption or images, or moving it out of Posted, does not change the live Instagram
     * post, so the admin must confirm it (the modal asks, then resends with confirm_posted_change).
     *
     * @param  list<array{id?: mixed, file?: UploadedFile}>|null  $slides
     */
    private function requirePostedChangeConfirmation(Validator $validator, ?InstagramPost $post, ?array $slides): void
    {
        if (! $post || $post->status !== InstagramPostStatus::Posted || $this->boolean('confirm_posted_change')) {
            return;
        }

        $leaving = $this->input('status') !== InstagramPostStatus::Posted->value;
        $captionChanged = (string) $this->input('caption') !== (string) $post->caption;
        $current = $post->images()->pluck('id')->map(fn ($id) => (int) $id)->all();
        $submitted = $slides === null
            ? $current
            : array_map(fn (array $slide) => isset($slide['file']) ? 0 : (int) ($slide['id'] ?? 0), $slides);
        $imagesChanged = $submitted !== $current;

        if ($leaving || $captionChanged || $imagesChanged) {
            $validator->errors()->add('confirm_posted_change', 'This post is already on Instagram. Changing it here does not change the live post. Confirm to continue.');
        }
    }

    /**
     * What to write on the post. `permalink` and `published_at` are only touched when the form sent them, so
     * moving a Posted post back to Ready or Draft keeps its link and time unless the user clears the fields.
     *
     * @return array<string, mixed>
     */
    public function attributesForSave(): array
    {
        $attributes = [
            'title' => $this->input('title'),
            'caption' => $this->input('caption'),
            'blog_post_id' => $this->input('blog_post_id'),
            'status' => $this->input('status'),
        ];

        if ($this->has('scheduled_date')) {
            $attributes['scheduled_at'] = InstagramTime::dateToUtcStartOfDay($this->input('scheduled_date'));
        }

        if ($this->has('permalink')) {
            $attributes['permalink'] = InstagramPermalink::normalize($this->input('permalink'));
        }

        if ($this->has('published_at')) {
            $attributes['published_at'] = InstagramTime::localToUtc($this->input('published_at'));
        }

        return $attributes;
    }
}
