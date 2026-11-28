<?php

namespace App\Services;

use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\SiswaRombel;
use App\Models\Student;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Ringkasan penilaian per materi untuk tabel Materi: sudah dinilai atau belum, penilaian terakhir,
 * cakupan siswa rombel, cakupan IKTP, dan remedial. Dihitung dengan beberapa kueri gabungan untuk semua materi sekaligus.
 *
 * Cakupan siswa memakai anggota rombel pada semester materi itu (RiwayatRombel): siswa yang dinilai tetapi sudah
 * tidak ada di rombel tidak dihitung.
 */
class RingkasanPenilaianMateri
{
    /** @param Collection<int, MasterMateri> $materi (dengan relasi indikator) */
    public static function pasang(Collection $materi): void
    {
        if ($materi->isEmpty()) return;
        $ids = $materi->pluck('id_materi')->all();

        $normal = DB::table('trans_nilai as n')
            ->leftJoin('master_mbk as j', 'j.id_jenis', '=', 'n.id_jenis')
            ->whereIn('n.id_materi', $ids)->where('n.tipe_nilai', 'NORMAL')
            ->get(['n.id_materi', 'n.id_siswa', 'n.tanggal', 'n.id_jenis', 'j.kategori_penilaian as nama_jenis'])
            ->groupBy('id_materi');

        // Siswa yang punya nilai per IKTP (lembar reguler)
        $perIktp = DB::table('trans_nilai_indikator as ni')
            ->join('trans_nilai as n', 'n.id_nilai', '=', 'ni.id_nilai')
            ->whereIn('n.id_materi', $ids)->where('n.tipe_nilai', 'NORMAL')
            ->get(['n.id_materi', 'n.id_siswa', 'ni.id_indikator'])
            ->groupBy('id_materi');

        $remedial = DB::table('trans_nilai')->whereIn('id_materi', $ids)->where('tipe_nilai', 'REMEDIAL')
            ->groupBy('id_materi')->selectRaw('id_materi, count(*) as jumlah')->pluck('jumlah', 'id_materi');
        $rencanaTerbuka = DB::table('trans_rencana_remedial as r')
            ->join('trans_nilai as n', 'n.id_nilai', '=', 'r.id_nilai_asal')
            ->whereIn('n.id_materi', $ids)->where('r.status', 'DIRENCANAKAN')
            ->groupBy('n.id_materi')->selectRaw('n.id_materi, count(*) as jumlah')->pluck('jumlah', 'id_materi');

        $anggota = self::anggotaRombel($materi);

        foreach ($materi as $m) {
            $baris = $normal->get($m->id_materi, collect());
            $rombel = $anggota[$m->id_kelas . '|' . $m->id_periode] ?? [];
            $diRombel = fn($idSiswa) => isset($rombel[$idSiswa]);

            $terakhir = $baris->sortByDesc('tanggal')->first();
            $iktpAktif = $m->indikator->where('aktif', true)->sortBy('urutan')->values();
            $nilaiIktp = $perIktp->get($m->id_materi, collect())->filter(fn($r) => $diRombel($r->id_siswa));

            $m->setAttribute('penilaian', [
                'lembar' => $baris->map(fn($r) => $r->tanggal . '|' . $r->id_jenis)->unique()->count(),
                'terakhir' => $terakhir ? ['tanggal' => $terakhir->tanggal, 'id_jenis' => $terakhir->id_jenis, 'jenis' => $terakhir->nama_jenis] : null,
                'siswa_dinilai' => $baris->pluck('id_siswa')->unique()->filter($diRombel)->count(),
                'jumlah_siswa' => count($rombel),
                // Siswa yang dinilai dan punya nilai pada minimal satu IKTP
                'siswa_iktp' => $nilaiIktp->pluck('id_siswa')->unique()->count(),
                'iktp' => $iktpAktif->map(fn($i, $k) => [
                    'id_indikator' => $i->id_indikator,
                    'nomor' => $k + 1,
                    'siswa' => $nilaiIktp->where('id_indikator', $i->id_indikator)->pluck('id_siswa')->unique()->count(),
                ])->all(),
                'remedial' => (int) ($remedial[$m->id_materi] ?? 0),
                'rencana_terbuka' => (int) ($rencanaTerbuka[$m->id_materi] ?? 0),
            ]);
        }
    }

    /** Anggota rombel per "id_kelas|id_periode": [id_siswa => true]. Semester aktif memakai students.id_kelas. */
    private static function anggotaRombel(Collection $materi): array
    {
        $aktif = MasterPeriode::where('status_aktif', 'AKTIF')->value('id_periode');
        $hasil = [];
        $pasangan = $materi->map(fn($m) => [$m->id_kelas, $m->id_periode])->unique(fn($p) => implode('|', $p));

        $kelasAktif = $pasangan->filter(fn($p) => !$p[1] || $p[1] === $aktif)->pluck(0)->unique()->all();
        if ($kelasAktif) {
            foreach (Student::whereIn('id_kelas', $kelasAktif)->get(['id_siswa', 'id_kelas']) as $s) {
                foreach ($pasangan as [$k, $p]) {
                    if ($k === $s->id_kelas && (!$p || $p === $aktif)) $hasil["{$k}|{$p}"][$s->id_siswa] = true;
                }
            }
        }

        $lama = $pasangan->filter(fn($p) => $p[1] && $p[1] !== $aktif);
        if ($lama->isNotEmpty()) {
            $rows = SiswaRombel::whereIn('id_periode', $lama->pluck(1)->unique()->all())
                ->whereIn('id_kelas', $lama->pluck(0)->unique()->all())->get(['id_siswa', 'id_kelas', 'id_periode']);
            foreach ($rows as $r) $hasil["{$r->id_kelas}|{$r->id_periode}"][$r->id_siswa] = true;
        }
        return $hasil;
    }
}
