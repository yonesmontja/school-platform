<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\PusAturan;
use App\Models\PusBuku;
use App\Models\PusEksemplar;
use App\Models\PusPinjam;
use App\Models\Student;
use App\Models\Teacher;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Perpustakaan Tahap A: hak akses, pembacaan kode QR (kartu pelajar / label buku), peminjaman siswa, guru/staf,
 * dan kelas, pengembalian, perpanjangan, buku hilang/rusak, laporan sirkulasi, dan pengingat Perlu Tindakan.
 * Keterlambatan tidak didenda; hanya diingatkan kepada petugas dan wali kelas.
 */
class PerpustakaanService
{
    public const KODE = 'PERPUSTAKAAN';

    public static function bolehLihat(User $u): bool
    {
        return $u->bolehAdministrasi(self::KODE);
    }

    public static function bolehKelola(User $u): bool
    {
        return !$u->isPeninjau() && $u->bolehAdministrasi(self::KODE);
    }

    public static function hariIni(): string
    {
        return now(config('app.zona_sekolah'))->toDateString();
    }

    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    // ---------------------------------------------------------------- bentuk data

    public static function terlambatHari(PusPinjam $p, ?string $hariIni = null): int
    {
        if ($p->status !== 'DIPINJAM') return 0;
        $hariIni ??= self::hariIni();
        $jt = $p->jatuh_tempo->toDateString();
        return $jt < $hariIni ? (int) Carbon::parse($jt)->diffInDays(Carbon::parse($hariIni)) : 0;
    }

    public static function namaPeminjam(PusPinjam $p): string
    {
        return match ($p->jenis) {
            'SISWA' => $p->siswa?->nama_siswa ?? $p->id_siswa,
            'GURU' => $p->guru?->nama_guru ?? $p->id_guru,
            default => 'Kelas ' . ($p->kelas?->nama_kelas ?? $p->id_kelas),
        };
    }

    public static function bentukPinjam(PusPinjam $p, ?string $hariIni = null): array
    {
        $e = $p->eksemplar;
        return [
            'id' => $p->id,
            'kode' => $e?->kode,
            'id_buku' => $e?->id_buku,
            'judul' => $e?->buku?->judul,
            'penulis' => $e?->buku?->penulis,
            'jenis' => $p->jenis,
            'peminjam' => self::namaPeminjam($p),
            'id_siswa' => $p->id_siswa,
            'id_guru' => $p->id_guru,
            'id_kelas' => $p->id_kelas,
            'kelas' => $p->kelas?->nama_kelas,
            'tgl_pinjam' => $p->tgl_pinjam?->toDateString(),
            'jatuh_tempo' => $p->jatuh_tempo?->toDateString(),
            'tgl_kembali' => $p->tgl_kembali?->toDateString(),
            'perpanjang' => $p->perpanjang,
            'status' => $p->status,
            'terlambat' => self::terlambatHari($p, $hariIni),
            'kondisi_kembali' => $p->kondisi_kembali,
            'tindak_lanjut' => $p->tindak_lanjut,
            'catatan' => $p->catatan,
            'dicatat_oleh' => $p->pencatat?->name,
            'diterima_oleh' => $p->penerima?->name,
        ];
    }

