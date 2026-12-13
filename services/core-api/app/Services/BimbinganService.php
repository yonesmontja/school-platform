<?php

namespace App\Services;

use App\Models\BkKasus;
use App\Models\BkPanggilan;
use App\Models\BkSesi;
use App\Models\KarCatatan;
use App\Models\Student;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Bimbingan & konseling (fitur C Tahap B). Petugas pemegang submodul Administrasi BIMBINGAN (dan kepala sekolah/admin)
 * menangani semua kasus; wali kelas menangani kasus siswa kelasnya. Latar kasus dan catatan sesi bersifat rahasia:
 * hanya petugas BK, wali kelas siswa, konselor kasus, dan pencatat sesi; peninjau melihat ringkasan tanpa isi.
 * Tidak ada yang dikirim ke portal.
 */
class BimbinganService
{
    public const KODE = 'BIMBINGAN';
    public const SEPI_HARI = 7;
    /** Teks tindak lanjut di catatan karakter (tampil di portal): netral, tanpa judul atau isi kasus. */
    public const TINDAK_KARAKTER = 'Ditindaklanjuti melalui bimbingan di sekolah.';

    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    public static function hariIni(): string
    {
        return now(config('app.zona_sekolah'))->toDateString();
    }

    /** Petugas BK: pemegang submodul (pengelola selalu), bukan peninjau. */
    public static function petugas(User $u): bool
    {
        return !$u->isPeninjau() && $u->bolehAdministrasi(self::KODE);
    }

    /** Boleh membuka daftar/rekap: petugas, peninjau (ringkasan), atau wali kelas. */
    public static function bolehLihat(User $u): bool
    {
        return $u->bolehAdministrasi(self::KODE) || $u->kelasBinaan() !== [];
    }

    public static function waliKasus(User $u, ?string $idKelas): bool
    {
        return $idKelas && in_array($idKelas, $u->kelasBinaan(), true);
    }

    /** Boleh menangani kasus (ubah, sesi, panggilan) dan membaca isi rahasia. */
    public static function bolehTangani(User $u, BkKasus $k): bool
    {
        if ($u->isPeninjau()) return false;
        return self::petugas($u) || self::waliKasus($u, $k->id_kelas) || ($k->id_konselor && $k->id_konselor === $u->id);
    }

    /** Boleh membuka kasus untuk siswa ini. */
    public static function bolehBuka(User $u, Student $s): bool
    {
        if ($u->isPeninjau()) return false;
        return self::petugas($u) || self::waliKasus($u, $s->id_kelas);
    }

    /** Kueri kasus yang terlihat akun ini. */
    public static function terlihat(User $u)
    {
        $q = BkKasus::query();
        if ($u->bolehAdministrasi(self::KODE)) return $q;
        $kelas = $u->kelasBinaan();
        return $q->where(fn($w) => $w->whereIn('id_kelas', $kelas ?: ['-'])->orWhere('id_konselor', $u->id));
    }

    public static function ringkas(BkKasus $k, User $u): array
    {
        $sesi = $k->relationLoaded('sesi') ? $k->sesi : $k->sesi()->get(['id', 'tanggal']);
        $berikut = ($k->relationLoaded('panggilan') ? $k->panggilan : $k->panggilan()->get())
            ->where('status', 'DIUNDANG')->sortBy(fn($p) => $p->tanggal_temu?->toDateString() . $p->jam_temu)->first();
        return [
            'id' => $k->id, 'id_siswa' => $k->id_siswa, 'nama_siswa' => $k->siswa?->nama_siswa, 'id_kelas' => $k->id_kelas, 'nama_kelas' => $k->kelas?->nama_kelas,
            'judul' => $k->judul, 'kategori' => $k->kategori, 'sumber' => $k->sumber, 'status' => $k->status,
            'konselor' => $k->konselor?->name, 'id_konselor' => $k->id_konselor, 'tanggal_buka' => $k->tanggal_buka?->toDateString(),
            'tanggal_selesai' => $k->tanggal_selesai?->toDateString(), 'jumlah_sesi' => $sesi->count(),
            'sesi_terakhir' => $sesi->max(fn($s) => $s->tanggal?->toDateString()),
            'panggilan_berikut' => $berikut ? ['tanggal' => $berikut->tanggal_temu?->toDateString(), 'jam' => $berikut->jam_temu] : null,
            'boleh_tangani' => self::bolehTangani($u, $k),
        ];
    }

