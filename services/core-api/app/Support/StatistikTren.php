<?php

namespace App\Support;

/**
 * Metode statistik untuk tren progres STNKM dan sebaran nilai kelas (fungsi murni, tanpa basis data).
 *
 * Masukan tren: tanggal (Y-m-d, terurut, satu nilai per tanggal) dan nilai. Sumbu waktu x = hari sejak titik pertama;
 * semua laju dinyatakan per 30 hari ("per bulan"). Setiap metode mengembalikan kunci yang sama:
 *   n, rata, laju_bulan, p, status (naik|turun|stabil|kurang), awal, akhir, rinci (khas metode), kurva (garis/kurva
 *   pada tiap tanggal, dengan batas bawah/atas bila ada) dan, untuk Holt, prakiraan.
 *
 * Metode (rujukan lengkap di Dokumen Teknis, Bab VI):
 * - THEIL_SEN: kemiringan Theil (1950)–Sen (1968) + uji Mann (1945)–Kendall (1975); bawaan, tahan pencilan.
 * - OLS: regresi kuadrat terkecil derajat 1 (uji t kemiringan, selang kepercayaan 95%) atau derajat 2 (polinomial,
 *   uji F parsial suku kuadrat); derajat 2 hanya bila n ≥ 8.
 * - LOESS: regresi lokal linear berbobot tricube dengan iterasi robust bisquare (Cleveland, 1979); deskriptif.
 * - EWMA: bagan kendali rata-rata bergerak berbobot eksponensial (Roberts, 1959; Lucas & Saccucci, 1990).
 * - HOLT: pemulusan eksponensial ganda (Holt, 1957) untuk selang waktu tak seragam (Wright, 1986), prakiraan 30 hari
 *   dengan selang prediksi 95% (Hyndman dkk., 2008).
 */
class StatistikTren
{
    public const METODE = [
        'THEIL_SEN' => 'Theil-Sen + Mann-Kendall',
        'OLS' => 'Regresi kuadrat terkecil (OLS)',
        'LOESS' => 'LOESS (regresi lokal)',
        'EWMA' => 'EWMA (bagan kendali)',
        'HOLT' => 'Holt (prakiraan)',
    ];

    /** Penjelasan singkat tiap metode, dipakai di layar dan konteks AI. */
    public const PENJELASAN = [
        'THEIL_SEN' => '"laju_bulan" = kemiringan Theil-Sen (median kemiringan semua pasangan titik) per 30 hari; "p" = nilai p uji Mann-Kendall; naik/turun = tren monoton nyata (p < 0,05).',
        'OLS' => '"laju_bulan" = kemiringan garis kuadrat terkecil per 30 hari (derajat 2: laju pada titik terakhir); "p" = nilai p uji t kemiringan (derajat 2: uji F model); "r2" = proporsi variasi yang dijelaskan garis; naik/turun = p < 0,05.',
        'LOESS' => 'kurva halus regresi lokal; "laju_bulan" = laju kurva pada titik terakhir per 30 hari; "bentuk" = pola naik/datar/turun dari awal ke akhir; status bersifat deskriptif: naik/turun bila perubahan kurva dari awal ke akhir melebihi simpangan sisa, tanpa uji signifikansi.',
        'EWMA' => 'rata-rata bergerak berbobot eksponensial dibandingkan dengan batas kendali 3 sigma dari kebiasaan awal siswa; naik/turun = nilai EWMA terakhir keluar dari batas atas/bawah (pergeseran nyata dari kebiasaan), stabil = masih dalam batas.',
        'HOLT' => 'pemulusan eksponensial ganda (level + tren); "laju_bulan" = tren terkini per 30 hari; "prakiraan" = perkiraan nilai 30 hari ke depan dengan selang prediksi 95%; naik/turun bila selang prakiraan tidak memuat level saat ini.',
    ];

    public const ALFA = 0.05;
    public const MIN_TITIK = 5;
    public const MIN_TITIK_LANJUT = 8; // OLS derajat 2 dan Holt

    public static function minTitik(string $metode, int $derajat = 1): int
    {
        return ($metode === 'HOLT' || ($metode === 'OLS' && $derajat === 2)) ? self::MIN_TITIK_LANJUT : self::MIN_TITIK;
    }

