<?php

namespace App\Http\Middleware;

use App\Services\SitusDemo;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Hanya aktif di situs uji coba (SITUS_DEMO=true):
 * - server MCP dan kendali uji coba tidak tersedia di sana;
 * - setelah masa uji berakhir (atau sebelum diaktifkan) semua API ditolak, kecuali status demo & login (yang
 *   menjawab dengan pesan yang jelas).
 */
class GerbangDemo
{
    private const SELALU_BOLEH = ['api/demo/status', 'api/login', 'api/logo-sekolah', 'api/sekolah-publik', 'api/ikon-aplikasi/*'];
    /** Tidak ada di situs uji coba: MCP, kendali uji coba, layanan internal, halaman publik (beranda, SPMB daring). */
    private const TUTUP = [
        'api/mcp', 'api/mcp/*', 'api/asisten/mcp', 'api/asisten/mcp/*', 'api/uji-coba', 'api/uji-coba/*',
        'api/internal/*', 'api/pengumuman-publik', 'api/spmb/*', 'api/v1/*',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (!SitusDemo::aktif()) return $next($request);

        if ($request->is(...self::TUTUP)) {
            abort(404);
        }
        if (!$request->is(...self::SELALU_BOLEH) && !SitusDemo::terbuka()) {
            $request->user('sanctum')?->currentAccessToken()?->delete();
            return response()->json([
                'message' => 'Masa uji coba sudah berakhir dan data uji coba sudah dihapus. Terima kasih telah mencoba SAPrapor.',
                'uji_coba_berakhir' => true,
            ], 403);
        }
        return $next($request);
    }
}
