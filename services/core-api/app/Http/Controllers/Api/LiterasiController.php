<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterPeriode;
use App\Models\PusBuku;
use App\Models\PusJurnal;
use App\Models\PusTarget;
use App\Models\Student;
use App\Services\LiterasiService as Lit;
use App\Services\PerpustakaanService as Pus;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;

/** Perpustakaan Tahap B — literasi: jurnal membaca dari portal, pemeriksaan wali kelas, target, dan rekap. */
class LiterasiController extends Controller
{
    private const ATURAN_JURNAL = [
        'tanggal' => 'required|date_format:Y-m-d', 'id_buku' => 'nullable|integer|exists:pus_buku,id',
        'judul' => 'nullable|string|max:200', 'penulis' => 'nullable|string|max:150',
        'halaman' => 'nullable|integer|min:1|max:2000', 'menit' => 'nullable|integer|min:1|max:600',
        'selesai' => 'nullable|boolean', 'kesan' => 'nullable|string|max:1000',
    ];

    private function siswaPortal(Request $r, string $id): Student
    {
        $u = $r->user();
        abort_unless($u->isPortal() && in_array($id, $u->siswaTerjangkau(), true), 403, 'Jurnal membaca hanya diisi untuk diri sendiri/anak Anda.');
        return Student::findOrFail($id);
    }

    private function jurnalPortal(Request $r, int $id): PusJurnal
    {
        $j = PusJurnal::findOrFail($id);
        $this->siswaPortal($r, $j->id_siswa);
        abort_if($j->diperiksa_pada, 422, 'Catatan ini sudah diperiksa wali kelas dan tidak bisa diubah lagi.');
        abort_unless($j->id_periode === RiwayatRombel::periodeAktif(), 422, 'Catatan semester lalu tidak bisa diubah.');
        return $j;
    }

    // ============================== PORTAL ==============================
    public function portal(Request $r)
    {
        $v = $r->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        $s = Student::find($v['id_siswa']);
        abort_unless($s && $r->user()->bolehDashboardSiswa($s), 403, 'Jurnal membaca siswa ini tidak dapat diakses dari akun Anda.');
        return response()->json(Lit::untukSiswa($r->user(), $s, $v['id_periode'] ?? null));
    }

    /** Cari judul di katalog perpustakaan (untuk mengisi jurnal). */
    public function cariBuku(Request $r)
    {
        $q = trim((string) $r->validate(['q' => 'required|string|min:2|max:100'])['q']);
        $data = PusBuku::where('aktif', true)->where(fn($w) => $w->where('judul', 'ilike', "%{$q}%")->orWhere('penulis', 'ilike', "%{$q}%"))
            ->orderBy('judul')->limit(10)->get(['id', 'judul', 'penulis']);
        return response()->json(['data' => $data]);
    }

    public function simpan(Request $r)
    {
        $v = $r->validate(['id_siswa' => 'required|string|max:50'] + self::ATURAN_JURNAL);
        $j = Lit::simpan($r->user(), $this->siswaPortal($r, $v['id_siswa']), $v);
        return response()->json(['message' => 'Catatan membaca disimpan. Wali kelas akan memeriksanya.', 'data' => Lit::bentuk($j)]);
    }

    public function ubah(Request $r, int $id)
    {
        $j = $this->jurnalPortal($r, $id);
        $v = $r->validate(self::ATURAN_JURNAL);
        $j = Lit::simpan($r->user(), Student::findOrFail($j->id_siswa), $v, $j);
        return response()->json(['message' => 'Catatan membaca diperbarui.', 'data' => Lit::bentuk($j)]);
    }

    public function hapus(Request $r, int $id)
    {
        $this->jurnalPortal($r, $id)->delete();
        return response()->json(['message' => 'Catatan membaca dihapus.']);
    }