    /** Analisis satu seri dengan metode pilihan. */
    public static function analisis(array $tanggal, array $nilai, string $metode = 'THEIL_SEN', array $opsi = []): array
    {
        $tanggal = array_values($tanggal);
        $nilai = array_map('floatval', array_values($nilai));
        $n = count($nilai);
        $derajat = (int) ($opsi['derajat'] ?? 1) === 2 ? 2 : 1;
        $kosong = [
            'n' => $n, 'rata' => $n ? round(array_sum($nilai) / $n, 2) : null, 'laju_bulan' => null, 'p' => null,
            'status' => 'kurang', 'awal' => null, 'akhir' => null, 'rinci' => ['min_titik' => self::minTitik($metode, $derajat)], 'kurva' => [],
        ];
        if ($n < self::minTitik($metode, $derajat)) return $kosong;
        $x = self::hari($tanggal);
        if (end($x) <= 0) return $kosong;

        $hasil = match ($metode) {
            'OLS' => self::ols($x, $nilai, $derajat),
            'LOESS' => self::loess($x, $nilai, (float) ($opsi['span'] ?? 0.75)),
            'EWMA' => self::ewma($nilai, (float) ($opsi['lambda'] ?? 0.2), (float) ($opsi['L'] ?? 3.0)),
            'HOLT' => self::holt($x, $nilai),
            default => self::theilSen($x, $nilai),
        };

        $kurva = [];
        foreach ($hasil['_kurva'] as $i => $k) {
            $kurva[] = ['tanggal' => $tanggal[$i]] + array_map(fn($v) => $v === null ? null : round($v, 2), $k);
        }
        if (isset($hasil['rinci']['sinyal_idx'])) {
            $hasil['rinci']['sinyal_pertama'] = $hasil['rinci']['sinyal_idx'] !== [] ? $tanggal[$hasil['rinci']['sinyal_idx'][0]] : null;
            $hasil['rinci']['sinyal_tanggal'] = array_map(fn($i) => $tanggal[$i], $hasil['rinci']['sinyal_idx']);
            unset($hasil['rinci']['sinyal_idx']);
        }
        if (isset($hasil['rinci']['puncak_x'])) {
            $hasil['rinci']['puncak_tanggal'] = $hasil['rinci']['puncak_x'] === null ? null : self::tanggalDari($tanggal[0], $hasil['rinci']['puncak_x']);
            unset($hasil['rinci']['puncak_x']);
        }
        $keluar = [
            'n' => $n, 'rata' => round(array_sum($nilai) / $n, 2),
            'laju_bulan' => $hasil['laju_bulan'] === null ? null : round($hasil['laju_bulan'], 2),
            'p' => $hasil['p'] === null ? null : round($hasil['p'], 4),
            'status' => $hasil['status'],
            'awal' => isset($hasil['awal']) ? round($hasil['awal'], 2) : null,
            'akhir' => isset($hasil['akhir']) ? round($hasil['akhir'], 2) : null,
            'rinci' => array_map(fn($v) => is_float($v) ? round($v, 4) : $v, $hasil['rinci']) + ['min_titik' => self::minTitik($metode, $derajat)],
            'kurva' => $kurva,
        ];
        if (isset($hasil['prakiraan'])) {
            $f = $hasil['prakiraan'];
            if (isset($opsi['skala'])) {
                // Nilai di luar skala (mis. > 100) tidak bermakna: prakiraan & selangnya dipotong ke batas skala
                [$lo, $hi] = $opsi['skala'];
                foreach (['nilai', 'bawah', 'atas'] as $k) $f[$k] = max($lo, min($hi, $f[$k]));
                foreach (['prakiraan', 'prakiraan_bawah', 'prakiraan_atas'] as $k) $keluar['rinci'][$k] = round(max($lo, min($hi, $keluar['rinci'][$k])), 4);
            }
            $keluar['prakiraan'] = ['tanggal' => self::tanggalDari($tanggal[0], $f['x'])] + array_map(fn($v) => round($v, 2), array_diff_key($f, ['x' => 1]));
        }
        return $keluar;
    }

    // ───────────────────────── Theil-Sen + Mann-Kendall ─────────────────────────

