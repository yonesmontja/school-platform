<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use Illuminate\Support\Collection;

/**
 * Tren progres STNKM dengan dua metode yang tahan data sedikit dan nilai pencilan:
 * - kemiringan Theil-Sen (median kemiringan semua pasangan titik), dinyatakan sebagai laju poin per 30 hari;
 * - uji Mann-Kendall (dua sisi, pendekatan normal dengan koreksi nilai kembar) untuk menilai apakah tren itu nyata.
 *
 * Satu titik = satu hari penilaian satu siswa: rata-rata dimensi S–M yang terisi (nol/kosong diabaikan, sama dengan
 * Laporan STNKM). Sumber AKADEMIK memakai poin nilai efektif (0–100), JURNAL memakai skor jurnal anekdotal (−5..+5).
 * Tren dihitung bila ada minimal MIN_TITIK hari; status "naik"/"turun" hanya bila p < ALFA.
 */
class TrenStnkmService
{
    public const MIN_TITIK = 5;
    public const ALFA = 0.05;
    public const SUMBER = ['AKADEMIK', 'JURNAL'];
    public const DIMENSI = ['S', 'T', 'N', 'K', 'M'];

    /** Tren satu kelas & periode: per siswa (gabungan + per dimensi) dan tren rata-rata kelas per hari. */
    public static function kelas(string $idKelas, string $idPeriode, string $sumber = 'AKADEMIK'): array
    {
        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $periode = MasterPeriode::find($idPeriode);
        $titik = self::titik($siswa->pluck('id_siswa')->all(), $periode, $sumber, $idKelas);

        $perSiswa = $siswa->map(function ($s) use ($titik) {
            $hari = $titik[$s->id_siswa] ?? [];
            return ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa] + self::ringkasSeri($hari);
        })->values()->all();

        // Rata-rata kelas per hari dari semua titik siswa pada tanggal itu
        $perTanggal = [];
        foreach ($titik as $hari) foreach ($hari as $tgl => $t) $perTanggal[$tgl][] = $t['nilai'];
        ksort($perTanggal);
        $seriKelas = [];
        foreach ($perTanggal as $tgl => $v) $seriKelas[$tgl] = ['nilai' => array_sum($v) / count($v), 'dim' => []];

