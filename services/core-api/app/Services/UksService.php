<?php

namespace App\Services;

use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\TransPresensi;
use App\Models\UksKunjungan;
use App\Models\UksObat;
use App\Models\UksProfil;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * UKS (fitur D Tahap A). Petugas = pemegang submodul Administrasi UKS (kepala sekolah/admin selalu). Semua guru boleh
 * mencatat kunjungan siswa mana pun (petugas melengkapi); wali kelas melihat kunjungan dan profil kesehatan kelasnya.
 * Profil kesehatan rahasia: rincian hanya petugas dan wali kelas; pencatat kunjungan hanya melihat label peringatan
 * (alergi, kondisi, izin obat). Dipulangkan/dirujuk dikabarkan ke orang tua lewat WhatsApp di luar jam tenang.
 */
class UksService
{
    public const KODE = 'UKS';
    public const SERING = 3;
    public const SERING_HARI = 14;

    private static function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    public static function hariIni(): string
    {
        return now(config('app.zona_sekolah'))->toDateString();
    }

    public static function petugas(User $u): bool
    {
        return !$u->isPeninjau() && $u->bolehAdministrasi(self::KODE);
    }

    /** Boleh membuka halaman UKS: petugas, peninjau (rekap), dan semua guru. */
    public static function bolehLihat(User $u): bool
    {
        return $u->bolehAdministrasi(self::KODE) || $u->isGuru();
    }

    public static function bolehCatat(User $u): bool
    {
        return !$u->isPeninjau() && (self::petugas($u) || $u->isGuru());
    }

    public static function wali(User $u, ?string $idKelas): bool
    {
        return $idKelas && in_array($idKelas, $u->kelasBinaan(), true);
    }

    /** Rincian profil kesehatan & riwayat kunjungan siswa: petugas dan wali kelasnya. */
    public static function bolehProfil(User $u, Student $s): bool
    {
        return !$u->isPeninjau() && (self::petugas($u) || self::wali($u, $s->id_kelas));
    }

    public static function terlihat(User $u)
    {
        $q = UksKunjungan::query();
        if ($u->bolehAdministrasi(self::KODE)) return $q;
        return $q->where(fn($w) => $w->whereIn('id_kelas', $u->kelasBinaan() ?: ['-'])->orWhere('dicatat_oleh', $u->id));
    }

    public static function bolehUbah(User $u, UksKunjungan $k): bool
    {
        if ($u->isPeninjau()) return false;
        return self::petugas($u) || ($k->dicatat_oleh === $u->id && $k->tanggal?->toDateString() === self::hariIni());
    }

    /** Label peringatan untuk pencatat kunjungan (tanpa rincian lain). */
    public static function label(?UksProfil $p): array
    {
        return ['alergi' => $p?->alergi ?: null, 'kondisi' => $p?->kondisi ?: null, 'izin_obat' => (bool) $p?->izin_obat, 'ada_profil' => (bool) $p];
    }

    public static function profil(?UksProfil $p, bool $lengkap = true): ?array
    {
        if (!$p) return null;
        return [
            'golongan_darah' => $p->golongan_darah, 'alergi' => $p->alergi, 'kondisi' => $p->kondisi, 'obat_rutin' => $p->obat_rutin,
            'darurat_nama' => $p->darurat_nama, 'darurat_hubungan' => $p->darurat_hubungan, 'darurat_wa' => $p->darurat_wa,
            'izin_obat' => $p->izin_obat, 'izin_obat_pada' => $p->izin_obat_pada?->toIso8601String(),
            'status' => $p->status, 'nama_pengisi' => $p->nama_pengisi, 'diisi_pada' => $p->diisi_pada?->toIso8601String(),
            'diperiksa_pada' => $p->diperiksa_pada?->toIso8601String(), 'pemeriksa' => $p->pemeriksa?->name,
        ] + ($lengkap ? ['catatan_petugas' => $p->catatan_petugas] : []);
    }

