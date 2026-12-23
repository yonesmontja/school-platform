<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Header keamanan untuk semua respons API, termasuk berkas unggahan: peramban tidak boleh menebak jenis isi
 * (mis. berkas "gambar" berisi HTML ditafsirkan sebagai halaman). Halaman Next.js memasang header sendiri (next.config.mjs).
 */
class HeaderAman
{
    public function handle(Request $request, Closure $next): Response
    {
        $res = $next($request);
        if (!$res->headers->has('X-Content-Type-Options')) $res->headers->set('X-Content-Type-Options', 'nosniff');
        return $res;
    }
}
