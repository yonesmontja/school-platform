<?php

namespace App\Services;

use App\Models\AtlasWilayah;
use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\MasterSuku;
use App\Models\PetaTema;
use App\Models\Student;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use App\Support\AtlasPapua;
use App\Support\StatistikTren;
use App\Support\StesAset;

/**
 * Tren progres STNKM dengan lima metode pilihan guru (rumus di App\Support\StatistikTren, uraian di Dokumen Teknis
 * Bab VI): THEIL_SEN (bawaan) + Mann-Kendall, OLS derajat 1/2, LOESS, EWMA, dan Holt. Peringatan Dini selalu memakai
 * Theil-Sen + Mann-Kendall agar alasannya stabil dan tidak berubah mengikuti pilihan tampilan.
 *
 * Satu titik = satu hari penilaian satu siswa: rata-rata dimensi S–M yang terisi (nol/kosong diabaikan, sama dengan
 * Laporan STNKM). Sumber AKADEMIK memakai poin nilai efektif (0–100), JURNAL memakai skor jurnal anekdotal (−5..+5).
 *
 * Profil kelas: sebaran rata-rata siswa (histogram, kurva kepadatan kernel, kurva normal), profil per suku (hanya suku
 * dengan ≥ MIN_SUKU siswa; aset budaya-alam dari Atlas Papua), dan penguasaan STES × Aset per siswa dari ketuntasan
 * IKTP pada materi bertanda (penanda efektif yang sama dengan heatmap STES × Aset).
 */
class TrenStnkmService
{
    public const MIN_TITIK = StatistikTren::MIN_TITIK;
    public const ALFA = StatistikTren::ALFA;
    public const SUMBER = ['AKADEMIK', 'JURNAL'];
    public const DIMENSI = ['S', 'T', 'N', 'K', 'M'];
    public const MIN_SUKU = 5;

    /** Tren satu kelas & periode: per siswa (gabungan + per dimensi) dan tren rata-rata kelas per hari. */
    public static function kelas(string $idKelas, string $idPeriode, string $sumber = 'AKADEMIK', string $metode = 'THEIL_SEN', int $derajat = 1): array
    {
        $metode = isset(StatistikTren::METODE[$metode]) ? $metode : 'THEIL_SEN';
        $opsi = ['derajat' => $derajat, 'skala' => $sumber === 'JURNAL' ? [-5, 5] : [0, 100]];
        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $periode = MasterPeriode::find($idPeriode);
        $titik = self::titik($siswa->pluck('id_siswa')->all(), $periode, $sumber, $idKelas);

        $perSiswa = $siswa->map(function ($s) use ($titik, $metode, $opsi) {
            $hari = $titik[$s->id_siswa] ?? [];
            return ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa] + self::ringkasSeri($hari, true, $metode, $opsi);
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
            'metode' => [
                'kode' => $metode, 'nama' => StatistikTren::METODE[$metode], 'derajat' => $metode === 'OLS' ? ($derajat === 2 ? 2 : 1) : null,
                'min_titik' => StatistikTren::minTitik($metode, $derajat), 'alfa' => self::ALFA,
                'penjelasan' => StatistikTren::PENJELASAN[$metode],
            ],
            'daftar_metode' => collect(StatistikTren::METODE)->map(fn($nama, $kode) => ['kode' => $kode, 'nama' => $nama, 'min_titik' => StatistikTren::minTitik($kode)])->values()->all(),
            'kelas_tren' => self::ringkasSeri($seriKelas, false, $metode, $opsi),
            'siswa' => $perSiswa,
            'ringkas' => ['naik' => $hitung('naik'), 'turun' => $hitung('turun'), 'stabil' => $hitung('stabil'), 'kurang' => $hitung('kurang')],
        ];
    }

    /**
     * Tren gabungan sumber AKADEMIK (Theil-Sen + Mann-Kendall) untuk sekumpulan siswa di periode tertentu, untuk Peringatan Dini.
     * @return array<string, array> id_siswa => ringkasan seri (tanpa titik)
     */
    public static function perSiswa(array $idSiswa, ?string $idPeriode): array
    {
        if (!$idSiswa || !$idPeriode || !($periode = MasterPeriode::find($idPeriode))) return [];
        $hasil = [];
        foreach (self::titik($idSiswa, $periode, 'AKADEMIK') as $id => $hari) {
            $r = self::ringkasSeri($hari, false);
            unset($r['titik'], $r['kurva']);
            $hasil[$id] = $r;
        }
        return $hasil;
    }

