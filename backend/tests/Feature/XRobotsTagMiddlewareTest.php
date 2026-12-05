<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class XRobotsTagMiddlewareTest extends TestCase
{
    public function test_redirect_response_is_marked_noindex(): void
    {
        $response = $this->get('/');

        $response->assertRedirect('/admin/login');
        $response->assertHeader('X-Robots-Tag', 'noindex');
    }

    public function test_health_check_response_is_marked_noindex(): void
    {
        $this->get('/up')->assertHeader('X-Robots-Tag', 'noindex');
    }

    public function test_json_response_is_marked_noindex(): void
    {
        Route::get('/test-x-robots/json', fn () => response()->json(['ok' => true]));

        $this->getJson('/test-x-robots/json')
            ->assertOk()
            ->assertHeader('X-Robots-Tag', 'noindex');
    }

    public function test_not_found_response_is_marked_noindex(): void
    {
        $this->get('/test-x-robots/does-not-exist')
            ->assertNotFound()
            ->assertHeader('X-Robots-Tag', 'noindex');
    }

    public function test_streamed_response_is_marked_noindex(): void
    {
        Route::get('/test-x-robots/stream', fn () => response()->stream(function (): void {
            echo 'chunk';
        }, 200, ['Content-Type' => 'text/plain']));

        $this->get('/test-x-robots/stream')
            ->assertOk()
            ->assertHeader('X-Robots-Tag', 'noindex');
    }

    public function test_binary_file_response_is_marked_noindex(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'xrobots-');
        file_put_contents($path, "\x89PNG\r\n\x1a\n");

        Route::get('/test-x-robots/file', fn () => response()->file($path, ['Content-Type' => 'image/png']));

        try {
            $this->get('/test-x-robots/file')
                ->assertOk()
                ->assertHeader('X-Robots-Tag', 'noindex');
        } finally {
            unlink($path);
        }
    }
}
