<?php

namespace App\Services;

use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\UksPemeriksaan;
use App\Models\User;
use App\Support\WhoImtU;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Pemeriksaan berkala UKS (fitur D Tahap B): satu catatan per siswa per semester. Tinggi dan berat diubah menjadi IMT,
 * z-score IMT/U WHO 2007, dan status gizi (Permenkes 2/2020); skrining mata, telinga, gigi, kebersihan kuku & rambut.
 * Diisi petugas UKS atau wali kelas untuk kelasnya. Tidak masuk nilai rapor; hasil tampil di portal tab Kesehatan.
 */
class UksPemeriksaanService
{
    public const PERLU_GIZI = ['BURUK', 'KURANG', 'OBESITAS'];

    public static function boleh(User $u, ?string $idKelas): bool
    {
        return !$u->isPeninjau() && (UksService::petugas($u) || UksService::wali($u, $idKelas));
    }

    /** Hitung umur, IMT, z-score, dan status gizi. */
    public static function hitung(Student $s, string $tanggal, ?float $tinggi, ?float $berat): array
    {
        $bulan = $s->tgl_lahir ? WhoImtU::umurBulan(Carbon::parse($s->tgl_lahir), Carbon::parse($tanggal)) : null;
        $imt = $tinggi && $berat ? round($berat / (($tinggi / 100) ** 2), 2) : null;
        $jk = in_array(strtoupper((string) $s->jenis_kelamin), ['L', 'P'], true) ? strtoupper($s->jenis_kelamin) : null;
        $z = $imt && $bulan !== null && $jk ? WhoImtU::z($imt, $bulan, $jk) : null;
        return ['umur_bulan' => $bulan, 'jenis_kelamin' => $jk, 'imt' => $imt, 'z_imt' => $z, 'status_gizi' => WhoImtU::status($z)];
    }

    public static function perlu(UksPemeriksaan $p): bool
    {
        return in_array($p->status_gizi, self::PERLU_GIZI, true) || collect(array_keys(UksPemeriksaan::SKRINING))->contains(fn($k) => $p->{$k} === 'PERLU');
    }

    public static function bentuk(?UksPemeriksaan $p, bool $internal = true): ?array
    {
        if (!$p) return null;
        return [
            'id' => $p->id, 'id_periode' => $p->id_periode, 'tanggal' => $p->tanggal?->toDateString(), 'umur_bulan' => $p->umur_bulan,
            'tinggi_cm' => $p->tinggi_cm, 'berat_kg' => $p->berat_kg, 'imt' => $p->imt, 'z_imt' => $p->z_imt, 'status_gizi' => $p->status_gizi,
            'mata' => $p->mata, 'telinga' => $p->telinga, 'gigi' => $p->gigi, 'kebersihan' => $p->kebersihan, 'tindak_lanjut' => $p->tindak_lanjut,
            'nama_pemeriksa' => $p->nama_pemeriksa, 'perlu' => self::perlu($p),
        ] + ($internal ? ['catatan' => $p->catatan] : []);
    }

