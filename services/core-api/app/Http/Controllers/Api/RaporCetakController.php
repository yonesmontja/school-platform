<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Models\TransRaporCetak;
use App\Models\TransRaporTerbit;
use App\Services\AuditTrail;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;

/**
 * Riwayat cetak rapor per siswa. Peramban tidak memberi tahu apakah dokumen benar-benar dicetak, jadi yang dicatat
 * adalah saat rapor dibuka untuk dicetak / disimpan PDF (tombol Cetak PDF di Pusat Rapor atau portal).
 * Admin & kepala sekolah melihat semua kelas; wali kelas hanya kelas binaannya.
 */
class RaporCetakController extends Controller
{
    /** Catat satu kali cetak (staf: POST /rapor/cetak, portal: POST /portal/rapor/cetak). */
    public function catat(Request $request)
    {
        $v = $request->validate([
            'id_siswa' => 'required|string|max:50|exists:students,id_siswa',
            'id_periode' => 'required|string|max:50|exists:master_periode,id_periode',
            'id_terbit' => 'nullable|integer',
            'jenis_dokumen' => 'nullable|in:lengkap,akademik,p5',
        ]);
        $u = $request->user();
        $siswa = Student::findOrFail($v['id_siswa']);
        $idKelas = RiwayatRombel::kelasSiswa($siswa->id_siswa, $v['id_periode']) ?? $siswa->id_kelas;
        $portal = $u->isPortal();
        if ($portal) abort_unless(in_array($siswa->id_siswa, $u->siswaTerjangkau(), true), 403, 'Rapor ini bukan milik akun Anda.');
        else abort_unless($u->isPengelola() || $u->bolehKelolaKelas($idKelas) || $u->bolehDashboardSiswa($siswa), 403, 'Anda tidak berhak mencetak rapor siswa ini.');

        // Rapor resmi yang dicetak: harus milik siswa & periode itu (selain itu dicatat sebagai rapor sementara)
        $terbit = !empty($v['id_terbit']) ? TransRaporTerbit::where('id', $v['id_terbit'])->where('id_siswa', $siswa->id_siswa)->where('id_periode', $v['id_periode'])->first() : null;
        $c = TransRaporCetak::create([
            'id_siswa' => $siswa->id_siswa, 'id_kelas' => $idKelas, 'id_periode' => $v['id_periode'],
            'id_terbit' => $terbit?->id, 'versi' => $terbit?->versi, 'kode_verifikasi' => $terbit?->kode_verifikasi,
            'jenis_dokumen' => $v['jenis_dokumen'] ?? 'lengkap', 'sumber' => $portal ? 'PORTAL' : 'STAF',
            'id_user' => $u->id, 'nama_user' => $u->name, 'peran' => $u->role, 'dicetak_pada' => now(),
        ]);
        AuditTrail::catat([
            'aksi' => 'CETAK_RAPOR', 'kategori' => 'OUTPUT', 'modul' => 'Rapor',
            'deskripsi' => "Membuka rapor {$siswa->nama_siswa} untuk dicetak / disimpan PDF" . ($terbit ? " (versi {$terbit->versi}, kode {$terbit->kode_verifikasi})" : ' (rapor sementara)') . ($portal ? ' dari portal' : ''),
            'meta' => ['id_siswa' => $siswa->id_siswa, 'id_periode' => $v['id_periode'], 'id_terbit' => $terbit?->id, 'jenis_dokumen' => $c->jenis_dokumen],
        ]);
        return response()->json(['message' => 'Cetak rapor tercatat.', 'data' => $this->ringkasSiswa($siswa->id_siswa, $v['id_periode'])]);
    }