    public static function bentuk(UksKunjungan $k, ?User $u = null): array
    {
        return [
            'id' => $k->id, 'id_siswa' => $k->id_siswa, 'nama_siswa' => $k->siswa?->nama_siswa, 'id_kelas' => $k->id_kelas, 'nama_kelas' => $k->kelas?->nama_kelas,
            'tanggal' => $k->tanggal?->toDateString(), 'jam' => $k->jam, 'keluhan_kategori' => $k->keluhan_kategori, 'keluhan' => $k->keluhan,
            'suhu' => $k->suhu, 'pemeriksaan' => $k->pemeriksaan, 'tindakan' => $k->tindakan, 'obat' => $k->obat, 'id_obat' => $k->id_obat, 'jumlah_obat' => $k->jumlah_obat, 'obat_konfirmasi_ortu' => $k->obat_konfirmasi_ortu,
            'hasil' => $k->hasil, 'rujukan' => $k->rujukan, 'dijemput' => $k->dijemput, 'presensi_sakit' => $k->presensi_sakit,
            'wa_status' => $k->wa_status, 'wa_pada' => $k->wa_pada?->toIso8601String(), 'nama_pencatat' => $k->nama_pencatat,
            'lengkap' => (bool) $k->dilengkapi_pada,
        ] + ($u ? ['boleh_ubah' => self::bolehUbah($u, $k)] : []);
    }

    /** Simpan kunjungan baru atau ubahan. `tandai_sakit` mencatat presensi harian Sakit bila dipulangkan/dirujuk. */
    public static function simpan(User $u, array $v, ?UksKunjungan $k = null): array
    {
        $s = $k?->siswa ?? Student::findOrFail($v['id_siswa']);
        $hari = self::hariIni();
        if ($v['tanggal'] > $hari) self::tolak('tanggal', 'Tanggal kunjungan tidak boleh di masa depan.');
        if ($v['tanggal'] === $hari && $v['jam'] > now(config('app.zona_sekolah'))->format('H:i')) self::tolak('jam', 'Jam kunjungan tidak boleh di masa depan.');
        $p = UksProfil::where('id_siswa', $s->id_siswa)->first();
        $obat = trim((string) ($v['obat'] ?? '')) ?: null;
        $idObat = $v['id_obat'] ?? null;
        $jmlObat = $idObat ? max(1, (int) ($v['jumlah_obat'] ?? 1)) : null;
        if ($idObat) {
            $stok = UksObat::find($idObat);
            if (!$stok || (!$stok->aktif && $k?->id_obat !== (int) $idObat)) self::tolak('id_obat', 'Obat tidak ditemukan atau nonaktif.');
            if (!$obat) $obat = "{$stok->nama} {$jmlObat} {$stok->satuan}";
        }
        if ($obat && !$p?->izin_obat && empty($v['obat_konfirmasi_ortu'])) {
            self::tolak('obat_konfirmasi_ortu', 'Orang tua belum memberi izin obat umum. Hubungi orang tua dulu, lalu centang "Sudah dikonfirmasi orang tua".');
        }
        if ($v['hasil'] === 'RUJUK' && !trim((string) ($v['rujukan'] ?? ''))) self::tolak('rujukan', 'Tulis tempat rujukan (mis. Puskesmas).');

        $data = [
            'tanggal' => $v['tanggal'], 'jam' => $v['jam'], 'keluhan_kategori' => $v['keluhan_kategori'], 'keluhan' => trim($v['keluhan']),
            'suhu' => $v['suhu'] ?? null, 'pemeriksaan' => $v['pemeriksaan'] ?? null, 'tindakan' => $v['tindakan'] ?? null, 'obat' => $obat,
            'id_obat' => $idObat, 'jumlah_obat' => $jmlObat,
            'obat_konfirmasi_ortu' => $obat && !$p?->izin_obat ? (bool) ($v['obat_konfirmasi_ortu'] ?? false) : false,
            'hasil' => $v['hasil'], 'rujukan' => $v['hasil'] === 'RUJUK' ? trim((string) $v['rujukan']) : null,
            'dijemput' => in_array($v['hasil'], UksKunjungan::HASIL_KABARI, true) ? (trim((string) ($v['dijemput'] ?? '')) ?: null) : null,
        ] + (self::petugas($u) ? ['dilengkapi_oleh' => $u->id, 'dilengkapi_pada' => now()] : []);

        // Simpan kunjungan dan sesuaikan stok obat dalam satu transaksi (stok tidak boleh negatif)
        $lamaObat = $k?->id_obat;
        $lamaJumlah = $k?->jumlah_obat;
        $k = DB::transaction(function () use ($u, $s, $data, $k, $lamaObat, $lamaJumlah) {
            if ($k) {
                $k->update($data);
            } else {
                $idPeriode = RiwayatRombel::periodeAktif();
                $k = UksKunjungan::create($data + [
                    'id_siswa' => $s->id_siswa, 'id_kelas' => RiwayatRombel::kelasSiswa($s->id_siswa, $idPeriode) ?? $s->id_kelas, 'id_periode' => $idPeriode,
                    'dicatat_oleh' => $u->id, 'nama_pencatat' => $u->name,
                ]);
            }
            UksObatService::sesuaikanKunjungan($u, $k->fresh(['siswa']), $lamaObat, $lamaJumlah);
            return $k;
        });

        $presensi = null;
        if (!empty($v['tandai_sakit']) && in_array($k->hasil, UksKunjungan::HASIL_KABARI, true) && !$k->presensi_sakit) {
            $presensi = self::presensiSakit($k, $u);
        }
        $wa = null;
        if (in_array($k->hasil, UksKunjungan::HASIL_KABARI, true) && $k->wa_status !== 'TERKIRIM' && ($v['kabari'] ?? true)) {
            $wa = self::kabari($k->fresh(), $u, !empty($v['kirim_otomatis']));
        }
        return ['kunjungan' => $k->fresh(), 'presensi' => $presensi, 'wa' => $wa];
    }

