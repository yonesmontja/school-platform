<?php

namespace App\Services;

use App\Models\HariLibur;
use App\Models\KehadiranStaf;
use App\Models\KehadiranStafAturan;
use App\Models\SchoolSetting;
use App\Models\Teacher;
use App\Models\User;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Kehadiran guru & staf (roadmap baris 40, Tahap A): siapa yang wajib presensi, hari kerja, pencatatan Hadir/Pulang
 * dari HP (jarak ke sekolah, bukan koordinat), status otomatis, ringkasan harian, dan rekap bulanan.
 *
 * Hak akses: setiap akun guru, kepala sekolah, dan operator mencatat kehadirannya sendiri. Melihat seluruh staf:
 * pengelola (admin, kepala sekolah, peninjau) dan pemegang submodul Kepegawaian. Mengoreksi/mencatat manual:
 * kepala sekolah dan pemegang submodul Kepegawaian. Meninjau presensi di luar radius: kepala sekolah.
 * Aturan (lokasi, radius, jam kerja): admin dan kepala sekolah.
 */
class KehadiranStafService
{
    public const PERAN = ['kepsek', 'guru', 'operator'];
    public const LABEL = [
        'HADIR' => 'Hadir', 'TERLAMBAT' => 'Terlambat', 'IZIN' => 'Izin', 'SAKIT' => 'Sakit', 'CUTI' => 'Cuti', 'DINAS_LUAR' => 'Dinas luar',
        'TANPA_KETERANGAN' => 'Tanpa keterangan', 'BELUM' => 'Belum presensi', 'LIBUR' => 'Bukan hari kerja',
    ];
    public const WARNA = [
        'HADIR' => 'success', 'TERLAMBAT' => 'warning', 'IZIN' => 'info', 'SAKIT' => 'info', 'CUTI' => 'info', 'DINAS_LUAR' => 'primary',
        'TANPA_KETERANGAN' => 'danger', 'BELUM' => 'secondary', 'LIBUR' => 'light',
    ];
    /** Kelonggaran jarak dari akurasi GPS yang dilaporkan HP (maks. meter). */
    private const LONGGAR_AKURASI = 50;
    /** Jam yang dicatat HP saat offline diterima bila tidak lebih tua dari ini (jam). */
    private const BATAS_OFFLINE_JAM = 18;

    public static function zona(): string
    {
        return config('app.zona_sekolah');
    }

    public static function sekarang(): Carbon
    {
        return now(self::zona());
    }

    // ============================== HAK AKSES ==============================
    public static function wajib(User $u): bool
    {
        return $u->aktif && in_array($u->role, self::PERAN, true);
    }

    public static function bolehLihat(User $u): bool
    {
        return $u->isPengelola() || $u->bolehAdministrasi('KEPEGAWAIAN');
    }

    public static function bolehKelola(User $u): bool
    {
        return $u->isKepsek() || (($u->isGuru() || $u->isOperator()) && $u->bolehAdministrasi('KEPEGAWAIAN'));
    }

    public static function bolehTinjau(User $u): bool
    {
        return $u->isKepsek();
    }

    public static function bolehAturan(User $u): bool
    {
        return $u->isAdmin() || $u->isKepsek();
    }

    // ============================== STAF ==============================
    /** Akun aktif yang wajib presensi, beserta nama tampilan & jabatan; diurutkan kepala sekolah, guru, operator. */
    public static function staf(): Collection
    {
        $users = User::where('aktif', true)->whereIn('role', self::PERAN)->get(['id', 'name', 'role', 'id_guru']);
        $guru = Teacher::whereIn('id_guru', $users->pluck('id_guru')->filter())->get(['id_guru', 'nama_guru', 'nip_nik'])->keyBy('id_guru');
        $kepsek = SchoolSetting::query()->value('nama_kepsek');
        $urut = ['kepsek' => 0, 'guru' => 1, 'operator' => 2];
        return $users->map(fn($u) => [
            'id_user' => $u->id,
            'nama' => $u->role === 'kepsek' ? ($kepsek ?: ($guru[$u->id_guru]->nama_guru ?? $u->name)) : ($guru[$u->id_guru]->nama_guru ?? $u->name),
            'jabatan' => ['kepsek' => 'Kepala Sekolah', 'guru' => 'Guru', 'operator' => 'Operator/Tata Usaha'][$u->role],
            'role' => $u->role,
            'id_guru' => $u->id_guru,
            'nip_nik' => $guru[$u->id_guru]->nip_nik ?? null,
        ])->sortBy([fn($a, $b) => $urut[$a['role']] <=> $urut[$b['role']], fn($a, $b) => strcasecmp($a['nama'], $b['nama'])])->values();
    }

