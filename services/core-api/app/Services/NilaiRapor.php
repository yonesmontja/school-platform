<?php

namespace App\Services;

use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\Subject;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use App\Models\TransRaporTerbit;

/**
 * Nilai akhir rapor per mapel di server, sama persis dengan hitungRapor (apps/web/components/rapor/raporDokumen.jsx):
 * mapel yang berlaku menurut agama & tingkat, mapel bernama sama digabung, kalkulasi sesuai pengaturan rapor semester
 * (1 Konvensional, 2 Hibrida = rata-rata + bonus jurnal dibagi rata ke semua mapel, 3 Absolut = poin STNKM tertimbang +
 * bonus jurnal), dibulatkan seperti Math.round. Dipakai Rekam Jejak/Buku Induk, kenaikan kelas, dan peringatan dini agar
 * hanya ada satu angka resmi per siswa per semester.
 *
 * Semester yang pengaturan rapornya sudah tetap memakai arsip rapor resmi (nilai seperti dibagikan) bila ada.
 */
class NilaiRapor
{
    private const DIMENSI = ['S', 'T', 'N', 'K', 'M'];

    /** Sama dengan mapelBerlaku di raporDokumen.jsx */
    public static function mapelBerlaku(string $namaMapel, string $agama, int $tingkat): bool
    {
        $nm = mb_strtolower($namaMapel);
        if (str_contains($nm, 'agama')) {
            if ($agama === '' || $agama === '-') return true;
            if (str_contains($agama, 'kristen')) return str_contains($nm, 'kristen') && !str_contains($nm, 'katolik');
            foreach (['katolik', 'islam', 'hindu', 'buddha', 'konghucu'] as $a) if (str_contains($agama, $a)) return str_contains($nm, $a);
            return false;
        }
        if (($nm === 'ipa' || $nm === 'ips') && $tingkat >= 1 && $tingkat <= 3) return false;
        return true;
    }

    private static function rata(array $v): float
    {
        return $v ? array_sum($v) / count($v) : 0.0;
    }