    /** Ringkasan untuk kartu di Pusat Rapor: jumlah, terakhir, oleh siapa. */
    public function ringkas(Request $request)
    {
        $request->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'required|string|max:50']);
        $siswa = Student::findOrFail($request->id_siswa);
        $idKelas = RiwayatRombel::kelasSiswa($siswa->id_siswa, $request->id_periode) ?? $siswa->id_kelas;
        $this->cekBoleh($request, $idKelas);
        return response()->json(['data' => $this->ringkasSiswa($siswa->id_siswa, $request->id_periode)]);
    }

    /** Halaman Riwayat Cetak Rapor: ringkasan per siswa + daftar lengkap, disaring periode/kelas/siswa/tanggal. */
    public function index(Request $request)
    {
        $request->validate([
            'id_periode' => 'required|string|max:50|exists:master_periode,id_periode',
            'id_kelas' => 'nullable|string|max:50', 'id_siswa' => 'nullable|string|max:50',
            'dari' => 'nullable|date_format:Y-m-d', 'sampai' => 'nullable|date_format:Y-m-d',
        ]);
        $u = $request->user();
        abort_if($u->isPortal(), 403, 'Riwayat cetak rapor hanya untuk staf sekolah.');
        // Kelas yang boleh dilihat: semua (pengelola) atau kelas binaan wali kelas
        $bolehSemua = $u->isPengelola();
        $kelasBoleh = $bolehSemua ? null : $u->kelasBinaan();
        abort_if(!$bolehSemua && !$kelasBoleh, 403, 'Riwayat cetak rapor untuk admin, kepala sekolah, dan wali kelas.');
        if ($request->id_kelas && $kelasBoleh !== null) abort_unless(in_array($request->id_kelas, $kelasBoleh, true), 403, 'Anda hanya bisa melihat kelas binaan Anda.');

        $kelasDipakai = $request->id_kelas ? [$request->id_kelas] : ($kelasBoleh ?? Classes::pluck('id_kelas')->all());
        // Anggota rombel periode itu (riwayat), supaya siswa yang belum pernah dicetak ikut tampil di ringkasan
        $anggota = collect($kelasDipakai)->flatMap(fn($k) => RiwayatRombel::anggota($k, $request->id_periode)->get(['id_siswa', 'nama_siswa'])
            ->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'id_kelas' => $k]))
            ->when($request->id_siswa, fn($c) => $c->where('id_siswa', $request->id_siswa))->values();
        $namaKelas = Classes::whereIn('id_kelas', $kelasDipakai)->pluck('nama_kelas', 'id_kelas');

        $q = TransRaporCetak::with('terbit:id,versi,kode_verifikasi,status,diterbitkan_pada,nama_wali,disahkan_pada,nama_kepsek')
            ->where('id_periode', $request->id_periode)
            ->whereIn('id_siswa', $anggota->pluck('id_siswa'))
            ->when($request->dari, fn($w, $d) => $w->where('dicetak_pada', '>=', \Carbon\Carbon::parse($d, config('app.zona_sekolah'))->startOfDay()->utc()))
            ->when($request->sampai, fn($w, $d) => $w->where('dicetak_pada', '<=', \Carbon\Carbon::parse($d, config('app.zona_sekolah'))->endOfDay()->utc()))
            ->orderByDesc('dicetak_pada')->orderByDesc('id');
        $rows = $q->limit(2000)->get();
        $nama = $anggota->pluck('nama_siswa', 'id_siswa');

        $daftar = $rows->map(fn($c) => [
            'id' => $c->id, 'dicetak_pada' => $c->dicetak_pada?->toIso8601String(),
            'id_siswa' => $c->id_siswa, 'nama_siswa' => $nama[$c->id_siswa] ?? $c->id_siswa,
            'id_kelas' => $c->id_kelas, 'nama_kelas' => $namaKelas[$c->id_kelas] ?? $c->id_kelas,
            'jenis_dokumen' => $c->jenis_dokumen, 'sumber' => $c->sumber,
            'nama_user' => $c->nama_user, 'peran' => $c->peran,
            'resmi' => (bool) $c->id_terbit, 'versi' => $c->versi, 'kode_verifikasi' => $c->kode_verifikasi,
            'status_terbit' => $c->terbit?->status,
            'diterbitkan_pada' => $c->terbit?->diterbitkan_pada?->toIso8601String(), 'nama_wali' => $c->terbit?->nama_wali,
            'disahkan_pada' => $c->terbit?->disahkan_pada?->toIso8601String(), 'nama_kepsek' => $c->terbit?->nama_kepsek,
        ])->values();

        $perSiswa = $rows->groupBy('id_siswa');
        $ringkasan = $anggota->map(function ($s) use ($perSiswa, $namaKelas) {
            $c = $perSiswa->get($s['id_siswa'], collect());
            $akhir = $c->first();
            return [
                'id_siswa' => $s['id_siswa'], 'nama_siswa' => $s['nama_siswa'], 'id_kelas' => $s['id_kelas'], 'nama_kelas' => $namaKelas[$s['id_kelas']] ?? $s['id_kelas'],
                'jumlah' => $c->count(), 'jumlah_resmi' => $c->whereNotNull('id_terbit')->count(), 'jumlah_portal' => $c->where('sumber', 'PORTAL')->count(),
                'terakhir' => $akhir?->dicetak_pada?->toIso8601String(), 'terakhir_oleh' => $akhir?->nama_user, 'terakhir_peran' => $akhir?->peran,
                'terakhir_versi' => $akhir?->versi,
            ];
        })->sortBy([['nama_kelas', 'asc'], ['nama_siswa', 'asc']])->values();

        $periode = MasterPeriode::find($request->id_periode);
        return response()->json([
            'periode' => $periode?->only(['id_periode', 'tahun_ajaran', 'semester']),
            'ringkasan' => $ringkasan, 'daftar' => $daftar,
            'total' => ['cetak' => $rows->count(), 'siswa' => $ringkasan->count(), 'siswa_dicetak' => $ringkasan->where('jumlah', '>', 0)->count()],
        ]);
    }

    private function cekBoleh(Request $request, ?string $idKelas): void
    {
        $u = $request->user();
        abort_if($u->isPortal(), 403, 'Riwayat cetak rapor hanya untuk staf sekolah.');
        abort_unless($u->isPengelola() || $u->bolehKelolaKelas($idKelas), 403, 'Riwayat cetak rapor untuk admin, kepala sekolah, dan wali kelas.');
    }

    private function ringkasSiswa(string $idSiswa, string $idPeriode): array
    {
        $q = TransRaporCetak::where('id_siswa', $idSiswa)->where('id_periode', $idPeriode);
        $akhir = (clone $q)->orderByDesc('dicetak_pada')->orderByDesc('id')->first();
        return [
            'jumlah' => (clone $q)->count(),
            'terakhir' => $akhir?->dicetak_pada?->toIso8601String(), 'terakhir_oleh' => $akhir?->nama_user, 'terakhir_peran' => $akhir?->peran,
            'terakhir_versi' => $akhir?->versi, 'terakhir_resmi' => (bool) $akhir?->id_terbit,
        ];
    }
}
