<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterPeriode;
use App\Models\PengaturanRapor;
use App\Models\TransRaporTerbit;
use App\Services\AuditTrail;
use App\Services\PengaturanRaporService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Pengaturan rapor resmi per semester: tanggal rapor, kalkulasi akademik (+ bobot STNKM), tampilan kokurikuler.
 * Dibaca semua staf yang membuka rapor; ditetapkan & diubah kepala sekolah atau admin (lihat PengaturanRaporService).
 */
class PengaturanRaporController extends Controller
{
    private const LABEL_MODE = ['1' => 'Konvensional', '2' => 'Hibrida (STNKM)', '3' => 'Absolut (STNKM)'];
    private const LABEL_TAMPILAN = ['deskripsi' => 'Deskripsi saja', 'lengkap' => 'Deskripsi + tabel', 'tidak' => 'Tidak dipakai'];

    private function bolehUbah(Request $request): bool
    {
        return $request->user()->isAdmin() || $request->user()->isKepsek();
    }

    public function show(Request $request)
    {
        abort_if($request->user()->isPortal(), 403, 'Pengaturan rapor hanya untuk staf sekolah.');
        $request->validate(['id_periode' => 'required|exists:master_periode,id_periode']);
        return response()->json(['data' => PengaturanRaporService::untuk($request->id_periode), 'boleh_ubah' => $this->bolehUbah($request)]);
    }