    // ============================== HARI KERJA ==============================
    /** Alasan tanggal itu bukan hari kerja staf (Minggu, libur Kaldik/Hari Libur, atau hari tanpa jam kerja), null bila hari kerja. */
    public static function bukanHariKerja(CarbonInterface $tgl, KehadiranStafAturan $aturan): ?string
    {
        if ($tgl->isSunday()) return 'Hari Minggu';
        if ($libur = HariLibur::namaPada($tgl)) return $libur;
        if (!$aturan->jamHari($tgl->dayOfWeekIso)) return 'Tidak ada jam kerja pada hari ' . $tgl->copy()->locale('id')->translatedFormat('l');
        return null;
    }

    private static function menit(?string $jam): ?int
    {
        if (!$jam || !preg_match('/^(\d{1,2}):(\d{2})/', $jam, $m)) return null;
        return (int) $m[1] * 60 + (int) $m[2];
    }

    // ============================== STATUS ==============================
    /**
     * Status satu staf pada satu tanggal. $k boleh null (tidak ada catatan).
     * @return array{kode: string, label: string, warna: string, terlambat_menit: int, pulang_cepat: bool, belum_pulang: bool}|null
     *   null untuk tanggal yang belum tiba.
     */
    public static function status(?KehadiranStaf $k, string $tanggal, KehadiranStafAturan $aturan, ?Carbon $sekarang = null): ?array
    {
        $sekarang ??= self::sekarang();
        $hariIni = $sekarang->toDateString();
        if ($tanggal > $hariIni) return null;
        $tgl = Carbon::parse($tanggal, self::zona());
        $jam = $aturan->jamHari($tgl->dayOfWeekIso);
        $hasil = fn(string $kode, array $lain = []) => $lain + ['kode' => $kode, 'label' => self::LABEL[$kode], 'warna' => self::WARNA[$kode],
            'terlambat_menit' => 0, 'pulang_cepat' => false, 'belum_pulang' => false];

        if ($k?->keterangan_status) return $hasil($k->keterangan_status);
        if ($k?->jam_masuk && $k->tinjauan !== 'DITOLAK') {
            $jadwalMasuk = self::menit($k->jadwal_masuk ?? $jam['masuk'] ?? null);
            $jadwalPulang = self::menit($k->jadwal_pulang ?? $jam['pulang'] ?? null);
            $toleransi = $k->toleransi_menit ?? $aturan->toleransi_menit;
            $lewat = $jadwalMasuk !== null ? max(0, self::menit($k->jam_masuk) - $jadwalMasuk) : 0;
            $terlambat = $lewat > $toleransi;
            $pulangCepat = $k->jam_pulang && $jadwalPulang !== null && self::menit($k->jam_pulang) < $jadwalPulang;
            $belumPulang = !$k->jam_pulang && ($tanggal < $hariIni || ($jadwalPulang !== null && $sekarang->hour * 60 + $sekarang->minute >= $jadwalPulang));
            return $hasil($terlambat ? 'TERLAMBAT' : 'HADIR', ['terlambat_menit' => $terlambat ? $lewat : 0, 'pulang_cepat' => (bool) $pulangCepat, 'belum_pulang' => $belumPulang]);
        }
        if (self::bukanHariKerja($tgl, $aturan)) return $hasil('LIBUR');
        if ($k?->tinjauan === 'DITOLAK') return $hasil('TANPA_KETERANGAN', ['label' => 'Tanpa keterangan (presensi ditolak)']);
        if ($tanggal === $hariIni && $sekarang->hour * 60 + $sekarang->minute < (self::menit($jam['pulang'] ?? null) ?? 24 * 60)) return $hasil('BELUM');
        return $hasil('TANPA_KETERANGAN');
    }