    // ============================== STAF ==============================
    /** Pilihan tab Literasi: kelas yang boleh dilihat, semester, dan hak periksa. */
    public function pilihan(Request $r)
    {
        $u = $r->user();
        $semua = Pus::bolehLihat($u) || $u->isPengelola();
        $nonaktif = \App\Models\Classes::idNonaktif();
        $kelas = \App\Models\Classes::orderBy('nama_kelas')->when(!$semua, fn($q) => $q->whereIn('id_kelas', $u->kelasBinaan()))
            ->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))
            ->map(fn($k) => ['id_kelas' => $k->id_kelas, 'nama_kelas' => $k->nama_kelas, 'boleh_periksa' => Lit::bolehPeriksa($u, $k->id_kelas)])->values();
        return response()->json(['data' => [
            'kelas' => $kelas, 'semua' => $semua, 'id_periode' => RiwayatRombel::periodeAktif(),
            'periode' => MasterPeriode::orderByDesc('id_periode')->limit(8)->get(['id_periode', 'tahun_ajaran', 'semester']),
        ]]);
    }

    private function kelas(Request $r): array
    {
        $v = $r->validate(['id_kelas' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        abort_unless(Lit::bolehLihatKelas($r->user(), $v['id_kelas']), 403, 'Rekap literasi kelas ini tidak dapat diakses dari akun Anda.');
        return [$v['id_kelas'], $v['id_periode'] ?? RiwayatRombel::periodeAktif()];
    }

    public function rekap(Request $r)
    {
        if (!$r->filled('id_kelas')) {
            $u = $r->user();
            abort_unless(Pus::bolehLihat($u) || $u->isPengelola(), 403, 'Pilih kelas binaan Anda.');
            $p = $r->validate(['id_periode' => 'nullable|string|max:50'])['id_periode'] ?? RiwayatRombel::periodeAktif();
            return response()->json(['data' => ['id_periode' => $p, 'kelas' => Lit::rekapSekolah($p)]]);
        }
        [$kelas, $periode] = $this->kelas($r);
        return response()->json(['data' => Lit::rekapKelas($kelas, $periode) + ['boleh_periksa' => Lit::bolehPeriksa($r->user(), $kelas)]]);
    }

    public function jurnal(Request $r)
    {
        [$kelas, $periode] = $this->kelas($r);
        $v = $r->validate(['id_siswa' => 'nullable|string|max:50', 'status' => 'nullable|in:BELUM,SUDAH,SEMUA']);
        $q = PusJurnal::with(['siswa:id_siswa,nama_siswa', 'pemeriksa:id,name'])->where('id_kelas', $kelas)->where('id_periode', $periode)
            ->when($v['id_siswa'] ?? null, fn($w, $s) => $w->where('id_siswa', $s))
            ->when(($v['status'] ?? 'SEMUA') === 'BELUM', fn($w) => $w->whereNull('diperiksa_pada'))
            ->when(($v['status'] ?? 'SEMUA') === 'SUDAH', fn($w) => $w->whereNotNull('diperiksa_pada'))
            ->orderByDesc('tanggal')->orderByDesc('id')->limit(500);
        return response()->json(['data' => $q->get()->map(fn($j) => Lit::bentuk($j))->values()]);
    }

    /** Wali kelas memberi tanda sudah diperiksa (satu atau beberapa sekaligus) dengan tanggapan singkat opsional. */
    public function periksa(Request $r)
    {
        $v = $r->validate(['id' => 'required|array|min:1|max:200', 'id.*' => 'integer', 'tanggapan' => 'nullable|string|max:255', 'batal' => 'nullable|boolean']);
        $u = $r->user();
        $jurnal = PusJurnal::whereIn('id', $v['id'])->get();
        abort_if($jurnal->isEmpty(), 404, 'Catatan tidak ditemukan.');
        foreach ($jurnal->pluck('id_kelas')->unique() as $k) abort_unless($k && Lit::bolehPeriksa($u, $k), 403, 'Jurnal membaca diperiksa wali kelasnya.');
        $batal = (bool) ($v['batal'] ?? false);
        $tanggapan = trim((string) ($v['tanggapan'] ?? '')) ?: null;
        foreach ($jurnal as $j) {
            $j->update($batal ? ['diperiksa_oleh' => null, 'diperiksa_pada' => null]
                : ['diperiksa_oleh' => $u->id, 'diperiksa_pada' => now(), 'tanggapan' => $tanggapan ?? $j->tanggapan]);
        }
        return response()->json(['message' => $batal ? 'Tanda periksa dibatalkan.' : "{$jurnal->count()} catatan ditandai sudah diperiksa."]);
    }

    public function simpanTarget(Request $r)
    {
        $v = $r->validate(['id_kelas' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50',
            'target_buku' => 'nullable|integer|min:1|max:200', 'catatan' => 'nullable|string|max:255']);
        abort_unless(Lit::bolehPeriksa($r->user(), $v['id_kelas']), 403, 'Target literasi diatur wali kelas, admin, atau kepala sekolah.');
        $periode = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        abort_unless($periode, 422, 'Belum ada semester aktif.');
        $kunci = ['id_kelas' => $v['id_kelas'], 'id_periode' => $periode];
        if (empty($v['target_buku'])) {
            PusTarget::where($kunci)->delete();
            return response()->json(['message' => 'Target literasi dihapus.']);
        }
        PusTarget::updateOrCreate($kunci, ['target_buku' => $v['target_buku'], 'catatan' => $v['catatan'] ?? null, 'diubah_oleh' => $r->user()->id]);
        return response()->json(['message' => "Target {$v['target_buku']} buku per siswa disimpan."]);
    }
}
