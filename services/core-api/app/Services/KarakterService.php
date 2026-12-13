<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\KarAturan;
use App\Models\KarButir;
use App\Models\KarCatatan;
use App\Models\Student;
use App\Models\TransJurnal;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Poin karakter (fitur C Tahap A): guru mencatat apresiasi atau perlu pembinaan dari katalog butir.
 * Tanpa sanksi otomatis dan tanpa peringkat; ambang pembinaan hanya memunculkan "perlu bimbingan" bagi wali kelas.
 * Catatan bisa sekalian dijadikan jurnal anekdotal (mode PISAH: profil STNKM, bukan nilai rapor).
 */
class KarakterService
{
    public const AWALAN = '[Poin karakter]';
    public const SKOR_STNKM = 2.0;

    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    public static function hariIni(): string
    {
        return now(config('app.zona_sekolah'))->toDateString();
    }

    public static function bolehCatat(User $u): bool
    {
        return !$u->isPeninjau() && ($u->isAdmin() || $u->isKepsek() || ($u->isGuru() && $u->id_guru));
    }

    public static function bolehKatalog(User $u): bool
    {
        return $u->isAdmin() || $u->isKepsek();
    }

    /** Rekap kelas: pengelola (peninjau ikut membaca) atau wali kelasnya. */
    public static function bolehLihatKelas(User $u, string $idKelas): bool
    {
        return $u->isPengelola() || in_array($idKelas, $u->kelasBinaan(), true);
    }

    /** Tindak lanjut & ubah catatan siapa pun di kelas itu: admin, kepala sekolah, atau wali kelasnya. */
    public static function bolehTindak(User $u, ?string $idKelas): bool
    {
        if ($u->isPeninjau()) return false;
        return $u->isAdmin() || $u->isKepsek() || ($idKelas && in_array($idKelas, $u->kelasBinaan(), true));
    }

    /** Pencatat boleh mengubah/menghapus catatannya sendiri selama batas hari aturan. */
    public static function bolehUbah(User $u, KarCatatan $c): bool
    {
        if (self::bolehTindak($u, $c->id_kelas)) return true;
        if ($u->isPeninjau() || $c->dicatat_oleh !== $u->id) return false;
        return $c->created_at && $c->created_at->greaterThan(now()->subDays(KarAturan::sekarang()->ubah_hari));
    }

    /** Keterangan catatan sensitif hanya untuk admin, kepala sekolah, pencatat, dan wali kelas siswa. */
    public static function bolehBacaKeterangan(User $u, KarCatatan $c): bool
    {
        if (!$c->sensitif) return true;
        if ($u->isAdmin() || $u->isKepsek() || $c->dicatat_oleh === $u->id) return true;
        return $u->isGuru() && $c->id_kelas && in_array($c->id_kelas, $u->kelasBinaan(), true);
    }

    public static function bentuk(KarCatatan $c, ?User $u = null): array
    {
        $baca = $u ? self::bolehBacaKeterangan($u, $c) : !$c->sensitif;
        return [
            'id' => $c->id, 'id_siswa' => $c->id_siswa, 'nama_siswa' => $c->relationLoaded('siswa') ? $c->siswa?->nama_siswa : null,
            'id_kelas' => $c->id_kelas, 'tanggal' => $c->tanggal?->toDateString(), 'id_butir' => $c->id_butir, 'nama_butir' => $c->nama_butir,
            'jenis' => $c->jenis, 'kategori' => $c->kategori, 'poin' => $c->poin, 'sensitif' => $c->sensitif,
            'keterangan' => $baca ? $c->keterangan : null, 'tersembunyi' => !$baca && (bool) $c->keterangan,
            'ada_jurnal' => (bool) $c->id_jurnal, 'nama_pencatat' => $c->nama_pencatat,
            'tindak_lanjut' => $baca ? $c->tindak_lanjut : ($c->tindak_lanjut ? 'Sudah ditindaklanjuti.' : null),
            'ditindak_pada' => $c->ditindak_pada?->toIso8601String(),
            'boleh_ubah' => $u ? self::bolehUbah($u, $c) : false, 'boleh_tindak' => $u ? self::bolehTindak($u, $c->id_kelas) : false,
        ];
    }