    /** Bentuk satu catatan untuk API (tanpa koordinat — memang tidak disimpan). */
    public static function bentuk(?KehadiranStaf $k): ?array
    {
        if (!$k) return null;
        return [
            'id' => $k->id, 'tanggal' => $k->tanggal->format('Y-m-d'),
            'jam_masuk' => $k->jam_masuk ? substr($k->jam_masuk, 0, 5) : null, 'jam_pulang' => $k->jam_pulang ? substr($k->jam_pulang, 0, 5) : null,
            'jadwal_masuk' => $k->jadwal_masuk, 'jadwal_pulang' => $k->jadwal_pulang,
            'lokasi_masuk' => $k->lokasi_masuk, 'lokasi_pulang' => $k->lokasi_pulang, 'jarak_masuk' => $k->jarak_masuk, 'jarak_pulang' => $k->jarak_pulang,
            'akurasi_masuk' => $k->akurasi_masuk, 'akurasi_pulang' => $k->akurasi_pulang,
            'offline_masuk' => $k->offline_masuk, 'offline_pulang' => $k->offline_pulang,
            'keterangan_status' => $k->keterangan_status, 'keterangan' => $k->keterangan, 'sumber' => $k->sumber,
            'perlu_tinjau' => $k->perlu_tinjau, 'tinjauan' => $k->tinjauan, 'catatan_tinjauan' => $k->catatan_tinjauan,
        ];
    }

    // ============================== MENCATAT ==============================
    /** Jarak dua titik (meter), rumus haversine. */
    public static function jarak(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        $r = 6371000;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
        return (int) round(2 * $r * asin(min(1, sqrt($a))));
    }

    /** [lokasi DALAM|LUAR|TANPA|null, jarak, akurasi]: null bila lokasi sekolah belum diatur (tidak dicek). */
    private static function nilaiLokasi(KehadiranStafAturan $aturan, ?float $lat, ?float $lng, ?float $akurasi): array
    {
        $akurasi = $akurasi !== null ? (int) round($akurasi) : null;
        if (!$aturan->lokasiDiatur()) return [null, null, $akurasi];
        if ($lat === null || $lng === null) return ['TANPA', null, null];
        $jarak = self::jarak($aturan->lintang, $aturan->bujur, $lat, $lng);
        $longgar = min($akurasi ?? 0, self::LONGGAR_AKURASI);
        return [$jarak <= $aturan->radius_m + $longgar ? 'DALAM' : 'LUAR', $jarak, $akurasi];
    }

    /**
     * Waktu presensi: sekarang, atau jam yang dicatat HP saat offline (diterima bila tidak di masa depan dan
     * tidak lebih tua dari BATAS_OFFLINE_JAM). @return array{0: Carbon, 1: bool offline}
     */
    public static function waktu(?string $waktuKlien, ?Carbon $sekarang = null): array
    {
        $sekarang ??= self::sekarang();
        if (!$waktuKlien) return [$sekarang, false];
        try {
            $w = Carbon::parse($waktuKlien)->setTimezone(self::zona());
        } catch (\Throwable) {
            return [$sekarang, false];
        }
        if ($w->gt($sekarang->copy()->addMinutes(2)) || $w->lt($sekarang->copy()->subHours(self::BATAS_OFFLINE_JAM))) return [$sekarang, false];
        // Terkirim dalam 2 menit dianggap langsung (bukan antrean offline)
        return [$w->min($sekarang), $sekarang->diffInSeconds($w, true) > 120];
    }

