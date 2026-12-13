<?php

namespace App\Services;

use App\Models\KehadiranStaf;
use App\Models\KehadiranStafAturan;
use App\Models\KehadiranStafIzin;
use App\Models\KehadiranStafPengganti;
use App\Models\Teacher;
use App\Models\TransJadwal;
use App\Models\User;
use App\Services\KehadiranStafService as Hadir;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Kehadiran guru & staf Tahap B: pengajuan izin/sakit/cuti/dinas luar, keputusan kepala sekolah, dan guru pengganti per
 * sesi jadwal. Izin yang disetujui ditulis ke kehadiran_staf (keterangan_status, id_izin) untuk setiap hari kerja,
 * sehingga status harian & rekap Tahap A langsung mengikutinya. Hari yang sudah ada jam hadirnya tidak ditimpa.
 *
 * Hak: setiap staf wajib presensi mengajukan untuk dirinya; kepala sekolah & petugas Kepegawaian boleh mengajukan
 * atas nama staf lain (mis. guru sakit tanpa HP). Memutuskan: kepala sekolah; izin kepala sekolah sendiri langsung
 * tercatat. Menunjuk pengganti: kepala sekolah & petugas Kepegawaian. Alasan & lampiran hanya terlihat pemiliknya dan
 * yang boleh melihat pantauan; guru pengganti hanya melihat sesi dan catatan tugasnya.
 */
class IzinStafService
{
    public const MAKS_HARI = 120;
    public const MUNDUR_HARI = 31;

    public static function bolehLihat(User $u, KehadiranStafIzin $i): bool
    {
        return (int) $i->id_user === (int) $u->id || Hadir::bolehLihat($u);
    }

    public static function bolehPutuskan(User $u): bool
    {
        return $u->isKepsek();
    }

    // ============================== HARI ==============================
    /** Tanggal hari kerja (Y-m-d) dalam rentang izin menurut aturan & Kalender Akademik. */
    public static function hariKerja(string $mulai, string $selesai, ?KehadiranStafAturan $aturan = null): array
    {
        $aturan ??= KehadiranStafAturan::sekarang();
        $hasil = [];
        for ($d = Carbon::parse($mulai, Hadir::zona()); $d->toDateString() <= $selesai; $d->addDay()) {
            if (!Hadir::bukanHariKerja($d, $aturan)) $hasil[] = $d->toDateString();
        }
        return $hasil;
    }