    public static function detail(BkKasus $k, User $u): array
    {
        $k->load(['siswa.ortu', 'siswa.wali', 'kelas:id_kelas,nama_kelas', 'konselor:id,name', 'pembuka:id,name', 'sesi' => fn($q) => $q->orderByDesc('tanggal')->orderByDesc('id'),
            'panggilan' => fn($q) => $q->orderByDesc('tanggal_temu')->orderByDesc('id')]);
        $rahasia = self::bolehTangani($u, $k);
        $s = $k->siswa;
        return self::ringkas($k, $u) + [
            'rahasia' => $rahasia, 'latar' => $rahasia ? $k->latar : null, 'ringkasan_akhir' => $rahasia ? $k->ringkasan_akhir : null,
            'dibuka_oleh' => $k->pembuka?->name,
            'orang_tua' => $rahasia && $s ? array_filter(['ayah' => $s->ortu?->nama_ayah, 'ibu' => $s->ortu?->nama_ibu, 'wali' => $s->wali?->nama_wali,
                'no_wa' => $s->ortu?->no_wa ?: $s->wali?->no_wa ?: $s->no_wa]) : [],
            'sesi' => $k->sesi->map(fn($x) => ['id' => $x->id, 'tanggal' => $x->tanggal?->toDateString(), 'jenis' => $x->jenis,
                'catatan' => $rahasia ? $x->catatan : null, 'rencana' => $rahasia ? $x->rencana : null, 'nama_pencatat' => $x->nama_pencatat,
                'boleh_ubah' => $rahasia && (self::petugas($u) || $x->dicatat_oleh === $u->id)])->values(),
            'panggilan' => $k->panggilan->map(fn($p) => ['id' => $p->id, 'nomor' => $p->nomor, 'tanggal_surat' => $p->tanggal_surat?->toDateString(),
                'tanggal_temu' => $p->tanggal_temu?->toDateString(), 'jam_temu' => $p->jam_temu, 'tempat' => $p->tempat,
                'keperluan' => $rahasia ? $p->keperluan : null, 'status' => $p->status, 'hasil' => $rahasia ? $p->hasil : null])->values(),
            'karakter' => $rahasia ? KarCatatan::where('id_kasus', $k->id)->orderByDesc('tanggal')->get()
                ->map(fn($c) => ['id' => $c->id, 'tanggal' => $c->tanggal?->toDateString(), 'nama_butir' => $c->nama_butir, 'keterangan' => $c->keterangan])->values() : [],
        ];
    }

    /** Buka kasus; bila dari poin karakter, catatan pembinaan yang dirujuk ditautkan dan dianggap sudah ditindaklanjuti. */
    public static function buka(User $u, Student $s, array $v): BkKasus
    {
        if (!$s->id_kelas || $s->status_siswa === 'lulus') self::tolak('id_siswa', 'Kasus bimbingan hanya untuk siswa aktif yang punya kelas.');
        if (!empty($v['id_konselor']) && !self::calonKonselor()->contains('id', (int) $v['id_konselor'])) self::tolak('id_konselor', 'Konselor harus petugas Bimbingan, kepala sekolah, atau wali kelasnya.');
        return DB::transaction(function () use ($u, $s, $v) {
            $k = BkKasus::create([
                'id_siswa' => $s->id_siswa, 'id_kelas' => $s->id_kelas, 'id_periode' => RiwayatRombel::periodeAktif(),
                'judul' => $v['judul'], 'kategori' => $v['kategori'], 'sumber' => $v['sumber'] ?? 'MANUAL', 'latar' => $v['latar'] ?? null,
                'status' => 'DIBUKA', 'id_konselor' => $v['id_konselor'] ?? $u->id, 'dibuka_oleh' => $u->id, 'tanggal_buka' => self::hariIni(),
            ]);
            // Dari poin karakter: catatan pembinaan yang dirujuk, atau (bila tidak disebut) semua yang belum ditindaklanjuti
            $rujuk = KarCatatan::where('id_siswa', $s->id_siswa)->where('jenis', 'PEMBINAAN')->whereNull('id_kasus');
            if (!empty($v['id_karakter'])) $rujuk->whereIn('id', $v['id_karakter']);
            elseif (($v['sumber'] ?? null) === 'KARAKTER') $rujuk->whereNull('ditindak_pada');
            else $rujuk = null;
            if ($rujuk) {
                $rujuk->get()->each(function ($c) use ($k, $u) {
                    $c->update(['id_kasus' => $k->id] + ($c->ditindak_pada ? [] : ['tindak_lanjut' => self::TINDAK_KARAKTER, 'ditindak_oleh' => $u->id, 'ditindak_pada' => now()]));
                });
            }
            return $k;
        });
    }

