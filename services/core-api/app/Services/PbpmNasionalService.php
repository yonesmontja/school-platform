<?php

namespace App\Services;

use App\Models\CapaianPembelajaran;
use App\Models\Classes;
use App\Models\PetaTema;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Keselarasan PBPM ↔ kurikulum nasional (UR-44). Inti kurikulum Sekolah Anak Papua adalah PBPM; kurikulum nasional
 * (CP → ATP → TP/materi → IKTP) dipakai untuk pelaporan. Laporan ini membaca peta tema satu kelas × semester:
 * IKTP mana yang dicapai lewat tema (cabang spider web & minggu tema), elemen CP yang tersentuh, dan ketuntasannya,
 * sehingga laporan dinas terbangun dari data PBPM yang sama.
 */
class PbpmNasionalService
{
    /**
     * Perjalanan tema PBPM untuk rapor sekolah & portal (UR-43): tema yang ditetapkan di kelas × semester itu beserta
     * peta mingguannya (realita, imajinasi, makna, produk), dan produk tiap anak yang tertaut ke tema: karya yang sudah
     * dinilai guru (umpan balik, tanpa angka/peringkat) dan e-portofolio yang disetujui.
     *
     * @return array{tema: array, produk: array}
     */
    public static function perjalanan(string $idKelas, string $idPeriode, array $idSiswa): array
    {
        $tema = PetaTema::where('id_kelas', $idKelas)->where('status', 'DISETUJUI')
            ->where(fn($q) => $q->where('id_periode', $idPeriode)->orWhereNull('id_periode'))
            ->orderBy('tanggal_mulai')->orderBy('created_at')
            ->get(['id_peta', 'judul', 'jaring', 'tanggal_mulai', 'jumlah_minggu', 'minggu']);
        if ($tema->isEmpty() || !$idSiswa) return ['tema' => [], 'produk' => []];
        $idPeta = $tema->pluck('id_peta');

        $karya = DB::table('penilaian_karya_siswa as s')->join('penilaian_karya as p', 'p.id', '=', 's.id_penilaian')
            ->whereIn('p.id_peta', $idPeta)->whereIn('s.id_siswa', $idSiswa)->where('s.status', 'DISETUJUI')
            ->orderBy('p.tanggal')->get(['s.id_siswa', 'p.id_peta', 'p.minggu_ke', 'p.judul', 'p.tanggal', 's.umpan_balik', 's.id_portofolio']);
        $sudah = $karya->pluck('id_portofolio')->filter()->all();
        $porto = DB::table('trans_portofolio')->whereIn('id_peta', $idPeta)->whereIn('id_siswa', $idSiswa)->where('status', 'DISETUJUI')
            ->whereNotIn('id', $sudah ?: [0])->orderBy('tanggal')
            ->get(['id_siswa', 'id_peta', 'minggu_ke', 'judul', 'tanggal', 'deskripsi', 'unggulan', 'kategori']);

        $produk = $karya->map(fn($k) => ['id_siswa' => $k->id_siswa, 'id_peta' => $k->id_peta, 'minggu_ke' => $k->minggu_ke, 'sumber' => 'KARYA',
                'judul' => $k->judul, 'tanggal' => substr((string) $k->tanggal, 0, 10), 'catatan' => $k->umpan_balik, 'unggulan' => false])
            ->concat($porto->map(fn($p) => ['id_siswa' => $p->id_siswa, 'id_peta' => $p->id_peta, 'minggu_ke' => $p->minggu_ke, 'sumber' => 'PORTOFOLIO',
                'judul' => $p->judul, 'tanggal' => substr((string) $p->tanggal, 0, 10), 'catatan' => $p->deskripsi, 'unggulan' => (bool) $p->unggulan]))
            ->sortBy('tanggal')->values()->all();

        return [
            'tema' => $tema->map(fn($t) => [
                'id_peta' => $t->id_peta, 'judul' => $t->judul, 'kategori' => $t->jaring['kategori'] ?? null,
                'tanggal_mulai' => $t->tanggal_mulai?->format('Y-m-d'), 'jumlah_minggu' => $t->jumlah_minggu,
                'mapel' => collect($t->jaring['mapel'] ?? [])->pluck('nama')->filter()->values()->all(),
                'minggu' => collect(PetaTema::normalMinggu($t->minggu, (int) $t->jumlah_minggu))->map(fn($m) => collect($m)->except('tp')->all())->all(),
            ])->values()->all(),
            'produk' => $produk,
        ];
    }