    public static function theilSen(array $x, array $y): array
    {
        $n = count($y);
        $kemiringan = [];
        $s = 0;
        for ($i = 0; $i < $n - 1; $i++) {
            for ($j = $i + 1; $j < $n; $j++) {
                $dy = $y[$j] - $y[$i];
                $s += $dy > 1e-9 ? 1 : ($dy < -1e-9 ? -1 : 0);
                if ($x[$j] != $x[$i]) $kemiringan[] = $dy / ($x[$j] - $x[$i]);
            }
        }
        $b = self::median($kemiringan);
        $a = self::median(array_map(fn($xi, $yi) => $yi - $b * $xi, $x, $y));

        // Varian S dengan koreksi kelompok nilai kembar; z dengan koreksi kontinuitas
        $varS = $n * ($n - 1) * (2 * $n + 5);
        foreach (array_count_values(array_map(fn($v) => (string) round($v, 6), $y)) as $t) {
            if ($t > 1) $varS -= $t * ($t - 1) * (2 * $t + 5);
        }
        $varS /= 18;
        $z = $varS > 0 ? ($s > 0 ? ($s - 1) / sqrt($varS) : ($s < 0 ? ($s + 1) / sqrt($varS) : 0.0)) : 0.0;
        $p = min(1.0, 2 * (1 - self::phi(abs($z))));
        $laju = $b * 30;
        return [
            'laju_bulan' => $laju, 'p' => $p,
            'status' => $p < self::ALFA && abs($laju) > 1e-9 ? ($laju > 0 ? 'naik' : 'turun') : 'stabil',
            'awal' => $a, 'akhir' => $a + $b * end($x),
            'rinci' => ['tau' => round($s / ($n * ($n - 1) / 2), 3), 'z' => round($z, 3), 's' => $s],
            '_kurva' => array_map(fn($xi) => ['nilai' => $a + $b * $xi], $x),
        ];
    }

    // ───────────────────────── Regresi kuadrat terkecil ─────────────────────────

    public static function ols(array $x, array $y, int $derajat = 1): array
    {
        $n = count($y);
        $xm = array_sum($x) / $n;
        $ym = array_sum($y) / $n;
        $sxx = $sxy = $sst = 0.0;
        foreach ($x as $i => $xi) {
            $sxx += ($xi - $xm) ** 2;
            $sxy += ($xi - $xm) * ($y[$i] - $ym);
            $sst += ($y[$i] - $ym) ** 2;
        }
        $b1 = $sxy / $sxx;
        $b0 = $ym - $b1 * $xm;
        $sse1 = 0.0;
        foreach ($x as $i => $xi) $sse1 += ($y[$i] - $b0 - $b1 * $xi) ** 2;

        if ($derajat === 1) {
            $df = $n - 2;
            $se = sqrt(max(0.0, $sse1 / $df) / $sxx);
            [$t, $p] = self::ujiT($b1, $se, $df);
            $tk = self::tKritis(self::ALFA, $df);
            return [
                'laju_bulan' => $b1 * 30, 'p' => $p,
                'status' => $p < self::ALFA && abs($b1) > 1e-12 ? ($b1 > 0 ? 'naik' : 'turun') : 'stabil',
                'awal' => $b0, 'akhir' => $b0 + $b1 * end($x),
                'rinci' => [
                    'derajat' => 1, 'r2' => $sst > 0 ? 1 - $sse1 / $sst : null, 't' => $t, 'df' => $df,
                    'se_laju' => $se * 30, 'ci_bawah' => ($b1 - $tk * $se) * 30, 'ci_atas' => ($b1 + $tk * $se) * 30,
                ],
                '_kurva' => array_map(fn($xi) => ['nilai' => $b0 + $b1 * $xi], $x),
            ];
        }

        // Derajat 2 pada x terpusat & terskala (u) agar persamaan normal tidak buruk kondisinya
        $sx = sqrt($sxx / $n) ?: 1.0;
        $u = array_map(fn($xi) => ($xi - $xm) / $sx, $x);
        $m = array_fill(0, 3, array_fill(0, 4, 0.0));
        foreach ($u as $i => $ui) {
            $baris = [1.0, $ui, $ui * $ui];
            for ($r = 0; $r < 3; $r++) {
                for ($c = 0; $c < 3; $c++) $m[$r][$c] += $baris[$r] * $baris[$c];
                $m[$r][3] += $baris[$r] * $y[$i];
            }
        }
        $c = self::selesaikan($m);
        if ($c === null) return self::ols($x, $y, 1);
        $fit = fn($ui) => $c[0] + $c[1] * $ui + $c[2] * $ui * $ui;
        $sse2 = 0.0;
        foreach ($u as $i => $ui) $sse2 += ($y[$i] - $fit($ui)) ** 2;
        $df = $n - 3;
        $mse = max(1e-12, $sse2 / $df);
        $fKuad = max(0.0, ($sse1 - $sse2) / $mse);
        $pKuad = self::fAtas($fKuad, 1, $df);
        $fModel = max(0.0, (($sst - $sse2) / 2) / $mse);
        $pModel = self::fAtas($fModel, 2, $df);
        $r2 = $sst > 0 ? 1 - $sse2 / $sst : null;
        $turunan = fn($ui) => ($c[1] + 2 * $c[2] * $ui) / $sx; // dy/dx (per hari)
        $lajuAwal = $turunan($u[0]) * 30;
        $lajuAkhir = $turunan(end($u)) * 30;
        $puncak = null;
        if (abs($c[2]) > 1e-12) {
            $uStar = -$c[1] / (2 * $c[2]);
            $xStar = $xm + $uStar * $sx;
            if ($xStar > $x[0] && $xStar < end($x)) $puncak = $xStar;
        }
        // Bentuk lengkung hanya disebut bila ujinya bermakna, agar derau tidak dibaca sebagai pola
        $bentuk = match (true) {
            $pModel >= self::ALFA => 'tanpa pola nyata',
            $pKuad >= self::ALFA => 'hampir lurus' . ($lajuAkhir >= 0 ? ' (naik)' : ' (turun)'),
            $puncak !== null => $c[2] < 0 ? 'naik lalu turun' : 'turun lalu naik',
            default => (abs($lajuAkhir) < abs($lajuAwal) ? 'melambat' : 'makin cepat') . ($lajuAkhir >= 0 ? ' (naik)' : ' (turun)'),
        };
        return [
            'laju_bulan' => $lajuAkhir, 'p' => $pModel,
            'status' => $pModel < self::ALFA && abs($lajuAkhir) > 1e-9 ? ($lajuAkhir > 0 ? 'naik' : 'turun') : 'stabil',
            'awal' => $fit($u[0]), 'akhir' => $fit(end($u)),
            'rinci' => [
                'derajat' => 2, 'r2' => $r2, 'r2_suai' => $r2 === null ? null : 1 - (1 - $r2) * ($n - 1) / $df,
                'r2_linear' => $sst > 0 ? 1 - $sse1 / $sst : null, 'f_kuadrat' => $fKuad, 'p_kuadrat' => $pKuad,
                'lengkung_bermakna' => $pKuad < self::ALFA, 'laju_awal' => $lajuAwal, 'laju_akhir' => $lajuAkhir,
                'bentuk' => $bentuk, 'puncak_x' => $puncak, 'df' => $df,
            ],
            '_kurva' => array_map(fn($ui) => ['nilai' => $fit($ui)], $u),
        ];
    }