    /**
     * Catat Hadir (MASUK) atau Pulang (PULANG) milik akun sendiri.
     * @throws \Symfony\Component\HttpKernel\Exception\HttpException
     */
    public static function catat(User $u, string $aksi, ?float $lat, ?float $lng, ?float $akurasi, ?string $waktuKlien): KehadiranStaf
    {
        abort_unless(self::wajib($u), 403, 'Presensi kehadiran staf untuk akun guru, kepala sekolah, dan operator.');
        $aturan = KehadiranStafAturan::sekarang();
        [$w, $offline] = self::waktu($waktuKlien);
        $tanggal = $w->toDateString();
        $jamTeks = $w->format('H:i:s');
        [$lokasi, $jarak, $akurasiBulat] = self::nilaiLokasi($aturan, $lat, $lng, $akurasi);

        $k = KehadiranStaf::firstOrNew(['id_user' => $u->id, 'tanggal' => $tanggal]);
        abort_if($k->keterangan_status, 422, 'Hari ini Anda tercatat ' . mb_strtolower(KehadiranStaf::KETERANGAN[$k->keterangan_status] ?? $k->keterangan_status) . '. Hubungi kepala sekolah bila ternyata hadir.');

        if ($aksi === 'MASUK') {
            abort_if($k->jam_masuk, 422, 'Anda sudah presensi masuk pukul ' . substr($k->jam_masuk, 0, 5) . '.');
            $jam = $aturan->jamHari($w->dayOfWeekIso);
            $k->fill([
                'jam_masuk' => $jamTeks, 'jadwal_masuk' => $jam['masuk'] ?? null, 'jadwal_pulang' => $jam['pulang'] ?? null,
                'toleransi_menit' => $aturan->toleransi_menit, 'lokasi_masuk' => $lokasi, 'jarak_masuk' => $jarak, 'akurasi_masuk' => $akurasiBulat,
                'offline_masuk' => $offline, 'sumber' => 'MANDIRI',
            ]);
        } else {
            abort_unless($k->jam_masuk, 422, 'Belum ada presensi masuk hari ini. Tekan Hadir dulu.');
            abort_if($jamTeks < $k->jam_masuk, 422, 'Jam pulang tidak boleh sebelum jam masuk.');
            $k->fill(['jam_pulang' => $jamTeks, 'lokasi_pulang' => $lokasi, 'jarak_pulang' => $jarak, 'akurasi_pulang' => $akurasiBulat, 'offline_pulang' => $offline]);
        }
        $luar = in_array($k->lokasi_masuk, ['LUAR', 'TANPA'], true) || in_array($k->lokasi_pulang, ['LUAR', 'TANPA'], true);
        $k->perlu_tinjau = ($luar && !$k->tinjauan) || (bool) $k->perlu_tinjau;
        $k->save();
        return $k;
    }

    // ============================== RINGKASAN ==============================
    /** Seluruh staf pada satu tanggal: status, catatan, dan hitungan per status. */
    public static function harian(string $tanggal): array
    {
        $aturan = KehadiranStafAturan::sekarang();
        $sekarang = self::sekarang();
        $staf = self::staf();
        $catatan = KehadiranStaf::where('tanggal', $tanggal)->get()->keyBy('id_user');
        $baris = $staf->map(fn($s) => $s + [
            'catatan' => self::bentuk($catatan[$s['id_user']] ?? null),
            'status' => self::status($catatan[$s['id_user']] ?? null, $tanggal, $aturan, $sekarang),
        ])->values();
        $hitung = $baris->groupBy(fn($b) => $b['status']['kode'] ?? 'AKAN')->map->count();
        return [
            'tanggal' => $tanggal,
            'bukan_hari_kerja' => self::bukanHariKerja(Carbon::parse($tanggal, self::zona()), $aturan),
            'jadwal' => $aturan->jamHari(Carbon::parse($tanggal, self::zona())->dayOfWeekIso),
            'staf' => $baris,
            'hitung' => $hitung,
            'perlu_tinjau' => $baris->filter(fn($b) => ($b['catatan']['perlu_tinjau'] ?? false) && !($b['catatan']['tinjauan'] ?? null))->count(),
        ];
    }