    public static function denganRelasi()
    {
        return PusPinjam::with(['eksemplar:id,id_buku,kode', 'eksemplar.buku:id,judul,penulis', 'siswa:id_siswa,nama_siswa,id_kelas',
            'guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'pencatat:id,name', 'penerima:id,name']);
    }

    public static function bentukEksemplar(PusEksemplar $e): array
    {
        return [
            'id' => $e->id, 'kode' => $e->kode, 'kondisi' => $e->kondisi, 'sumber' => $e->sumber,
            'tanggal_masuk' => $e->tanggal_masuk?->toDateString(), 'catatan' => $e->catatan,
            'pinjam' => $e->pinjamAktif ? self::bentukPinjam($e->pinjamAktif) : null,
        ];
    }

    // ---------------------------------------------------------------- pindai kode

    /** Kode kartu pelajar dari isi QR (tautan /verifikasi/siswa/KODE atau kode saja). */
    public static function kodeKartu(string $teks): ?string
    {
        if (preg_match('~/verifikasi/siswa/([0-9A-Fa-f]{12})~', $teks, $m)) return strtoupper($m[1]);
        return preg_match('~^[0-9A-Fa-f]{12}$~', $teks) ? strtoupper($teks) : null;
    }

    /** Kode label buku (BK-000123; angka saja juga diterima). */
    public static function kodeBuku(string $teks): ?string
    {
        $teks = strtoupper(trim($teks));
        if (preg_match('~^BK-?(\d{1,9})$~', $teks, $m)) return PusEksemplar::kodeDari((int) $m[1]);
        return null;
    }

    public static function siswaDariKartu(string $kode): ?Student
    {
        return Student::with('kelas:id_kelas,nama_kelas')->get(['id_siswa', 'nama_siswa', 'id_kelas', 'status_siswa', 'foto_path', 'foto_diperbarui'])
            ->first(fn($s) => hash_equals($s->kodeKartu(), $kode));
    }

    /** Hasil pindai: siswa (dengan pinjaman aktifnya) atau eksemplar (dengan peminjaman aktifnya). */
    public static function pindai(string $teks): array
    {
        $teks = trim($teks);
        if ($kode = self::kodeBuku($teks)) {
            $e = PusEksemplar::with(['buku', 'pinjamAktif'])->where('kode', $kode)->first();
            if (!$e) self::tolak('kode', "Label {$kode} tidak tercatat di katalog.");
            if ($e->pinjamAktif) $e->pinjamAktif->load(self::relasiPinjam());
            return ['jenis' => 'BUKU', 'eksemplar' => self::bentukEksemplar($e) + ['judul' => $e->buku->judul, 'penulis' => $e->buku->penulis, 'id_buku' => $e->id_buku]];
        }
        if ($kode = self::kodeKartu($teks)) {
            $s = self::siswaDariKartu($kode);
            if (!$s) self::tolak('kode', 'Kartu pelajar ini tidak tercatat.');
            return ['jenis' => 'SISWA', 'peminjam' => self::bentukPeminjam('SISWA', $s->id_siswa)];
        }
        self::tolak('kode', 'Kode tidak dikenali. Pindai label buku (BK-…) atau QR kartu pelajar.');
    }

    private static function relasiPinjam(): array
    {
        return ['eksemplar:id,id_buku,kode', 'eksemplar.buku:id,judul,penulis', 'siswa:id_siswa,nama_siswa,id_kelas', 'guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas', 'pencatat:id,name', 'penerima:id,name'];
    }

    /** Data peminjam untuk layar sirkulasi: nama, kelas, batas, dan pinjaman aktif. */
    public static function bentukPeminjam(string $jenis, string $id): array
    {
        $aturan = PusAturan::sekarang();
        $kolom = ['SISWA' => 'id_siswa', 'GURU' => 'id_guru', 'KELAS' => 'id_kelas'][$jenis] ?? self::tolak('jenis', 'Jenis peminjam tidak dikenal.');
        $nama = null; $kelas = null; $foto = null; $aktif = true;
        if ($jenis === 'SISWA') {
            $s = Student::with('kelas:id_kelas,nama_kelas')->find($id) ?? self::tolak('id', 'Siswa tidak ditemukan.');
            $nama = $s->nama_siswa; $kelas = $s->kelas?->nama_kelas; $foto = $s->foto_url;
            $aktif = !$s->status_siswa || $s->status_siswa === 'aktif';
        } elseif ($jenis === 'GURU') {
            $nama = Teacher::where('id_guru', $id)->value('nama_guru') ?? self::tolak('id', 'Guru/staf tidak ditemukan.');
        } else {
            $k = Classes::find($id) ?? self::tolak('id', 'Kelas tidak ditemukan.');
            $nama = "Kelas {$k->nama_kelas}"; $kelas = $k->nama_kelas;
        }
        $pinjam = self::denganRelasi()->where('jenis', $jenis)->where($kolom, $id)->where('status', 'DIPINJAM')->orderBy('jatuh_tempo')->get();
        $hari = self::hariIni();
        return [
            'jenis' => $jenis, 'id' => $id, 'nama' => $nama, 'kelas' => $kelas, 'foto_url' => $foto, 'aktif' => $aktif,
            'maks' => match ($jenis) { 'SISWA' => $aturan->maks_siswa, 'GURU' => $aturan->maks_guru, default => null },
            'pinjam' => $pinjam->map(fn($p) => self::bentukPinjam($p, $hari))->values(),
            'hilang_menunggu' => PusPinjam::where('jenis', $jenis)->where($kolom, $id)->where('status', 'HILANG')->where('tindak_lanjut', 'MENUNGGU')->count(),
        ];
    }

    // ---------------------------------------------------------------- sirkulasi

    /** Pinjamkan beberapa eksemplar sekaligus kepada satu peminjam. */
    public static function pinjam(User $oleh, string $jenis, string $id, array $kode, ?string $jatuhTempo = null, ?string $catatan = null): array
    {
        $aturan = PusAturan::sekarang();
        $peminjam = self::bentukPeminjam($jenis, $id);
        if (!$peminjam['aktif']) self::tolak('id', 'Siswa ini tidak berstatus aktif.');
        $kode = array_values(array_unique(array_filter(array_map(fn($k) => self::kodeBuku((string) $k), $kode))));
        if (!$kode) self::tolak('kode', 'Pilih atau pindai minimal satu buku.');
        if ($peminjam['maks'] !== null && count($peminjam['pinjam']) + count($kode) > $peminjam['maks']) {
            $sisa = max(0, $peminjam['maks'] - count($peminjam['pinjam']));
            self::tolak('kode', "{$peminjam['nama']} sudah meminjam " . count($peminjam['pinjam']) . " buku; batasnya {$peminjam['maks']} (sisa {$sisa}). Kembalikan dulu buku sebelumnya.");
        }
        $hari = self::hariIni();
        $jt = $jatuhTempo ?: Carbon::parse($hari)->addDays($jenis === 'KELAS' ? $aturan->lama_pinjam_kelas : $aturan->lama_pinjam)->toDateString();
        if ($jt < $hari) self::tolak('jatuh_tempo', 'Tanggal kembali tidak boleh sebelum hari ini.');
        $idKelas = match ($jenis) {
            'KELAS' => $id,
            'SISWA' => Student::where('id_siswa', $id)->value('id_kelas'),
            default => null,
        };

        $baru = DB::transaction(function () use ($kode, $jenis, $id, $idKelas, $hari, $jt, $catatan, $oleh) {
            $hasil = [];
            foreach ($kode as $k) {
                $e = PusEksemplar::with('buku:id,judul,aktif')->where('kode', $k)->lockForUpdate()->first();
                if (!$e || !$e->buku?->aktif) self::tolak('kode', "Label {$k} tidak tercatat di katalog.");
                if (in_array($e->kondisi, ['HILANG', 'DITARIK'], true)) self::tolak('kode', "{$k} ({$e->buku->judul}) berstatus " . strtolower(PusEksemplar::KONDISI[$e->kondisi]) . '.');
                if (PusPinjam::where('id_eksemplar', $e->id)->where('status', 'DIPINJAM')->exists()) self::tolak('kode', "{$k} ({$e->buku->judul}) masih tercatat dipinjam. Catat pengembaliannya dulu.");
                $hasil[] = PusPinjam::create([
                    'id_eksemplar' => $e->id, 'jenis' => $jenis,
                    'id_siswa' => $jenis === 'SISWA' ? $id : null, 'id_guru' => $jenis === 'GURU' ? $id : null, 'id_kelas' => $idKelas,
                    'tgl_pinjam' => $hari, 'jatuh_tempo' => $jt, 'status' => 'DIPINJAM', 'catatan' => $catatan, 'dicatat_oleh' => $oleh->id,
                ]);
            }
            return $hasil;
        });
        return array_map(fn($p) => self::bentukPinjam($p->load(self::relasiPinjam()), $hari), $baru);
    }

    public static function kembali(User $oleh, PusPinjam $p, string $kondisi = 'BAIK', ?string $catatan = null): PusPinjam
    {
        if ($p->status !== 'DIPINJAM') self::tolak('id', 'Peminjaman ini sudah selesai.');
        DB::transaction(function () use ($oleh, $p, $kondisi, $catatan) {
            $p->update(['status' => 'KEMBALI', 'tgl_kembali' => self::hariIni(), 'kondisi_kembali' => $kondisi, 'diterima_oleh' => $oleh->id,
                'catatan' => $catatan !== null && $catatan !== '' ? $catatan : $p->catatan]);
            if ($kondisi === 'RUSAK') $p->eksemplar()->update(['kondisi' => 'RUSAK']);
        });
        return $p->fresh(self::relasiPinjam());
    }

    public static function perpanjang(PusPinjam $p): PusPinjam
    {
        $aturan = PusAturan::sekarang();
        if ($p->status !== 'DIPINJAM') self::tolak('id', 'Peminjaman ini sudah selesai.');
        if ($p->jenis !== 'KELAS' && $p->perpanjang >= $aturan->maks_perpanjang) {
            self::tolak('id', "Buku ini sudah diperpanjang {$p->perpanjang} kali (batas {$aturan->maks_perpanjang}). Kembalikan dulu, lalu pinjam lagi bila perlu.");
        }
        $lama = $p->jenis === 'KELAS' ? $aturan->lama_pinjam_kelas : $aturan->lama_pinjam;
        $dasar = max(self::hariIni(), $p->jatuh_tempo->toDateString());
        $p->update(['jatuh_tempo' => Carbon::parse($dasar)->addDays($lama)->toDateString(), 'perpanjang' => $p->perpanjang + 1]);
        return $p->fresh(self::relasiPinjam());
    }

    /** Buku hilang saat dipinjam, atau perbarui tindak lanjut buku yang sudah dicatat hilang. */
    public static function hilang(User $oleh, PusPinjam $p, string $tindak, ?string $catatan = null): PusPinjam
    {
        if (!in_array($p->status, ['DIPINJAM', 'HILANG'], true)) self::tolak('id', 'Buku ini sudah dikembalikan.');
        DB::transaction(function () use ($oleh, $p, $tindak, $catatan) {
            $p->update(['status' => 'HILANG', 'tgl_kembali' => $p->tgl_kembali ?? self::hariIni(), 'tindak_lanjut' => $tindak,
                'diterima_oleh' => $oleh->id, 'catatan' => $catatan !== null && $catatan !== '' ? $catatan : $p->catatan]);
            // Diganti: salinan pengganti memakai label yang sama dan kembali tersedia.
            $p->eksemplar()->update(['kondisi' => $tindak === 'DIGANTI' ? 'BAIK' : 'HILANG']);
        });
        return $p->fresh(self::relasiPinjam());
    }

    // ---------------------------------------------------------------- ringkasan & laporan

    public static function ringkasan(): array
    {
        $hari = self::hariIni();
        return [
            'judul' => PusBuku::where('aktif', true)->count(),
            'eksemplar' => PusEksemplar::whereHas('buku', fn($q) => $q->where('aktif', true))->whereNotIn('kondisi', ['HILANG', 'DITARIK'])->count(),
            'dipinjam' => PusPinjam::where('status', 'DIPINJAM')->count(),
            'terlambat' => PusPinjam::where('status', 'DIPINJAM')->where('jatuh_tempo', '<', $hari)->count(),
            'hari_ini' => PusPinjam::whereDate('tgl_pinjam', $hari)->count(),
            'kembali_hari_ini' => PusPinjam::where('status', 'KEMBALI')->whereDate('tgl_kembali', $hari)->count(),
            'hilang_menunggu' => PusPinjam::where('status', 'HILANG')->where('tindak_lanjut', 'MENUNGGU')->count(),
        ];
    }

    /** Laporan satu bulan (YYYY-MM): koleksi, sirkulasi per kelas & jenis, buku terlaris, keterlambatan, kehilangan. */
    public static function laporan(string $bulan): array
    {
        $awal = Carbon::parse("{$bulan}-01")->startOfMonth();
        $akhir = $awal->copy()->endOfMonth();
        $hari = self::hariIni();
        $pinjam = PusPinjam::with(['eksemplar:id,id_buku', 'eksemplar.buku:id,judul,penulis,kategori', 'kelas:id_kelas,nama_kelas'])
            ->whereBetween('tgl_pinjam', [$awal->toDateString(), $akhir->toDateString()])->get();

        $perKategori = PusBuku::where('aktif', true)->withCount(['eksemplar as jumlah' => fn($q) => $q->whereNotIn('kondisi', ['HILANG', 'DITARIK'])])
            ->get(['id', 'kategori'])->groupBy('kategori')
            ->map(fn($g, $k) => ['kategori' => $k, 'nama' => PusBuku::KATEGORI[$k] ?? $k, 'judul' => $g->count(), 'eksemplar' => (int) $g->sum('jumlah')])->values();
        $perKondisi = PusEksemplar::whereHas('buku', fn($q) => $q->where('aktif', true))->select('kondisi', DB::raw('count(*) as n'))->groupBy('kondisi')->pluck('n', 'kondisi');

        $perKelas = $pinjam->whereNotNull('id_kelas')->groupBy('id_kelas')->map(fn($g) => [
            'id_kelas' => $g->first()->id_kelas, 'kelas' => $g->first()->kelas?->nama_kelas ?? $g->first()->id_kelas,
            'siswa' => $g->where('jenis', 'SISWA')->count(), 'kelas_pinjam' => $g->where('jenis', 'KELAS')->count(),
            'peminjam' => $g->where('jenis', 'SISWA')->pluck('id_siswa')->unique()->count(),
        ])->sortBy('kelas', SORT_NATURAL)->values();

        $terlaris = $pinjam->where('jenis', '!=', 'KELAS')->groupBy(fn($p) => $p->eksemplar?->id_buku)->map(fn($g) => [
            'id_buku' => $g->first()->eksemplar?->id_buku, 'judul' => $g->first()->eksemplar?->buku?->judul, 'penulis' => $g->first()->eksemplar?->buku?->penulis, 'kali' => $g->count(),
        ])->sortByDesc('kali')->take(10)->values();

        $terlambat = self::denganRelasi()->where('status', 'DIPINJAM')->where('jatuh_tempo', '<', $hari)->orderBy('jatuh_tempo')->get()
            ->map(fn($p) => self::bentukPinjam($p, $hari))->values();
        $hilang = self::denganRelasi()->where('status', 'HILANG')
            ->where(fn($q) => $q->where('tindak_lanjut', 'MENUNGGU')->orWhereBetween('tgl_kembali', [$awal->toDateString(), $akhir->toDateString()]))
            ->orderByDesc('tgl_kembali')->get()->map(fn($p) => self::bentukPinjam($p, $hari))->values();

        return [
            'bulan' => $bulan,
            'koleksi' => ['judul' => PusBuku::where('aktif', true)->count(), 'per_kategori' => $perKategori, 'per_kondisi' => $perKondisi],
            'sirkulasi' => [
                'pinjam' => $pinjam->count(),
                'siswa' => $pinjam->where('jenis', 'SISWA')->count(),
                'guru' => $pinjam->where('jenis', 'GURU')->count(),
                'kelas' => $pinjam->where('jenis', 'KELAS')->count(),
                'peminjam_siswa' => $pinjam->where('jenis', 'SISWA')->pluck('id_siswa')->unique()->count(),
                'kembali' => PusPinjam::where('status', 'KEMBALI')->whereBetween('tgl_kembali', [$awal->toDateString(), $akhir->toDateString()])->count(),
                'kembali_terlambat' => PusPinjam::where('status', 'KEMBALI')->whereBetween('tgl_kembali', [$awal->toDateString(), $akhir->toDateString()])->whereColumn('tgl_kembali', '>', 'jatuh_tempo')->count(),
            ],
            'per_kelas' => $perKelas,
            'terlaris' => $terlaris,
            'terlambat' => $terlambat,
            'hilang' => $hilang,
        ];
    }

    /** Pinjaman yang menjadi tanggung jawab wali kelas: siswa kelas binaan dan pinjaman kelas. */
    public static function untukWali(User $u): array
    {
        $kelas = $u->kelasBinaan();
        if (!$kelas) return [];
        $hari = self::hariIni();
        return self::denganRelasi()->whereIn('id_kelas', $kelas)
            ->where(fn($q) => $q->where('status', 'DIPINJAM')->orWhere(fn($h) => $h->where('status', 'HILANG')->where('tindak_lanjut', 'MENUNGGU')))
            ->orderBy('jatuh_tempo')->get()->map(fn($p) => self::bentukPinjam($p, $hari))->values()->all();
    }

    /** Pinjaman milik guru/staf yang sedang masuk. */
    public static function untukGuru(User $u): array
    {
        if (!$u->id_guru) return [];
        $hari = self::hariIni();
        return self::denganRelasi()->where('jenis', 'GURU')->where('id_guru', $u->id_guru)->where('status', 'DIPINJAM')
            ->orderBy('jatuh_tempo')->get()->map(fn($p) => self::bentukPinjam($p, $hari))->values()->all();
    }

    /** Butir Perlu Tindakan (dipetakan NotifikasiService::perpustakaan). */
    public static function perhatian(User $u): array
    {
        $hari = self::hariIni();
        $butir = [];
        if (self::bolehKelola($u)) {
            $id = PusPinjam::where('status', 'DIPINJAM')->where('jatuh_tempo', '<', $hari)->pluck('id');
            if ($id->count()) $butir[] = ['jenis' => 'pustaka-terlambat', 'tingkat' => 'warning', 'kunci' => [$hari, $id->all()],
                'judul' => "{$id->count()} buku perpustakaan lewat tanggal kembali", 'pesan' => 'Ingatkan peminjam atau catat pengembaliannya.',
                'tautan' => '/dashboard/perpustakaan?tab=sirkulasi&status=TERLAMBAT', 'jumlah' => $id->count()];
            $h = PusPinjam::where('status', 'HILANG')->where('tindak_lanjut', 'MENUNGGU')->pluck('id');
            if ($h->count()) $butir[] = ['jenis' => 'pustaka-hilang', 'tingkat' => 'info', 'kunci' => [$h->all()],
                'judul' => "{$h->count()} buku hilang menunggu penggantian", 'pesan' => 'Catat bila sudah diganti atau dimaafkan.',
                'tautan' => '/dashboard/perpustakaan?tab=sirkulasi&status=HILANG', 'jumlah' => $h->count()];
        }
        if ($kelas = $u->kelasBinaan()) {
            $p = PusPinjam::whereIn('id_kelas', $kelas)->where('jenis', 'SISWA')->where('status', 'DIPINJAM')->where('jatuh_tempo', '<', $hari)->get(['id', 'id_siswa']);
            if ($p->count()) {
                $siswa = $p->pluck('id_siswa')->unique()->count();
                $butir[] = ['jenis' => 'pustaka-kelas', 'tingkat' => 'info', 'kunci' => [$hari, $p->pluck('id')->all()],
                    'judul' => "{$siswa} siswa kelas Anda terlambat mengembalikan buku", 'pesan' => "{$p->count()} buku perpustakaan lewat tanggal kembali.",
                    'tautan' => '/dashboard/perpustakaan?tab=kelas', 'jumlah' => $p->count()];
            }
        }
        $milik = collect(self::untukGuru($u))->where('terlambat', '>', 0);
        if ($milik->count()) $butir[] = ['jenis' => 'pustaka-saya', 'tingkat' => 'info', 'kunci' => [$hari, $milik->pluck('id')->all()],
            'judul' => "{$milik->count()} buku pinjaman Anda lewat tanggal kembali", 'pesan' => 'Kembalikan ke perpustakaan atau minta perpanjangan.',
            'tautan' => '/dashboard/perpustakaan?tab=saya', 'jumlah' => $milik->count()];
        return $butir;
    }
}