    // ───────────────────────── LOESS (LOWESS robust) ─────────────────────────

    public static function loess(array $x, array $y, float $span = 0.75, int $iterasi = 2): array
    {
        $n = count($y);
        $q = min($n, max(3, (int) ceil($span * $n)));
        $robust = array_fill(0, $n, 1.0);
        $fit = $kemiringan = array_fill(0, $n, 0.0);
        for ($it = 0; $it <= $iterasi; $it++) {
            for ($i = 0; $i < $n; $i++) {
                $jarak = array_map(fn($xj) => abs($xj - $x[$i]), $x);
                $urut = $jarak;
                sort($urut);
                $h = max($urut[$q - 1], 1e-9);
                $sw = $swx = $swy = 0.0;
                $w = [];
                foreach ($x as $j => $xj) {
                    $r = $jarak[$j] / $h;
                    $w[$j] = $r < 1 ? ((1 - $r ** 3) ** 3) * $robust[$j] : 0.0;
                    $sw += $w[$j]; $swx += $w[$j] * $xj; $swy += $w[$j] * $y[$j];
                }
                if ($sw <= 1e-12) { $fit[$i] = $y[$i]; $kemiringan[$i] = 0.0; continue; }
                $mx = $swx / $sw; $my = $swy / $sw;
                $sxx = $sxy = 0.0;
                foreach ($x as $j => $xj) { $sxx += $w[$j] * ($xj - $mx) ** 2; $sxy += $w[$j] * ($xj - $mx) * ($y[$j] - $my); }
                $b = $sxx > 1e-12 ? $sxy / $sxx : 0.0;
                $fit[$i] = $my + $b * ($x[$i] - $mx);
                $kemiringan[$i] = $b;
            }
            if ($it === $iterasi) break;
            $sisa = array_map(fn($yi, $fi) => $yi - $fi, $y, $fit);
            $s = self::median(array_map('abs', $sisa));
            if ($s <= 1e-12) break;
            foreach ($sisa as $j => $r) {
                $u = $r / (6 * $s);
                $robust[$j] = abs($u) < 1 ? (1 - $u * $u) ** 2 : 0.0;
            }
        }
        $sisa = array_map(fn($yi, $fi) => $yi - $fi, $y, $fit);
        $sdSisa = 1.4826 * self::median(array_map('abs', $sisa));
        $perubahan = end($fit) - $fit[0];
        $rentang = max($y) - min($y);
        // Laju per bulan di bawah 5% rentang nilai atau separuh simpangan sisa (derau) dianggap datar
        $toleransi = max(1e-9, 0.05 * $rentang, 0.5 * $sdSisa);
        $arah = fn($b) => abs($b * 30) < $toleransi ? 'datar' : ($b > 0 ? 'naik' : 'turun');
        $pola = [$arah($kemiringan[0]), $arah($kemiringan[intdiv($n - 1, 2)]), $arah(end($kemiringan))];
        $bentuk = implode(' lalu ', array_values(array_filter($pola, fn($v, $i) => $i === 0 || $v !== $pola[$i - 1], ARRAY_FILTER_USE_BOTH)));
        $status = abs($perubahan) > max($sdSisa, 1e-9) ? ($perubahan > 0 ? 'naik' : 'turun') : 'stabil';
        return [
            'laju_bulan' => end($kemiringan) * 30, 'p' => null, 'status' => $status,
            'awal' => $fit[0], 'akhir' => end($fit),
            'rinci' => [
                'span' => $span, 'q' => $q, 'iterasi_robust' => $iterasi, 'perubahan' => $perubahan, 'sd_sisa' => $sdSisa,
                'laju_awal' => $kemiringan[0] * 30, 'laju_tengah' => $kemiringan[intdiv($n - 1, 2)] * 30, 'laju_akhir' => end($kemiringan) * 30,
                'bentuk' => $bentuk,
            ],
            '_kurva' => array_map(fn($f) => ['nilai' => $f], $fit),
        ];
    }