    /** Catat satu butir untuk beberapa siswa sekaligus (satu transaksi). */
    public static function catat(User $u, array $v): Collection
    {
        $butir = KarButir::find($v['id_butir']);
        if (!$butir || !$butir->aktif) self::tolak('id_butir', 'Butir perilaku tidak tersedia.');
        $hari = self::hariIni();
        if ($v['tanggal'] > $hari) self::tolak('tanggal', 'Tanggal tidak boleh setelah hari ini.');
        if ($v['tanggal'] < Carbon::parse($hari)->subDays(60)->toDateString()) self::tolak('tanggal', 'Tanggal paling lama 60 hari yang lalu.');
        $siswa = Student::whereIn('id_siswa', array_unique($v['id_siswa']))->get(['id_siswa', 'nama_siswa', 'id_kelas', 'status_siswa']);
        if ($siswa->count() !== count(array_unique($v['id_siswa']))) self::tolak('id_siswa', 'Ada siswa yang tidak ditemukan.');
        if ($siswa->contains(fn($s) => !$s->id_kelas || $s->status_siswa === 'lulus')) self::tolak('id_siswa', 'Poin karakter hanya untuk siswa aktif yang punya kelas.');
        $periode = RiwayatRombel::periodeAktif();
        $keterangan = trim((string) ($v['keterangan'] ?? '')) ?: null;
        $sensitif = $butir->jenis === 'PEMBINAAN' && (bool) ($v['sensitif'] ?? false);

        return DB::transaction(fn() => $siswa->map(function ($s) use ($u, $v, $butir, $periode, $keterangan, $sensitif) {
            $idGuru = $u->id_guru ?: Classes::whereKey($s->id_kelas)->value('wali_kelas');
            $idJurnal = null;
            if (!empty($v['jurnal'])) {
                $tanda = $butir->jenis === 'APRESIASI' ? 1 : -1;
                $nilai = array_fill_keys(['val_S', 'val_T', 'val_N', 'val_K', 'val_M'], 0);
                $nilai['val_' . $butir->dimensi] = $tanda * self::SKOR_STNKM;
                $idJurnal = TransJurnal::create([
                    'id_jurnal' => 'JRN-' . Str::uuid(), 'tanggal' => $v['tanggal'], 'id_siswa' => $s->id_siswa, 'id_kelas' => $s->id_kelas, 'id_guru' => $idGuru,
                    'narasi_kejadian' => Str::limit(self::AWALAN . ' ' . $butir->nama . ($keterangan ? " — {$keterangan}" : ''), 2000, ''),
                    'mode_dampak' => 'PISAH', 'sensitif' => $sensitif, 'ai_mode' => 'HEURISTIK', 'dicatat_oleh' => $u->id, ...$nilai,
                ])->id_jurnal;
            }
            return KarCatatan::create([
                'id_siswa' => $s->id_siswa, 'id_kelas' => $s->id_kelas, 'id_periode' => $periode, 'tanggal' => $v['tanggal'],
                'id_butir' => $butir->id, 'nama_butir' => $butir->nama, 'jenis' => $butir->jenis, 'kategori' => $butir->kategori, 'poin' => $butir->poin,
                'keterangan' => $keterangan, 'sensitif' => $sensitif, 'id_jurnal' => $idJurnal, 'id_guru' => $idGuru,
                'dicatat_oleh' => $u->id, 'nama_pencatat' => $u->name,
            ]);
        }));
    }

    /** Hapus catatan; jurnal anekdotal yang dibuat otomatis darinya ikut terhapus. */
    public static function hapus(KarCatatan $c): void
    {
        DB::transaction(function () use ($c) {
            if ($c->id_jurnal) {
                $j = TransJurnal::find($c->id_jurnal);
                if ($j && str_starts_with((string) $j->narasi_kejadian, self::AWALAN)) $j->delete();
            }
            $c->delete();
        });
    }

    /** Ringkasan angka dari sekumpulan catatan. */
    public static function hitung(Collection $c): array
    {
        $a = $c->where('jenis', 'APRESIASI');
        $p = $c->where('jenis', 'PEMBINAAN');
        return ['poin_apresiasi' => (int) $a->sum('poin'), 'apresiasi' => $a->count(), 'poin_pembinaan' => (int) $p->sum('poin'), 'pembinaan' => $p->count(),
            'belum_ditindak' => $p->whereNull('ditindak_pada')->count()];
    }

    /** Siswa yang mencapai ambang pembinaan dalam rentang hari aturan (dari kumpulan id siswa). */
    public static function perluBimbingan(array $idSiswa): array
    {
        if (!$idSiswa) return [];
        $a = KarAturan::sekarang();
        $mulai = Carbon::parse(self::hariIni())->subDays($a->rentang_hari - 1)->toDateString();
        return KarCatatan::whereIn('id_siswa', $idSiswa)->where('jenis', 'PEMBINAAN')->where('tanggal', '>=', $mulai)
            ->selectRaw('id_siswa, count(*) as n')->groupBy('id_siswa')->havingRaw('count(*) >= ?', [$a->ambang_pembinaan])
            ->pluck('n', 'id_siswa')->map(fn($n) => (int) $n)->all();
    }