    public function simpan(Request $request, string $idPeriode)
    {
        abort_unless($this->bolehUbah($request), 403, 'Pengaturan rapor semester hanya ditetapkan kepala sekolah atau admin.');
        $periode = MasterPeriode::findOrFail($idPeriode);
        if ($tutup = PengaturanRaporService::alasanTertutup($periode)) abort(423, $tutup);

        $request->validate([
            'tanggal_rapor' => 'required|date_format:Y-m-d',
            'mode_kalkulasi' => ['required', Rule::in(PengaturanRaporService::MODE)],
            'bobot' => 'nullable|array',
            'bobot.*' => 'numeric|min:0|max:1',
            'tampilan_kokurikuler' => ['required', Rule::in(PengaturanRaporService::TAMPILAN)],
            'nomor_sk' => 'nullable|string|max:100',
            'tampilkan_pbpm' => 'sometimes|boolean',
            'alasan' => 'nullable|string|max:500',
        ]);
        if ($periode->tanggal_mulai && $request->tanggal_rapor < $periode->tanggal_mulai->toDateString()) {
            abort(422, 'Tanggal rapor tidak boleh sebelum semester dimulai (' . $periode->tanggal_mulai->locale('id')->translatedFormat('j F Y') . ').');
        }
        $batas = PengaturanRaporService::batasUbah($periode);
        if ($batas && $request->tanggal_rapor > $batas->toDateString()) {
            abort(422, 'Tanggal rapor paling lambat akhir bulan terakhir semester (' . $batas->locale('id')->translatedFormat('j F Y') . ').');
        }
        $bobot = $request->mode_kalkulasi === '3'
            ? collect(PengaturanRaporService::BOBOT_BAWAAN)->map(fn($v, $d) => (float) ($request->input("bobot.$d") ?? $v))->all() : null;
        if ($bobot !== null && array_sum($bobot) <= 0) abort(422, 'Bobot S-T-N-K-M tidak boleh semuanya nol.');

        $lama = PengaturanRapor::find($idPeriode);
        $sk = trim((string) $request->input('nomor_sk', $lama?->nomor_sk ?? '')) ?: null;
        // Halaman Perjalanan Tema PBPM (UR-43) menyertai rapor; bawaan tampil
        $pbpm = $request->has('tampilkan_pbpm') ? $request->boolean('tampilkan_pbpm') : (bool) ($lama?->tampilkan_pbpm ?? true);
        $baru = ['tanggal_rapor' => $request->tanggal_rapor, 'mode_kalkulasi' => $request->mode_kalkulasi, 'bobot' => $bobot, 'tampilan_kokurikuler' => $request->tampilan_kokurikuler, 'nomor_sk' => $sk, 'tampilkan_pbpm' => $pbpm];
        $berubah = [];
        $hanyaIsiSk = false;
        $isiPokok = false;
        if ($lama) {
            if ($lama->tanggal_rapor?->toDateString() !== $baru['tanggal_rapor']) $berubah[] = 'tanggal ' . ($lama->tanggal_rapor?->toDateString() ?? '-') . ' → ' . $baru['tanggal_rapor'];
            if ($lama->mode_kalkulasi !== $baru['mode_kalkulasi']) $berubah[] = 'kalkulasi ' . self::LABEL_MODE[$lama->mode_kalkulasi] . ' → ' . self::LABEL_MODE[$baru['mode_kalkulasi']];
            if ($lama->bobot != $baru['bobot']) $berubah[] = 'bobot STNKM';
            if ($lama->tampilan_kokurikuler !== $baru['tampilan_kokurikuler']) $berubah[] = 'kokurikuler ' . self::LABEL_TAMPILAN[$lama->tampilan_kokurikuler] . ' → ' . self::LABEL_TAMPILAN[$baru['tampilan_kokurikuler']];
            $isiPokok = count($berubah) > 0;
            if ($lama->nomor_sk !== $sk) $berubah[] = 'nomor SK ' . ($lama->nomor_sk ?? '-') . ' → ' . ($sk ?? '-');
            if ((bool) ($lama->tampilkan_pbpm ?? true) !== $pbpm) $berubah[] = 'halaman Perjalanan Tema PBPM ' . ($pbpm ? 'ditampilkan' : 'disembunyikan');
            // Mengisi nomor SK yang sebelumnya kosong tidak perlu alasan; mengganti atau menghapusnya perlu
            $hanyaIsiSk = !$isiPokok && $lama->nomor_sk === null && $sk !== null;
            if (!$berubah) return response()->json(['message' => 'Tidak ada perubahan.', 'data' => PengaturanRaporService::untuk($periode)]);
            // Pengaturan yang sudah ditetapkan hanya diubah dengan alasan yang tercatat
            if (!$hanyaIsiSk && mb_strlen(trim((string) $request->alasan)) < 5) abort(422, 'Tulis alasan perubahan (minimal 5 karakter); alasan tercatat di Log Aktivitas.');
        }

        $simpan = $baru + ['diubah_oleh' => $request->user()->id];
        if (!$lama) $simpan += ['ditetapkan_oleh' => $request->user()->id, 'tanggal_ditetapkan_pada' => now()];
        PengaturanRapor::updateOrCreate(['id_periode' => $idPeriode], $simpan);

        $terbit = TransRaporTerbit::berlaku()->where('id_periode', $idPeriode)->count();
        AuditTrail::catat([
            'aksi' => $lama ? 'UBAH_PENGATURAN_RAPOR' : 'TETAPKAN_PENGATURAN_RAPOR', 'kategori' => 'UBAH', 'modul' => 'Rapor',
            'deskripsi' => ($lama ? 'Mengubah' : 'Menetapkan') . " pengaturan rapor {$periode->tahun_ajaran} {$periode->semester}: "
                . ($lama ? implode('; ', $berubah) . ($hanyaIsiSk ? '' : '. Alasan: ' . trim($request->alasan))
                    : "tanggal {$baru['tanggal_rapor']}, " . self::LABEL_MODE[$baru['mode_kalkulasi']] . ', kokurikuler ' . self::LABEL_TAMPILAN[$baru['tampilan_kokurikuler']]),
            'meta' => ['id_periode' => $idPeriode, 'sebelumnya' => $lama?->only(['tanggal_rapor', 'mode_kalkulasi', 'bobot', 'tampilan_kokurikuler', 'nomor_sk']), 'baru' => $baru, 'alasan' => $request->alasan],
        ]);

        $pesan = ($lama ? 'Pengaturan rapor diubah.' : 'Pengaturan rapor semester ditetapkan.')
            . ($lama && $terbit && $isiPokok ? " {$terbit} rapor yang sudah terbit kini bertanda berubah dan perlu diterbitkan ulang oleh wali kelas." : '');
        return response()->json(['message' => $pesan, 'data' => PengaturanRaporService::untuk($periode)]);
    }
}
