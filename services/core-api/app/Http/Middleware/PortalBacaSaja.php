<?php

namespace App\Http\Middleware;

use App\Models\Student;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Portal siswa yang sudah pindah sekolah (mutasi) hanya dapat dibaca: akun siswa/orang tua tidak bisa mengirim,
 * mengubah, atau menghapus data untuk siswa itu. Portal tetap terbuka Mutasi::HARI_PORTAL hari (lihat
 * User::siswaTerjangkau) agar orang tua sempat mengunduh rapor dan dokumen. Staf tidak terpengaruh.
 */
class PortalBacaSaja
{
    /** Tetap boleh: mencatat riwayat cetak rapor (bukan perubahan data siswa). */
    private const BEBAS = ['api/portal/rapor/cetak'];

    public function handle(Request $request, Closure $next): Response
    {
        $u = $request->user();
        if (!$u || !$u->isPortal() || $request->isMethodSafe() || in_array($request->path(), self::BEBAS, true)) return $next($request);

        $id = $request->input('id_siswa') ?? ($u->role === 'siswa' ? $u->id_siswa : null);
        $siswa = $id !== null ? Student::where('id_siswa', $id)->get(['id_siswa', 'status_siswa'])
            : Student::whereIn('id_siswa', $u->siswaTerjangkau())->get(['id_siswa', 'status_siswa']);
        // Tanpa id_siswa: ditolak hanya bila semua anak yang terjangkau sudah tidak aktif
        $tutup = $siswa->isNotEmpty() && $siswa->every(fn($s) => !in_array($s->status_siswa, [null, 'aktif'], true));
        if ($tutup) {
            return response()->json(['message' => 'Ananda sudah pindah/tidak aktif di sekolah ini. Portal hanya dapat dibaca dan diunduh.'], 403);
        }
        return $next($request);
    }
}
