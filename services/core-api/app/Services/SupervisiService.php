<?php

namespace App\Services;

use App\Models\Supervisi;
use App\Models\SupervisiTindakLanjut;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Hak akses dan perhitungan hasil supervisi akademik.
 * - Kepala sekolah menjadwalkan, menunjuk supervisor (dirinya atau guru senior), mengubah instrumen.
 * - Supervisor mengisi penilaian; guru yang disupervisi mengisi pra-observasi dan refleksi.
 * - Guru baru melihat skor dan catatan setelah supervisor menekan Selesai.
 * - Admin dan peninjau (wakasek, yayasan) hanya melihat.
 */
class SupervisiService
{
    public const PREDIKAT = [[91, 'Amat Baik'], [81, 'Baik'], [71, 'Cukup'], [0, 'Kurang']];

    public static function bolehKelola(User $u): bool
    {
        return $u->isKepsek();
    }

    public static function supervisor(User $u, Supervisi $s): bool
    {
        return (int) $s->id_supervisor === (int) $u->id;
    }

    public static function gurunya(User $u, Supervisi $s): bool
    {
        return $u->id_guru && $u->id_guru === $s->id_guru;
    }

    public static function bolehLihat(User $u, Supervisi $s): bool
    {
        return $u->isPengelola() || self::supervisor($u, $s) || self::gurunya($u, $s);
    }

    /** Supervisor yang ditunjuk atau kepala sekolah boleh mengisi penilaian. */
    public static function bolehMenilai(User $u, Supervisi $s): bool
    {
        return self::supervisor($u, $s) || $u->isKepsek();
    }

    /** Hasil (skor, catatan, kesimpulan, foto) tersembunyi dari guru yang disupervisi sebelum Selesai. */
    public static function hasilTerbuka(User $u, Supervisi $s): bool
    {
        return $s->status === 'SELESAI' || $u->isPengelola() || self::supervisor($u, $s);
    }

    public static function predikat(?float $nilai): ?string
    {
        if ($nilai === null) return null;
        foreach (self::PREDIKAT as [$batas, $label]) if ($nilai >= $batas) return $label;
        return 'Kurang';
    }

    /**
     * Persentase tiap instrumen (jumlah skor ÷ skor maksimal × 100), nilai akhir = rata-rata instrumen yang lengkap,
     * dan butir yang belum diberi skor.
     * @return array{per: array<string, float|null>, nilai: float|null, predikat: string|null, kurang: array<string, int>}
     */
    public static function hitung(array $instrumen, ?array $skor): array
    {
        $skor ??= [];
        $per = [];
        $kurang = [];
        foreach ($instrumen as $ins) {
            $butir = $ins['butir'] ?? [];
            $isi = collect($butir)->map(fn($b) => $skor[$ins['kode']][$b['kode']] ?? null)->filter(fn($v) => $v !== null);
            $belum = count($butir) - $isi->count();
            if ($belum > 0) $kurang[$ins['kode']] = $belum;
            $per[$ins['kode']] = count($butir) && !$belum ? round($isi->sum() / (count($butir) * 4) * 100, 2) : null;
        }
        $lengkap = array_filter($per, fn($v) => $v !== null);
        $nilai = $lengkap ? round(array_sum($lengkap) / count($lengkap), 2) : null;
        return ['per' => $per, 'nilai' => $nilai, 'predikat' => self::predikat($nilai), 'kurang' => $kurang];
    }

    /** Isi dokumen yang ditandatangani: penilaian supervisor (dan refleksi untuk tanda tangan guru). */
    public static function sidik(Supervisi $s, bool $denganRefleksi): string
    {
        $isi = [$s->id, $s->id_guru, $s->tanggal?->format('Y-m-d'), $s->skor, $s->catatan, $s->kekuatan, $s->perbaikan, $s->rekomendasi, $s->nilai];
        if ($denganRefleksi) $isi[] = $s->refleksi;
        return hash('sha256', json_encode($isi, JSON_UNESCAPED_UNICODE));
    }

    /** "hari ini", "besok", "lewat 2 hari", atau "Senin, 9 Maret" untuk tanggal Y-m-d terhadap hari ini. */
    public static function teksHari(string $tanggal, Carbon $sekarang): string
    {
        $t = Carbon::parse($tanggal, $sekarang->getTimezone())->startOfDay();
        $selisih = (int) $sekarang->copy()->startOfDay()->diffInDays($t, false);
        if ($selisih === 0) return 'hari ini';
        if ($selisih === 1) return 'besok';
        if ($selisih < 0) return 'lewat ' . abs($selisih) . ' hari';
        return $t->locale('id')->translatedFormat('l, j F');
    }

