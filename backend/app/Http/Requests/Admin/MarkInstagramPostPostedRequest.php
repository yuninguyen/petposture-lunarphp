<?php

namespace App\Http\Requests\Admin;

use App\Services\Instagram\InstagramPermalink;
use App\Services\Instagram\InstagramTime;
use Illuminate\Foundation\Http\FormRequest;

/** The "Mark as posted" dialog: a manually posted carousel is never recorded without its link and real posted time. */
class MarkInstagramPostPostedRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'permalink' => ['required', 'string', 'max:2048', function (string $attribute, mixed $value, \Closure $fail): void {
                $normalized = InstagramPermalink::normalize($value);

                if ($normalized === null) {
                    $fail('Instagram permalink must be an https://instagram.com/p/… or /reel/… link.');

                    return;
                }

                $post = $this->route('instagramPost');

                if ($duplicate = InstagramPermalink::duplicateMessage($normalized, $post?->id)) {
                    $fail($duplicate);
                }
            }],
            'published_at' => ['required', 'string', function (string $attribute, mixed $value, \Closure $fail): void {
                if (! InstagramTime::isLocalDateTime((string) $value)) {
                    $fail('Posted at must be a valid date and time.');
                }
            }],
        ];
    }

    public function messages(): array
    {
        return [
            'permalink.required' => 'Instagram permalink is required.',
            'published_at.required' => 'Posted at is required.',
        ];
    }
}
