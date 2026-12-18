<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\MasterMBK;
use App\Models\MasterPeriode;
use App\Models\SchoolSetting;
use App\Models\Subject;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use App\Services\JurnalAIService;
use App\Services\NilaiRapor;
use App\Services\PengaturanRaporService;
use App\Services\RemedialService;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Data untuk "Panduan Penilaian STNKM" (tab Dokumen Teknis, khusus Admin), yang disusun menjadi Excel di peramban.
 * Berisi parameter penilaian yang berlaku saat ini (diambil dari kode dan pengaturan sekolah, jadi dokumen selalu ikut
 * aplikasi) dan data telusur satu rombel: setiap nilai, setiap jurnal, dan angka rapor resmi dari NilaiRapor, supaya
 * pembaca bisa menghitung ulang rapor dengan rumus Excel dan mencocokkannya dengan aplikasi.
 *
 * Data dianonimkan: siswa menjadi Siswa-01…, guru menjadi Guru-01…; narasi jurnal tidak dikirim.
 */
class DokumenPenilaianController extends Controller
{
    private const DIMENSI = ['S', 'T', 'N', 'K', 'M'];

    /** Berkas kode yang memuat aturan penilaian; waktu ubah terakhirnya ditulis di dokumen sebagai versi rumus. */
    private const BERKAS_RUMUS = [
        'app/Services/NilaiRapor.php', 'app/Http/Controllers/Api/NilaiController.php', 'app/Http/Controllers/Api/JurnalController.php',
        'app/Services/JurnalAIService.php', 'app/Services/RemedialService.php', 'app/Services/PengaturanRaporService.php',
        'app/Models/TransNilai.php', 'app/Http/Controllers/Api/DokumenPenilaianController.php',
    ];

    public function index(Request $request)
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Dokumen Teknis hanya dapat dibuka Admin.');
        $request->validate([
            'id_periode' => 'nullable|exists:master_periode,id_periode',
            'id_kelas' => 'nullable|exists:classes,id_kelas',
        ]);

        $periode = MasterPeriode::find($request->id_periode ?: RiwayatRombel::periodeAktif()) ?? MasterPeriode::orderByDesc('created_at')->first();
        $kelasDaftar = Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas']);
        $idKelas = $request->id_kelas ?: $this->kelasTerbanyakNilai($periode?->id_periode) ?: $kelasDaftar->first()?->id_kelas;

        return response()->json([
            'meta' => $this->meta(),
            'periode_daftar' => MasterPeriode::orderBy('tahun_ajaran')->orderBy('semester')->get(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif']),
            'kelas_daftar' => $kelasDaftar,
            'periode' => $periode?->only(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif']) + [
                'tanggal_mulai' => $periode?->tanggal_mulai?->toDateString(), 'tanggal_selesai' => $periode?->tanggal_selesai?->toDateString(),
            ],
            'parameter' => $this->parameter($periode),
            'telusur' => $periode && $idKelas ? $this->telusur($periode, $idKelas) : null,
        ]);
    }

    private function meta(): array
    {
        $waktu = array_map(fn($f) => @filemtime(base_path($f)) ?: 0, self::BERKAS_RUMUS);
        return [
            'sekolah' => SchoolSetting::query()->value('nama_sekolah') ?: config('app.name'),
            'dihasilkan' => now()->toIso8601String(),
            'rumus_diperbarui' => date(DATE_ATOM, max($waktu) ?: time()),
            'berkas_rumus' => self::BERKAS_RUMUS,
        ];
    }

    /** Rombel dengan nilai terbanyak pada semester itu (bawaan pilihan telusur). */
    private function kelasTerbanyakNilai(?string $idPeriode): ?string
    {
        if (!$idPeriode) return null;
        return TransNilai::where('id_periode', $idPeriode)->select('id_kelas', DB::raw('count(*) n'))
            ->groupBy('id_kelas')->orderByDesc('n')->value('id_kelas');
    }