    /**
     * Profil kelas untuk metode pilihan: sebaran, per suku, dan penguasaan STES × Aset.
     * Tren per siswa ikut dikembalikan (tanpa titik) agar pemanggil tidak menghitung ulang.
     */
    public static function profil(string $idKelas, string $idPeriode, string $sumber = 'AKADEMIK', string $metode = 'THEIL_SEN', int $derajat = 1, ?array $tren = null): array
    {
        $tren ??= self::kelas($idKelas, $idPeriode, $sumber, $metode, $derajat);
        $jurnal = $sumber === 'JURNAL';
        $rataSiswa = collect($tren['siswa'])->filter(fn($s) => $s['n'] > 0)->pluck('rata', 'id_siswa')->all();
        $sebaran = StatistikTren::sebaran(array_values($rataSiswa), $jurnal ? -5 : 0, $jurnal ? 5 : 100, $jurnal ? 1 : 10);

        $idSiswa = collect($tren['siswa'])->pluck('id_siswa')->all();
        $stes = self::penguasaanStes($idKelas, $idPeriode, $idSiswa);

        return [
            'sebaran' => $sebaran + ['dasar' => 'rata-rata tiap siswa (' . ($jurnal ? 'skor jurnal −5..+5' : 'poin 0–100') . ')'],
            'suku' => self::profilSuku($tren['siswa'], $stes['siswa']),
            'stes' => $stes,
        ];
    }

    /**
     * Penguasaan STES × Aset: untuk tiap kode STES/aset, IKTP aktif pada materi bertanda (penanda efektif) dan per siswa
     * banyaknya IKTP yang dinilai, yang tuntas (≥ KKM mapel), persen tuntas, dan rata-rata nilai IKTP.
     */
    public static function penguasaanStes(string $idKelas, string $idPeriode, array $idSiswa): array
    {
        $kode = array_merge(array_keys(StesAset::STES), array_keys(StesAset::ASET));
        $materi = MasterMateri::with(['mapel:id_mapel,kkm', 'indikator' => fn($q) => $q->where('aktif', true)->select('id_indikator', 'id_materi')])
            ->where('id_periode', $idPeriode)->where('id_kelas', $idKelas)->whereNull('id_materi_sumber')->get();
        $tema = PetaTema::where(fn($q) => $q->where('id_periode', $idPeriode)->orWhereNull('id_periode'))
            ->where('id_kelas', $idKelas)->get(['id_peta', 'judul', 'id_kelas', 'status', 'jaring']);
        $nilai = IktpService::nilaiEfektif($materi->flatMap(fn($m) => $m->indikator->pluck('id_indikator'))->all(), $idSiswa);

        $kelas = array_fill_keys($kode, ['materi' => 0, 'iktp' => 0, 'dinilai' => 0, 'tuntas' => 0, '_jumlah' => 0.0]);
        $per = [];
        $ditandai = 0;
        foreach ($materi as $m) {
            [$st, $as] = StesAsetService::penandaEfektif($m, $tema);
            $tag = array_merge($st, $as);
            if (!$tag) continue;
            $ditandai++;
            $kkm = (float) ($m->mapel?->kkm ?? 75);
            foreach ($tag as $k) {
                $kelas[$k]['materi']++;
                $kelas[$k]['iktp'] += $m->indikator->count();
            }
            foreach ($m->indikator as $i) {
                foreach ($nilai[$i->id_indikator] ?? [] as $sis => $v) {
                    foreach ($tag as $k) {
                        $p = &$per[$sis][$k];
                        $p ??= ['dinilai' => 0, 'tuntas' => 0, '_jumlah' => 0.0];
                        $p['dinilai']++; $p['_jumlah'] += $v; if ($v >= $kkm) $p['tuntas']++;
                        unset($p);
                        $kelas[$k]['dinilai']++; $kelas[$k]['_jumlah'] += $v; if ($v >= $kkm) $kelas[$k]['tuntas']++;
                    }
                }
            }
        }
        $rapikan = fn(array $x) => ['dinilai' => $x['dinilai'], 'tuntas' => $x['tuntas'],
            'persen' => $x['dinilai'] ? round(100 * $x['tuntas'] / $x['dinilai'], 1) : null,
            'rata' => $x['dinilai'] ? round($x['_jumlah'] / $x['dinilai'], 1) : null];
        $siswa = [];
        foreach ($idSiswa as $sis) {
            $siswa[$sis] = [];
            foreach ($kode as $k) $siswa[$sis][$k] = isset($per[$sis][$k]) ? $rapikan($per[$sis][$k]) : null;
        }
        return [
            'kode' => ['stes' => StesAset::STES, 'aset' => StesAset::ASET],
            'materi' => $materi->count(), 'ditandai' => $ditandai,
            'kelas' => collect($kelas)->map(fn($x) => ['materi' => $x['materi'], 'iktp' => $x['iktp']] + $rapikan($x))->all(),
            'siswa' => $siswa,
        ];
    }