    /**
     * Presensi harian Sakit untuk hari kunjungan: dibuat bila belum ada, atau Hadir diubah menjadi Sakit.
     * Izin/Alpa/Sakit yang sudah dicatat tidak diubah. Keterangan tanpa isi keluhan (rahasia kesehatan).
     */
    public static function presensiSakit(UksKunjungan $k, User $u): array
    {
        $ket = 'Pulang sakit (UKS) pukul ' . str_replace(':', '.', $k->jam);
        $row = TransPresensi::where('id_siswa', $k->id_siswa)->whereDate('tanggal', $k->tanggal)->first();
        try {
            if (!$row) {
                TransPresensi::create(['id_presensi' => 'PRS-' . Str::uuid(), 'tanggal' => $k->tanggal->toDateString(), 'id_siswa' => $k->id_siswa,
                    'id_kelas' => $k->id_kelas, 'id_periode' => $k->id_periode ?? RiwayatRombel::periodeAktif(), 'status_kehadiran' => 'SAKIT',
                    'keterangan' => $ket, 'sumber' => 'UKS', 'dicatat_oleh' => $u->id]);
            } elseif ($row->status_kehadiran === 'HADIR') {
                $row->update(['status_kehadiran' => 'SAKIT', 'keterangan' => $ket, 'sumber' => 'UKS', 'dicatat_oleh' => $u->id]);
            } else {
                return ['dicatat' => false, 'pesan' => 'Presensi hari itu sudah ' . ucfirst(strtolower($row->status_kehadiran)) . '; tidak diubah.'];
            }
        } catch (\Throwable $e) {
            return ['dicatat' => false, 'pesan' => 'Presensi tidak dapat diubah: ' . $e->getMessage()];
        }
        $k->update(['presensi_sakit' => true]);
        return ['dicatat' => true, 'pesan' => 'Presensi harian dicatat Sakit.'];
    }

