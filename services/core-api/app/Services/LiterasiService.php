<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\PusBuku;
use App\Models\PusJurnal;
use App\Models\PusPinjam;
use App\Models\PusTarget;
use App\Models\Student;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * Perpustakaan Tahap B — literasi: jurnal membaca siswa (diisi siswa/orang tua dari portal, diperiksa wali kelas)
 * dan target buku per kelas per semester. Sengaja tanpa peringkat antarsiswa dan tidak masuk nilai rapor:
 * rekap diurutkan menurut nama, portal hanya menampilkan kemajuan ananda sendiri.
 */
class LiterasiService
{
    public const MAKS_PER_HARI = 10;
    public const MUNDUR_HARI = 60;

    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    /** Boleh melihat rekap kelas ini: petugas perpustakaan, pengelola (termasuk peninjau), atau wali kelasnya. */
    public static function bolehLihatKelas(User $u, string $idKelas): bool
    {
        return PerpustakaanService::bolehLihat($u) || $u->isPengelola() || in_array($idKelas, $u->kelasBinaan(), true);
    }

    /** Boleh memeriksa jurnal & mengatur target kelas ini: wali kelasnya, admin, atau kepala sekolah. */
    public static function bolehPeriksa(User $u, string $idKelas): bool
    {
        if ($u->isPeninjau()) return false;
        return $u->isAdmin() || $u->isKepsek() || in_array($idKelas, $u->kelasBinaan(), true);
    }

    public static function target(?string $idKelas, ?string $idPeriode): ?int
    {
        if (!$idKelas || !$idPeriode) return null;
        return PusTarget::where('id_kelas', $idKelas)->where('id_periode', $idPeriode)->value('target_buku');
    }

    public static function bentuk(PusJurnal $j): array
    {
        return [
            'id' => $j->id, 'id_siswa' => $j->id_siswa, 'nama_siswa' => $j->relationLoaded('siswa') ? $j->siswa?->nama_siswa : null,
            'tanggal' => $j->tanggal?->toDateString(), 'id_buku' => $j->id_buku, 'judul' => $j->judul, 'penulis' => $j->penulis,
            'halaman' => $j->halaman, 'menit' => $j->menit, 'selesai' => $j->selesai, 'kesan' => $j->kesan,
            'nama_pencatat' => $j->nama_pencatat, 'diperiksa' => (bool) $j->diperiksa_pada,
            'diperiksa_pada' => $j->diperiksa_pada?->toIso8601String(), 'nama_pemeriksa' => $j->relationLoaded('pemeriksa') ? $j->pemeriksa?->name : null,
            'tanggapan' => $j->tanggapan,
        ];
    }

    /** Angka kemajuan dari sekumpulan jurnal: buku selesai (judul unik), catatan, menit, halaman. */
    public static function hitung($jurnal): array
    {
        $selesai = $jurnal->where('selesai', true)->map(fn($j) => $j->id_buku ? "b{$j->id_buku}" : 'j' . mb_strtolower(trim($j->judul)))->unique()->count();
        return [
            'buku_selesai' => $selesai, 'catatan' => $jurnal->count(), 'menit' => (int) $jurnal->sum('menit'), 'halaman' => (int) $jurnal->sum('halaman'),
            'belum_diperiksa' => $jurnal->whereNull('diperiksa_pada')->count(),
            'hari_membaca' => $jurnal->map(fn($j) => $j->tanggal?->toDateString())->unique()->count(),
        ];
    }

    /** Data portal (siswa/orang tua) dan dashboard pribadi siswa untuk staf. */
    public static function untukSiswa(User $u, Student $s, ?string $idPeriode): array
    {
        $aktif = RiwayatRombel::periodeAktif();
        $periode = $idPeriode ?: $aktif;
        $kelas = $periode ? RiwayatRombel::kelasSiswa($s->id_siswa, $periode) : null;
        $jurnal = $periode ? PusJurnal::with('pemeriksa:id,name')->where('id_siswa', $s->id_siswa)->where('id_periode', $periode)
            ->orderByDesc('tanggal')->orderByDesc('id')->get() : collect();
        $boleh = $u->isPortal() && $periode && $periode === $aktif && $kelas && $s->status_siswa !== 'lulus';
        // Buku perpustakaan yang pernah dipinjam ananda semester ini: memudahkan memilih judul
        $dipinjam = [];
        if ($boleh) {
            $mulai = MasterPeriode::find($periode)?->rentang()[0]?->toDateString();
            $dipinjam = PusPinjam::with('eksemplar.buku:id,judul,penulis')->where('jenis', 'SISWA')->where('id_siswa', $s->id_siswa)
                ->when($mulai, fn($q) => $q->where('tgl_pinjam', '>=', $mulai))->orderByDesc('tgl_pinjam')->limit(20)->get()
                ->map(fn($p) => $p->eksemplar?->buku)->filter()->unique('id')
                ->map(fn($b) => ['id' => $b->id, 'judul' => $b->judul, 'penulis' => $b->penulis])->values()->all();
        }
        return [
            'boleh_isi' => (bool) $boleh, 'id_periode' => $periode, 'hari_ini' => PerpustakaanService::hariIni(),
            'target' => self::target($kelas, $periode), 'kemajuan' => self::hitung($jurnal),
            'dipinjam' => $dipinjam, 'data' => $jurnal->map(fn($j) => self::bentuk($j))->values()->all(),
        ];
    }