    /** Lembar isian satu kelas: siswa rombel semester itu, hasil semester ini, dan hasil semester sebelumnya sebagai pembanding. */
    public static function lembar(string $idKelas, string $idPeriode): array
    {
        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'jenis_kelamin', 'tgl_lahir']);
        $id = $siswa->pluck('id_siswa');
        $ini = UksPemeriksaan::where('id_periode', $idPeriode)->whereIn('id_siswa', $id)->get()->keyBy('id_siswa');
        $lalu = UksPemeriksaan::where('id_periode', '!=', $idPeriode)->whereIn('id_siswa', $id)->orderByDesc('tanggal')->get()->unique('id_siswa')->keyBy('id_siswa');
        return $siswa->map(fn($s) => [
            'id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'jenis_kelamin' => $s->jenis_kelamin, 'ada_lahir' => (bool) $s->tgl_lahir,
            'hasil' => self::bentuk($ini[$s->id_siswa] ?? null), 'sebelumnya' => self::bentuk($lalu[$s->id_siswa] ?? null, false),
        ])->values()->all();
    }

    /** Simpan banyak baris sekaligus (upsert per siswa per semester). Baris tanpa isian apa pun dilewati. */
    public static function simpanKelas(User $u, string $idKelas, string $idPeriode, string $tanggal, array $baris): int
    {
        $hari = UksService::hariIni();
        if ($tanggal > $hari) throw ValidationException::withMessages(['tanggal' => 'Tanggal pemeriksaan tidak boleh di masa depan.']);
        $anggota = RiwayatRombel::anggota($idKelas, $idPeriode)->get(['id_siswa', 'nama_siswa', 'jenis_kelamin', 'tgl_lahir'])->keyBy('id_siswa');
        $kolom = ['tinggi_cm', 'berat_kg', 'mata', 'telinga', 'gigi', 'kebersihan', 'catatan', 'tindak_lanjut'];
        $n = 0;
        DB::transaction(function () use ($u, $idKelas, $idPeriode, $tanggal, $baris, $anggota, $kolom, &$n) {
            foreach ($baris as $i => $b) {
                $s = $anggota[$b['id_siswa']] ?? null;
                if (!$s) throw ValidationException::withMessages(["baris.{$i}.id_siswa" => 'Siswa tidak terdaftar di kelas ini pada semester tersebut.']);
                $isi = collect($kolom)->mapWithKeys(fn($k) => [$k => is_string($b[$k] ?? null) ? (trim($b[$k]) ?: null) : ($b[$k] ?? null)])->all();
                $ada = UksPemeriksaan::where('id_siswa', $s->id_siswa)->where('id_periode', $idPeriode)->first();
                if (!$ada && collect($isi)->filter(fn($v) => $v !== null && $v !== '')->isEmpty()) continue;
                if (($isi['tinggi_cm'] === null) !== ($isi['berat_kg'] === null)) {
                    throw ValidationException::withMessages(["baris.{$i}.berat_kg" => "{$s->nama_siswa}: isi tinggi dan berat bersama."]);
                }
                $data = $isi + self::hitung($s, $tanggal, $isi['tinggi_cm'] !== null ? (float) $isi['tinggi_cm'] : null, $isi['berat_kg'] !== null ? (float) $isi['berat_kg'] : null)
                    + ['tanggal' => $tanggal, 'id_kelas' => $idKelas, 'diperiksa_oleh' => $u->id, 'nama_pemeriksa' => $u->name];
                $ada ? $ada->update($data) : UksPemeriksaan::create($data + ['id_siswa' => $s->id_siswa, 'id_periode' => $idPeriode]);
                $n++;
            }
        });
        return $n;
    }

    /** Rekap skrining satu semester: per kelas dan total, beserta daftar siswa perlu tindak lanjut (bukan untuk peninjau). */
    public static function skrining(string $idPeriode, ?array $idKelas = null, bool $daftar = true): array
    {
        $kelasQ = \App\Models\Classes::orderBy('nama_kelas')->when($idKelas !== null, fn($q) => $q->whereIn('id_kelas', $idKelas ?: ['-']))->get(['id_kelas', 'nama_kelas'])
            ->reject(fn($k) => in_array($k->id_kelas, \App\Models\Classes::idNonaktif($idPeriode), true));
        $hasil = UksPemeriksaan::with('siswa:id_siswa,nama_siswa')->where('id_periode', $idPeriode)->whereIn('id_kelas', $kelasQ->pluck('id_kelas'))->get();
        $hitungStatus = fn($c) => collect(WhoImtU::STATUS)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n, 'jumlah' => $c->where('status_gizi', $k)->count()])->values()->all();
        $hitungSkr = fn($c) => collect(UksPemeriksaan::SKRINING)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n, 'perlu' => $c->where($k, 'PERLU')->count(), 'diperiksa' => $c->whereNotNull($k)->count()])->values()->all();
        $perKelas = $kelasQ->map(function ($k) use ($hasil, $idPeriode, $hitungStatus, $hitungSkr) {
            $c = $hasil->where('id_kelas', $k->id_kelas);
            return ['id_kelas' => $k->id_kelas, 'kelas' => $k->nama_kelas, 'siswa' => RiwayatRombel::anggota($k->id_kelas, $idPeriode)->count(), 'diperiksa' => $c->count(),
                'gizi' => $hitungStatus($c), 'skrining' => $hitungSkr($c)];
        })->values()->all();
        $nama = $kelasQ->pluck('nama_kelas', 'id_kelas');
        return [
            'id_periode' => $idPeriode, 'siswa' => collect($perKelas)->sum('siswa'), 'diperiksa' => $hasil->count(),
            'gizi' => $hitungStatus($hasil), 'skrining' => $hitungSkr($hasil), 'per_kelas' => $perKelas,
            'perlu' => $daftar ? $hasil->filter(fn($p) => self::perlu($p))->sortBy(fn($p) => ($nama[$p->id_kelas] ?? '') . ' ' . $p->siswa?->nama_siswa, SORT_NATURAL)
                ->map(fn($p) => ['id_siswa' => $p->id_siswa, 'nama_siswa' => $p->siswa?->nama_siswa, 'kelas' => $nama[$p->id_kelas] ?? '-'] + self::bentuk($p))->values()->all() : null,
        ];
    }

    /** Riwayat pemeriksaan untuk portal (tanpa catatan petugas). */
    public static function untukSiswa(Student $s): array
    {
        $periode = MasterPeriode::pluck('tahun_ajaran', 'id_periode');
        $semester = MasterPeriode::pluck('semester', 'id_periode');
        return UksPemeriksaan::where('id_siswa', $s->id_siswa)->orderByDesc('tanggal')->limit(24)->get()
            ->map(fn($p) => self::bentuk($p, false) + ['periode' => trim(($periode[$p->id_periode] ?? '') . ' ' . ($semester[$p->id_periode] ?? ''))])->values()->all();
    }

    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau()) return [];
        $petugas = UksService::petugas($u);
        $kelas = $u->kelasBinaan();
        if (!$petugas && !$kelas) return [];
        $id = UksPemeriksaan::where('id_periode', RiwayatRombel::periodeAktif())->whereNull('tindak_lanjut')
            ->when(!$petugas, fn($q) => $q->whereIn('id_kelas', $kelas))
            ->where(fn($q) => $q->whereIn('status_gizi', self::PERLU_GIZI)->orWhere('mata', 'PERLU')->orWhere('telinga', 'PERLU')->orWhere('gigi', 'PERLU')->orWhere('kebersihan', 'PERLU'))
            ->pluck('id');
        if ($id->isEmpty()) return [];
        return [['jenis' => 'uks-periksa', 'tingkat' => 'warning', 'kunci' => [$id->all()],
            'judul' => "{$id->count()} hasil pemeriksaan UKS perlu tindak lanjut", 'pesan' => 'Status gizi atau skrining perlu perhatian. Tulis tindak lanjut (mis. saran ke puskesmas) agar orang tua mengetahuinya.',
            'tautan' => '/dashboard/uks?tab=pemeriksaan', 'jumlah' => $id->count()]];
    }
}
