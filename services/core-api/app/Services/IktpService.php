<?php

namespace App\Services;

use App\Models\MasterIndikator;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\TransNilai;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Halaman IKTP & Ketuntasan: daftar IKTP per materi (bisa diedit), peta ketuntasan siswa × IKTP,
 * merapikan awalan "Indikator N -", dan aturan siapa boleh mengubah deskripsi.
 *
 * Nilai IKTP efektif per siswa mengikuti rapor (deskripsiIndikator): nilai remedial terbaru menggantikan,
 * selain itu rata-rata nilai reguler; diagnostik tidak dihitung; remedial dibatasi KKM bila pengaturan sekolah begitu.
 */
class IktpService
{
    /** Awalan nomor yang ditulis guru di depan deskripsi: "Indikator 18 - ", "Indikator ke-2: ", "IKTP 3." */
    private const POLA_AWALAN = '/^\s*(indikator|iktp)\s*(ke\s*-?\s*)?\d+\s*[-–—:.)]*\s*/iu';

    /** Deskripsi tanpa awalan nomor; null bila tidak ada awalan atau sisanya kosong (harus diisi manual). */
    public static function rapikan(string $teks): ?string
    {
        if (!preg_match(self::POLA_AWALAN, $teks)) return null;
        $baru = trim(preg_replace('/\s{2,}/u', ' ', preg_replace(self::POLA_AWALAN, '', $teks, 1)));
        if ($baru === '') return null;
        return mb_strtoupper(mb_substr($baru, 0, 1)) . mb_substr($baru, 1);
    }

    /** Hanya berupa awalan nomor tanpa isi (mis. "Indikator 1"). */
    public static function hanyaNomor(string $teks): bool
    {
        return (bool) preg_match(self::POLA_AWALAN, $teks) && trim(preg_replace(self::POLA_AWALAN, '', $teks, 1)) === '';
    }

    /** Alasan semester materi ini sudah tetap (terkunci / lewat batas), atau null. */
    public static function alasanTertutup(?MasterMateri $materi): ?string
    {
        $p = $materi?->id_periode ? MasterPeriode::find($materi->id_periode) : null;
        return $p ? PengaturanRaporService::alasanTertutup($p) : null;
    }

    /**
     * Mengapa user tidak boleh mengubah deskripsi IKTP ini (null = boleh).
     * Salinan mapel gabungan mengikuti asal; guru hanya mapel diampu; semester tetap hanya admin (dengan alasan).
     */
    public static function alasanTidakBoleh(User $user, MasterIndikator $i, ?string $tertutup = null): ?string
    {
        if ($i->salinan()) return 'IKTP ini salinan dari mapel asal; ubah deskripsinya di mapel asal.';
        if (!$user->bolehNilaiMapel($i->materi?->id_mapel)) return 'Anda hanya dapat mengubah IKTP mata pelajaran yang Anda ampu.';
        if ($tertutup && $user->role !== 'admin') return $tertutup . ' IKTP hanya bisa diubah admin dengan alasan.';
        return null;
    }

    /**
     * Nilai IKTP efektif [id_indikator => [id_siswa => nilai]]: remedial terbaru menang (urut tanggal), selain itu rata-rata
     * nilai reguler; diagnostik tidak dihitung; remedial dibatasi KKM sesuai pengaturan. Dipakai juga profil STES × Aset.
     */
    public static function nilaiEfektif(array $idIndikator, array $idSiswa): array
    {
        if (!$idIndikator || !$idSiswa) return [];
        $baris = RemedialService::batasiNilai(DB::table('trans_nilai_indikator as ni')
            ->join('trans_nilai as n', 'n.id_nilai', '=', 'ni.id_nilai')
            ->whereIn('ni.id_indikator', $idIndikator)->whereIn('n.id_siswa', $idSiswa)
            ->where(fn($q) => $q->whereNull('n.id_jenis')->orWhereNotIn('n.id_jenis', TransNilai::jenisDiagnostik()))
            ->orderBy('n.tanggal')->orderBy('n.created_at')
            ->get(['ni.id_indikator', 'n.id_siswa', 'n.id_mapel', 'n.tipe_nilai', 'ni.nilai']));
        $kumpul = [];
        foreach ($baris as $b) {
            $p = &$kumpul[$b->id_indikator][$b->id_siswa];
            $p ??= ['reguler' => [], 'remedial' => null];
            if ($b->tipe_nilai === 'REMEDIAL') $p['remedial'] = (float) $b->nilai;
            else $p['reguler'][] = (float) $b->nilai;
            unset($p);
        }
        $nilai = [];
        foreach ($kumpul as $ind => $perSiswa) {
            foreach ($perSiswa as $sis => $p) {
                $nilai[$ind][$sis] = round($p['remedial'] ?? (array_sum($p['reguler']) / max(1, count($p['reguler']))), 2);
            }
        }
        return $nilai;
    }

