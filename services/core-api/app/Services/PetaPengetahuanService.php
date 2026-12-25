<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\PetaTema;
use App\Models\SchoolSetting;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Peta Pengetahuan (kurikulum PBPM) satu kelas & semester, hanya baca:
 *   Filosofi lembaga → Peta Tema → cabang mapel → Materi (TP) → IKTP.
 * Tiap materi masuk tepat satu cabang: cabang tema kelasnya untuk mapel itu (yang memuat IKTP materi diutamakan,
 * lalu tema yang sudah ditetapkan); materi tanpa cabang masuk simpul "Belum masuk tema".
 * Warna = ketuntasan kelas: persen pasangan siswa × IKTP yang mencapai KKM, dari nilai IKTP efektif yang sama
 * dengan halaman IKTP & Ketuntasan dan rapor. Tanpa peringkat siswa.
 * Lingkup: pengelola & peninjau semua kelas; guru hanya kelas yang diampu dan binaan.
 */
class PetaPengetahuanService
{
    /** Batas warna: ≥75% tuntas hijau, ≥50% kuning, di bawahnya merah (sama dengan tanda merah halaman IKTP). */
    public const AMBANG_TUNTAS = 75;
    public const AMBANG_SEBAGIAN = 50;

    public static function peta(User $user, string $idPeriode, ?string $idKelas = null): array
    {
        $jangkau = $user->kelasTerjangkau();
        $daftarKelas = Classes::when($jangkau !== null, fn($q) => $q->whereIn('id_kelas', $jangkau))->orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas']);
        $idKelas = $idKelas ?: $daftarKelas->first()?->id_kelas;
        abort_if(!$idKelas, 404, 'Belum ada kelas yang dapat Anda lihat.');
        abort_if(!$user->menjangkauKelas($idKelas), 403, 'Anda hanya dapat melihat kelas yang Anda ampu atau bina.');

        $dasar = IktpService::peta($user, $idPeriode, $idKelas);
        $model = MasterMateri::with(['indikator' => fn($q) => $q->where('aktif', true)->select('id_indikator', 'id_materi')])
            ->whereIn('id_materi', collect($dasar['materi'])->pluck('id_materi'))->get()->keyBy('id_materi');
        $deskripsi = $model->map(fn($m) => $m->deskripsi_kompetensi);

        $tema = PetaTema::where('id_kelas', $idKelas)
            ->where(fn($q) => $q->where('id_periode', $idPeriode)->orWhereNull('id_periode'))
            ->orderByRaw("CASE WHEN status = 'DISETUJUI' THEN 0 ELSE 1 END")->orderBy('judul')
            ->get(['id_peta', 'judul', 'id_kelas', 'konteks_lokal', 'jumlah_minggu', 'status', 'jaring', 'id_periode']);

        $filosofi = SchoolSetting::filosofi();
        $simpul = [[
            'id' => 'akar', 'jenis' => 'akar', 'induk' => null,
            'label' => $filosofi['visi'] ?? 'Visi lembaga', 'sub' => $filosofi['rumus'] ?? null,
            'rincian' => ['lembaga' => $filosofi['lembaga'] ?? null, 'misi' => $filosofi['misi'] ?? []],
        ]];
        foreach ($tema as $t) {
            $simpul[] = [
                'id' => "tema:$t->id_peta", 'jenis' => 'tema', 'induk' => 'akar',
                'label' => $t->judul, 'sub' => $t->status === 'DISETUJUI' ? 'Ditetapkan' : 'Draf',
                'rincian' => ['konteks_lokal' => $t->konteks_lokal, 'jumlah_minggu' => $t->jumlah_minggu],
                'tautan' => '/dashboard/perangkat-ajar?tab=tema',
            ];
        }

        // Materi → cabang: [id_peta|null, cabang|null]
        $cabangDipakai = [];
        $tanpaTema = false;
        foreach ($dasar['materi'] as $m) {
            $mm = $model[$m['id_materi']] ?? null;
            $iktpMateri = $mm ? $mm->indikator->pluck('id_indikator')->all() : [];
            [$idPeta, $cabang] = self::cabangMateri($m['id_mapel'], $iktpMateri, $tema);
            [$stes, $aset, $sumber] = $mm ? StesAsetService::penandaEfektif($mm, $tema) : [[], [], null];
            if ($idPeta) {
                $idCabang = "cabang:$idPeta:{$m['id_mapel']}";
                $cabangDipakai[$idCabang] ??= [
                    'id' => $idCabang, 'jenis' => 'cabang', 'induk' => "tema:$idPeta",
                    'label' => $cabang['nama'] ?? $m['nama_mapel'], 'sub' => $m['nama_mapel'],
                    'rincian' => ['kalibrasi' => $cabang['kalibrasi'] ?? null, 'stes' => $cabang['stes'] ?? [], 'aset' => $cabang['aset'] ?? []],
                    'tautan' => '/dashboard/perangkat-ajar?tab=tema',
                ];
            } else {
                $tanpaTema = true;
                $idCabang = "cabang:tanpa:{$m['id_mapel']}";
                $cabangDipakai[$idCabang] ??= [
                    'id' => $idCabang, 'jenis' => 'cabang', 'induk' => 'tema:tanpa',
                    'label' => $m['nama_mapel'], 'sub' => 'Belum masuk tema', 'rincian' => ['stes' => [], 'aset' => []],
                ];
            }

            $aktif = collect($m['indikator'])->filter(fn($i) => $i['aktif'])->values();
            $simpul[] = [
                'id' => "materi:{$m['id_materi']}", 'jenis' => 'materi', 'induk' => $idCabang,
                'label' => $m['nama_materi'], 'sub' => $m['nama_mapel'],
                'rincian' => [
                    'tp' => $deskripsi[$m['id_materi']] ?? null, 'kkm' => $m['kkm'], 'salinan' => $m['salinan'],
                    'stes' => $stes, 'aset' => $aset, 'penanda_dari' => $sumber, 'iktp' => $aktif->count(),
                ],
                'tautan' => '/dashboard/master-materi',
            ];
            foreach ($aktif as $i) {
                $simpul[] = [
                    'id' => "iktp:{$i['id_indikator']}", 'jenis' => 'iktp', 'induk' => "materi:{$m['id_materi']}",
                    'label' => $i['rapi'] ?? $i['deskripsi'], 'sub' => "IKTP {$i['nomor']}",
                    'rincian' => ['rata' => $i['rata'], 'kkm' => $m['kkm']],
                    'tautan' => "/dashboard/iktp?id_periode=$idPeriode&id_kelas=$idKelas&id_mapel={$m['id_mapel']}",
                    '_tuntas' => $i['tuntas'], '_dinilai' => $i['dinilai'],
                ];
            }
        }
        if ($tanpaTema) {
            $simpul[] = ['id' => 'tema:tanpa', 'jenis' => 'tema', 'induk' => 'akar', 'label' => 'Belum masuk tema', 'sub' => 'Materi tanpa cabang Peta Tema', 'rincian' => [], 'tanpa' => true];
        }
        $simpul = array_merge($simpul, array_values($cabangDipakai));

        $simpul = self::hitungKetuntasan(collect($simpul));
        $jumlah = fn($jenis) => $simpul->where('jenis', $jenis)->count();
        $iktp = $simpul->where('jenis', 'iktp');

        return [
            'periode' => $dasar['periode'],
            'kelas' => $dasar['kelas'],
            'daftar_kelas' => $daftarKelas,
            'ambang' => ['tuntas' => self::AMBANG_TUNTAS, 'sebagian' => self::AMBANG_SEBAGIAN],
            'simpul' => $simpul->values()->all(),
            'ringkas' => [
                'tema' => $tema->count(), 'cabang' => $jumlah('cabang'), 'materi' => $jumlah('materi'), 'iktp' => $iktp->count(),
                'tanpa_tema' => $simpul->where('jenis', 'materi')->filter(fn($s) => str_starts_with($s['induk'], 'cabang:tanpa:'))->count(),
                'status' => collect(['tuntas', 'sebagian', 'rendah', 'belum'])->mapWithKeys(fn($s) => [$s => $iktp->where('ketuntasan.status', $s)->count()])->all(),
            ],
        ];
    }

