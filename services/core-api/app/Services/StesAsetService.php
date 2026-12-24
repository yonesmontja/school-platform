<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\PetaTema;
use App\Models\User;
use App\Support\StesAset;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Heatmap STES × Aset (kurikulum PBPM) satu semester: tiap sel = materi yang menyentuh STES dan aset itu.
 * - Cakupan: jumlah materi & IKTP aktif per sel (materi bertanda ganda dihitung di setiap selnya).
 * - Capaian kelas: rata-rata poin STNKM gabungan (0-100) entri nilai reguler materi di sel itu; dimensi 0/kosong
 *   = tidak dinilai, diabaikan (aturan yang sama dengan dasbor & Laporan STNKM). Tanpa peringkat siswa.
 * Penanda efektif materi: penanda materi sendiri; bila belum ditandai, penanda cabang Peta Tema kelasnya untuk mapel itu
 * (cabang yang memuat IKTP materi diutamakan).
 * Lingkup: pengelola & peninjau semua kelas; guru hanya kelas yang diampu dan binaan.
 */
class StesAsetService
{
    private const DIMENSI = ['S', 'T', 'N', 'K', 'M'];

    public static function heatmap(User $user, string $idPeriode, ?string $idKelas = null, ?string $idMapel = null): array
    {
        $jangkau = $user->kelasTerjangkau();
        abort_if($idKelas && !$user->menjangkauKelas($idKelas), 403, 'Anda hanya dapat melihat kelas yang Anda ampu atau bina.');
        $kelas = $idKelas ? [$idKelas] : $jangkau; // null = semua kelas

        $materi = MasterMateri::with(['mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas', 'indikator' => fn($q) => $q->where('aktif', true)->select('id_indikator', 'id_materi')])
            ->where('id_periode', $idPeriode)
            ->when($kelas !== null, fn($q) => $q->whereIn('id_kelas', $kelas))
            ->when($idMapel, fn($q) => $q->where('id_mapel', $idMapel))
            // Salinan mapel gabungan (PJOK) mengikuti materi asal: tidak dihitung dua kali
            ->whereNull('id_materi_sumber')
            ->orderBy('nama_materi')->get();

        $tema = PetaTema::where(fn($q) => $q->where('id_periode', $idPeriode)->orWhereNull('id_periode'))
            ->whereIn('id_kelas', $materi->pluck('id_kelas')->unique()->values())
            ->get(['id_peta', 'judul', 'id_kelas', 'status', 'jaring']);

        $capaian = self::capaianPerMateri($materi->pluck('id_materi')->all(), $idPeriode, $kelas);

        $baris = $materi->map(function ($m) use ($tema, $capaian) {
            [$stes, $aset, $sumber, $dariTema] = self::penandaEfektif($m, $tema);
            $c = $capaian[$m->id_materi] ?? null;
            return [
                'id_materi' => $m->id_materi, 'nama_materi' => $m->nama_materi,
                'id_mapel' => $m->id_mapel, 'nama_mapel' => $m->mapel?->nama_mapel,
                'id_kelas' => $m->id_kelas, 'nama_kelas' => $m->kelas?->nama_kelas,
                'stes' => $stes, 'aset' => $aset, 'sumber' => $sumber, 'tema' => $dariTema,
                'iktp' => $m->indikator->count(),
                'capaian' => $c ? round($c['jumlah'] / $c['n'], 1) : null,
                'entri' => $c['n'] ?? 0,
                '_jumlah' => $c['jumlah'] ?? 0,
            ];
        });

        $sel = [];
        foreach (array_keys(StesAset::STES) as $s) {
            foreach (array_keys(StesAset::ASET) as $a) {
                $isi = $baris->filter(fn($b) => in_array($s, $b['stes'], true) && in_array($a, $b['aset'], true));
                $sel[$s][$a] = self::ringkas($isi);
            }
        }
        $sumbu = fn(string $jenis, array $kode) => collect($kode)->mapWithKeys(fn($k) => [$k => self::ringkas($baris->filter(fn($b) => in_array($k, $b[$jenis], true)))])->all();

        $ditandai = $baris->filter(fn($b) => $b['stes'] && $b['aset']);
        return [
            'pilihan' => StesAset::pilihan(),
            'sel' => $sel,
            'total_stes' => $sumbu('stes', array_keys(StesAset::STES)),
            'total_aset' => $sumbu('aset', array_keys(StesAset::ASET)),
            'ringkas' => [
                'materi' => $baris->count(),
                'ditandai' => $ditandai->count(),
                'dari_materi' => $ditandai->where('sumber', 'materi')->count(),
                'dari_tema' => $ditandai->where('sumber', 'tema')->count(),
                'belum' => $baris->count() - $ditandai->count(),
            ],
            'materi' => $baris->map(fn($b) => collect($b)->except('_jumlah')->all())->values()->all(),
            'kelas' => Classes::when($kelas !== null, fn($q) => $q->whereIn('id_kelas', $kelas))->orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas']),
        ];
    }