    /**
     * Profil per suku: hanya suku dengan ≥ MIN_SUKU siswa di kelas; siswa lain (suku kecil atau belum diisi) digabung
     * "Lainnya" bila jumlahnya juga ≥ MIN_SUKU, selain itu tidak ditampilkan. Aset dari Atlas Papua: wilayah yang mencatat suku itu.
     */
    private static function profilSuku(array $trenSiswa, array $stesSiswa): array
    {
        $idSiswa = array_column($trenSiswa, 'id_siswa');
        $sukuSiswa = Student::whereIn('id_siswa', $idSiswa)->pluck('id_suku', 'id_siswa')->all();
        $namaSuku = MasterSuku::pluck('nama_suku', 'id_suku')->all();
        $kelompok = [];
        foreach ($trenSiswa as $s) $kelompok[$sukuSiswa[$s['id_siswa']] ?? '_'][] = $s;

        $tampil = [];
        $lain = [];
        foreach ($kelompok as $id => $anggota) {
            if ($id !== '_' && count($anggota) >= self::MIN_SUKU) $tampil[$id] = $anggota;
            else array_push($lain, ...$anggota);
        }
        $disembunyikan = 0;
        if (count($lain) >= self::MIN_SUKU) $tampil['_lain'] = $lain;
        else $disembunyikan = count($lain);

        $wilayah = collect(AtlasPapua::wilayah())->pluck('nama', 'kode');
        $atlas = AtlasWilayah::all(['kode', 'suku', 'potensi_alam', 'budaya']);
        $baris = [];
        foreach ($tampil as $id => $anggota) {
            $nama = $id === '_lain' ? 'Lainnya (suku < ' . self::MIN_SUKU . ' siswa atau belum diisi)' : ($namaSuku[$id] ?? $id);
            $status = array_count_values(array_column($anggota, 'status'));
            $laju = array_values(array_filter(array_column($anggota, 'laju_bulan'), fn($v) => $v !== null));
            $rata = array_values(array_filter(array_column($anggota, 'rata'), fn($v) => $v !== null));
            $penguasaan = [];
            foreach (array_merge(array_keys(StesAset::STES), array_keys(StesAset::ASET)) as $k) {
                $p = array_values(array_filter(array_map(fn($s) => $stesSiswa[$s['id_siswa']][$k]['persen'] ?? null, $anggota), fn($v) => $v !== null));
                $penguasaan[$k] = $p ? round(array_sum($p) / count($p), 1) : null;
            }
            $aset = $id === '_lain' ? [] : $atlas->filter(fn($w) => collect($w->suku ?? [])->contains(fn($x) => ($x['id_suku'] ?? null) === $id
                    || mb_strtolower(trim($x['nama'] ?? '')) === mb_strtolower((string) ($namaSuku[$id] ?? ''))))
                ->map(fn($w) => ['kode' => $w->kode, 'wilayah' => $wilayah[$w->kode] ?? $w->kode,
                    'potensi_alam' => $w->potensi_alam ? mb_strimwidth($w->potensi_alam, 0, 220, '…') : null,
                    'budaya' => $w->budaya ? mb_strimwidth($w->budaya, 0, 220, '…') : null])->values()->all();
            $baris[] = [
                'id_suku' => $id === '_lain' ? null : $id, 'nama' => $nama, 'jumlah' => count($anggota),
                'rata' => $rata ? round(array_sum($rata) / count($rata), 2) : null,
                'laju_median' => $laju ? round(StatistikTren::median($laju), 2) : null,
                'naik' => $status['naik'] ?? 0, 'turun' => $status['turun'] ?? 0, 'stabil' => $status['stabil'] ?? 0, 'kurang' => $status['kurang'] ?? 0,
                'penguasaan' => $penguasaan, 'aset_atlas' => $aset,
            ];
        }
        return ['min_siswa' => self::MIN_SUKU, 'kelompok' => $baris, 'disembunyikan' => $disembunyikan];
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

    /** Ringkasan satu seri harian: tren gabungan, tren per dimensi, titik dan kurva metode (untuk grafik). */
    private static function ringkasSeri(array $hari, bool $denganDimensi = true, string $metode = 'THEIL_SEN', array $opsi = []): array
    {
        $tgl = array_keys($hari);
        $gabungan = self::analisis($tgl, array_column(array_values($hari), 'nilai'), $metode, $opsi);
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
                $a = self::analisis($t, $y, $metode, $opsi);
                $hasil['dimensi'][$d] = ['n' => $a['n'], 'laju_bulan' => $a['laju_bulan'], 'p' => $a['p'], 'status' => $a['status']];
            }
        }
        return $hasil;
    }

    /**
     * Analisis satu seri (tanggal Y-m-d terurut, satu nilai per tanggal) dengan metode pilihan; bawaan Theil-Sen +
     * Mann-Kendall dengan tau & z juga di tingkat atas.
     */
    public static function analisis(array $tanggal, array $nilai, string $metode = 'THEIL_SEN', array $opsi = []): array
    {
        $r = StatistikTren::analisis($tanggal, $nilai, $metode, $opsi);
        if ($metode === 'THEIL_SEN') $r += ['tau' => $r['rinci']['tau'] ?? null, 'z' => $r['rinci']['z'] ?? null];
        return $r;
    }
}