    /**
     * Rekap satu bulan (YYYY-MM): per staf jumlah tiap status, menit terlambat, pulang cepat, persentase hadir,
     * dan kode status harian untuk lembar ekspor.
     */
    public static function rekap(string $bulan): array
    {
        $aturan = KehadiranStafAturan::sekarang();
        $sekarang = self::sekarang();
        $awal = Carbon::createFromFormat('Y-m-d', "{$bulan}-01", self::zona())->startOfDay();
        $akhir = $awal->copy()->endOfMonth();
        $hari = [];
        for ($d = $awal->copy(); $d->lte($akhir); $d->addDay()) {
            $hari[] = ['tanggal' => $d->toDateString(), 'hari' => $d->dayOfWeekIso, 'bukan_hari_kerja' => self::bukanHariKerja($d, $aturan)];
        }
        $staf = self::staf();
        $catatan = KehadiranStaf::whereBetween('tanggal', [$awal->toDateString(), $akhir->toDateString()])->get()
            ->groupBy('id_user')->map(fn($g) => $g->keyBy(fn($k) => $k->tanggal->format('Y-m-d')));
        $baris = $staf->map(function ($s) use ($hari, $catatan, $aturan, $sekarang) {
            $milik = $catatan[$s['id_user']] ?? collect();
            $harian = [];
            $j = array_fill_keys(['HADIR', 'TERLAMBAT', 'IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR', 'TANPA_KETERANGAN'], 0);
            $hariKerja = 0;
            $menitTerlambat = 0;
            $pulangCepat = 0;
            $belumPulang = 0;
            $hadirLibur = 0;
            foreach ($hari as $h) {
                $st = self::status($milik[$h['tanggal']] ?? null, $h['tanggal'], $aturan, $sekarang);
                $harian[$h['tanggal']] = $st ? ['kode' => $st['kode'], 'terlambat_menit' => $st['terlambat_menit'], 'pulang_cepat' => $st['pulang_cepat'],
                    'jam_masuk' => isset($milik[$h['tanggal']]) && $milik[$h['tanggal']]->jam_masuk ? substr($milik[$h['tanggal']]->jam_masuk, 0, 5) : null,
                    'jam_pulang' => isset($milik[$h['tanggal']]) && $milik[$h['tanggal']]->jam_pulang ? substr($milik[$h['tanggal']]->jam_pulang, 0, 5) : null] : null;
                if (!$st || $st['kode'] === 'BELUM') continue;
                // Hadir di luar hari kerja (mis. kegiatan Sabtu) dicatat terpisah, tidak menambah persentase
                if ($h['bukan_hari_kerja']) {
                    if (in_array($st['kode'], ['HADIR', 'TERLAMBAT'], true)) $hadirLibur++;
                    continue;
                }
                $hariKerja++;
                if (isset($j[$st['kode']])) $j[$st['kode']]++;
                $menitTerlambat += $st['terlambat_menit'];
                if ($st['pulang_cepat']) $pulangCepat++;
                if ($st['belum_pulang']) $belumPulang++;
            }
            $hadir = $j['HADIR'] + $j['TERLAMBAT'];
            return $s + ['harian' => $harian, 'jumlah' => $j, 'hari_kerja' => $hariKerja, 'hadir' => $hadir,
                'menit_terlambat' => $menitTerlambat, 'pulang_cepat' => $pulangCepat, 'tanpa_pulang' => $belumPulang, 'hadir_luar_hari_kerja' => $hadirLibur,
                // Dinas luar dihitung menjalankan tugas (hadir); izin, sakit, cuti, tanpa keterangan tidak
                'persen_hadir' => $hariKerja ? round(($hadir + $j['DINAS_LUAR']) / $hariKerja * 100, 1) : null];
        })->values();
        return [
            'bulan' => $bulan, 'hari' => $hari, 'staf' => $baris,
            'hari_kerja' => collect($hari)->filter(fn($h) => !$h['bukan_hari_kerja'] && $h['tanggal'] <= $sekarang->toDateString())->count(),
            'aturan' => self::bentukAturan($aturan),
        ];
    }

    public static function bentukAturan(KehadiranStafAturan $a): array
    {
        return [
            'lintang' => $a->lintang, 'bujur' => $a->bujur, 'radius_m' => $a->radius_m, 'toleransi_menit' => $a->toleransi_menit,
            'jam' => collect(range(1, 6))->mapWithKeys(fn($h) => [$h => $a->jamHari($h)])->all(),
            'lokasi_diatur' => $a->lokasiDiatur(),
        ];
    }

