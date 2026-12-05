<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The API host (API, admin login redirect, /go links) must never be indexed. Every response Laravel
 * serves carries the header, whatever its type: JSON, redirect, streamed or file.
 */
class AddNoindexHeader
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $response->headers->set('X-Robots-Tag', 'noindex');

        return $response;
    }
}