    public static function kontak(Student $s): array
    {
        $s->loadMissing(['ortu:id_ortu,nama_ayah,nama_ibu,no_wa', 'wali:id_wali,nama_wali,no_wa']);
        $p = UksProfil::where('id_siswa', $s->id_siswa)->first();
        $nomor = $s->ortu?->no_wa ?: ($s->wali?->no_wa ?: ($p?->darurat_wa ?: $s->no_wa));
        $nama = $s->ortu?->nama_ayah ?: ($s->ortu?->nama_ibu ?: ($s->wali?->nama_wali ?: $p?->darurat_nama));
        return ['nama_ortu' => $nama, 'no_wa' => $nomor];
    }

    public static function pesan(UksKunjungan $k, array $kontak, ?string $oleh = null): string
    {
        $sekolah = SchoolSetting::first()?->nama_sekolah ?: 'sekolah';
        $s = $k->siswa;
        $sapaan = $kontak['nama_ortu'] ? "Bapak/Ibu {$kontak['nama_ortu']}" : "Bapak/Ibu Orang Tua/Wali dari {$s?->nama_siswa}";
        $tanggal = $k->tanggal?->copy()->locale('id')->translatedFormat('l, j F Y');
        $hasil = $k->hasil === 'RUJUK' ? "dirujuk ke {$k->rujukan}" : 'dipulangkan untuk beristirahat di rumah';
        return "Selamat pagi/siang {$sapaan},\n\n"
            . "Kami dari *{$sekolah}* (UKS) mengabarkan bahwa ananda *{$s?->nama_siswa}* pada {$tanggal} pukul " . str_replace(':', '.', $k->jam)
            . " datang ke UKS dengan keluhan: " . (UksKunjungan::KELUHAN[$k->keluhan_kategori] ?? $k->keluhan_kategori) . ".\n"
            . ($k->tindakan ? "🩹 Penanganan: {$k->tindakan}\n" : '')
            . ($k->obat ? "💊 Obat: {$k->obat}\n" : '')
            . "🏥 Ananda {$hasil}." . ($k->dijemput ? " Dijemput oleh: {$k->dijemput}." : '') . "\n\n"
            . "Rincian dapat dilihat di Portal → tab Kesehatan. Semoga ananda lekas sembuh.\n\n"
            . "Salam,\n*" . ($oleh ?: 'Petugas UKS') . '*';
    }

    /** Kabari orang tua: kirim otomatis bila WA API aktif dan di luar jam tenang; selain itu siapkan tautan wa.me. */
    public static function kabari(UksKunjungan $k, User $u, bool $kirim = true): array
    {
        $kontak = self::kontak($k->siswa);
        $pesan = self::pesan($k, $kontak, $u->name);
        $jendela = PengumumanWaService::jendela();
        $tautan = $kontak['no_wa'] ? 'https://wa.me/' . WhatsAppService::formatNomor($kontak['no_wa']) . '?text=' . rawurlencode($pesan) : null;
        if (!$kontak['no_wa']) $status = 'TANPA_NOMOR';
        elseif ($jendela['tenang']) $status = 'TENANG';
        else {
            $hasil = $kirim ? (new WhatsAppService())->kirim([['target' => $kontak['no_wa'], 'message' => $pesan]]) : ['sent' => false];
            $status = ($hasil['sent'] ?? false) ? 'TERKIRIM' : 'SIAP';
        }
        $k->update(['wa_status' => $status, 'wa_pada' => $status === 'TERKIRIM' ? now() : $k->wa_pada]);
        $ket = [
            'TERKIRIM' => 'Pesan WhatsApp terkirim ke orang tua.',
            'SIAP' => 'Tekan Kirim WA untuk mengabari orang tua.',
            'TENANG' => $jendela['keterangan'],
            'TANPA_NOMOR' => 'Nomor WhatsApp orang tua belum ada. Kabari lewat telepon atau lengkapi kontak darurat.',
        ][$status];
        return ['status' => $status, 'tautan' => $status === 'TANPA_NOMOR' ? null : $tautan, 'pesan' => $pesan, 'keterangan' => $ket, 'nama_ortu' => $kontak['nama_ortu']];
    }