    /** [stes[], aset[], sumber materi|tema|null, judul tema] — penanda materi sendiri, atau warisan cabang Peta Tema. */
    public static function penandaEfektif(MasterMateri $m, Collection $tema): array
    {
        $stes = StesAset::stes($m->tag_stes ?? []);
        $aset = StesAset::aset($m->tag_aset ?? []);
        if ($stes && $aset) return [$stes, $aset, 'materi', null];

        $iktp = $m->indikator->pluck('id_indikator')->all();
        $cabang = $tema->where('id_kelas', $m->id_kelas)->flatMap(fn($p) => collect($p->jaring['mapel'] ?? [])
            ->filter(fn($c) => ($c['id_mapel'] ?? null) === $m->id_mapel)
            ->map(fn($c) => $c + ['_tema' => $p->judul, '_cocok' => (bool) array_intersect($c['tp'] ?? [], $iktp), '_tetap' => $p->status === 'DISETUJUI']));
        // Cabang yang memuat IKTP materi ini lebih dulu, lalu tema yang sudah ditetapkan
        $pilih = $cabang->filter(fn($c) => !empty($c['stes']) || !empty($c['aset']))
            ->sortBy(fn($c) => [!$c['_cocok'], !$c['_tetap']])->values();
        if ($pilih->isNotEmpty()) {
            $cocok = $pilih->first()['_cocok'] ? $pilih->where('_cocok', true) : $pilih->take(1);
            $stes = $stes ?: StesAset::stes($cocok->flatMap(fn($c) => $c['stes'] ?? [])->all());
            $aset = $aset ?: StesAset::aset($cocok->flatMap(fn($c) => $c['aset'] ?? [])->all());
            return [$stes, $aset, 'tema', $cocok->pluck('_tema')->unique()->implode(', ')];
        }
        return [$stes, $aset, ($stes || $aset) ? 'materi' : null, null];
    }

    /** id_materi => {jumlah, n}: jumlah poin gabungan entri nilai reguler & banyaknya entri yang punya dimensi dinilai. */
    private static function capaianPerMateri(array $idMateri, string $idPeriode, ?array $kelas): array
    {
        if (!$idMateri) return [];
        $hasil = [];
        DB::table('trans_nilai')->whereIn('id_materi', $idMateri)->where('id_periode', $idPeriode)
            ->when($kelas !== null, fn($q) => $q->whereIn('id_kelas', $kelas))
            ->where(fn($q) => $q->whereNull('tipe_nilai')->orWhere('tipe_nilai', '!=', 'REMEDIAL'))
            ->select(['id_materi', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M'])
            ->orderBy('id_nilai')->chunk(2000, function ($rows) use (&$hasil) {
                foreach ($rows as $r) {
                    $isi = collect(self::DIMENSI)->map(fn($d) => (float) ($r->{"poin_$d"} ?? 0))->filter(fn($v) => $v != 0);
                    if ($isi->isEmpty()) continue;
                    $hasil[$r->id_materi]['jumlah'] = ($hasil[$r->id_materi]['jumlah'] ?? 0) + $isi->avg();
                    $hasil[$r->id_materi]['n'] = ($hasil[$r->id_materi]['n'] ?? 0) + 1;
                }
            });
        return $hasil;
    }

    /** Ringkasan satu sel/sumbu: jumlah materi, IKTP, entri nilai, rata capaian (berbobot entri), daftar id materi. */
    private static function ringkas(Collection $isi): array
    {
        $entri = $isi->sum('entri');
        return [
            'materi' => $isi->count(),
            'iktp' => $isi->sum('iktp'),
            'entri' => $entri,
            'capaian' => $entri ? round($isi->sum('_jumlah') / $entri, 1) : null,
            'id_materi' => $isi->pluck('id_materi')->values()->all(),
        ];
    }
}