    /** Akun yang bisa ditunjuk sebagai konselor: pemegang submodul BIMBINGAN, kepala sekolah, dan guru wali kelas. */
    public static function calonKonselor()
    {
        $bk = \App\Models\OperatorSekolah::query()->get()->filter(fn($o) => in_array(self::KODE, $o->submodul ?? [], true))->pluck('id_user')->all();
        $wali = \App\Models\Classes::whereNotNull('wali_kelas')->pluck('wali_kelas')->all();
        return User::where('aktif', true)->where(fn($q) => $q->whereIn('id', $bk)->orWhere('role', 'kepsek')->orWhere(fn($g) => $g->where('role', 'guru')->whereIn('id_guru', $wali)))
            ->orderBy('name')->get(['id', 'name', 'role']);
    }

    /** Rekap BK satu semester: tanpa isi rahasia. */
    public static function rekap(User $u, string $idPeriode): array
    {
        $kasus = self::terlihat($u)->where('id_periode', $idPeriode)->with(['siswa:id_siswa,nama_siswa', 'kelas:id_kelas,nama_kelas', 'konselor:id,name', 'sesi:id,id_kasus,tanggal,jenis', 'panggilan'])->get();
        $sesi = $kasus->flatMap->sesi;
        $panggilan = $kasus->flatMap->panggilan;
        $hitung = fn($c, $kolom, $daftar) => collect($daftar)->map(fn($n, $kode) => ['kode' => $kode, 'nama' => $n, 'jumlah' => $c->where($kolom, $kode)->count()])->values()->all();
        return [
            'id_periode' => $idPeriode, 'jumlah' => $kasus->count(),
            'per_status' => $hitung($kasus, 'status', BkKasus::STATUS), 'per_kategori' => $hitung($kasus, 'kategori', BkKasus::KATEGORI),
            'per_sumber' => $hitung($kasus, 'sumber', BkKasus::SUMBER),
            'per_kelas' => $kasus->groupBy(fn($k) => $k->kelas?->nama_kelas ?? '-')->map(fn($g, $n) => ['kelas' => $n, 'jumlah' => $g->count(), 'selesai' => $g->where('status', 'SELESAI')->count()])->sortKeys()->values()->all(),
            'sesi' => $hitung($sesi, 'jenis', BkSesi::JENIS), 'jumlah_sesi' => $sesi->count(),
            'panggilan' => $hitung($panggilan, 'status', BkPanggilan::STATUS),
            'kasus' => $kasus->sortBy(fn($k) => ($k->kelas?->nama_kelas ?? '') . ' ' . ($k->siswa?->nama_siswa ?? ''))->map(fn($k) => self::ringkas($k, $u))->values()->all(),
        ];
    }

    /** Butir Perlu Tindakan: pertemuan orang tua hari ini/besok dan kasus dibuka tanpa sesi 7 hari terakhir. */
    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau() || !self::bolehLihat($u)) return [];
        $hari = self::hariIni();
        $besok = Carbon::parse($hari)->addDay()->toDateString();
        $kasus = self::terlihat($u)->whereIn('status', ['DIBUKA', 'DIPANTAU']);
        $butir = [];
        $temu = BkPanggilan::whereIn('id_kasus', (clone $kasus)->select('id'))->where('status', 'DIUNDANG')->whereBetween('tanggal_temu', [$hari, $besok])->get(['id', 'tanggal_temu']);
        if ($temu->count()) $butir[] = ['jenis' => 'bk-pertemuan', 'tingkat' => 'warning', 'kunci' => [$hari, $temu->pluck('id')->all()],
            'judul' => "{$temu->count()} pertemuan orang tua (bimbingan) hari ini/besok", 'pesan' => 'Siapkan pertemuan dan catat kehadiran serta hasilnya.',
            'tautan' => '/dashboard/bimbingan', 'jumlah' => $temu->count()];
        $batas = Carbon::parse($hari)->subDays(self::SEPI_HARI)->toDateString();
        $sepi = (clone $kasus)->where('status', 'DIBUKA')->where('tanggal_buka', '<=', $batas)
            ->whereDoesntHave('sesi', fn($q) => $q->where('tanggal', '>', $batas))->pluck('id');
        if ($sepi->count()) $butir[] = ['jenis' => 'bk-sepi', 'tingkat' => 'info', 'kunci' => [$hari, $sepi->all()],
            'judul' => "{$sepi->count()} kasus bimbingan tanpa sesi " . self::SEPI_HARI . ' hari terakhir', 'pesan' => 'Catat sesi bimbingan atau ubah statusnya.',
            'tautan' => '/dashboard/bimbingan', 'jumlah' => $sepi->count()];
        return $butir;
    }
}