    /** Simpan profil kesehatan (dari portal: menunggu diperiksa; oleh petugas: langsung diperiksa). */
    public static function simpanProfil(User $u, Student $s, array $v): UksProfil
    {
        $p = UksProfil::firstOrNew(['id_siswa' => $s->id_siswa]);
        $izinLama = (bool) $p->izin_obat;
        $p->fill(collect($v)->only(['golongan_darah', 'alergi', 'kondisi', 'obat_rutin', 'darurat_nama', 'darurat_hubungan', 'darurat_wa'])
            ->map(fn($x) => is_string($x) ? (trim($x) ?: null) : $x)->all());
        if (array_key_exists('izin_obat', $v) && (bool) $v['izin_obat'] !== $izinLama) {
            $p->fill(['izin_obat' => (bool) $v['izin_obat'], 'izin_obat_oleh' => $u->id, 'izin_obat_pada' => now()]);
        }
        $p->fill(['diisi_oleh' => $u->id, 'nama_pengisi' => $u->name, 'diisi_pada' => now()]);
        if (self::petugas($u)) $p->fill(['status' => 'DIPERIKSA', 'diperiksa_oleh' => $u->id, 'diperiksa_pada' => now()] + (array_key_exists('catatan_petugas', $v) ? ['catatan_petugas' => $v['catatan_petugas']] : []));
        else $p->fill(['status' => 'MENUNGGU', 'diperiksa_oleh' => null, 'diperiksa_pada' => null]);
        $p->save();
        return $p->fresh();
    }

    /** Data tab Kesehatan portal: profil milik keluarga dan kunjungan UKS (semester aktif atau 180 hari terakhir). */
    public static function untukSiswa(User $u, Student $s): array
    {
        $p = UksProfil::with('pemeriksa:id,name')->where('id_siswa', $s->id_siswa)->first();
        $mulai = optional(\App\Models\MasterPeriode::find(RiwayatRombel::periodeAktif()))->rentang()[0] ?? null;
        $mulai = $mulai ? Carbon::parse($mulai)->toDateString() : Carbon::parse(self::hariIni())->subDays(180)->toDateString();
        $kunjungan = UksKunjungan::with(['siswa:id_siswa,nama_siswa', 'kelas:id_kelas,nama_kelas'])->where('id_siswa', $s->id_siswa)
            ->where('tanggal', '>=', $mulai)->orderByDesc('tanggal')->orderByDesc('jam')->get()
            ->map(fn($k) => collect(self::bentuk($k))->except(['wa_status', 'wa_pada', 'lengkap', 'obat_konfirmasi_ortu', 'id_obat', 'jumlah_obat'])->all())->values();
        return ['data' => [
            'profil' => self::profil($p, false), 'kunjungan' => $kunjungan, 'mulai' => $mulai,
            'pemeriksaan' => UksPemeriksaanService::untukSiswa($s), 'status_gizi' => \App\Support\WhoImtU::STATUS,
            'boleh_ubah' => $u->isPortal(), 'golongan' => collect(UksProfil::GOLONGAN)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values(),
            'keluhan' => UksKunjungan::KELUHAN, 'hasil' => UksKunjungan::HASIL,
        ]];
    }

    /** Siswa dengan kunjungan >= SERING dalam SERING_HARI hari terakhir (perlu perhatian, bukan peringkat). */
    public static function sering(?array $idKelas = null): array
    {
        $mulai = Carbon::parse(self::hariIni())->subDays(self::SERING_HARI - 1)->toDateString();
        return UksKunjungan::where('tanggal', '>=', $mulai)->when($idKelas !== null, fn($q) => $q->whereIn('id_kelas', $idKelas ?: ['-']))
            ->selectRaw('id_siswa, count(*) as n')->groupBy('id_siswa')->havingRaw('count(*) >= ?', [self::SERING])->pluck('n', 'id_siswa')->all();
    }

