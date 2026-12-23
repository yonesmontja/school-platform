<?php

namespace App\Http\Middleware;

use App\Support\TautanPrivat;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Masuk: tautan bertanda tangan berkas privat dikembalikan ke url kanonik "/storage/…" sebelum divalidasi/disimpan.
 * Keluar: url kanonik berkas privat di respons JSON diganti tautan bertanda tangan. Lihat App\Support\TautanPrivat.
 */
class TautanBerkasPrivat
{
    public function handle(Request $request, Closure $next): Response
    {
        if (str_contains((string) $request->getContent(), 'berkas-privat') || str_contains((string) $request->getQueryString(), 'berkas-privat')
            || $this->adaDiInput($request)) {
            $sumber = $request->isJson() ? $request->json() : $request->request;
            $sumber->replace(TautanPrivat::jelajahi($sumber->all(), [TautanPrivat::class, 'normalkan']));
            $request->query->replace(TautanPrivat::jelajahi($request->query->all(), [TautanPrivat::class, 'normalkan']));
        }

        $res = $next($request);

        // getData() tanpa assoc: objek kosong {} tetap objek setelah dikodekan ulang
        if ($res instanceof JsonResponse && preg_match('#storage\\\\?/(?:rekaman|lampiran|jurnal|lembar)\\\\?/#', (string) $res->getContent())) {
            $res->setData(TautanPrivat::jelajahi($res->getData(), [TautanPrivat::class, 'tandai']));
        }
        return $res;
    }

    /** Formulir biasa (multipart/urlencoded) tidak terbaca lewat getContent bila berisi berkas. */
    private function adaDiInput(Request $request): bool
    {
        if ($request->isJson() || $request->isMethod('GET')) return false;
        foreach ($request->request->all() as $v) {
            if (is_string($v) && str_contains($v, 'berkas-privat')) return true;
        }
        return false;
    }
}