    // ============================== HARI INI & PERLU TINDAKAN ==============================
    /** Kartu Hari Ini: status kehadiran akun ini, dan ringkasan sekolah untuk yang boleh melihat. */
    public static function untukHariIni(User $u): ?array
    {
        $wajib = self::wajib($u);
        $lihat = self::bolehLihat($u);
        if (!$wajib && !$lihat) return null;
        $aturan = KehadiranStafAturan::sekarang();
        $sekarang = self::sekarang();
        $hariIni = $sekarang->toDateString();
        $d = ['tanggal' => $hariIni, 'wajib' => $wajib, 'bukan_hari_kerja' => self::bukanHariKerja($sekarang, $aturan),
            'jadwal' => $aturan->jamHari($sekarang->dayOfWeekIso), 'lokasi_diatur' => $aturan->lokasiDiatur(), 'radius_m' => $aturan->radius_m];
        if ($wajib) {
            $k = KehadiranStaf::where('id_user', $u->id)->where('tanggal', $hariIni)->first();
            $d['catatan'] = self::bentuk($k);
            $d['status'] = self::status($k, $hariIni, $aturan, $sekarang);
        }
        if ($lihat) {
            $h = self::harian($hariIni);
            $d['sekolah'] = ['hitung' => $h['hitung'], 'jumlah_staf' => count($h['staf']), 'perlu_tinjau' => $h['perlu_tinjau'],
                'belum' => collect($h['staf'])->filter(fn($b) => in_array($b['status']['kode'] ?? null, ['BELUM', 'TANPA_KETERANGAN'], true))->pluck('nama')->take(8)->values()];
        }
        return $d;
    }

    /** Butir Perlu Tindakan: belum presensi masuk (akun sendiri), staf belum hadir & presensi menunggu tinjauan (kepala sekolah/petugas). */
    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau() || $u->isAdmin()) return [];
        $aturan = KehadiranStafAturan::sekarang();
        $sekarang = self::sekarang();
        if (self::bukanHariKerja($sekarang, $aturan)) return [];
        $jam = $aturan->jamHari($sekarang->dayOfWeekIso);
        $lewatMasuk = $sekarang->hour * 60 + $sekarang->minute > self::menit($jam['masuk']) + $aturan->toleransi_menit;
        $hariIni = $sekarang->toDateString();
        $item = [];
        if (self::wajib($u) && $lewatMasuk) {
            $k = KehadiranStaf::where('id_user', $u->id)->where('tanggal', $hariIni)->first();
            if (!$k || (!$k->jam_masuk && !$k->keterangan_status)) {
                $item[] = ['jenis' => 'kehadiran-saya', 'tingkat' => 'warning', 'judul' => 'Anda belum presensi kehadiran hari ini',
                    'pesan' => "Jam masuk {$jam['masuk']}. Tekan Hadir di halaman Kehadiran Staf atau Hari Ini.", 'jumlah' => null, 'kunci' => [$hariIni]];
            }
        }
        if (self::bolehKelola($u) && $lewatMasuk) {
            $h = self::harian($hariIni);
            $belum = collect($h['staf'])->filter(fn($b) => in_array($b['status']['kode'] ?? null, ['BELUM', 'TANPA_KETERANGAN'], true));
            if ($belum->isNotEmpty()) {
                $nama = $belum->pluck('nama');
                $item[] = ['jenis' => 'kehadiran-sekolah', 'tingkat' => 'info', 'judul' => "{$belum->count()} dari " . count($h['staf']) . ' staf belum presensi hari ini',
                    'pesan' => $nama->take(5)->implode(', ') . ($nama->count() > 5 ? ', dan ' . ($nama->count() - 5) . ' lainnya' : '') . '.',
                    'jumlah' => $belum->count(), 'kunci' => [$hariIni, $belum->pluck('id_user')->all()]];
            }
        }
        if (self::bolehTinjau($u)) {
            $n = KehadiranStaf::where('perlu_tinjau', true)->whereNull('tinjauan')->where('tanggal', '>=', $sekarang->copy()->subDays(31)->toDateString())->count();
            if ($n) $item[] = ['jenis' => 'kehadiran-tinjau', 'tingkat' => 'warning', 'judul' => "{$n} presensi staf menunggu tinjauan",
                'pesan' => 'Presensi di luar radius sekolah atau tanpa lokasi. Terima atau tolak di Kehadiran Staf.', 'jumlah' => $n, 'kunci' => [$hariIni, $n]];
        }
        return $item;
    }
}