    /** [id_peta, cabang] untuk materi: cabang mapel yang memuat IKTP-nya lebih dulu, lalu tema ditetapkan (urutan $tema). */
    private static function cabangMateri(string $idMapel, array $iktp, Collection $tema): array
    {
        $calon = [];
        foreach ($tema as $urut => $t) {
            foreach ($t->jaring['mapel'] ?? [] as $c) {
                if (($c['id_mapel'] ?? null) !== $idMapel) continue;
                $calon[] = ['cocok' => (bool) array_intersect($c['tp'] ?? [], $iktp), 'urut' => $urut, 'id' => $t->id_peta, 'c' => $c];
            }
        }
        if (!$calon) return [null, null];
        usort($calon, fn($a, $b) => [!$a['cocok'], $a['urut']] <=> [!$b['cocok'], $b['urut']]);
        return [$calon[0]['id'], $calon[0]['c']];
    }

    /** Ketuntasan berjenjang: IKTP sendiri; materi/cabang/tema/akar = jumlah pasangan tuntas ÷ dinilai IKTP di bawahnya. */
    private static function hitungKetuntasan(Collection $simpul): Collection
    {
        $anak = $simpul->groupBy('induk');
        $hasil = [];
        $hitung = function (array $s) use (&$hitung, $anak, &$hasil): array {
            if ($s['jenis'] === 'iktp') {
                [$t, $d] = [$s['_tuntas'], $s['_dinilai']];
                $daun = 1;
            } else {
                $t = $d = $daun = 0;
                foreach ($anak[$s['id']] ?? [] as $c) {
                    $k = $hitung($c);
                    $t += $k[0]; $d += $k[1]; $daun += $k[2];
                }
            }
            $persen = $d ? round($t / $d * 100, 1) : null;
            $hasil[$s['id']] = collect($s)->except(['_tuntas', '_dinilai'])->all() + ['ketuntasan' => [
                'tuntas' => $t, 'dinilai' => $d, 'persen' => $persen, 'status' => self::status($persen), 'iktp' => $daun,
            ]];
            return [$t, $d, $daun];
        };
        $hitung($simpul->firstWhere('id', 'akar'));
        return $simpul->map(fn($s) => $hasil[$s['id']] ?? null)->filter()->values();
    }

    public static function status(?float $persen): string
    {
        if ($persen === null) return 'belum';
        return $persen >= self::AMBANG_TUNTAS ? 'tuntas' : ($persen >= self::AMBANG_SEBAGIAN ? 'sebagian' : 'rendah');
    }
}
