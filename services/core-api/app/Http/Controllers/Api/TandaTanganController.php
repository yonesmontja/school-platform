<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\BerkasTtd;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/** Gambar tanda tangan untuk dokumen cetak staf; akun siswa/orang tua dan pengunjung tanpa login ditolak. */
class TandaTanganController extends Controller
{
    private const PORTAL = ['siswa', 'ortu'];

    public function tampil(Request $request, string $filename)
    {
        $path = BerkasTtd::path($filename);
        if ($path) {
            $user = auth('sanctum')->user();
            abort_unless($user, 401, 'Masuk dulu untuk memuat tanda tangan.');
            abort_if(!$user->aktif || in_array($user->role, self::PORTAL, true), 403, 'Tanda tangan hanya dimuat untuk dokumen cetak staf sekolah.');
            return response()->file($path, ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
        }
        // Salinan publik lama sudah dipindahkan/dihapus (HIGH-3): tidak ada lagi jalur tanpa masuk
        abort(404, 'File tanda tangan tidak ditemukan di server.');
    }
}