    // ───────────────────────── EWMA (bagan kendali) ─────────────────────────

    public static function ewma(array $y, float $lambda = 0.2, float $L = 3.0): array
    {
        $n = count($y);
        $m = max(3, intdiv($n, 2)); // fase awal = kebiasaan siswa
        $target = array_sum(array_slice($y, 0, $m)) / $m;
        $mr = 0.0;
        for ($i = 1; $i < $n; $i++) $mr += abs($y[$i] - $y[$i - 1]);
        $sigma = max(1e-9, ($mr / ($n - 1)) / 1.128); // σ dari rata-rata rentang bergerak (d2 = 1,128)
        $z = $target;
        $kurva = [];
        $sinyal = [];
        for ($i = 0; $i < $n; $i++) {
            $z = $lambda * $y[$i] + (1 - $lambda) * $z;
            $lebar = $L * $sigma * sqrt($lambda / (2 - $lambda) * (1 - (1 - $lambda) ** (2 * ($i + 1))));
            $kurva[] = ['nilai' => $z, 'bawah' => $target - $lebar, 'atas' => $target + $lebar];
            if ($z > $target + $lebar || $z < $target - $lebar) $sinyal[] = $i;
        }
        $akhir = end($kurva);
        $status = $akhir['nilai'] > $akhir['atas'] ? 'naik' : ($akhir['nilai'] < $akhir['bawah'] ? 'turun' : 'stabil');
        return [
            'laju_bulan' => null, 'p' => null, 'status' => $status,
            'rinci' => [
                'lambda' => $lambda, 'L' => $L, 'fase_awal' => $m, 'target' => $target, 'sigma' => $sigma,
                'ewma_akhir' => $akhir['nilai'], 'batas_atas' => $akhir['atas'], 'batas_bawah' => $akhir['bawah'],
                'pergeseran' => $akhir['nilai'] - $target, 'sinyal' => count($sinyal), 'sinyal_idx' => $sinyal,
            ],
            '_kurva' => $kurva,
        ];
    }

    // ───────────────────────── Holt (selang tak seragam, Wright 1986) ─────────────────────────