    /** Parameter penilaian yang berlaku: pengaturan rapor semester, KKTP, remedial, matriks, mapel, jurnal. */
    private function parameter(?MasterPeriode $periode): array
    {
        $atur = $periode ? PengaturanRaporService::untuk($periode) : null;
        $sek = SchoolSetting::first();
        $jurnal = ['BONUS' => ['n' => 0, 'positif' => 0, 'negatif' => 0, 'nol' => 0], 'PISAH' => ['n' => 0, 'positif' => 0, 'negatif' => 0, 'nol' => 0]];
        if ($periode) {
            [$mulai, $selesai] = $periode->rentang();
            $total = '("val_S" + "val_T" + "val_N" + "val_K" + "val_M")';
            foreach (TransJurnal::whereBetween('tanggal', [$mulai->toDateString(), $selesai->toDateString()])
                ->selectRaw("mode_dampak, count(*) n, sum(case when $total > 0 then 1 else 0 end) positif, sum(case when $total < 0 then 1 else 0 end) negatif")
                ->groupBy('mode_dampak')->get() as $r) {
                $jurnal[$r->mode_dampak] = ['n' => (int) $r->n, 'positif' => (int) $r->positif, 'negatif' => (int) $r->negatif, 'nol' => (int) $r->n - (int) $r->positif - (int) $r->negatif];
            }
        }

        return [
            'rapor' => [
                'mode_kalkulasi' => $atur['mode_kalkulasi'] ?? '2',
                'bobot' => array_merge(PengaturanRaporService::BOBOT_BAWAAN, $atur['bobot'] ?? []),
                'tanggal_rapor' => $atur['tanggal_rapor'] ?? null,
                'tersimpan' => (bool) ($atur['tersimpan'] ?? false),
                'batas_ubah' => $atur['batas_ubah'] ?? null,
                'tertutup' => $atur['tertutup'] ?? null,
            ],
            'kktp' => [
                'cukup' => (int) ($sek?->kktp_cukup ?? 70), 'baik' => (int) ($sek?->kktp_baik ?? 80), 'sangat_baik' => (int) ($sek?->kktp_sangat_baik ?? 90),
            ],
            'batas_nilai_remedial' => $sek?->batas_nilai_remedial ?? 'KKM',
            'aktivitas' => MasterMBK::orderBy('jenis_asesmen')->orderBy('kategori_penilaian')->get()->map(fn($m) => [
                'nama' => $m->kategori_penilaian, 'jenis_asesmen' => $m->jenis_asesmen ?? 'FORMATIF',
                ...collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) $m->{"mat_$d"}])->all(),
            ])->values(),
            'matriks_materi' => MasterMateri::selectRaw('"mat_S", "mat_T", "mat_N", "mat_K", "mat_M", count(*) n')
                ->groupBy('mat_S', 'mat_T', 'mat_N', 'mat_K', 'mat_M')->orderByDesc('n')->get()
                ->map(fn($r) => [...collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) $r->{"mat_$d"}])->all(), 'n' => (int) $r->n])->values(),
            'mapel' => Subject::orderBy('kelompok')->orderBy('nama_mapel')->get(['nama_mapel', 'nama_rapor', 'kelompok', 'kkm'])
                ->map(fn($m) => ['nama' => trim((string) $m->nama_mapel), 'nama_rapor' => $m->nama_rapor, 'kelompok' => $m->kelompok ?: Subject::UMUM, 'kkm' => (float) ($m->kkm ?? 75)])->values(),
            'jurnal' => $jurnal,
            'kamus_heuristik' => app(JurnalAIService::class)->kamusHeuristik(),
        ];
    }

    /** Data telusur satu rombel pada satu semester, dianonimkan. */
    private function telusur(MasterPeriode $periode, string $idKelas): array
    {
        $kelas = Classes::find($idKelas);
        $siswa = RiwayatRombel::anggota($idKelas, $periode->id_periode)->with('agama:id_agama,nama_agama')
            ->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'id_agama', 'jenis_kelamin']);
        $alias = $siswa->values()->mapWithKeys(fn($s, $i) => [$s->id_siswa => sprintf('Siswa-%02d', $i + 1)]);
        $ids = $siswa->pluck('id_siswa')->all();
        $tingkat = preg_match('/\d+/', (string) $kelas?->nama_kelas, $m) ? (int) $m[0] : 0;

        // Nama guru disamarkan berurutan menurut kemunculan
        $guru = [];
        $samarGuru = function (?string $id) use (&$guru) {
            if (!$id) return '-';
            return $guru[$id] ??= sprintf('Guru-%02d', count($guru) + 1);
        };

        $mapel = Subject::get(['id_mapel', 'nama_mapel', 'kkm', 'kelompok'])->keyBy('id_mapel');
        $aktivitas = MasterMBK::get()->keyBy('id_jenis');
        $diagnostik = TransNilai::jenisDiagnostik();

        $semua = TransNilai::with('materi:id_materi,nama_materi,mat_S,mat_T,mat_N,mat_K,mat_M')
            ->where('id_periode', $periode->id_periode)->where('id_kelas', $idKelas)->whereIn('id_siswa', $ids ?: ['-'])
            ->orderBy('tanggal')->orderBy('id_mapel')->get();
        $efektif = TransNilai::efektif()->whereIn('id_nilai', $semua->pluck('id_nilai'))->pluck('id_nilai')->flip();
        // Nilai sesudah kebijakan batas remedial (salinan, data tidak disimpan ulang)
        $dibatasi = RemedialService::batasiNilai($semua->map(fn($n) => (object) ['tipe_nilai' => $n->tipe_nilai, 'id_mapel' => $n->id_mapel, 'nilai' => (float) $n->nilai]));

        $agamaSiswa = $siswa->mapWithKeys(fn($s) => [$s->id_siswa => mb_strtolower((string) ($s->agama->nama_agama ?? ''))]);
        $nilai = $semua->values()->map(function ($n, $i) use ($alias, $mapel, $aktivitas, $diagnostik, $efektif, $dibatasi, $agamaSiswa, $tingkat, $samarGuru) {
            $m = $mapel[$n->id_mapel] ?? null;
            $namaMapel = trim((string) ($m?->nama_mapel ?? $n->id_mapel));
            $a = $aktivitas[$n->id_jenis] ?? null;
            $alasan = match (true) {
                in_array($n->id_jenis, $diagnostik, true) => 'Asesmen diagnostik (tidak direkap)',
                !isset($efektif[$n->id_nilai]) => 'Diganti nilai remedial',
                (float) $n->nilai <= 0 => 'Nilai 0 / kosong',
                !NilaiRapor::mapelBerlaku($namaMapel, $agamaSiswa[$n->id_siswa] ?? '', $tingkat) => 'Mapel tidak berlaku bagi siswa',
                default => null,
            };
            return [
                'siswa' => $alias[$n->id_siswa], 'tanggal' => substr((string) $n->tanggal, 0, 10),
                'mapel' => $namaMapel, 'kkm' => (float) ($m?->kkm ?? 75), 'materi' => $n->materi?->nama_materi ?? '-',
                'aktivitas' => $a?->kategori_penilaian ?? '-', 'jenis_asesmen' => $a?->jenis_asesmen ?? '-',
                'tipe' => $n->tipe_nilai, 'metode' => $n->metode_stnkm ?? 'OTOMATIS', 'guru' => $samarGuru($n->id_guru),
                'nilai' => (float) $n->nilai, 'nilai_dipakai' => (float) $dibatasi[$i]->nilai,
                'mat_aktivitas' => collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) ($a?->{"mat_$d"} ?? 1)])->all(),
                'mat_materi' => collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) ($n->materi?->{"mat_$d"} ?? 1)])->all(),
                'poin' => collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) $n->{"poin_$d"}])->all(),
                'ikut_rapor' => $alasan === null, 'alasan' => $alasan,
            ];
        });

        [$mulai, $selesai] = $periode->rentang();
        $jurnal = TransJurnal::whereIn('id_siswa', $ids ?: ['-'])->whereBetween('tanggal', [$mulai->toDateString(), $selesai->toDateString()])
            ->orderBy('tanggal')->get(['id_siswa', 'id_guru', 'tanggal', 'mode_dampak', 'sensitif', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M'])
            ->map(fn($j) => [
                'siswa' => $alias[$j->id_siswa], 'tanggal' => $j->tanggal?->toDateString() ?? (string) $j->tanggal,
                'mode' => $j->mode_dampak, 'guru' => $samarGuru($j->id_guru), 'sensitif' => (bool) $j->sensitif,
                ...collect(self::DIMENSI)->mapWithKeys(fn($d) => [$d => (float) $j->{"val_$d"}])->all(),
            ])->values();

        // Angka rapor resmi dari mesin rapor server (dihitung dari data hidup, bukan arsip), untuk dicocokkan
        $rapor = NilaiRapor::semester($periode->id_periode, $ids, false);
        $baris = [];
        foreach ($siswa as $s) {
            $grup = $rapor[$s->id_siswa] ?? [];
            foreach ($grup as $g) {
                $baris[] = ['siswa' => $alias[$s->id_siswa], 'mapel' => $g['nama'], 'kelompok' => $g['kelompok'] ?: Subject::UMUM, 'kkm' => $g['kkm'], 'nilai_aplikasi' => $g['nilai'], 'jumlah_nilai' => $g['jumlah']];
            }
        }

        return [
            'kelas' => $kelas?->nama_kelas, 'tingkat' => $tingkat,
            'siswa' => $siswa->map(fn($s) => [
                'alias' => $alias[$s->id_siswa], 'jenis_kelamin' => $s->jenis_kelamin, 'agama' => $s->agama->nama_agama ?? '-',
                'jumlah_mapel' => count($rapor[$s->id_siswa] ?? []),
            ])->values(),
            'nilai' => $nilai,
            'jurnal' => $jurnal,
            'rapor' => $baris,
            'jumlah_guru' => count($guru),
        ];
    }
}