    /** Validasi & simpan satu catatan jurnal dari portal (baru atau ubah). */
    public static function simpan(User $u, Student $s, array $v, ?PusJurnal $j = null): PusJurnal
    {
        $periode = RiwayatRombel::periodeAktif();
        $kelas = $periode ? RiwayatRombel::kelasSiswa($s->id_siswa, $periode) : null;
        if (!$periode || !$kelas) self::tolak('id_siswa', 'Ananda belum tercatat di kelas pada semester aktif.');
        if ($s->status_siswa === 'lulus') self::tolak('id_siswa', 'Jurnal membaca hanya untuk siswa aktif.');
        $hari = PerpustakaanService::hariIni();
        if ($v['tanggal'] > $hari) self::tolak('tanggal', 'Tanggal membaca tidak boleh setelah hari ini.');
        if ($v['tanggal'] < Carbon::parse($hari)->subDays(self::MUNDUR_HARI)->toDateString()) self::tolak('tanggal', 'Tanggal membaca paling lama ' . self::MUNDUR_HARI . ' hari yang lalu.');
        if (!$j) {
            $n = PusJurnal::where('id_siswa', $s->id_siswa)->whereDate('tanggal', $v['tanggal'])->count();
            if ($n >= self::MAKS_PER_HARI) self::tolak('tanggal', 'Paling banyak ' . self::MAKS_PER_HARI . ' catatan membaca dalam sehari.');
        }
        $buku = !empty($v['id_buku']) ? PusBuku::find($v['id_buku']) : null;
        $judul = trim((string) ($v['judul'] ?? '')) ?: $buku?->judul;
        if (!$judul) self::tolak('judul', 'Tulis judul buku yang dibaca.');
        if (empty($v['halaman']) && empty($v['menit'])) self::tolak('menit', 'Isi lama membaca (menit) atau jumlah halaman.');

        $j ??= new PusJurnal(['id_siswa' => $s->id_siswa, 'id_periode' => $periode, 'id_kelas' => $kelas]);
        $j->fill([
            'tanggal' => $v['tanggal'], 'id_buku' => $buku?->id, 'judul' => mb_substr($judul, 0, 200),
            'penulis' => trim((string) ($v['penulis'] ?? '')) ?: $buku?->penulis,
            'halaman' => $v['halaman'] ?? null, 'menit' => $v['menit'] ?? null, 'selesai' => (bool) ($v['selesai'] ?? false),
            'kesan' => trim((string) ($v['kesan'] ?? '')) ?: null, 'dicatat_oleh' => $u->id, 'nama_pencatat' => $u->name,
        ])->save();
        return $j;
    }

    /** Rekap kelas pada satu semester: per siswa menurut nama (tanpa peringkat). */
    public static function rekapKelas(string $idKelas, string $idPeriode): array
    {
        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'jenis_kelamin']);
        $jurnal = PusJurnal::where('id_kelas', $idKelas)->where('id_periode', $idPeriode)->get()->groupBy('id_siswa');
        $target = self::target($idKelas, $idPeriode);
        $baris = $siswa->map(function ($s) use ($jurnal, $target) {
            $h = self::hitung($jurnal->get($s->id_siswa, collect()));
            return ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa] + $h + ['tercapai' => $target ? $h['buku_selesai'] >= $target : null];
        })->values();
        return [
            'id_kelas' => $idKelas, 'nama_kelas' => Classes::whereKey($idKelas)->value('nama_kelas'), 'id_periode' => $idPeriode,
            'target' => $target, 'siswa' => $baris->all(), 'wali' => RiwayatRombel::wali($idKelas, $idPeriode)?->only(['nama_guru', 'nip_nik']),
            'ringkas' => [
                'siswa' => $baris->count(), 'aktif_membaca' => $baris->where('catatan', '>', 0)->count(),
                'tercapai' => $target ? $baris->where('tercapai', true)->count() : null,
                'buku_selesai' => $baris->sum('buku_selesai'), 'menit' => $baris->sum('menit'), 'belum_diperiksa' => $baris->sum('belum_diperiksa'),
            ],
        ];
    }

    /** Rekap semua kelas aktif (petugas/pengelola): ringkasan per kelas. */
    public static function rekapSekolah(string $idPeriode): array
    {
        $nonaktif = Classes::idNonaktif();
        return Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))
            ->map(fn($k) => ['id_kelas' => $k->id_kelas, 'nama_kelas' => $k->nama_kelas] + self::rekapKelas($k->id_kelas, $idPeriode)['ringkas']
                + ['target' => self::target($k->id_kelas, $idPeriode)])->values()->all();
    }

    /** Butir Perlu Tindakan wali kelas: jurnal membaca menunggu diperiksa. */
    public static function perhatian(User $u): array
    {
        $kelas = $u->kelasBinaan();
        $periode = RiwayatRombel::periodeAktif();
        if (!$kelas || !$periode || $u->isPeninjau()) return [];
        $id = PusJurnal::whereIn('id_kelas', $kelas)->where('id_periode', $periode)->whereNull('diperiksa_pada')->pluck('id');
        if (!$id->count()) return [];
        return [['jenis' => 'pustaka-jurnal', 'tingkat' => 'info', 'kunci' => [$id->all()],
            'judul' => "{$id->count()} jurnal membaca menunggu diperiksa", 'pesan' => 'Beri tanda sudah diperiksa dan tanggapan singkat bila perlu.',
            'tautan' => '/dashboard/perpustakaan?tab=literasi', 'jumlah' => $id->count()]];
    }
}