    /** Kalimat ringkas per siswa sebagai bahan Catatan Wali (butir apresiasi yang paling sering). */
    public static function kalimat(string $nama, Collection $c): string
    {
        $a = $c->where('jenis', 'APRESIASI')->groupBy('nama_butir')->map->count()->sortDesc()->take(3);
        if ($a->isEmpty()) return '';
        $daftar = $a->keys()->map(fn($k) => mb_strtolower(mb_substr($k, 0, 1)) . mb_substr($k, 1))->values()->all();
        $akhir = array_pop($daftar);
        $teks = $daftar ? implode(', ', $daftar) . ' dan ' . $akhir : $akhir;
        return "{$nama} menunjukkan sikap baik, antara lain {$teks}.";
    }

    /** Rekap kelas pada satu semester: per siswa urut nama (tanpa peringkat). */
    public static function rekapKelas(string $idKelas, string $idPeriode): array
    {
        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $catatan = KarCatatan::whereIn('id_siswa', $siswa->pluck('id_siswa'))->where('id_periode', $idPeriode)->get()->groupBy('id_siswa');
        $perlu = RiwayatRombel::adalahAktif($idPeriode) ? self::perluBimbingan($siswa->pluck('id_siswa')->all()) : [];
        $baris = $siswa->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa]
            + self::hitung($catatan->get($s->id_siswa, collect()))
            + ['perlu_bimbingan' => isset($perlu[$s->id_siswa]), 'kalimat' => self::kalimat($s->nama_siswa, $catatan->get($s->id_siswa, collect()))])->values();
        $semua = $catatan->flatten(1);
        return [
            'id_kelas' => $idKelas, 'nama_kelas' => Classes::whereKey($idKelas)->value('nama_kelas'), 'id_periode' => $idPeriode,
            'wali' => RiwayatRombel::wali($idKelas, $idPeriode)?->only(['nama_guru', 'nip_nik']),
            'siswa' => $baris->all(), 'ringkas' => self::hitung($semua) + ['siswa' => $baris->count(), 'perlu_bimbingan' => count($perlu)],
            'per_kategori' => $semua->groupBy('kategori')->map(fn($g, $k) => ['kategori' => $k] + self::hitung($g))->sortKeys()->values()->all(),
        ];
    }

    /** Data portal (siswa/orang tua) dan dashboard pribadi siswa untuk staf: pembinaan sensitif tidak ditampilkan di portal. */
    public static function untukSiswa(User $u, Student $s, ?string $idPeriode): array
    {
        $periode = $idPeriode ?: RiwayatRombel::periodeAktif();
        $q = KarCatatan::where('id_siswa', $s->id_siswa)->where('id_periode', $periode)->orderByDesc('tanggal')->orderByDesc('id');
        if ($u->isPortal()) $q->where(fn($w) => $w->where('jenis', 'APRESIASI')->orWhere('sensitif', false));
        $c = $q->get();
        return [
            'id_periode' => $periode, 'ringkas' => self::hitung($c),
            'per_kategori' => $c->where('jenis', 'APRESIASI')->groupBy('kategori')->map(fn($g, $k) => ['kategori' => $k, 'poin' => (int) $g->sum('poin'), 'jumlah' => $g->count()])
                ->sortByDesc('poin')->values()->all(),
            'data' => $c->map(fn($x) => array_diff_key(self::bentuk($x, $u), $u->isPortal() ? array_flip(['boleh_ubah', 'boleh_tindak', 'ada_jurnal', 'sensitif']) : []))->values()->all(),
        ];
    }

    /** Butir Perlu Tindakan wali kelas: siswa yang mencapai ambang pembinaan dan belum seluruhnya ditindaklanjuti. */
    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau() || !($kelas = $u->kelasBinaan())) return [];
        $siswa = Student::whereIn('id_kelas', $kelas)->pluck('id_siswa')->all();
        $perlu = self::perluBimbingan($siswa);
        if (!$perlu) return [];
        $a = KarAturan::sekarang();
        $mulai = Carbon::parse(self::hariIni())->subDays($a->rentang_hari - 1)->toDateString();
        $belum = KarCatatan::whereIn('id_siswa', array_keys($perlu))->where('jenis', 'PEMBINAAN')->where('tanggal', '>=', $mulai)
            ->whereNull('ditindak_pada')->pluck('id');
        if ($belum->isEmpty()) return [];
        $n = count($perlu);
        return [['jenis' => 'karakter-bimbingan', 'tingkat' => 'warning', 'kunci' => [$belum->all()],
            'judul' => "{$n} siswa kelas Anda perlu bimbingan", 'pesan' => "Mencapai {$a->ambang_pembinaan} catatan pembinaan dalam {$a->rentang_hari} hari. Catat tindak lanjutnya.",
            'tautan' => '/dashboard/karakter?tab=rekap', 'jumlah' => $n]];
    }
}
