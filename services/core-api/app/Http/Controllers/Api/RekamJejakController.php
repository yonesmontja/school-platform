<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\Subject;
use App\Models\TransCatatanWali;
use App\Models\TransJurnal;
use App\Models\TransKenaikan;
use App\Models\TransNilai;
use App\Models\TransNilaiP5;
use App\Models\TransPembinaanPresensi;
use App\Models\TransPresensi;
use App\Services\RemedialService;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;

/**
 * Rekam jejak (buku induk) seorang siswa: biodata dan ringkasan setiap semester sejak pertama tercatat —
 * rombel & wali kelas, nilai per mapel, kehadiran, jurnal, pembinaan, P5, catatan wali, dan keputusan kenaikan.
 * Rincian nilai harian dan jurnal per semester dimuat terpisah bila diminta.
 * Akses: admin & kepala sekolah, wali kelas siswa sekarang, serta siswa/orang tua untuk dirinya sendiri.
 */
class RekamJejakController extends Controller
{
    private function siswa(Request $request, string $id): Student
    {
        $siswa = Student::with(['kelas:id_kelas,nama_kelas,tingkat', 'agama:id_agama,nama_agama', 'suku', 'ortu', 'wali', 'sekolahAsal'])->find($id);
        abort_unless($siswa && $request->user()->bolehDashboardSiswa($siswa), 403, 'Rekam jejak siswa ini tidak dapat diakses dari akun Anda.');
        return $siswa;
    }