    public static function rekap(string $bulan, ?array $idKelas = null): array
    {
        $awal = Carbon::parse("{$bulan}-01")->startOfMonth();
        $q = UksKunjungan::with(['kelas:id_kelas,nama_kelas'])->whereBetween('tanggal', [$awal->toDateString(), $awal->copy()->endOfMonth()->toDateString()])
            ->when($idKelas !== null, fn($w) => $w->whereIn('id_kelas', $idKelas ?: ['-']));
        $d = $q->get();
        $hitung = fn(array $daftar, string $kolom) => collect($daftar)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n, 'jumlah' => $d->where($kolom, $k)->count()])->values()->all();
        return [
            'bulan' => $bulan, 'jumlah' => $d->count(), 'siswa' => $d->pluck('id_siswa')->unique()->count(),
            'obat' => $d->whereNotNull('obat')->count(), 'presensi_sakit' => $d->where('presensi_sakit', true)->count(),
            'per_keluhan' => $hitung(UksKunjungan::KELUHAN, 'keluhan_kategori'), 'per_hasil' => $hitung(UksKunjungan::HASIL, 'hasil'),
            'per_kelas' => $d->groupBy(fn($k) => $k->kelas?->nama_kelas ?? '-')->map(fn($g, $n) => ['kelas' => $n, 'jumlah' => $g->count(),
                'pulang' => $g->whereIn('hasil', UksKunjungan::HASIL_KABARI)->count()])->sortBy('kelas', SORT_NATURAL)->values()->all(),
            'per_tanggal' => $d->groupBy(fn($k) => $k->tanggal->toDateString())->map->count()->sortKeys()->all(),
        ];
    }

    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau()) return [];
        $hari = self::hariIni();
        $butir = [];
        $petugas = self::petugas($u);
        if ($petugas) {
            $profil = UksProfil::where('status', 'MENUNGGU')->pluck('id');
            if ($profil->count()) $butir[] = ['jenis' => 'uks-profil', 'tingkat' => 'info', 'kunci' => [$profil->all()],
                'judul' => "{$profil->count()} profil kesehatan menunggu diperiksa", 'pesan' => 'Diisi orang tua dari portal. Periksa alergi dan kondisi yang perlu diperhatikan.',
                'tautan' => '/dashboard/uks?tab=profil', 'jumlah' => $profil->count()];
            $lengkapi = UksKunjungan::whereNull('dilengkapi_pada')->where('tanggal', '>=', Carbon::parse($hari)->subDays(13)->toDateString())->pluck('id');
            if ($lengkapi->count()) $butir[] = ['jenis' => 'uks-lengkapi', 'tingkat' => 'info', 'kunci' => [$lengkapi->all()],
                'judul' => "{$lengkapi->count()} kunjungan UKS dicatat guru perlu dilengkapi", 'pesan' => 'Lengkapi pemeriksaan dan tindakan.',
                'tautan' => '/dashboard/uks', 'jumlah' => $lengkapi->count()];
        }
        $kelas = $petugas ? null : $u->kelasBinaan();
        if ($petugas || $kelas) {
            $sering = self::sering($kelas);
            if ($sering) $butir[] = ['jenis' => 'uks-sering', 'tingkat' => 'warning', 'kunci' => [$hari, array_keys($sering)],
                'judul' => count($sering) . ' siswa ' . ($petugas ? '' : 'kelas Anda ') . 'sering ke UKS', 'pesan' => self::SERING . ' kunjungan atau lebih dalam ' . self::SERING_HARI . ' hari. Pertimbangkan menghubungi orang tua.',
                'tautan' => '/dashboard/uks?tab=rekap', 'jumlah' => count($sering)];
        }
        return $butir;
    }
}