        $hitung = fn($st) => count(array_filter($perSiswa, fn($s) => $s['status'] === $st));
        return [
            'kelas' => Classes::find($idKelas, ['id_kelas', 'nama_kelas']),
            'periode' => $periode,
            'sumber' => $sumber,
            'metode' => ['min_titik' => self::MIN_TITIK, 'alfa' => self::ALFA],
            'kelas_tren' => self::ringkasSeri($seriKelas, false),
            'siswa' => $perSiswa,
            'ringkas' => ['naik' => $hitung('naik'), 'turun' => $hitung('turun'), 'stabil' => $hitung('stabil'), 'kurang' => $hitung('kurang')],
        ];
    }

    /**
     * Tren gabungan sumber AKADEMIK untuk sekumpulan siswa di periode tertentu (semua kelasnya), untuk Peringatan Dini.
     * @return array<string, array> id_siswa => ringkasan seri (tanpa titik)
     */
    public static function perSiswa(array $idSiswa, ?string $idPeriode): array
    {
        if (!$idSiswa || !$idPeriode || !($periode = MasterPeriode::find($idPeriode))) return [];
        $hasil = [];
        foreach (self::titik($idSiswa, $periode, 'AKADEMIK') as $id => $hari) {
            $r = self::ringkasSeri($hari, false);
            unset($r['titik']);
            $hasil[$id] = $r;
        }
        return $hasil;
    }

    /**
     * Titik harian per siswa: [id_siswa => [tanggal => ['nilai' => rata gabungan, 'dim' => [S => rata, ...]]]].
     */
    private static function titik(array $idSiswa, MasterPeriode $periode, string $sumber, ?string $idKelas = null): array
    {
        if (!$idSiswa) return [];
        if ($sumber === 'JURNAL') {
            $baris = TransJurnal::whereIn('id_siswa', $idSiswa)
                ->when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))
                ->tap(fn($q) => $periode->batasiJurnal($q))
                ->get(['id_siswa', 'tanggal', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M']);
            $awalan = 'val_';
        } else {
            $baris = RemedialService::batasiNilai(TransNilai::efektif()->whereIn('id_siswa', $idSiswa)
                ->when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))
                ->where('id_periode', $periode->id_periode)
                ->get(['id_siswa', 'id_mapel', 'tanggal', 'tipe_nilai', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M']));
            $awalan = 'poin_';
        }

        // Kumpulkan per siswa & tanggal, per dimensi; nilai nol/kosong bukan titik data
        $kumpul = [];
        foreach ($baris as $b) {
            $tgl = substr((string) ($b->tanggal instanceof \DateTimeInterface ? $b->tanggal->format('Y-m-d') : $b->tanggal), 0, 10);
            foreach (self::DIMENSI as $d) {
                $v = $b->{$awalan . $d};
                if ($v === null || (float) $v == 0.0) continue;
                $kumpul[$b->id_siswa][$tgl][$d][] = (float) $v;
            }
        }

        $hasil = [];
        foreach ($kumpul as $id => $perTgl) {
            ksort($perTgl);
            foreach ($perTgl as $tgl => $perDim) {
                $dim = array_map(fn($v) => array_sum($v) / count($v), $perDim);
                $hasil[$id][$tgl] = ['nilai' => array_sum($dim) / count($dim), 'dim' => $dim];
            }
        }
        return $hasil;
    }

    /** Ringkasan satu seri harian: tren gabungan, tren per dimensi, dan titiknya (untuk grafik). */
    private static function ringkasSeri(array $hari, bool $denganDimensi = true): array
    {
        $tgl = array_keys($hari);
        $gabungan = self::analisis($tgl, array_column(array_values($hari), 'nilai'));
        $hasil = $gabungan + [
            'dari' => $tgl[0] ?? null,
            'sampai' => $tgl ? end($tgl) : null,
            'titik' => array_map(fn($t, $v) => ['tanggal' => $t, 'nilai' => round($v['nilai'], 2)], $tgl, array_values($hari)),
        ];
        if ($denganDimensi) {
            $hasil['dimensi'] = [];
            foreach (self::DIMENSI as $d) {
                $t = []; $y = [];
                foreach ($hari as $tanggal => $h) if (isset($h['dim'][$d])) { $t[] = $tanggal; $y[] = $h['dim'][$d]; }
                $a = self::analisis($t, $y);
                $hasil['dimensi'][$d] = ['n' => $a['n'], 'laju_bulan' => $a['laju_bulan'], 'p' => $a['p'], 'status' => $a['status']];
            }
        }
        return $hasil;
    }

    /**
     * Theil-Sen + Mann-Kendall untuk satu seri (tanggal Y-m-d terurut, satu nilai per tanggal).
     * @return array{n:int, rata:?float, laju_bulan:?float, awal:?float, akhir:?float, tau:?float, z:?float, p:?float, status:string}
     */
    public static function analisis(array $tanggal, array $nilai): array
    {
        $n = count($nilai);
        $rata = $n ? round(array_sum($nilai) / $n, 2) : null;
        $kosong = ['n' => $n, 'rata' => $rata, 'laju_bulan' => null, 'awal' => null, 'akhir' => null, 'tau' => null, 'z' => null, 'p' => null, 'status' => 'kurang'];
        if ($n < self::MIN_TITIK) return $kosong;

        $x0 = strtotime($tanggal[0] . ' 00:00:00 UTC');
        $x = array_map(fn($t) => (strtotime($t . ' 00:00:00 UTC') - $x0) / 86400, $tanggal);
        if (end($x) <= 0) return $kosong;

        $kemiringan = [];
        $s = 0;
        for ($i = 0; $i < $n - 1; $i++) {
            for ($j = $i + 1; $j < $n; $j++) {
                $dy = $nilai[$j] - $nilai[$i];
                $s += $dy > 1e-9 ? 1 : ($dy < -1e-9 ? -1 : 0);
                if ($x[$j] != $x[$i]) $kemiringan[] = $dy / ($x[$j] - $x[$i]);
            }
        }
        $laju = self::median($kemiringan);
        $potong = self::median(array_map(fn($xi, $yi) => $yi - $laju * $xi, $x, $nilai));

        // Varian S dengan koreksi kelompok nilai kembar
        $varS = $n * ($n - 1) * (2 * $n + 5);
        foreach (array_count_values(array_map(fn($v) => (string) round($v, 6), $nilai)) as $t) {
            if ($t > 1) $varS -= $t * ($t - 1) * (2 * $t + 5);
        }
        $varS /= 18;
        $z = $varS > 0 ? ($s > 0 ? ($s - 1) / sqrt($varS) : ($s < 0 ? ($s + 1) / sqrt($varS) : 0.0)) : 0.0;
        $p = min(1.0, 2 * (1 - self::phi(abs($z))));

        $lajuBulan = $laju * 30;
        $status = $p < self::ALFA && abs($lajuBulan) > 1e-9 ? ($lajuBulan > 0 ? 'naik' : 'turun') : 'stabil';
        return [
            'n' => $n, 'rata' => $rata,
            'laju_bulan' => round($lajuBulan, 2),
            'awal' => round($potong, 2), 'akhir' => round($potong + $laju * end($x), 2),
            'tau' => round($s / ($n * ($n - 1) / 2), 3), 'z' => round($z, 3), 'p' => round($p, 4),
            'status' => $status,
        ];
    }

    private static function median(array $v): float
    {
        sort($v);
        $n = count($v);
        if (!$n) return 0.0;
        return $n % 2 ? $v[intdiv($n, 2)] : ($v[$n / 2 - 1] + $v[$n / 2]) / 2;
    }

    /** Fungsi distribusi normal baku (pendekatan erf Abramowitz–Stegun 7.1.26, galat < 1,5e-7). */
    private static function phi(float $z): float
    {
        $t = 1 / (1 + 0.3275911 * abs($z) / M_SQRT2);
        $erf = 1 - (((((1.061405429 * $t - 1.453152027) * $t) + 1.421413741) * $t - 0.284496736) * $t + 0.254829592) * $t * exp(-($z * $z) / 2);
        return $z >= 0 ? 0.5 * (1 + $erf) : 0.5 * (1 - $erf);
    }
}
