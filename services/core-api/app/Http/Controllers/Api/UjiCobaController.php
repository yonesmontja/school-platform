<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AuditTrail;
use App\Services\SitusDemo;
use Illuminate\Http\Request;

/**
 * Situs uji coba demo.saprapor.com.
 * - status(): publik, dipakai banner hitung mundur di situs demo.
 * - index/aktifkan/perpanjang/akhiri: hanya Admin di situs asli (rute ditutup di situs demo oleh GerbangDemo).
 */
class UjiCobaController extends Controller
{
    public function status()
    {
        return response()->json(['data' => SitusDemo::ringkasPublik()]);
    }

    private function hanyaAdmin(Request $request): void
    {
        abort_if($request->user()?->role !== 'admin', 403, 'Kendali uji coba hanya untuk Admin.');
        abort_if(SitusDemo::aktif(), 404);
    }

    public function index(Request $request)
    {
        $this->hanyaAdmin($request);
        return response()->json(['data' => SitusDemo::ringkasAdmin()]);
    }

    public function aktifkan(Request $request)
    {
        $this->hanyaAdmin($request);
        $data = $request->validate([
            'jam' => 'nullable|integer|min:1|max:720',
            'batas_ai_harian' => 'nullable|integer|min:0|max:500',
        ]);
        try {
            $sandi = SitusDemo::aktifkan($data['jam'] ?? null, $data['batas_ai_harian'] ?? null);
        } catch (\RuntimeException $e) {
            abort(422, $e->getMessage());
        }
        AuditTrail::catat([
            'user' => $request->user(), 'kategori' => 'DATA', 'aksi' => 'AKTIFKAN', 'modul' => 'Uji Coba',
            'deskripsi' => 'Mengaktifkan ulang situs uji coba demo.saprapor.com (data uji coba dikembalikan ke awal, sandi baru dibuat)',
        ]);
        return response()->json([
            'message' => 'Uji coba diaktifkan. Catat sandinya sekarang: tidak akan ditampilkan lagi.',
            'data' => SitusDemo::ringkasAdmin(),
            'sandi' => collect($sandi)->map(fn($s, $u) => ['username' => $u, 'sandi' => $s, 'peran' => SitusDemo::AKUN[$u][0], 'label' => SitusDemo::AKUN[$u][1]])->values(),
        ]);
    }

    public function perpanjang(Request $request)
    {
        $this->hanyaAdmin($request);
        $data = $request->validate(['jam' => 'required|integer|min:1|max:336', 'batas_ai_harian' => 'nullable|integer|min:0|max:500']);
        try {
            SitusDemo::perpanjang($data['jam']);
            if (isset($data['batas_ai_harian'])) SitusDemo::aturBatasAi($data['batas_ai_harian']);
        } catch (\RuntimeException $e) {
            abort(422, $e->getMessage());
        }
        AuditTrail::catat([
            'user' => $request->user(), 'kategori' => 'DATA', 'aksi' => 'UBAH', 'modul' => 'Uji Coba',
            'deskripsi' => "Memperpanjang uji coba demo.saprapor.com {$data['jam']} jam",
        ]);
        return response()->json(['message' => "Uji coba diperpanjang {$data['jam']} jam.", 'data' => SitusDemo::ringkasAdmin()]);
    }

    public function akhiri(Request $request)
    {
        $this->hanyaAdmin($request);
        try {
            SitusDemo::akhiri();
        } catch (\RuntimeException $e) {
            abort(422, $e->getMessage());
        }
        AuditTrail::catat([
            'user' => $request->user(), 'kategori' => 'DATA', 'aksi' => 'HAPUS', 'modul' => 'Uji Coba',
            'deskripsi' => 'Mengakhiri uji coba demo.saprapor.com sekarang (data uji coba dihapus, akun dinonaktifkan)',
        ]);
        return response()->json(['message' => 'Uji coba diakhiri; semua data uji coba sudah dihapus.', 'data' => SitusDemo::ringkasAdmin()]);
    }
}