    public static function keselarasan(User $user, string $idPeriode, string $idKelas): array
    {
        $iktp = IktpService::peta($user, $idPeriode, $idKelas);
        $kelas = Classes::find($idKelas, ['id_kelas', 'nama_kelas']);
        $fase = CapaianPembelajaran::faseKelas($kelas?->nama_kelas);
        $jumlahSiswa = count($iktp['siswa']);

        // Peta tema kelas ini di semester ini (guru hanya melihat yang sudah ditetapkan, sama dengan daftar Peta Tema)
        $tema = PetaTema::where('id_kelas', $idKelas)->where(fn($q) => $q->where('id_periode', $idPeriode)->orWhereNull('id_periode'))
            ->when(!$user->isPengelola(), fn($q) => $q->where('status', 'DISETUJUI'))
            ->orderBy('tanggal_mulai')->orderBy('created_at')
            ->get(['id_peta', 'judul', 'status', 'tanggal_mulai', 'jumlah_minggu', 'jaring', 'minggu']);

        // IKTP → tautan tema: lewat cabang spider web, dan minggu tema yang mencapainya
        $tautan = [];
        foreach ($tema as $t) {
            $mingguPer = [];
            foreach (PetaTema::normalMinggu($t->minggu, (int) $t->jumlah_minggu) as $m) {
                foreach ($m['tp'] as $tp) $mingguPer[$tp][] = $m['ke'];
            }
            foreach (PetaTema::tpJaring(PetaTema::normalJaring($t->jaring)) as $tp) {
                $tautan[$tp][] = ['id_peta' => $t->id_peta, 'judul' => $t->judul, 'status' => $t->status, 'minggu' => $mingguPer[$tp] ?? []];
            }
        }

        // IKTP → elemen CP lewat baris ATP kelas & semester ini
        $idInd = collect($iktp['materi'])->flatMap(fn($m) => collect($m['indikator'])->pluck('id_indikator'))->all();
        $elemen = $idInd ? DB::table('atp_baris as b')->join('atp as a', 'a.id_atp', '=', 'b.id_atp')
            ->join('capaian_pembelajaran as c', 'c.id_cp', '=', 'b.id_cp')
            ->whereIn('b.id_indikator', $idInd)->where('a.id_kelas', $idKelas)->where('a.id_periode', $idPeriode)
            ->pluck('c.elemen', 'b.id_indikator')->all() : [];

        $mapel = collect($iktp['materi'])->groupBy('id_mapel')->map(function ($daftar, $idMapel) use ($tautan, $elemen, $fase) {
            $baris = $daftar->flatMap(fn($m) => collect($m['indikator'])->where('aktif', true)->map(fn($i) => [
                'id_indikator' => $i['id_indikator'], 'nomor' => $i['nomor'], 'deskripsi' => $i['deskripsi'],
                'id_materi' => $m['id_materi'], 'nama_materi' => $m['nama_materi'], 'elemen' => $elemen[$i['id_indikator']] ?? null,
                'tema' => $tautan[$i['id_indikator']] ?? [],
                'dinilai' => $i['dinilai'], 'tuntas' => $i['tuntas'], 'rata' => $i['rata'],
            ]))->values();
            $tertaut = $baris->filter(fn($b) => $b['tema']);
            $cp = CapaianPembelajaran::where('id_mapel', $idMapel)->when($fase, fn($q) => $q->where('fase', $fase))
                ->orderBy('urutan')->pluck('elemen')->filter()->unique()->values();
            $tersentuh = $tertaut->pluck('elemen')->filter()->unique()->values();
            $dinilai = $tertaut->sum('dinilai');
            return [
                'id_mapel' => $idMapel, 'nama_mapel' => $daftar->first()['nama_mapel'], 'kkm' => $daftar->first()['kkm'],
                'jumlah_iktp' => $baris->count(), 'tertaut_tema' => $tertaut->count(),
                'tertaut_minggu' => $tertaut->filter(fn($b) => collect($b['tema'])->contains(fn($t) => $t['minggu']))->count(),
                // Ketuntasan IKTP yang dicapai lewat tema: persen nilai siswa ≥ KKM dari seluruh nilai IKTP itu
                'persen_tuntas_tema' => $dinilai ? round($tertaut->sum('tuntas') / $dinilai * 100) : null,
                'elemen_cp' => $cp->map(fn($e) => ['elemen' => $e, 'tersentuh' => $tersentuh->contains($e)])->all(),
                'iktp' => $baris->all(),
            ];
        })->filter(fn($m) => $m['jumlah_iktp'] > 0)->sortBy('nama_mapel')->values();

        $total = $mapel->sum('jumlah_iktp');
        return [
            'periode' => $iktp['periode'], 'kelas' => $kelas, 'wali' => $iktp['wali'], 'fase' => $fase, 'jumlah_siswa' => $jumlahSiswa,
            'tema' => $tema->map(fn($t) => [
                'id_peta' => $t->id_peta, 'judul' => $t->judul, 'status' => $t->status, 'tanggal_mulai' => $t->tanggal_mulai?->format('Y-m-d'),
                'jumlah_minggu' => $t->jumlah_minggu,
                'minggu' => collect(PetaTema::normalMinggu($t->minggu, (int) $t->jumlah_minggu))->map(fn($m) => ['ke' => $m['ke'], 'judul' => $m['judul'], 'jumlah_tp' => count($m['tp'])])->all(),
            ])->values(),
            'mapel' => $mapel,
            'ringkasan' => [
                'jumlah_tema' => $tema->count(), 'jumlah_iktp' => $total, 'tertaut_tema' => $mapel->sum('tertaut_tema'),
                'persen_tertaut' => $total ? round($mapel->sum('tertaut_tema') / $total * 100) : null,
                'elemen_cp' => $mapel->sum(fn($m) => count($m['elemen_cp'])),
                'elemen_tersentuh' => $mapel->sum(fn($m) => collect($m['elemen_cp'])->where('tersentuh', true)->count()),
            ],
        ];
    }
}
