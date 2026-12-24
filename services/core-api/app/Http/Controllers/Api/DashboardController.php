<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterMBK;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Teacher;
use App\Models\TransJurnal;
use App\Models\TransNilai;
use App\Models\TransPresensi;
use App\Services\RemedialService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    /**
     * Data mentah dasbor analitik untuk satu kelas atau seluruh kelas pada satu periode.
     * KPI, EWS, dan grafik (termasuk grafik kustom pengguna) dihitung di frontend
     * agar filter dan pengaturan dasbor terasa instan.
     */
    public function index(Request $request)
    {
        $request->validate([
            'id_periode' => 'required|exists:master_periode,id_periode',
            'id_kelas' => 'nullable|string',
        ]);

        // "ALL" atau kosong = seluruh kelas (analisis komparatif)
        $idKelas = $request->filled('id_kelas') && $request->id_kelas !== 'ALL' ? $request->id_kelas : null;
        if ($idKelas && !Classes::whereKey($idKelas)->exists()) {
            return response()->json(['message' => 'Kelas tidak ditemukan.'], 422);
        }
        // Guru hanya kelas yang diampu + kelas binaan; "Semua kelas" berarti semua kelas miliknya
        $terjangkau = $request->user()->kelasTerjangkau();
        abort_if($idKelas && $terjangkau !== null && !in_array($idKelas, $terjangkau, true), 403, 'Dasbor kelas ini hanya untuk guru pengampu, wali kelas, dan pimpinan sekolah.');
        $batasi = fn($q, string $kolom = 'id_kelas') => $q->when(!$idKelas && $terjangkau !== null, fn($q) => $q->whereIn($kolom, $terjangkau));

        $students = Student::when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))->tap($batasi)
            ->orderBy('nama_siswa')
            ->get(['id_siswa', 'nisn', 'nama_siswa', 'id_kelas']);

        $nilai = RemedialService::batasiNilai(TransNilai::efektif()->where('id_periode', $request->id_periode)
            ->when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))->tap($batasi)
            ->orderBy('tanggal')
            ->get(['id_siswa', 'id_kelas', 'id_mapel', 'id_jenis', 'tanggal', 'tipe_nilai', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M']));

        $presensi = TransPresensi::where('id_periode', $request->id_periode)
            ->when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))->tap($batasi)
            ->get(['id_siswa', 'id_kelas', 'tanggal', 'status_kehadiran']);

        // Jurnal tidak punya kolom periode: dibatasi ke rentang tanggal milik periode (MasterPeriode::rentangJurnal)
        $jurnal = TransJurnal::when($idKelas, fn($q) => $q->where('id_kelas', $idKelas))->tap($batasi)
            ->tap(fn($q) => \App\Models\MasterPeriode::find($request->id_periode)->batasiJurnal($q))
            ->orderBy('tanggal')
            ->get(['id_siswa', 'id_kelas', 'id_guru', 'tanggal', 'mode_dampak', 'sensitif', 'narasi_kejadian', 'val_S', 'val_T', 'val_N', 'val_K', 'val_M']);
        TransJurnal::samarkan($jurnal, $request->user());

        // Nilai per indikator (reguler & remedial) untuk analisis indikator yang perlu perhatian;
        // frontend memakai nilai remedial terbaru, sama seperti deskripsi capaian rapor
        $nilaiIndikator = RemedialService::batasiNilai(DB::table('trans_nilai_indikator as ni')
            ->join('trans_nilai as n', 'n.id_nilai', '=', 'ni.id_nilai')
            ->join('master_indikator as i', 'i.id_indikator', '=', 'ni.id_indikator')
            ->join('master_materi as m', 'm.id_materi', '=', 'i.id_materi')
            ->where('n.id_periode', $request->id_periode)
            ->when($idKelas, fn($q) => $q->where('n.id_kelas', $idKelas))->tap(fn($q) => $batasi($q, 'n.id_kelas'))
            ->where(fn($q) => $q->whereNull('n.id_jenis')->orWhereNotIn('n.id_jenis', TransNilai::jenisDiagnostik()))
            ->orderBy('n.tanggal')
            ->get(['n.id_siswa', 'n.id_kelas', 'n.id_mapel', 'n.tipe_nilai', 'n.tanggal', 'ni.id_indikator', 'ni.nilai',
                'i.deskripsi', 'i.urutan', 'i.id_materi', 'm.nama_materi']));

        // Rencana tindak lanjut beserta nilai asal & nilai remedial apa adanya (tanpa batas KKM),
        // untuk mengukur efektivitas tiap bentuk tindak lanjut
        $rencanaRemedial = DB::table('trans_rencana_remedial as rr')
            ->join('trans_nilai as n', 'n.id_nilai', '=', 'rr.id_nilai_asal')
            ->leftJoin('trans_nilai as rem', 'rem.id_rencana', '=', 'rr.id_rencana')
            ->where('n.id_periode', $request->id_periode)
            ->when($idKelas, fn($q) => $q->where('n.id_kelas', $idKelas))->tap(fn($q) => $batasi($q, 'n.id_kelas'))
            ->orderBy('rr.tanggal_rencana')
            ->get(['rr.id_rencana', 'rr.id_siswa', 'rr.id_mapel', 'rr.opsi_tindakan', 'rr.status', 'rr.tanggal_rencana',
                'n.id_kelas', 'n.nilai as nilai_asal', 'rem.nilai as nilai_remedial', 'rem.tanggal as tanggal_remedial']);

        return response()->json([
            'jumlah_guru' => Teacher::count(),
            'classes' => Classes::untukPengguna($request->user())->when($terjangkau !== null, fn($q) => $q->whereIn('id_kelas', $terjangkau))->orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas']),
            'students' => $students,
            'subjects' => Subject::orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel', 'kkm']),
            'mbk' => MasterMBK::orderBy('kategori_penilaian')->get(['id_jenis', 'kategori_penilaian']),
            'nilai' => $nilai,
            'presensi' => $presensi,
            'jurnal' => $jurnal,
            'nilai_indikator' => $nilaiIndikator,
            'rencana_remedial' => $rencanaRemedial,
        ]);
    }
}
