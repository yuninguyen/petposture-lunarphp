<?php

namespace Tests\Unit\Support;

use App\Support\RetailerUrl;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class RetailerUrlTest extends TestCase
{
    public static function publicLinks(): array
    {
        return [
            ['https://www.chewy.com/dp/123456'],
            ['http://shop.example.co.uk/item'],
            ['https://www.amazon.com/dp/B0ABC?th=1'],
            ['https://8.8.8.8/item'],
        ];
    }

    #[DataProvider('publicLinks')]
    public function test_a_public_web_link_is_kept(string $url): void
    {
        $this->assertSame($url, RetailerUrl::web($url));
    }

    public static function notPublicLinks(): array
    {
        return [
            'loopback with a port' => ['http://127.0.0.1:8001/go/pick/x'],
            'a container name' => ['http://backend:8001/x'],
            'other loopback address' => ['https://127.1.2.3/'],
            'localhost name' => ['https://localhost/x'],
            'a name under localhost' => ['https://api.localhost/x'],
            'a machine-local name' => ['https://intranet.local/x'],
            'an internal name' => ['https://api.internal/x'],
            'a test-only name' => ['https://shop.test/x'],
            'private range' => ['https://10.0.0.5/x'],
            'private 192.168' => ['https://192.168.1.10/x'],
            'link-local' => ['https://169.254.10.10/x'],
            'IPv6 loopback' => ['https://[::1]/x'],
            'IPv4 mapped loopback' => ['https://[::ffff:127.0.0.1]/x'],
            'decimal IP of loopback' => ['https://2130706433/x'],
            'short loopback form' => ['https://127.1/x'],
            'hex IP of loopback' => ['https://0x7f000001/x'],
            'user name hiding loopback' => ['https://www.chewy.com@127.0.0.1/x'],
            'javascript' => ['javascript:alert(1)'],
            'relative path' => ['/go/pick/x'],
            'ftp' => ['ftp://www.chewy.com/x'],
            'empty' => [''],
        ];
    }

    #[DataProvider('notPublicLinks')]
    public function test_a_loopback_internal_or_non_web_link_is_refused(string $url): void
    {
        $this->assertNull(RetailerUrl::web($url));
    }
}
