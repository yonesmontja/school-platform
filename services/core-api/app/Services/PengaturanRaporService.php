<?php

namespace App\Services;

use App\Models\MasterPeriode;
use App\Models\PengaturanRapor;
use Carbon\Carbon;

/**
 * Aturan pengaturan rapor resmi per semester.
 *  - Ditetapkan kepala sekolah atau admin (siapa pun yang lebih dulu); peran lain hanya mengikuti.
 *  - Semester yang belum punya pengaturan memakai DRAF: salinan pengaturan semester sebelumnya tanpa tanggal rapor.
 *  - Masih bisa diubah (perubahan tanggal yang sudah ditetapkan wajib beralasan) selama semester belum dikunci dan paling
 *    lambat akhir bulan terakhir semester (bulan tanggal_selesai). Sesudah itu pengaturan semester itu tetap selamanya.
 */
class PengaturanRaporService
{
    public const MODE = ['1', '2', '3'];
    public const TAMPILAN = ['deskripsi', 'lengkap', 'tidak'];
    public const BOBOT_BAWAAN = ['S' => 1, 'T' => 1, 'N' => 1, 'K' => 1, 'M' => 1];

    /** Batas terakhir pengaturan boleh diubah: akhir bulan terakhir semester (null bila tanggal selesai belum diisi). */
    public static function batasUbah(MasterPeriode $p): ?Carbon
    {
        // Dari tanggal kalender (bukan objek UTC) agar akhir bulan dihitung di zona sekolah (WIT)
        return $p->tanggal_selesai ? Carbon::parse(Carbon::parse($p->tanggal_selesai)->format('Y-m-d'), config('app.zona_sekolah'))->endOfMonth() : null;
    }

    /** Alasan pengaturan semester ini tidak bisa diubah lagi (null = masih terbuka). */
    public static function alasanTertutup(MasterPeriode $p): ?string
    {
        if ($p->terkunci) return "Semester {$p->tahun_ajaran} {$p->semester} sudah dikunci; pengaturan rapornya tetap.";
        $batas = self::batasUbah($p);
        if ($batas && now(config('app.zona_sekolah'))->gt($batas)) {
            return "Batas perubahan pengaturan rapor semester {$p->tahun_ajaran} {$p->semester} sudah lewat ("
                . $batas->locale('id')->translatedFormat('j F Y') . '); pengaturannya tetap.';
        }
        return null;
    }

    /** Semester sebelum $p (urut tahun ajaran, Ganjil sebelum Genap). */
    public static function sebelumnya(MasterPeriode $p): ?MasterPeriode
    {
        $kunci = fn(MasterPeriode $x) => $x->tahun_ajaran . '-' . (preg_match('/genap|^2$/i', (string) $x->semester) ? '2' : '1');
        $k = $kunci($p);
        return MasterPeriode::all()->filter(fn($x) => $kunci($x) < $k)->sortBy($kunci)->last();
    }

    /**
     * Pengaturan rapor semester $p untuk ditampilkan/dipakai. tersimpan = false berarti draf (belum ditetapkan).
     * @return array<string, mixed>
     */
    public static function untuk(MasterPeriode|string|null $periode): ?array
    {
        $p = $periode instanceof MasterPeriode ? $periode : ($periode ? MasterPeriode::find($periode) : null);
        if (!$p) return null;
        $row = PengaturanRapor::with(['penetap:id,name,role', 'pengubah:id,name,role'])->find($p->id_periode);
        $dasar = $row;
        if (!$dasar) {
            // Draf: ikut pengaturan semester sebelumnya yang sudah ditetapkan (tanpa tanggal)
            for ($q = self::sebelumnya($p); $q && !$dasar; $q = self::sebelumnya($q)) $dasar = PengaturanRapor::find($q->id_periode);
        }
        $batas = self::batasUbah($p);
        return [
            'id_periode' => $p->id_periode,
            'tersimpan' => (bool) $row,
            'tanggal_rapor' => $row?->tanggal_rapor?->toDateString(),
            'mode_kalkulasi' => $dasar?->mode_kalkulasi ?? '2',
            'bobot' => ($dasar?->mode_kalkulasi ?? '2') === '3' ? array_merge(self::BOBOT_BAWAAN, $dasar->bobot ?? []) : null,
            'tampilan_kokurikuler' => $dasar?->tampilan_kokurikuler ?? 'deskripsi',
            // Halaman Perjalanan Tema PBPM di rapor sekolah (UR-43); bawaan tampil
            'tampilkan_pbpm' => (bool) ($dasar?->tampilkan_pbpm ?? true),
            // Nomor SK kepala sekolah untuk rapor semester ini (tidak diwarisi dari semester sebelumnya)
            'nomor_sk' => $row?->nomor_sk,
            'ditetapkan_oleh' => $row?->penetap?->name,
            'tanggal_ditetapkan_pada' => $row?->tanggal_ditetapkan_pada,
            'diubah_oleh' => $row?->pengubah?->name,
            'diubah_pada' => $row?->updated_at,
            'batas_ubah' => $batas?->toDateString(),
            'tertutup' => self::alasanTertutup($p),
        ];
    }

    /** Apakah rapor terbit $t memakai pengaturan resmi semesternya. */
    public static function sesuai(object $t, ?array $atur): bool
    {
        if (!$atur || !$atur['tersimpan']) return true; // belum ada pengaturan resmi: tidak dibandingkan
        $tanggal = $t->tanggal_rapor instanceof \DateTimeInterface ? $t->tanggal_rapor->format('Y-m-d') : substr((string) $t->tanggal_rapor, 0, 10);
        if ($t->mode_kalkulasi !== $atur['mode_kalkulasi'] || $tanggal !== $atur['tanggal_rapor']) return false;
        if ($atur['mode_kalkulasi'] !== '3') return true;
        foreach (self::BOBOT_BAWAAN as $d => $_) {
            if (abs((float) ($t->bobot[$d] ?? 1) - (float) ($atur['bobot'][$d] ?? 1)) > 0.0001) return false;
        }
        return true;
    }
}
