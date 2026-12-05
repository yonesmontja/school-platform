<?php

namespace App\Services;

use App\Models\Supervisi;
use App\Models\User;

/**
 * Hak akses dan perhitungan hasil supervisi akademik.
 * - Kepala sekolah menjadwalkan, menunjuk supervisor (dirinya atau guru senior), mengubah instrumen.
 * - Supervisor mengisi penilaian; guru yang disupervisi mengisi pra-observasi dan refleksi.
 * - Guru baru melihat skor dan catatan setelah supervisor menekan Selesai.
 * - Admin dan peninjau (wakasek, yayasan) hanya melihat.
 */
class SupervisiService
{
    public const PREDIKAT = [[91, 'Amat Baik'], [81, 'Baik'], [71, 'Cukup'], [0, 'Kurang']];

    public static function bolehKelola(User $u): bool
    {
        return $u->isKepsek();
    }

    public static function supervisor(User $u, Supervisi $s): bool
    {
        return (int) $s->id_supervisor === (int) $u->id;
    }

    public static function gurunya(User $u, Supervisi $s): bool
    {
        return $u->id_guru && $u->id_guru === $s->id_guru;
    }

    public static function bolehLihat(User $u, Supervisi $s): bool
    {
        return $u->isPengelola() || self::supervisor($u, $s) || self::gurunya($u, $s);
    }

    /** Supervisor yang ditunjuk atau kepala sekolah boleh mengisi penilaian. */
    public static function bolehMenilai(User $u, Supervisi $s): bool
    {
        return self::supervisor($u, $s) || $u->isKepsek();
    }

    /** Hasil (skor, catatan, kesimpulan, foto) tersembunyi dari guru yang disupervisi sebelum Selesai. */
    public static function hasilTerbuka(User $u, Supervisi $s): bool
    {
        return $s->status === 'SELESAI' || $u->isPengelola() || self::supervisor($u, $s);
    }

    public static function predikat(?float $nilai): ?string
    {
        if ($nilai === null) return null;
        foreach (self::PREDIKAT as [$batas, $label]) if ($nilai >= $batas) return $label;
        return 'Kurang';
    }

    /**
     * Persentase tiap instrumen (jumlah skor ÷ skor maksimal × 100), nilai akhir = rata-rata instrumen yang lengkap,
     * dan butir yang belum diberi skor.
     * @return array{per: array<string, float|null>, nilai: float|null, predikat: string|null, kurang: array<string, int>}
     */
    public static function hitung(array $instrumen, ?array $skor): array
    {
        $skor ??= [];
        $per = [];
        $kurang = [];
        foreach ($instrumen as $ins) {
            $butir = $ins['butir'] ?? [];
            $isi = collect($butir)->map(fn($b) => $skor[$ins['kode']][$b['kode']] ?? null)->filter(fn($v) => $v !== null);
            $belum = count($butir) - $isi->count();
            if ($belum > 0) $kurang[$ins['kode']] = $belum;
            $per[$ins['kode']] = count($butir) && !$belum ? round($isi->sum() / (count($butir) * 4) * 100, 2) : null;
        }
        $lengkap = array_filter($per, fn($v) => $v !== null);
        $nilai = $lengkap ? round(array_sum($lengkap) / count($lengkap), 2) : null;
        return ['per' => $per, 'nilai' => $nilai, 'predikat' => self::predikat($nilai), 'kurang' => $kurang];
    }

    /** Isi dokumen yang ditandatangani: penilaian supervisor (dan refleksi untuk tanda tangan guru). */
    public static function sidik(Supervisi $s, bool $denganRefleksi): string
    {
        $isi = [$s->id, $s->id_guru, $s->tanggal?->format('Y-m-d'), $s->skor, $s->catatan, $s->kekuatan, $s->perbaikan, $s->rekomendasi, $s->nilai];
        if ($denganRefleksi) $isi[] = $s->refleksi;
        return hash('sha256', json_encode($isi, JSON_UNESCAPED_UNICODE));
    }
}