    /**
     * Data halaman untuk satu semester & kelas (opsional satu mapel): materi beserta IKTP & statistik, siswa rombel,
     * dan nilai IKTP efektif per siswa.
     */
    public static function peta(User $user, string $idPeriode, string $idKelas, ?string $idMapel = null): array
    {
        $periode = MasterPeriode::findOrFail($idPeriode);
        $tertutup = PengaturanRaporService::alasanTertutup($periode);
        $materi = MasterMateri::with(['mapel:id_mapel,nama_mapel,kkm', 'indikator' => fn($q) => $q->orderBy('urutan')->orderBy('created_at'), 'indikator.sumber.materi.mapel:id_mapel,nama_mapel'])
            ->where('id_periode', $idPeriode)->where('id_kelas', $idKelas)
            ->when($idMapel, fn($q) => $q->where('id_mapel', $idMapel))
            ->get()
            ->sortBy(fn($m) => [$m->mapel?->nama_mapel, $m->nama_materi])->values();

        $siswa = RiwayatRombel::anggota($idKelas, $idPeriode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'nisn', 'jenis_kelamin']);
        $idSiswa = $siswa->pluck('id_siswa');
        $idInd = $materi->flatMap(fn($m) => $m->indikator->pluck('id_indikator'));

        $nilai = self::nilaiEfektif($idInd->all(), $idSiswa->all());

        $hasil = $materi->map(function (MasterMateri $m) use ($user, $tertutup, $nilai, $idSiswa) {
            $kkm = (float) ($m->mapel?->kkm ?? 75);
            $nomor = 0;
            return [
                'id_materi' => $m->id_materi, 'nama_materi' => $m->nama_materi, 'id_mapel' => $m->id_mapel,
                'nama_mapel' => $m->mapel?->nama_mapel, 'kkm' => $kkm, 'salinan' => !empty($m->id_materi_sumber),
                'indikator' => $m->indikator->map(function (MasterIndikator $i) use ($user, $tertutup, $nilai, $kkm, &$nomor) {
                    $isi = collect($nilai[$i->id_indikator] ?? []);
                    $asal = $i->sumber?->materi?->mapel?->nama_mapel;
                    return [
                        'id_indikator' => $i->id_indikator, 'nomor' => $i->aktif ? ++$nomor : null, 'urutan' => $i->urutan,
                        'deskripsi' => $i->deskripsi, 'aktif' => $i->aktif,
                        'salinan_dari' => $i->salinan() ? ($asal ?: 'mapel asal') : null,
                        'hanya_nomor' => self::hanyaNomor($i->deskripsi),
                        'rapi' => self::rapikan($i->deskripsi),
                        'alasan_kunci' => self::alasanTidakBoleh($user, $i, $tertutup),
                        'dinilai' => $isi->count(), 'rata' => $isi->count() ? round($isi->avg(), 1) : null,
                        'tuntas' => $isi->filter(fn($v) => $v >= $kkm)->count(),
                    ];
                })->values(),
            ];
        })->values();

        return [
            'periode' => $periode->only(['id_periode', 'tahun_ajaran', 'semester']),
            'kelas' => \App\Models\Classes::find($idKelas, ['id_kelas', 'nama_kelas']),
            'wali' => RiwayatRombel::wali($idKelas, $idPeriode),
            'tertutup' => $tertutup,
            'admin' => $user->role === 'admin',
            'materi' => $hasil,
            'siswa' => $siswa,
            'nilai' => (object) $nilai,
        ];
    }
}
