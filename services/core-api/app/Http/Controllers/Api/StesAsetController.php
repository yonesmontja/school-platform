<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolSetting;
use App\Services\StesAsetService;
use Illuminate\Http\Request;

/** STES × Aset (kurikulum PBPM): heatmap cakupan & capaian, serta Filosofi Yayasan Pendidikan Alirena. */
class StesAsetController extends Controller
{
    public function heatmap(Request $request)
    {
        $data = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_kelas' => 'nullable|exists:classes,id_kelas',
            'id_mapel' => 'nullable|exists:subjects,id_mapel',
        ]);
        return response()->json(['data' => StesAsetService::heatmap($request->user(), $data['id_periode'], $data['id_kelas'] ?? null, $data['id_mapel'] ?? null)]);
    }

    /** Peta Pengetahuan satu kelas & semester (hanya baca): filosofi → tema → cabang → materi → IKTP berwarna ketuntasan. */
    public function petaPengetahuan(Request $request)
    {
        $data = $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_kelas' => 'nullable|exists:classes,id_kelas',
        ]);
        return response()->json(['data' => \App\Services\PetaPengetahuanService::peta($request->user(), $data['id_periode'], $data['id_kelas'] ?? null)]);
    }

    public function filosofi()
    {
        $s = SchoolSetting::first();
        return response()->json(['data' => [
            'filosofi' => SchoolSetting::filosofi(),
            'bawaan' => SchoolSetting::filosofiBawaan(),
            'tampilkan' => (bool) $s?->tampilkan_filosofi,
            'diubah' => (bool) $s?->filosofi_lembaga,
        ]]);
    }

    /** Kepala sekolah & admin: ubah filosofi dan sakelar tampil di beranda. */
    public function simpanFilosofi(Request $request)
    {
        $data = $request->validate([
            'filosofi' => 'required|array',
            'filosofi.lembaga' => 'nullable|string|max:120',
            'filosofi.visi' => 'required|string|max:200',
            'filosofi.misi' => 'nullable|array|max:8',
            'filosofi.misi.*.judul' => 'nullable|string|max:60',
            'filosofi.misi.*.nilai' => 'nullable|string|max:160',
            'filosofi.rumus' => 'nullable|string|max:120',
            'filosofi.uraian' => 'nullable|string|max:1200',
            'tampilkan' => 'required|boolean',
        ]);
        $f = $data['filosofi'];
        $bersih = fn($v) => trim(preg_replace('/\s+/u', ' ', (string) $v));
        $isi = [
            'lembaga' => $bersih($f['lembaga'] ?? ''),
            'visi' => $bersih($f['visi']),
            'misi' => collect($f['misi'] ?? [])->map(fn($m) => ['judul' => $bersih($m['judul'] ?? ''), 'nilai' => $bersih($m['nilai'] ?? '')])
                ->filter(fn($m) => $m['judul'] !== '')->values()->all(),
            'rumus' => $bersih($f['rumus'] ?? ''),
            'uraian' => trim((string) ($f['uraian'] ?? '')),
        ];
        $s = SchoolSetting::firstOrCreate([], ['nama_sekolah' => 'Nama Sekolah Default']);
        $s->forceFill(['filosofi_lembaga' => $isi, 'tampilkan_filosofi' => $data['tampilkan']])->save();
        return response()->json(['message' => 'Filosofi tersimpan.', 'data' => ['filosofi' => SchoolSetting::filosofi(), 'tampilkan' => $data['tampilkan'], 'diubah' => true]]);
    }
}