    /**
     * Hal supervisi yang menunggu akun ini (untuk Hari Ini dan Perlu Tindakan):
     * - supervisor: supervisi hari ini/besok/terlewat yang belum dinilai, lembar yang belum ditandatangani;
     * - guru: pra-observasi untuk supervisi tiga hari ke depan, refleksi & tanda tangan setelah selesai;
     * - guru & supervisor: tindak lanjut yang belum selesai dengan tenggat tiga hari ke depan atau terlewat.
     * @return Collection<int, array{jenis: string, id: int, id_tl: ?int, nama_guru: string, tanggal: string, jam: ?string, judul: string, pesan: string, tingkat: string}>
     */
    public static function perhatian(User $u, ?Carbon $sekarang = null): Collection
    {
        if ($u->isPortal() || $u->isPeninjau()) return collect();
        $sekarang = ($sekarang ?? now())->copy()->setTimezone(config('app.zona_sekolah'));
        $hari = $sekarang->toDateString();
        $besok = $sekarang->copy()->addDay()->toDateString();
        $batas = $sekarang->copy()->addDays(3)->toDateString();
        $terlibat = fn($q) => $q->where('id_supervisor', $u->id)->when($u->id_guru, fn($w) => $w->orWhere('id_guru', $u->id_guru));
        $daftar = Supervisi::with(['guru:id_guru,nama_guru', 'mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas'])
            ->where($terlibat)
            ->where(fn($q) => $q->where(fn($w) => $w->where('status', 'DIJADWALKAN')->where('tanggal', '<=', $batas))
                ->orWhere(fn($w) => $w->where('status', 'SELESAI')->where(fn($x) => $x->whereNull('id_tte_supervisor')->orWhereNull('id_tte_guru'))))
            ->orderBy('tanggal')->orderBy('jam_mulai')->limit(40)->get();
        $hasil = collect();
        foreach ($daftar as $s) {
            $sup = self::supervisor($u, $s);
            $guru = self::gurunya($u, $s) && !$sup;
            $nama = $s->guru?->nama_guru ?? $s->id_guru;
            $tgl = $s->tanggal->format('Y-m-d');
            $ket = implode(' · ', array_filter([$s->mapel?->nama_mapel, $s->kelas?->nama_kelas, $s->jam_mulai ? str_replace(':', '.', $s->jam_mulai) : null]));
            $dasar = ['id' => $s->id, 'id_tl' => null, 'nama_guru' => $nama, 'tanggal' => $tgl, 'jam' => $s->jam_mulai];
            if ($s->status === 'DIJADWALKAN') {
                if ($sup && $tgl <= $besok) {
                    $hasil->push($dasar + ['jenis' => 'NILAI', 'tingkat' => $tgl < $hari ? 'warning' : 'info',
                        'judul' => "Supervisi {$nama} " . self::teksHari($tgl, $sekarang),
                        'pesan' => ($ket ? "{$ket}. " : '') . 'Isi skor tiap butir, catatan, dan kesimpulan, lalu tekan Selesai.']);
                } elseif ($guru && !$s->pra_diisi_pada && $tgl >= $hari) {
                    $hasil->push($dasar + ['jenis' => 'PRA', 'tingkat' => 'info',
                        'judul' => 'Isi pra-observasi supervisi ' . self::teksHari($tgl, $sekarang),
                        'pesan' => ($ket ? "{$ket}. " : '') . 'Tulis tujuan pembelajaran dan hal yang ingin diamati supervisor.']);
                }
                continue;
            }
            if ($guru && !$s->id_tte_guru) {
                $hasil->push($dasar + ['jenis' => $s->refleksi ? 'TTD' : 'REFLEKSI', 'tingkat' => 'info',
                    'judul' => $s->refleksi ? 'Tandatangani lembar supervisi Anda' : 'Hasil supervisi Anda sudah keluar',
                    'pesan' => $s->refleksi ? 'Refleksi sudah ditulis; tandatangani dengan PIN.' : "Predikat {$s->predikat}. Baca catatan supervisor, tulis refleksi, lalu tandatangani."]);
            } elseif ($sup && !$s->id_tte_supervisor) {
                $hasil->push($dasar + ['jenis' => 'TTD', 'tingkat' => 'info', 'judul' => "Tandatangani lembar supervisi {$nama}", 'pesan' => 'Penilaian sudah selesai; tandatangani dengan PIN.']);
            }
        }
        $tl = SupervisiTindakLanjut::with(['supervisi:id,id_guru,id_supervisor', 'supervisi.guru:id_guru,nama_guru'])
            ->where('status', 'RENCANA')->where('tenggat', '<=', $batas)->whereHas('supervisi', $terlibat)
            ->orderBy('tenggat')->limit(20)->get();
        foreach ($tl as $t) {
            $nama = $t->supervisi->guru?->nama_guru ?? $t->supervisi->id_guru;
            $tgl = $t->tenggat->format('Y-m-d');
            $hasil->push(['jenis' => 'TINDAK_LANJUT', 'id' => $t->id_supervisi, 'id_tl' => $t->id, 'nama_guru' => $nama, 'tanggal' => $tgl, 'jam' => null,
                'tingkat' => $tgl < $hari ? 'warning' : 'info',
                'judul' => (SupervisiTindakLanjut::JENIS[$t->jenis] ?? 'Tindak lanjut') . (self::gurunya($u, $t->supervisi) ? '' : " {$nama}") . ', tenggat ' . self::teksHari($tgl, $sekarang),
                'pesan' => Str::limit($t->uraian, 140) . ' Tandai selesai beserta hasilnya.']);
        }
        return $hasil->values();
    }
}
