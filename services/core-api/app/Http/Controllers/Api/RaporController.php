<?php

namespace App\Http\Controllers\Api;

use App\Services\RiwayatRombel;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\MasterProyek;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\Subject;
use App\Models\TransCatatanP5;
use App\Models\TransCatatanWali;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use App\Models\TransNilaiP5;
use App\Models\TransPresensi;
use App\Services\RaporAIService;
use App\Services\RemedialService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class RaporController extends Controller
{
    /**
     * Seluruh data rapor satu kelas pada satu periode. Perhitungan nilai akhir (3 mode kalkulasi
     * dan bobot STNKM) dilakukan di frontend agar perubahan mode/bobot langsung terlihat.
     */
    public function data(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_periode' => 'required|exists:master_periode,id_periode',
        ]);
        // Guru hanya boleh membuka rapor kelas binaannya (wali kelas)
        if (!$request->user()->bolehKelolaKelas($request->id_kelas)) {
            return response()->json(['message' => 'Rapor hanya dapat dibuka oleh wali kelas, kepala sekolah, atau admin.'], 403);
        }

        return response()->json(self::kumpulkanData($request->id_kelas, $request->id_periode));
    }

    /**
     * Rekap kelengkapan penilaian satu kelas (tab Penilaian di Pusat Rapor): setiap nilai reguler siswa rombel
     * beserta mapel, jenis penilaian, materi, dan tanggalnya. Satu lembar = mapel + jenis + materi + tanggal;
     * frontend membandingkan lembar yang dimiliki siswa dengan lembar yang diadakan di kelas.
     */
    public function rekapPenilaian(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_periode' => 'required|exists:master_periode,id_periode',
        ]);
        if (!$request->user()->bolehKelolaKelas($request->id_kelas)) {
            return response()->json(['message' => 'Rekap penilaian hanya dapat dibuka oleh wali kelas, kepala sekolah, atau admin.'], 403);
        }
        $idSiswa = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->pluck('id_siswa');

        $nilai = DB::table('trans_nilai as n')
            ->leftJoin('master_materi as m', 'm.id_materi', '=', 'n.id_materi')
            ->where('n.id_kelas', $request->id_kelas)->where('n.id_periode', $request->id_periode)
            ->whereIn('n.id_siswa', $idSiswa)->where('n.tipe_nilai', 'NORMAL')
            ->orderBy('n.tanggal')
            ->get(['n.id_siswa', 'n.id_mapel', 'n.id_jenis', 'n.id_materi', 'm.nama_materi', 'n.tanggal', 'n.nilai']);
        $remedial = DB::table('trans_nilai')
            ->where('id_kelas', $request->id_kelas)->where('id_periode', $request->id_periode)
            ->whereIn('id_siswa', $idSiswa)->where('tipe_nilai', 'REMEDIAL')
            ->groupBy('id_siswa', 'id_mapel')->selectRaw('id_siswa, id_mapel, count(*) as jumlah')->get();

        return response()->json([
            'nilai' => $nilai->map(fn($r) => [
                'id_siswa' => $r->id_siswa, 'id_mapel' => $r->id_mapel, 'id_jenis' => $r->id_jenis, 'id_materi' => $r->id_materi,
                'nama_materi' => $r->nama_materi, 'tanggal' => substr((string) $r->tanggal, 0, 10), 'nilai' => (float) $r->nilai,
            ]),
            'remedial' => $remedial,
            // Jenis penilaian yang dipakai, berurutan diagnostik → formatif → sumatif
            'jenis' => DB::table('master_mbk')->whereIn('id_jenis', $nilai->pluck('id_jenis')->unique())
                ->orderByRaw("case jenis_asesmen when 'DIAGNOSTIK' then 0 when 'FORMATIF' then 1 when 'SUMATIF' then 2 else 3 end")
                ->orderBy('kategori_penilaian')
                ->get(['id_jenis', 'kategori_penilaian', 'jenis_asesmen']),
        ]);
    }

    /**
     * Data rapor satu kelas & periode. Bila $hanyaSiswa diisi (portal siswa/ortu), data dibatasi
     * pada siswa tersebut agar data siswa lain tidak ikut terkirim.
     */
    public static function kumpulkanData(string $idKelas, string $idPeriode, ?array $hanyaSiswa = null): array
    {
        // Anggota rombel pada semester itu (riwayat), bukan kelas sekarang: rapor semester lama tetap utuh setelah kenaikan kelas
        $students = RiwayatRombel::anggota($idKelas, $idPeriode)->with(['agama:id_agama,nama_agama', 'ortu', 'wali'])
            ->when($hanyaSiswa !== null, fn($q) => $q->whereIn('id_siswa', $hanyaSiswa))
            ->orderBy('nama_siswa')
            ->get();
        $idSiswa = $students->pluck('id_siswa');
        $periode = MasterPeriode::find($idPeriode);
        $rentang = $periode?->rentang();

        $proyek = MasterProyek::with(['targets' => fn($q) => $q->orderBy('dimensi')->orderBy('id_target')])
            ->where('id_kelas', $idKelas)
            ->where('id_periode', $idPeriode)
            ->orderBy('created_at')
            ->get();

        return [
            'kelas' => $kelas = Classes::find($idKelas),
            // Terpisah dari kelas: relasi waliKelas akan menimpa kolom wali_kelas saat di-serialize. Wali pada semester itu.
            'wali_kelas' => RiwayatRombel::wali($idKelas, $idPeriode),
            'periode' => $periode,
            // Pengaturan rapor resmi semester (tanggal, kalkulasi, bobot, kokurikuler) yang diikuti semua tampilan rapor
            'pengaturan' => \App\Services\PengaturanRaporService::untuk($idPeriode),
            // Data portal (siswa/orang tua) tanpa alamat gambar tanda tangan kepala sekolah: rapor di profil memakai tanda elektronik
            'settings' => $hanyaSiswa !== null ? SchoolSetting::first()?->makeHidden(['ttd_kepsek_url', 'no_wa_admin']) : SchoolSetting::first(),
            'students' => $students,
            'subjects' => Subject::orderBy('kelompok')->orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel', 'nama_rapor', 'kelompok', 'kkm']),
            'nilai' => RemedialService::batasiNilai(TransNilai::efektif()->with('materi:id_materi,nama_materi')
                ->where('id_kelas', $idKelas)
                ->where('id_periode', $idPeriode)
                ->whereIn('id_siswa', $idSiswa)
                ->get(['id_nilai', 'id_siswa', 'id_mapel', 'id_materi', 'tanggal', 'tipe_nilai', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M'])),
            // Jurnal belum punya kolom periode; dibatasi rentang tanggal semester agar jurnal tahun lain tidak ikut
            'jurnal' => TransJurnal::whereIn('id_siswa', $idSiswa)
                ->when($periode, fn($q) => $q->whereBetween('tanggal', [$rentang[0]->toDateString(), $rentang[1]->toDateString()]))
                ->orderBy('tanggal')
                ->get(['id_jurnal', 'id_siswa', 'tanggal', 'mode_dampak', 'sensitif', 'narasi_kejadian', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M'])
                // Narasi sensitif tidak pernah ikut dokumen rapor/portal (dibawa pulang ke orang tua); skornya tetap dihitung
                ->each(function ($j) { if ($j->sensitif) $j->narasi_kejadian = null; }),
            'presensi' => TransPresensi::where('id_kelas', $idKelas)
                ->where('id_periode', $idPeriode)
                ->whereIn('id_siswa', $idSiswa)
                ->get(['id_siswa', 'tanggal', 'status_kehadiran']),
            // Nilai per indikator (reguler & remedial) untuk deskripsi capaian; frontend memilih nilai terbaru remedial
            'nilai_indikator' => RemedialService::batasiNilai(DB::table('trans_nilai_indikator as ni')
                ->join('trans_nilai as n', 'n.id_nilai', '=', 'ni.id_nilai')
                ->join('master_indikator as i', 'i.id_indikator', '=', 'ni.id_indikator')
                ->join('master_materi as m', 'm.id_materi', '=', 'i.id_materi')
                ->where('n.id_kelas', $idKelas)->where('n.id_periode', $idPeriode)->whereIn('n.id_siswa', $idSiswa)
                ->where(fn($q) => $q->whereNull('n.id_jenis')->orWhereNotIn('n.id_jenis', TransNilai::jenisDiagnostik()))
                ->orderBy('n.tanggal')
                ->get(['n.id_siswa', 'n.id_mapel', 'n.tipe_nilai', 'n.tanggal', 'ni.id_indikator', 'ni.nilai', 'i.deskripsi', 'i.urutan',
                    'i.id_materi', 'm.nama_materi'])),
            'catatan_wali' => TransCatatanWali::whereIn('id_siswa', $idSiswa)->where('id_periode', $idPeriode)->get(),
            'proyek' => $proyek,
            // Keputusan kenaikan kelas (semester Genap) yang sudah disahkan kepala sekolah
            'kenaikan' => \App\Models\TransKenaikan::where('id_periode', $idPeriode)->whereIn('id_siswa', $idSiswa)->where('disahkan', true)
                ->get(['id_siswa', 'keputusan', 'ke_tingkat']),
            'tingkat_akhir' => \App\Services\KenaikanService::tingkatAkhir(),
            'nilai_p5' => TransNilaiP5::whereIn('id_proyek', $proyek->pluck('id_proyek'))->whereIn('id_siswa', $idSiswa)->get(['id_proyek', 'id_siswa', 'id_target', 'predikat']),
            // Rapor resmi yang berlaku (kode QR, tanda tangan elektronik, pengaturan saat terbit, tanda terima orang tua)
            // Semester yang pengaturannya sudah tetap: arsip rapor final ikut dikirim, rapor ditampilkan dari arsip itu
            'terbit' => \App\Services\TteService::lampirkanRapor(\App\Models\TransRaporTerbit::berlaku()->where('id_periode', $idPeriode)->whereIn('id_siswa', $idSiswa)
                ->get(['id', 'id_siswa', 'versi', 'kode_verifikasi', 'mode_kalkulasi', 'bobot', 'tanggal_rapor', 'nomor_sk', 'nama_wali', 'diterbitkan_pada', 'nama_kepsek', 'disahkan_pada', 'diterima_pada', 'tanggapan_ortu', 'arsip', 'alasan_ganti', 'id_tte_wali', 'id_tte_kepsek'])
                ->each(function ($t) use ($periode) {
                    if ($periode && \App\Services\PengaturanRaporService::alasanTertutup($periode)) $t->makeVisible('arsip');
                    // Arsip menyimpan NISN seperti saat terbit; akun portal tidak menerimanya selama sakelar NISN mati
                    if (request()->user()?->isPortal() && !\App\Models\SchoolSetting::nisnAktif() && is_array($t->arsip) && isset($t->arsip['siswa'])) {
                        $a = $t->arsip; $a['siswa']['nisn'] = null; $t->setAttribute('arsip', $a);
                    }
                }), (bool) request()->user()?->isPortal()),
            // Ekstrakurikuler yang sudah bernilai (predikat + keterangan) untuk bagian C rapor
            'ekskul' => \App\Services\EkskulService::untukRapor($idPeriode, $idSiswa->all()),
            'catatan_p5' => TransCatatanP5::whereIn('id_proyek', $proyek->pluck('id_proyek'))->whereIn('id_siswa', $idSiswa)->get(['id_proyek', 'id_siswa', 'catatan_proses']),
            // Perjalanan tema PBPM (inti kurikulum sekolah): tema ditetapkan + produk anak yang tertaut (UR-43)
            'pbpm' => \App\Services\PbpmNasionalService::perjalanan($idKelas, $idPeriode, $idSiswa->all()),
        ];
    }

    private function cekWaliSiswa(Request $request, string $idSiswa): void
    {
        $idKelas = Student::whereKey($idSiswa)->value('id_kelas');
        abort_unless($request->user()->bolehKelolaKelas($idKelas), 403, 'Catatan wali hanya dapat diubah oleh wali kelas siswa ini, kepala sekolah, atau admin.');
    }

    public function simpanCatatanWali(Request $request)
    {
        $request->validate([
            'id_siswa' => 'required|exists:students,id_siswa',
            'id_periode' => 'required|exists:master_periode,id_periode',
            'catatan_final' => 'required|string|max:2000',
        ]);
        $this->cekWaliSiswa($request, $request->id_siswa);

        $catatan = TransCatatanWali::firstOrNew(['id_siswa' => $request->id_siswa, 'id_periode' => $request->id_periode]);
        $catatan->id_catatan_wali ??= 'CWL-' . Str::uuid();
        $catatan->catatan_final = trim($request->catatan_final);
        $catatan->save();

        return response()->json(['success' => true, 'message' => 'Catatan wali kelas disimpan.', 'data' => $catatan]);
    }

    public function generateCatatanWali(Request $request, RaporAIService $ai)
    {
        $request->validate([
            'id_siswa' => 'required|exists:students,id_siswa',
            'ai_mode' => ['nullable', Rule::in(RaporAIService::MODES)],
        ]);
        $this->cekWaliSiswa($request, $request->id_siswa);

        $siswa = Student::find($request->id_siswa);
        // Jurnal sensitif tidak dijadikan bahan catatan wali (teksnya masuk rapor)
        $jurnal = TransJurnal::where('id_siswa', $siswa->id_siswa)->where('sensitif', false)
            ->orderBy('tanggal')
            ->get(['tanggal', 'narasi_kejadian', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M'])
            ->map(fn($j) => [...$j->toArray(), 'tanggal' => $j->tanggal?->format('Y-m-d')])
            ->all();

        $hasil = $ai->catatanWali($siswa->nama_siswa, $jurnal, $request->ai_mode ?? 'GEMINI');

        return response()->json(['success' => true, 'data' => $hasil['text'], 'mode' => $hasil['mode']]);
    }
}