    // ============================== PENGAJUAN ==============================
    public static function ajukan(User $oleh, User $staf, array $v): KehadiranStafIzin
    {
        abort_unless(Hadir::wajib($staf), 422, 'Akun ini tidak termasuk staf yang wajib presensi.');
        abort_unless((int) $oleh->id === (int) $staf->id || Hadir::bolehKelola($oleh), 403, 'Izin staf lain diajukan kepala sekolah atau petugas Kepegawaian.');
        $hariIni = Hadir::sekarang()->toDateString();
        abort_if($v['selesai'] < $v['mulai'], 422, 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
        abort_if($v['mulai'] < Hadir::sekarang()->subDays(self::MUNDUR_HARI)->toDateString(), 422, 'Izin paling lama ' . self::MUNDUR_HARI . ' hari ke belakang. Hubungi kepala sekolah untuk koreksi.');
        abort_if(Carbon::parse($v['mulai'])->diffInDays(Carbon::parse($v['selesai'])) + 1 > self::MAKS_HARI, 422, 'Rentang izin paling lama ' . self::MAKS_HARI . ' hari.');
        $bentrok = KehadiranStafIzin::where('id_user', $staf->id)->whereIn('status', KehadiranStafIzin::AKTIF)
            ->where('mulai', '<=', $v['selesai'])->where('selesai', '>=', $v['mulai'])->first();
        abort_if($bentrok, 422, 'Sudah ada pengajuan ' . mb_strtolower(KehadiranStaf::KETERANGAN[$bentrok?->jenis] ?? '') . ' pada ' . $bentrok?->mulai?->format('d/m/Y') . '–' . $bentrok?->selesai?->format('d/m/Y') . '.');
        abort_if(!self::hariKerja($v['mulai'], $v['selesai']), 422, 'Rentang ini tidak memuat hari kerja.');

        return DB::transaction(function () use ($oleh, $staf, $v, $hariIni) {
            $i = KehadiranStafIzin::create(['id_user' => $staf->id, 'jenis' => $v['jenis'], 'mulai' => $v['mulai'], 'selesai' => $v['selesai'],
                'alasan' => $v['alasan'], 'status' => 'DIAJUKAN']);
            // Kepala sekolah: izin dirinya sendiri, atau yang ia catat untuk staf, langsung disetujui
            if ($oleh->isKepsek()) self::putuskan($i, $oleh, 'DISETUJUI', (int) $oleh->id === (int) $staf->id ? 'Izin kepala sekolah tercatat langsung.' : 'Dicatat kepala sekolah.');
            return $i;
        });
    }

    /** @return array{diterapkan: int, dilewati: string[]} untuk DISETUJUI */
    public static function putuskan(KehadiranStafIzin $i, User $oleh, string $keputusan, ?string $catatan): array
    {
        abort_unless($i->status === 'DIAJUKAN', 422, 'Pengajuan ini sudah diputuskan atau dibatalkan.');
        return DB::transaction(function () use ($i, $oleh, $keputusan, $catatan) {
            $i->update(['status' => $keputusan, 'catatan_keputusan' => $catatan, 'diputuskan_oleh' => $oleh->id, 'diputuskan_pada' => now()]);
            return $keputusan === 'DISETUJUI' ? self::terapkan($i, $oleh) : ['diterapkan' => 0, 'dilewati' => []];
        });
    }

    /** Tulis keterangan ke kehadiran_staf untuk setiap hari kerja; hari dengan jam hadir dilewati. */
    public static function terapkan(KehadiranStafIzin $i, User $oleh): array
    {
        $aturan = KehadiranStafAturan::sekarang();
        $n = 0;
        $lewat = [];
        foreach (self::hariKerja($i->mulai->format('Y-m-d'), $i->selesai->format('Y-m-d'), $aturan) as $t) {
            $k = KehadiranStaf::firstOrNew(['id_user' => $i->id_user, 'tanggal' => $t]);
            if ($k->jam_masuk) { $lewat[] = $t; continue; }
            $jam = $aturan->jamHari(Carbon::parse($t)->dayOfWeekIso);
            $k->fill(['keterangan_status' => $i->jenis, 'keterangan' => mb_substr($i->alasan, 0, 500), 'id_izin' => $i->id, 'sumber' => 'MANUAL',
                'diubah_oleh' => $oleh->id, 'jadwal_masuk' => $k->jadwal_masuk ?? ($jam['masuk'] ?? null), 'jadwal_pulang' => $k->jadwal_pulang ?? ($jam['pulang'] ?? null),
                'toleransi_menit' => $k->toleransi_menit ?? $aturan->toleransi_menit])->save();
            $n++;
        }
        return ['diterapkan' => $n, 'dilewati' => $lewat];
    }

    public static function batalkan(KehadiranStafIzin $i, User $oleh): void
    {
        $milik = (int) $i->id_user === (int) $oleh->id;
        abort_unless(in_array($i->status, KehadiranStafIzin::AKTIF, true), 422, 'Pengajuan ini sudah ditolak atau dibatalkan.');
        abort_unless(($milik && $i->status === 'DIAJUKAN') || $oleh->isKepsek() || ($i->status === 'DIAJUKAN' && Hadir::bolehKelola($oleh)), 403,
            $milik ? 'Izin yang sudah disetujui dibatalkan oleh kepala sekolah.' : 'Pembatalan oleh pengaju atau kepala sekolah.');
        DB::transaction(function () use ($i, $oleh) {
            KehadiranStaf::where('id_izin', $i->id)->whereNull('jam_masuk')->delete();
            KehadiranStaf::where('id_izin', $i->id)->update(['id_izin' => null, 'keterangan_status' => null]);
            $i->pengganti()->delete();
            $i->update(['status' => 'DIBATALKAN', 'dibatalkan_oleh' => $oleh->id]);
        });
    }

    // ============================== BENTUK ==============================
    public static function namaStaf(iterable $idUser): array
    {
        return Hadir::staf()->whereIn('id_user', collect($idUser)->all())->keyBy('id_user')->all()
            + User::whereIn('id', collect($idUser)->all())->get(['id', 'name', 'role'])->mapWithKeys(fn($u) => [$u->id => ['nama' => $u->name, 'jabatan' => $u->role]])->all();
    }

    public static function bentuk(KehadiranStafIzin $i, User $u, array $nama, bool $lengkap = false): array
    {
        $d = [
            'id' => $i->id, 'id_user' => $i->id_user, 'nama' => $nama[$i->id_user]['nama'] ?? '-', 'jabatan' => $nama[$i->id_user]['jabatan'] ?? '',
            'jenis' => $i->jenis, 'label_jenis' => KehadiranStaf::KETERANGAN[$i->jenis] ?? $i->jenis,
            'mulai' => $i->mulai->format('Y-m-d'), 'selesai' => $i->selesai->format('Y-m-d'),
            'hari_kerja' => count(self::hariKerja($i->mulai->format('Y-m-d'), $i->selesai->format('Y-m-d'))),
            'alasan' => $i->alasan, 'jumlah_lampiran' => count($i->lampiran ?? []),
            'status' => $i->status, 'catatan_keputusan' => $i->catatan_keputusan,
            'diputuskan_oleh' => $i->diputuskan_oleh ? ($nama[$i->diputuskan_oleh]['nama'] ?? null) : null,
            'diputuskan_pada' => $i->diputuskan_pada?->toIso8601String(), 'diajukan_pada' => $i->created_at?->toIso8601String(),
            'milik_saya' => (int) $i->id_user === (int) $u->id,
            'boleh' => [
                'putuskan' => $i->status === 'DIAJUKAN' && self::bolehPutuskan($u),
                'batal' => in_array($i->status, KehadiranStafIzin::AKTIF, true) && (((int) $i->id_user === (int) $u->id && $i->status === 'DIAJUKAN') || $u->isKepsek() || ($i->status === 'DIAJUKAN' && Hadir::bolehKelola($u))),
                'pengganti' => $i->status === 'DISETUJUI' && Hadir::bolehKelola($u),
            ],
        ];
        if ($lengkap) $d['lampiran'] = collect($i->lampiran ?? [])->map(fn($l, $n) => ['n' => $n, 'nama' => $l['nama'], 'mime' => $l['mime'], 'ukuran' => $l['ukuran']])->values()->all();
        return $d;
    }

    // ============================== GURU PENGGANTI ==============================
    /** Sesi jadwal guru pemilik izin dalam rentangnya, dengan pengganti yang sudah ditunjuk. */
    public static function sesiTerdampak(KehadiranStafIzin $i): Collection
    {
        $idGuru = $i->user?->id_guru;
        if (!$idGuru) return collect();
        $sesi = TransJadwal::with(['mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas'])->where('id_guru', $idGuru)->where('status_sesi', '!=', 'Batal')
            ->whereDate('mulai', '>=', $i->mulai->format('Y-m-d'))->whereDate('mulai', '<=', $i->selesai->format('Y-m-d'))->orderBy('mulai')->get();
        $pg = KehadiranStafPengganti::whereIn('id_jadwal', $sesi->pluck('id_jadwal'))->get()->keyBy('id_jadwal');
        $namaGuru = Teacher::whereIn('id_guru', $pg->pluck('id_guru_pengganti')->filter())->pluck('nama_guru', 'id_guru');
        return $sesi->map(fn($s) => [
            'id_jadwal' => $s->id_jadwal, 'tanggal' => $s->mulai->format('Y-m-d'), 'mulai' => $s->mulai->format('H:i'), 'selesai' => $s->selesai->format('H:i'),
            'judul' => $s->mapel?->nama_mapel ?? $s->judul, 'id_mapel' => $s->id_mapel, 'id_kelas' => $s->id_kelas, 'nama_kelas' => $s->kelas?->nama_kelas,
            'ditangani' => isset($pg[$s->id_jadwal]),
            'id_guru_pengganti' => $pg[$s->id_jadwal]->id_guru_pengganti ?? null,
            'nama_pengganti' => isset($pg[$s->id_jadwal]) && $pg[$s->id_jadwal]->id_guru_pengganti ? ($namaGuru[$pg[$s->id_jadwal]->id_guru_pengganti] ?? null) : null,
            'catatan' => $pg[$s->id_jadwal]->catatan ?? null,
        ])->values();
    }

    /** Guru yang sedang izin (disetujui) pada tanggal itu. */
    private static function guruIzin(string $tanggal): array
    {
        return KehadiranStafIzin::with('user:id,id_guru')->where('status', 'DISETUJUI')->where('mulai', '<=', $tanggal)->where('selesai', '>=', $tanggal)
            ->get()->pluck('user.id_guru')->filter()->values()->all();
    }

    /**
     * Calon pengganti untuk satu sesi: semua guru aktif (kecuali guru asal), ditandai bebas/bentrok, jumlah sesi hari itu.
     * Bentrok = punya sesi sendiri yang beririsan, sudah menggantikan sesi beririsan, atau sedang izin.
     */
    public static function calon(TransJadwal $s): array
    {
        $tanggal = $s->mulai->format('Y-m-d');
        $guru = User::where('aktif', true)->where('role', 'guru')->whereNotNull('id_guru')->where('id_guru', '!=', $s->id_guru)->pluck('id_guru')->unique();
        $nama = Teacher::whereIn('id_guru', $guru)->pluck('nama_guru', 'id_guru');
        $hari = TransJadwal::with('mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas')->whereDate('mulai', $tanggal)->where('status_sesi', '!=', 'Batal')->get();
        $beririsan = fn($x) => $x->mulai->lt($s->selesai) && $x->selesai->gt($s->mulai);
        $diganti = KehadiranStafPengganti::whereIn('id_jadwal', $hari->pluck('id_jadwal'))->get()->keyBy('id_jadwal');
        $izin = self::guruIzin($tanggal);
        return $guru->map(function ($g) use ($s, $nama, $hari, $beririsan, $diganti, $izin) {
            // Sesi sendiri yang tidak sedang digantikan orang lain, ditambah sesi orang lain yang ia gantikan
            $milik = $hari->filter(fn($x) => $x->id_guru === $g && !isset($diganti[$x->id_jadwal]))
                ->merge($hari->filter(fn($x) => ($diganti[$x->id_jadwal]->id_guru_pengganti ?? null) === $g && $x->id_jadwal !== $s->id_jadwal));
            $tabrak = $milik->first($beririsan);
            $alasan = in_array($g, $izin, true) ? 'Sedang izin' : ($tabrak ? 'Mengajar ' . ($tabrak->mapel?->nama_mapel ?? $tabrak->judul) . ' ' . ($tabrak->kelas?->nama_kelas ?? '') . ' ' . $tabrak->mulai->format('H:i') . '–' . $tabrak->selesai->format('H:i') : null);
            return ['id_guru' => $g, 'nama' => $nama[$g] ?? $g, 'bebas' => !$alasan, 'alasan' => $alasan, 'sesi_hari_ini' => $milik->count()];
        })->sortBy([fn($a, $b) => $b['bebas'] <=> $a['bebas'], fn($a, $b) => $a['sesi_hari_ini'] <=> $b['sesi_hari_ini'], fn($a, $b) => strcasecmp($a['nama'], $b['nama'])])->values()->all();
    }

    /** Izin disetujui milik guru sesi itu yang memuat tanggal sesi. */
    public static function izinSesi(TransJadwal $s): ?KehadiranStafIzin
    {
        $t = $s->mulai->format('Y-m-d');
        return KehadiranStafIzin::where('status', 'DISETUJUI')->where('mulai', '<=', $t)->where('selesai', '>=', $t)
            ->whereIn('id_user', User::where('id_guru', $s->id_guru)->pluck('id'))->first();
    }

    public static function tunjuk(User $oleh, TransJadwal $s, ?string $idPengganti, ?string $catatan): KehadiranStafPengganti
    {
        abort_unless(Hadir::bolehKelola($oleh), 403, 'Guru pengganti ditunjuk kepala sekolah atau petugas Kepegawaian.');
        abort_if($s->status_sesi === 'Batal', 422, 'Sesi ini dibatalkan.');
        $izin = self::izinSesi($s);
        abort_unless($izin, 422, 'Guru sesi ini tidak sedang izin yang disetujui pada tanggal tersebut.');
        if ($idPengganti) {
            $c = collect(self::calon($s))->firstWhere('id_guru', $idPengganti);
            abort_unless($c, 422, 'Guru pengganti tidak ditemukan atau sama dengan guru asal.');
            abort_unless($c['bebas'], 422, "{$c['nama']} tidak bisa menggantikan: {$c['alasan']}.");
        }
        return KehadiranStafPengganti::updateOrCreate(['id_jadwal' => $s->id_jadwal], ['id_izin' => $izin->id, 'id_guru_asal' => $s->id_guru,
            'id_guru_pengganti' => $idPengganti, 'catatan' => $catatan, 'ditunjuk_oleh' => $oleh->id]);
    }

    /** Akun guru ini pengganti untuk sesi kelas & mapel itu pada tanggal tersebut (membuka presensi per mapel). */
    public static function penggantiMapel(User $u, ?string $idKelas, ?string $idMapel, ?string $tanggal): bool
    {
        if (!$u->id_guru || !$idKelas || !$idMapel || !$tanggal) return false;
        return KehadiranStafPengganti::where('id_guru_pengganti', $u->id_guru)
            ->whereHas('jadwal', fn($q) => $q->where('id_kelas', $idKelas)->where('id_mapel', $idMapel)->whereDate('mulai', substr($tanggal, 0, 10)))->exists();
    }

    /** Sesi yang digantikan akun ini pada tanggal tertentu (Hari Ini). */
    public static function sesiPengganti(User $u, string $tanggal): array
    {
        if (!$u->id_guru) return [];
        return KehadiranStafPengganti::with(['jadwal.mapel:id_mapel,nama_mapel', 'jadwal.kelas:id_kelas,nama_kelas', 'guruAsal:id_guru,nama_guru'])
            ->where('id_guru_pengganti', $u->id_guru)->whereHas('jadwal', fn($q) => $q->whereDate('mulai', $tanggal)->where('status_sesi', '!=', 'Batal'))
            ->get()->sortBy(fn($p) => $p->jadwal->mulai)->map(fn($p) => [
                'id_jadwal' => $p->id_jadwal, 'mulai' => $p->jadwal->mulai->format('H:i'), 'selesai' => $p->jadwal->selesai->format('H:i'),
                'judul' => $p->jadwal->mapel?->nama_mapel ?? $p->jadwal->judul, 'id_mapel' => $p->jadwal->id_mapel, 'id_kelas' => $p->jadwal->id_kelas,
                'nama_kelas' => $p->jadwal->kelas?->nama_kelas, 'guru_asal' => $p->guruAsal?->nama_guru, 'catatan' => $p->catatan,
            ])->values()->all();
    }

    // ============================== PERLU TINDAKAN ==============================
    public static function perhatian(User $u): array
    {
        if ($u->isPeninjau() || $u->isAdmin()) return [];
        $sekarang = Hadir::sekarang();
        $hariIni = $sekarang->toDateString();
        $item = [];
        if (self::bolehPutuskan($u) && ($n = KehadiranStafIzin::where('status', 'DIAJUKAN')->count())) {
            $item[] = ['jenis' => 'izin-menunggu', 'tingkat' => 'warning', 'judul' => "{$n} pengajuan izin staf menunggu keputusan",
                'pesan' => 'Setujui atau tolak di Kehadiran Staf → Izin.', 'jumlah' => $n, 'kunci' => [$n, KehadiranStafIzin::where('status', 'DIAJUKAN')->max('id')], 'tautan' => '/dashboard/kehadiran-staf?tab=izin'];
        }
        if (Hadir::bolehKelola($u)) {
            $kosong = 0;
            $sampai = $sekarang->copy()->addDays(7)->toDateString();
            foreach (KehadiranStafIzin::with('user:id,id_guru')->where('status', 'DISETUJUI')->where('selesai', '>=', $hariIni)->where('mulai', '<=', $sampai)->get() as $i) {
                $kosong += self::sesiTerdampak($i)->filter(fn($s) => !$s['ditangani'] && $s['tanggal'] >= $hariIni && $s['tanggal'] <= $sampai)->count();
            }
            if ($kosong) $item[] = ['jenis' => 'izin-pengganti', 'tingkat' => 'warning', 'judul' => "{$kosong} sesi mengajar belum ada guru pengganti",
                'pesan' => 'Sesi guru yang izin dalam 7 hari ke depan. Tunjuk pengganti atau tandai tugas mandiri.', 'jumlah' => $kosong, 'kunci' => [$hariIni, $kosong], 'tautan' => '/dashboard/kehadiran-staf?tab=izin'];
        }
        // Keputusan atas pengajuan sendiri dalam 3 hari terakhir
        foreach (KehadiranStafIzin::where('id_user', $u->id)->whereIn('status', ['DISETUJUI', 'DITOLAK'])->where('diputuskan_oleh', '!=', $u->id)
            ->where('diputuskan_pada', '>=', now()->subDays(3))->get() as $i) {
            $item[] = ['jenis' => 'izin-diputuskan', 'tingkat' => $i->status === 'DITOLAK' ? 'warning' : 'success',
                'judul' => 'Pengajuan ' . mb_strtolower(KehadiranStaf::KETERANGAN[$i->jenis]) . ' Anda ' . ($i->status === 'DITOLAK' ? 'ditolak' : 'disetujui'),
                'pesan' => $i->mulai->format('d/m') . '–' . $i->selesai->format('d/m/Y') . ($i->catatan_keputusan ? ". {$i->catatan_keputusan}" : '.'),
                'jumlah' => null, 'kunci' => [$i->id, $i->status], 'tautan' => '/dashboard/kehadiran-staf?tab=izin'];
        }
        // Menggantikan hari ini/besok
        foreach ([$hariIni, $sekarang->copy()->addDay()->toDateString()] as $t) {
            $sesi = self::sesiPengganti($u, $t);
            if (!$sesi) continue;
            $item[] = ['jenis' => 'pengganti-saya', 'tingkat' => 'info', 'judul' => 'Anda menggantikan ' . count($sesi) . ' sesi ' . ($t === $hariIni ? 'hari ini' : 'besok'),
                'pesan' => collect($sesi)->map(fn($s) => "{$s['mulai']} {$s['judul']} {$s['nama_kelas']} (guru {$s['guru_asal']})")->implode('; ') . '.',
                'jumlah' => count($sesi), 'kunci' => [$t, collect($sesi)->pluck('id_jadwal')->all()], 'tautan' => '/dashboard/hari-ini'];
        }
        return $item;
    }

    // ============================== REKAP ==============================
    /** Rekap izin per staf dalam rentang: jumlah hari kerja per keterangan (dari kehadiran_staf) dan daftar pengajuan. */
    public static function rekap(string $mulai, string $selesai): array
    {
        $staf = Hadir::staf();
        $hari = KehadiranStaf::whereBetween('tanggal', [$mulai, $selesai])->whereNotNull('keterangan_status')
            ->selectRaw('id_user, keterangan_status, count(*) as n')->groupBy('id_user', 'keterangan_status')->get()->groupBy('id_user');
        $izin = KehadiranStafIzin::where('mulai', '<=', $selesai)->where('selesai', '>=', $mulai)->orderBy('mulai')->get()->groupBy('id_user');
        return [
            'mulai' => $mulai, 'selesai' => $selesai,
            'staf' => $staf->map(function ($s) use ($hari, $izin) {
                $j = array_fill_keys(array_keys(KehadiranStaf::KETERANGAN), 0);
                foreach ($hari[$s['id_user']] ?? [] as $r) $j[$r->keterangan_status] = (int) $r->n;
                $milik = $izin[$s['id_user']] ?? collect();
                return $s + ['hari' => $j, 'jumlah_hari' => array_sum($j), 'pengajuan' => $milik->count(),
                    'disetujui' => $milik->where('status', 'DISETUJUI')->count(), 'ditolak' => $milik->where('status', 'DITOLAK')->count(),
                    'daftar' => $milik->whereIn('status', ['DISETUJUI', 'DIAJUKAN'])->map(fn($i) => ['jenis' => $i->jenis, 'mulai' => $i->mulai->format('Y-m-d'), 'selesai' => $i->selesai->format('Y-m-d'), 'status' => $i->status])->values()->all()];
            })->values(),
        ];
    }
}