    /**
     * Nilai rapor resmi semester $idPeriode untuk siswa $idSiswa.
     * @return array<string, array<int, array{kunci:string, id_mapel:string, ids:string[], nama:string, kkm:float, kelompok:?string, nilai:?int, jumlah:int}>>
     *         id_siswa => baris mapel (urutan seperti di rapor); 'sumber' tiap siswa ada di self::$sumber
     */
    public static function semester(string $idPeriode, array $idSiswa, bool $pakaiArsip = true): array
    {
        $periode = MasterPeriode::find($idPeriode);
        if (!$periode || !$idSiswa) return [];
        $atur = PengaturanRaporService::untuk($periode);
        $mode = $atur['mode_kalkulasi'] ?? '2';
        $bobot = array_merge(PengaturanRaporService::BOBOT_BAWAAN, $atur['bobot'] ?? []);
        $subjects = Subject::orderBy('kelompok')->orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel', 'kkm', 'kelompok']);
        $hasil = [];

        // Semester yang sudah tetap: nilai dari arsip rapor resmi
        if ($pakaiArsip && $atur['tertutup']) {
            $perNama = $subjects->groupBy(fn($m) => mb_strtolower(trim($m->nama_mapel)));
            foreach (TransRaporTerbit::berlaku()->where('id_periode', $idPeriode)->whereIn('id_siswa', $idSiswa)->whereNotNull('arsip')->get() as $t) {
                $hasil[$t->id_siswa] = collect($t->arsip['mapelRows'] ?? [])->map(function ($r) use ($perNama) {
                    $kunci = mb_strtolower(trim((string) $r['nama']));
                    $g = $perNama->get($kunci, collect());
                    return ['kunci' => $kunci, 'id_mapel' => $g->first()?->id_mapel ?? $kunci, 'ids' => $g->pluck('id_mapel')->all(), 'nama' => $r['nama'],
                        'kkm' => (float) ($r['kkm'] ?? 75), 'kelompok' => $g->first()?->kelompok, 'nilai' => isset($r['nilai']) ? (int) $r['nilai'] : null, 'jumlah' => 0, 'arsip' => true];
                })->values()->all();
            }
        }
        $sisa = array_values(array_diff($idSiswa, array_keys($hasil)));
        if (!$sisa) return $hasil;

        $siswa = Student::with('agama:id_agama,nama_agama')->whereIn('id_siswa', $sisa)->get(['id_siswa', 'id_agama', 'id_kelas'])->keyBy('id_siswa');
        $kelasSiswa = collect($sisa)->mapWithKeys(fn($id) => [$id => RiwayatRombel::kelasSiswa($id, $idPeriode)]);
        $namaKelas = Classes::whereIn('id_kelas', $kelasSiswa->filter()->unique())->pluck('nama_kelas', 'id_kelas');
        $nilai = RemedialService::batasiNilai(TransNilai::efektif()->where('id_periode', $idPeriode)->whereIn('id_siswa', $sisa)
            ->get(['id_siswa', 'id_mapel', 'id_kelas', 'tipe_nilai', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M']))->groupBy('id_siswa');
        [$mulai, $selesai] = $periode->rentang();
        $bonus = TransJurnal::whereIn('id_siswa', $sisa)->where('mode_dampak', 'BONUS')
            ->whereBetween('tanggal', [$mulai->toDateString(), $selesai->toDateString()])
            ->get(['id_siswa', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M'])
            ->groupBy('id_siswa')->map(fn($g) => $g->sum(fn($j) => (float) $j->val_S + (float) $j->val_T + (float) $j->val_N + (float) $j->val_K + (float) $j->val_M));
        $totalBobot = array_sum($bobot) ?: 1;

        foreach ($sisa as $id) {
            $agama = mb_strtolower((string) ($siswa[$id]->agama->nama_agama ?? ''));
            $idKelas = $kelasSiswa[$id];
            $tingkat = preg_match('/\d+/', (string) ($namaKelas[$idKelas] ?? ''), $m) ? (int) $m[0] : 0;
            $grup = [];
            foreach ($subjects as $s) {
                $nama = trim((string) $s->nama_mapel);
                if (!self::mapelBerlaku($nama, $agama, $tingkat)) continue;
                $k = mb_strtolower($nama);
                if (isset($grup[$k])) $grup[$k]['ids'][] = $s->id_mapel;
                else $grup[$k] = ['kunci' => $k, 'id_mapel' => $s->id_mapel, 'ids' => [$s->id_mapel], 'nama' => $nama, 'kkm' => (float) ($s->kkm ?? 75), 'kelompok' => $s->kelompok];
            }
            $bonusPerMapel = (float) ($bonus[$id] ?? 0) / (count($grup) ?: 1);
            // Rapor memakai nilai rombel siswa pada semester itu
            $milik = collect($nilai->get($id, []))->filter(fn($n) => !$idKelas || $n->id_kelas === $idKelas);
            $hasil[$id] = array_values(array_map(function ($g) use ($milik, $mode, $bobot, $totalBobot, $bonusPerMapel) {
                $baris = $milik->filter(fn($n) => in_array($n->id_mapel, $g['ids'], true) && (float) $n->nilai > 0)->values();
                if ($baris->isEmpty()) return $g + ['nilai' => null, 'jumlah' => 0];
                if ($mode === '3') {
                    $akhir = 0.0;
                    foreach (self::DIMENSI as $d) $akhir += self::rata($baris->map(fn($n) => (float) $n->{"poin_$d"})->all()) * $bobot[$d];
                    $akhir = $akhir / $totalBobot + $bonusPerMapel;
                } else {
                    $akhir = self::rata($baris->map(fn($n) => (float) $n->nilai)->all()) + ($mode === '2' ? $bonusPerMapel : 0);
                }
                // Math.round untuk bilangan tak negatif
                return $g + ['nilai' => (int) floor(min(max($akhir, 0), 100) + 0.5), 'jumlah' => $baris->count()];
            }, $grup));
        }
        return $hasil;
    }

    /** Rata-rata rapor (seperti rataUmum di rapor) dari baris semester(). */
    public static function rataUmum(array $baris): ?float
    {
        $isi = array_filter(array_column($baris, 'nilai'), fn($v) => $v !== null);
        return $isi ? round(array_sum($isi) / count($isi), 1) : null;
    }
}