    public function show(Request $request, string $id)
    {
        $siswa = $this->siswa($request, $id);
        $riwayat = collect(RiwayatRombel::riwayatSiswa($id));
        $periode = $riwayat->pluck('id_periode');
        $mapel = Subject::get(['id_mapel', 'nama_mapel', 'kkm', 'kelompok'])->keyBy('id_mapel');

        // Nilai per mapel = nilai rapor resmi semester itu (kalkulasi pengaturan rapor semester; arsip bila sudah tetap)
        $nilai = $periode->mapWithKeys(fn($p) => [$p => \App\Services\NilaiRapor::semester($p, [$id])[$id] ?? []]);
        $presensi = TransPresensi::where('id_siswa', $id)->whereIn('id_periode', $periode)
            ->selectRaw('id_periode, status_kehadiran, count(*) as n')->groupBy('id_periode', 'status_kehadiran')->get()->groupBy('id_periode');
        $catatan = TransCatatanWali::where('id_siswa', $id)->whereIn('id_periode', $periode)->pluck('catatan_final', 'id_periode');
        $kenaikan = TransKenaikan::where('id_siswa', $id)->whereIn('id_periode', $periode)->get(['id_periode', 'keputusan', 'ke_tingkat', 'disahkan'])->keyBy('id_periode');
        $pembinaan = TransPembinaanPresensi::where('id_siswa', $id)->whereIn('id_periode', $periode)
            ->selectRaw('id_periode, count(*) as n')->groupBy('id_periode')->pluck('n', 'id_periode');
        $p5 = TransNilaiP5::where('id_siswa', $id)->whereIn('id_periode', $periode)
            ->selectRaw('id_periode, count(distinct id_proyek) as n')->groupBy('id_periode')->pluck('n', 'id_periode');
        $jurnal = TransJurnal::where('id_siswa', $id)->get(['tanggal', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M']);
        $karya = \App\Models\TransPortofolio::where('id_siswa', $id)->where('status', 'DISETUJUI')->whereIn('id_periode', $periode)
            ->selectRaw('id_periode, count(*) as n')->groupBy('id_periode')->pluck('n', 'id_periode');
        // Ekskul bernilai tiap semester (nama + predikat) untuk buku induk
        $ekskul = $periode->mapWithKeys(fn($p) => [$p => \App\Services\EkskulService::untukRapor($p, [$id])->map(fn($e) => ['nama' => $e['nama'], 'predikat' => $e['predikat'], 'keterangan' => $e['keterangan']])->values()]);
        $rentang = MasterPeriode::whereIn('id_periode', $periode)->get()->mapWithKeys(fn($p) => [$p->id_periode => $p->rentang()]);

        $semester = $riwayat->map(function ($r) use ($nilai, $mapel, $presensi, $catatan, $kenaikan, $pembinaan, $p5, $karya, $jurnal, $rentang, $ekskul) {
            $perMapel = collect($nilai->get($r['id_periode'], []))->filter(fn($m) => $m['nilai'] !== null)->map(fn($m) => [
                'id_mapel' => $m['id_mapel'], 'nama_mapel' => $m['nama'], 'kelompok' => $m['kelompok'],
                'kkm' => $m['kkm'], 'rata' => $m['nilai'], 'jumlah' => $m['jumlah'], 'dari_arsip' => $m['arsip'] ?? false,
            ])->sortBy('nama_mapel')->values();
            $hadir = collect($presensi->get($r['id_periode'], []))->pluck('n', 'status_kehadiran');
            [$mulai, $selesai] = $rentang[$r['id_periode']] ?? [null, null];
            $j = $mulai ? $jurnal->filter(fn($x) => $x->tanggal >= $mulai->copy()->startOfDay() && $x->tanggal <= $selesai) : collect();
            $total = fn($x) => $x->val_S + $x->val_T + $x->val_N + $x->val_K + $x->val_M;
            $wali = RiwayatRombel::wali($r['id_kelas'], $r['id_periode'], ['id_guru', 'nama_guru']);
            return $r + [
                'wali_kelas' => $wali?->nama_guru,
                'mapel' => $perMapel,
                'rata_rata' => $perMapel->isEmpty() ? null : round($perMapel->avg('rata'), 1),
                'di_bawah_kkm' => $perMapel->filter(fn($m) => $m['rata'] < $m['kkm'])->count(),
                'presensi' => ['hadir' => (int) ($hadir['HADIR'] ?? 0), 'sakit' => (int) ($hadir['SAKIT'] ?? 0), 'izin' => (int) ($hadir['IZIN'] ?? 0), 'alpa' => (int) ($hadir['ALPA'] ?? 0)],
                'jurnal' => ['jumlah' => $j->count(), 'positif' => $j->filter(fn($x) => $total($x) >= 0)->count(), 'perlu_perhatian' => $j->filter(fn($x) => $total($x) < 0)->count()],
                'pembinaan' => (int) ($pembinaan[$r['id_periode']] ?? 0),
                'p5' => (int) ($p5[$r['id_periode']] ?? 0),
                'portofolio' => (int) ($karya[$r['id_periode']] ?? 0),
                'ekskul' => $ekskul->get($r['id_periode'], []),
                'catatan_wali' => $catatan[$r['id_periode']] ?? null,
                'kenaikan' => ($k = $kenaikan->get($r['id_periode'])) && $k->disahkan ? $k->only(['keputusan', 'ke_tingkat']) : null,
            ];
        })->reverse()->values();

        return response()->json([
            'siswa' => $siswa,
            'identitas' => $this->identitas($siswa, $riwayat->first()),
            'semester' => $semester,
            'lintasan' => \App\Services\AnalitikLintasSemester::lintasan($semester->all()),
            'sekolah' => \App\Models\SchoolSetting::untukDokumen(['nama_sekolah', 'npsn', 'alamat_sekolah', 'kota', 'nama_kepsek', 'nip_kepsek']),
        ]);
    }

    /**
     * Keterangan buku induk yang sudah diterjemahkan dari kode: suku, alamat lengkap, pekerjaan orang tua/wali,
     * sekolah asal, dan semester pertama tercatat di sekolah ini.
     */
    private function identitas(Student $siswa, ?array $pertama): array
    {
        $wilayah = \App\Models\MasterWilayah::whereIn('id_wilayah', array_filter([$siswa->id_wilayah_siswa, $siswa->ortu?->id_wilayah_ortu, $siswa->wali?->id_wilayah_wali]))
            ->get()->keyBy('id_wilayah');
        $pekerjaan = \App\Models\MasterPekerjaan::whereIn('id_pekerjaan', array_filter([$siswa->ortu?->id_pekerjaan_ayah, $siswa->ortu?->id_pekerjaan_ibu, $siswa->wali?->id_pekerjaan_wali]))
            ->pluck('nama_pekerjaan', 'id_pekerjaan');
        $alamat = function (?string $jalan, $idWilayah) use ($wilayah) {
            $w = $idWilayah ? $wilayah->get($idWilayah) : null;
            $bagian = array_filter([$jalan, $w?->kelurahan_desa, $w?->kecamatan ? "Kec. {$w->kecamatan}" : null, $w?->kabupaten_kota, $w?->provinsi, $w?->kode_pos]);
            return $bagian ? implode(', ', $bagian) : null;
        };
        $kerja = fn($id) => $id ? ($pekerjaan[$id] ?? null) : null;
        $sekolahAsal = $siswa->sekolahAsal;
        return [
            'suku' => $siswa->suku?->nama_suku,
            'alamat_siswa' => $alamat($siswa->jalan_siswa, $siswa->id_wilayah_siswa),
            'status_tempat_tinggal' => $siswa->status_tempat_tinggal,
            'ayah' => ['nama' => $siswa->ortu?->nama_ayah, 'pekerjaan' => $kerja($siswa->ortu?->id_pekerjaan_ayah)],
            'ibu' => ['nama' => $siswa->ortu?->nama_ibu, 'pekerjaan' => $kerja($siswa->ortu?->id_pekerjaan_ibu)],
            'alamat_ortu' => $siswa->ortu ? $alamat($siswa->ortu->jalan_ortu, $siswa->ortu->id_wilayah_ortu) : null,
            'wali' => $siswa->wali ? ['nama' => $siswa->wali->nama_wali, 'pekerjaan' => $kerja($siswa->wali->id_pekerjaan_wali), 'alamat' => $alamat($siswa->wali->jalan_wali, $siswa->wali->id_wilayah_wali)] : null,
            'sekolah_asal' => $sekolahAsal ? ['nama' => $sekolahAsal->nama_sekolah, 'npsn' => $sekolahAsal->npsn_sekolah, 'jenjang' => $sekolahAsal->jenjang_sekolah] : null,
            'diterima' => $pertama ? ['tahun_ajaran' => $pertama['tahun_ajaran'], 'semester' => $pertama['semester'], 'kelas' => $pertama['nama_kelas']] : null,
        ];
    }

    /** Rincian nilai harian satu semester. */
    public function nilai(Request $request, string $id)
    {
        $request->validate(['id_periode' => 'required|exists:master_periode,id_periode']);
        $this->siswa($request, $id);
        $data = TransNilai::with(['mapel:id_mapel,nama_mapel', 'materi:id_materi,nama_materi', 'jenis:id_jenis,kategori_penilaian'])
            ->where('id_siswa', $id)->where('id_periode', $request->id_periode)->bukanDiagnostik()
            ->orderBy('tanggal')->get(['id_nilai', 'tanggal', 'id_mapel', 'id_materi', 'id_jenis', 'tipe_nilai', 'nilai']);
        return response()->json(['data' => $data]);
    }

    /** Jurnal satu semester; narasi bertanda sensitif tidak dikirim (sama seperti rapor & portal). */
    public function jurnal(Request $request, string $id)
    {
        $request->validate(['id_periode' => 'required|exists:master_periode,id_periode']);
        $this->siswa($request, $id);
        [$mulai, $selesai] = MasterPeriode::find($request->id_periode)->rentang();
        $data = TransJurnal::with('guru:id_guru,nama_guru')->where('id_siswa', $id)
            ->whereBetween('tanggal', [$mulai->toDateString(), $selesai->toDateString()])->orderBy('tanggal')
            ->get(['id_jurnal', 'tanggal', 'id_guru', 'narasi_kejadian', 'sensitif', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M'])
            ->each(function ($j) { if ($j->sensitif) $j->narasi_kejadian = null; });
        return response()->json(['data' => $data]);
    }
}