    public static function holt(array $x, array $y): array
    {
        $n = count($y);
        $terbaik = null;
        foreach ([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as $alfa) {
            foreach ([0.05, 0.1, 0.2, 0.3, 0.5] as $beta) {
                $r = self::jalankanHolt($x, $y, $alfa, $beta);
                if ($terbaik === null || $r['sse'] < $terbaik['sse'] - 1e-12) $terbaik = $r + ['alfa' => $alfa, 'beta' => $beta];
            }
        }
        $k = count($terbaik['galat']);
        $rmse = $k ? sqrt($terbaik['sse'] / $k) : 0.0;
        $jeda = (end($x) - $x[0]) / ($n - 1);
        $h = max(1, (int) round(30 / max($jeda, 1e-9)));
        $a = $terbaik['alfa'];
        $b = $a * $terbaik['beta']; // parameter tren dalam bentuk ETS(A,A,N)
        $faktor = 1 + ($h - 1) * ($a * $a + $a * $b * $h + $b * $b * $h * (2 * $h - 1) / 6);
        $lebar = 1.96 * $rmse * sqrt($faktor);
        $level = $terbaik['level'];
        $prakiraan = $level + 30 * $terbaik['tren'];
        $status = $prakiraan - $lebar > $level ? 'naik' : ($prakiraan + $lebar < $level ? 'turun' : 'stabil');
        return [
            'laju_bulan' => $terbaik['tren'] * 30, 'p' => null, 'status' => $status,
            'rinci' => [
                'alfa' => $a, 'beta' => $terbaik['beta'], 'rmse' => $rmse, 'langkah' => $h, 'level_akhir' => $level,
                'prakiraan' => $prakiraan, 'prakiraan_bawah' => $prakiraan - $lebar, 'prakiraan_atas' => $prakiraan + $lebar,
            ],
            'prakiraan' => ['x' => end($x) + 30, 'nilai' => $prakiraan, 'bawah' => $prakiraan - $lebar, 'atas' => $prakiraan + $lebar],
            '_kurva' => array_map(fn($l) => ['nilai' => $l], $terbaik['kurva']),
        ];
    }

    private static function jalankanHolt(array $x, array $y, float $alfa, float $beta): array
    {
        $n = count($y);
        $level = $y[0];
        $tren = ($y[1] - $y[0]) / max($x[1] - $x[0], 1e-9);
        $a = 1.0; $c = 1.0;
        $kurva = [$level];
        $galat = [];
        for ($t = 1; $t < $n; $t++) {
            $d = $x[$t] - $x[$t - 1];
            $ramal = $level + $d * $tren;
            if ($t >= 2) $galat[] = $y[$t] - $ramal;
            $a = $a / ($a + (1 - $alfa) ** $d);
            $c = $c / ($c + (1 - $beta) ** $d);
            $levelBaru = $a * $y[$t] + (1 - $a) * $ramal;
            if ($t >= 2) $tren = $c * ($levelBaru - $level) / $d + (1 - $c) * $tren;
            $level = $levelBaru;
            $kurva[] = $level;
        }
        return ['level' => $level, 'tren' => $tren, 'kurva' => $kurva, 'galat' => $galat, 'sse' => array_sum(array_map(fn($e) => $e * $e, $galat))];
    }

    // ───────────────────────── Sebaran nilai ─────────────────────────

    /**
     * Statistik deskriptif + histogram (lebar kelas tetap), kurva kepadatan kernel Gauss (lebar pita Silverman), dan
     * kurva normal dengan rata-rata & simpangan baku yang sama. Kurva dinyatakan dalam skala "jumlah siswa per kelas".
     */
    public static function sebaran(array $v, float $min, float $max, float $lebar): array
    {
        $v = array_values(array_map('floatval', $v));
        $n = count($v);
        if (!$n) return ['n' => 0];
        sort($v);
        $rata = array_sum($v) / $n;
        $m2 = $m3 = $m4 = 0.0;
        foreach ($v as $x) { $d = $x - $rata; $m2 += $d ** 2; $m3 += $d ** 3; $m4 += $d ** 4; }
        $m2 /= $n; $m3 /= $n; $m4 /= $n;
        $sd = $n > 1 ? sqrt($m2 * $n / ($n - 1)) : 0.0;
        $g1 = $m2 > 0 ? $m3 / $m2 ** 1.5 : null;
        $g2 = $m2 > 0 ? $m4 / ($m2 * $m2) - 3 : null;
        $kemencengan = ($g1 !== null && $n >= 3) ? sqrt($n * ($n - 1)) / ($n - 2) * $g1 : null;
        $keruncingan = ($g2 !== null && $n >= 4) ? (($n + 1) * $g2 + 6) * ($n - 1) / (($n - 2) * ($n - 3)) : null;
        $jb = ($g1 !== null && $g2 !== null) ? $n / 6 * ($g1 * $g1 + $g2 * $g2 / 4) : null;
        $kuantil = function (float $p) use ($v, $n) {
            $h = ($n - 1) * $p;
            $b = (int) floor($h);
            return $v[$b] + ($h - $b) * (($v[min($b + 1, $n - 1)]) - $v[$b]);
        };
        $q1 = $kuantil(0.25); $q3 = $kuantil(0.75);

        $kelas = [];
        for ($a = $min; $a < $max - 1e-9; $a += $lebar) $kelas[] = ['dari' => $a, 'sampai' => min($a + $lebar, $max), 'jumlah' => 0];
        foreach ($v as $x) {
            $i = (int) floor(($x - $min) / $lebar);
            $i = max(0, min(count($kelas) - 1, $i));
            $kelas[$i]['jumlah']++;
        }

        $iqr = $q3 - $q1;
        $pita = 0.9 * min($sd ?: INF, $iqr > 0 ? $iqr / 1.34 : INF) * $n ** (-0.2);
        if (!is_finite($pita) || $pita <= 0) $pita = $lebar / 2;
        $kde = $normal = [];
        for ($k = 0; $k <= 60; $k++) {
            $t = $min + ($max - $min) * $k / 60;
            $s = 0.0;
            foreach ($v as $x) $s += exp(-0.5 * (($t - $x) / $pita) ** 2);
            $kde[] = ['x' => round($t, 2), 'y' => round($s / ($n * $pita * sqrt(2 * M_PI)) * $n * $lebar, 3)];
            $normal[] = ['x' => round($t, 2), 'y' => $sd > 0 ? round(exp(-0.5 * (($t - $rata) / $sd) ** 2) / ($sd * sqrt(2 * M_PI)) * $n * $lebar, 3) : 0];
        }
        $r = fn($x) => $x === null ? null : round($x, 3);
        return [
            'n' => $n, 'rata' => $r($rata), 'sd' => $r($sd), 'median' => $r($kuantil(0.5)), 'q1' => $r($q1), 'q3' => $r($q3),
            'min' => $r($v[0]), 'max' => $r(end($v)), 'kemencengan' => $r($kemencengan), 'keruncingan' => $r($keruncingan),
            'jarque_bera' => $r($jb), 'p_jb' => $jb === null ? null : $r(exp(-$jb / 2)),
            'lebar_pita' => $r($pita), 'kelas' => $kelas, 'kde' => $kde, 'normal' => $normal,
        ];
    }

    // ───────────────────────── Fungsi bantu ─────────────────────────

    /** Hari sejak tanggal pertama. */
    public static function hari(array $tanggal): array
    {
        $x0 = strtotime($tanggal[0] . ' 00:00:00 UTC');
        return array_map(fn($t) => (strtotime($t . ' 00:00:00 UTC') - $x0) / 86400, $tanggal);
    }

    private static function tanggalDari(string $awal, float $hari): string
    {
        return gmdate('Y-m-d', strtotime($awal . ' 00:00:00 UTC') + (int) round($hari) * 86400);
    }

    public static function median(array $v): float
    {
        sort($v);
        $n = count($v);
        if (!$n) return 0.0;
        return $n % 2 ? $v[intdiv($n, 2)] : ($v[$n / 2 - 1] + $v[$n / 2]) / 2;
    }

    /** Fungsi distribusi normal baku (erf Abramowitz–Stegun 7.1.26, galat < 1,5e-7). */
    public static function phi(float $z): float
    {
        $t = 1 / (1 + 0.3275911 * abs($z) / M_SQRT2);
        $erf = 1 - (((((1.061405429 * $t - 1.453152027) * $t) + 1.421413741) * $t - 0.284496736) * $t + 0.254829592) * $t * exp(-($z * $z) / 2);
        return $z >= 0 ? 0.5 * (1 + $erf) : 0.5 * (1 - $erf);
    }

    /** [t, p dua sisi] uji t koefisien. */
    private static function ujiT(float $b, float $se, int $df): array
    {
        if ($se <= 1e-12) return [abs($b) > 1e-12 ? INF : 0.0, abs($b) > 1e-12 ? 0.0 : 1.0];
        $t = $b / $se;
        return [$t, self::betaReg($df / ($df + $t * $t), $df / 2, 0.5)];
    }

    /** Nilai kritis t dua sisi (bagi dua). */
    public static function tKritis(float $alfa, int $df): float
    {
        $lo = 0.0; $hi = 1000.0;
        for ($i = 0; $i < 100; $i++) {
            $mid = ($lo + $hi) / 2;
            $p = self::betaReg($df / ($df + $mid * $mid), $df / 2, 0.5);
            if ($p > $alfa) $lo = $mid; else $hi = $mid;
        }
        return ($lo + $hi) / 2;
    }

    /** P(F > f) untuk distribusi F(d1, d2). */
    public static function fAtas(float $f, int $d1, int $d2): float
    {
        if ($f <= 0) return 1.0;
        return self::betaReg($d2 / ($d2 + $d1 * $f), $d2 / 2, $d1 / 2);
    }

    /** Fungsi beta tak lengkap teregulasi I_x(a, b) (pecahan berlanjut, Press dkk. 2007 §6.4). */
    public static function betaReg(float $x, float $a, float $b): float
    {
        if ($x <= 0) return 0.0;
        if ($x >= 1) return 1.0;
        $bt = exp(self::lnGamma($a + $b) - self::lnGamma($a) - self::lnGamma($b) + $a * log($x) + $b * log(1 - $x));
        return $x < ($a + 1) / ($a + $b + 2) ? $bt * self::betaCf($x, $a, $b) / $a : 1 - $bt * self::betaCf(1 - $x, $b, $a) / $b;
    }

    private static function betaCf(float $x, float $a, float $b): float
    {
        $kecil = 1e-30;
        $qab = $a + $b; $qap = $a + 1; $qam = $a - 1;
        $c = 1.0;
        $d = 1 - $qab * $x / $qap;
        $d = 1 / (abs($d) < $kecil ? $kecil : $d);
        $h = $d;
        for ($m = 1; $m <= 300; $m++) {
            $m2 = 2 * $m;
            $aa = $m * ($b - $m) * $x / (($qam + $m2) * ($a + $m2));
            $d = 1 + $aa * $d; $d = 1 / (abs($d) < $kecil ? $kecil : $d);
            $c = 1 + $aa / $c; if (abs($c) < $kecil) $c = $kecil;
            $h *= $d * $c;
            $aa = -($a + $m) * ($qab + $m) * $x / (($a + $m2) * ($qap + $m2));
            $d = 1 + $aa * $d; $d = 1 / (abs($d) < $kecil ? $kecil : $d);
            $c = 1 + $aa / $c; if (abs($c) < $kecil) $c = $kecil;
            $del = $d * $c;
            $h *= $del;
            if (abs($del - 1) < 3e-14) break;
        }
        return $h;
    }

    /** ln Γ(x), pendekatan Lanczos (g = 7). */
    private static function lnGamma(float $x): float
    {
        $c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
            12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        if ($x < 0.5) return log(M_PI / abs(sin(M_PI * $x))) - self::lnGamma(1 - $x);
        $x -= 1;
        $a = $c[0];
        $t = $x + 7.5;
        for ($i = 1; $i < 9; $i++) $a += $c[$i] / ($x + $i);
        return 0.5 * log(2 * M_PI) + ($x + 0.5) * log($t) - $t + log($a);
    }

    /** Eliminasi Gauss dengan pivot parsial untuk matriks diperbesar k×(k+1). */
    private static function selesaikan(array $m): ?array
    {
        $k = count($m);
        for ($i = 0; $i < $k; $i++) {
            $p = $i;
            for ($r = $i + 1; $r < $k; $r++) if (abs($m[$r][$i]) > abs($m[$p][$i])) $p = $r;
            if (abs($m[$p][$i]) < 1e-12) return null;
            [$m[$i], $m[$p]] = [$m[$p], $m[$i]];
            for ($r = 0; $r < $k; $r++) {
                if ($r === $i) continue;
                $f = $m[$r][$i] / $m[$i][$i];
                for ($c = $i; $c <= $k; $c++) $m[$r][$c] -= $f * $m[$i][$c];
            }
        }
        return array_map(fn($i) => $m[$i][$k] / $m[$i][$i], range(0, $k - 1));
    }
}
