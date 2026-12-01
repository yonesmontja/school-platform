<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Rubrik penilaian karya berbasis STNKM: kriteria UMUM (S-T-N-K-M) dan SPESIFIK (dari TP/IKTP), 4 level. */
class RubrikStnkm extends Model
{
    protected $table = 'rubrik_stnkm';
    protected $fillable = ['judul', 'id_mapel', 'id_materi', 'jenis_karya', 'deskripsi_tugas', 'kriteria', 'sumber', 'ai_mode', 'dibuat_oleh', 'nama_pembuat'];
    protected $casts = ['kriteria' => 'array'];

    public const JENIS = ['TULISAN', 'GAMBAR', 'PRAKARYA', 'URAIAN', 'PROYEK', 'LAINNYA'];
    public const DIMENSI = ['S', 'T', 'N', 'K', 'M'];
    public const NAMA_DIMENSI = ['S' => 'Skill (keterampilan)', 'T' => 'Teori (pengetahuan)', 'N' => 'Nalar', 'K' => 'Karakter', 'M' => 'Minat'];
    public const LABEL_LEVEL = [1 => 'Mulai berkembang', 2 => 'Sedang berkembang', 3 => 'Berkembang sesuai harapan', 4 => 'Sangat berkembang'];

    /** Nilai 0-100 = jumlah level / (4 x jumlah kriteria) x 100; poin STNKM per dimensi = rata-rata level kriteria berdimensi itu x 25. */
    public static function hitung(array $kriteria, array $skor): array
    {
        $ada = collect($kriteria)->filter(fn($k) => isset($skor[$k['kode']]) && (int) $skor[$k['kode']] >= 1);
        if ($ada->isEmpty()) return ['nilai' => null, 'poin' => null];
        $nilai = round($ada->sum(fn($k) => min(4, (int) $skor[$k['kode']])) / (4 * $ada->count()) * 100, 2);
        $poin = [];
        foreach (self::DIMENSI as $d) {
            $per = $ada->where('dimensi', $d);
            if ($per->isNotEmpty()) $poin[$d] = round($per->avg(fn($k) => min(4, (int) $skor[$k['kode']])) * 25, 2);
        }
        return ['nilai' => $nilai, 'poin' => $poin];
    }

    /** Bersihkan & periksa struktur kriteria dari formulir/AI. */
    public static function rapikan(array $kriteria): array
    {
        $hasil = [];
        foreach (array_values($kriteria) as $i => $k) {
            if (!is_array($k)) continue;
            $dimensi = strtoupper(substr((string) ($k['dimensi'] ?? ''), 0, 1));
            if (!in_array($dimensi, self::DIMENSI, true)) continue;
            $kelompok = ($k['kelompok'] ?? '') === 'UMUM' ? 'UMUM' : 'SPESIFIK';
            $level = [];
            foreach ([1, 2, 3, 4] as $n) {
                $l = collect($k['level'] ?? [])->first(fn($x) => (int) ($x['skor'] ?? 0) === $n);
                $level[] = ['skor' => $n, 'label' => mb_substr(trim((string) ($l['label'] ?? self::LABEL_LEVEL[$n])), 0, 60), 'deskriptor' => mb_substr(trim((string) ($l['deskriptor'] ?? '')), 0, 400)];
            }
            $hasil[] = [
                'kode' => mb_substr(trim((string) ($k['kode'] ?? '')) ?: ($kelompok === 'UMUM' ? "U-{$dimensi}" : 'P' . ($i + 1)), 0, 12),
                'kelompok' => $kelompok, 'dimensi' => $dimensi,
                'nama' => mb_substr(trim((string) ($k['nama'] ?? self::NAMA_DIMENSI[$dimensi])), 0, 150),
                'deskripsi' => mb_substr(trim((string) ($k['deskripsi'] ?? '')), 0, 400),
                'id_indikator' => isset($k['id_indikator']) && $k['id_indikator'] !== '' ? (string) $k['id_indikator'] : null,
                'level' => $level,
            ];
        }
        // kode unik
        $lihat = [];
        foreach ($hasil as &$k) { $dasar = $k['kode']; $n = 2; while (isset($lihat[$k['kode']])) $k['kode'] = $dasar . '-' . $n++; $lihat[$k['kode']] = true; }
        return $hasil;
    }
}
