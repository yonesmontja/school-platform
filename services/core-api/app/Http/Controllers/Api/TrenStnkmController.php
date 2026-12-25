<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CatatanTrenStnkm;
use App\Services\SoalAIService;
use App\Services\TrenStnkmService;
use App\Support\StatistikTren;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Tab Tren di Laporan STNKM: tren per siswa & kelas dengan metode pilihan guru (Theil-Sen + Mann-Kendall, OLS, LOESS,
 * EWMA, Holt), profil kelas (sebaran, suku, STES × Aset), ringkasan AI atas angka metode yang dipilih (siswa disamarkan
 * Siswa-NN), dan catatan analisis yang disimpan. Akses sama dengan Laporan STNKM.
 */
class TrenStnkmController extends Controller
{
    public function index(Request $request)
    {
        $v = $this->saring($request);
        return response()->json(['data' => TrenStnkmService::kelas($v['id_kelas'], $v['id_periode'], $v['sumber'] ?? 'AKADEMIK', $v['metode'] ?? 'THEIL_SEN', (int) ($v['derajat'] ?? 1))]);
    }

    public function profil(Request $request)
    {
        $v = $this->saring($request);
        return response()->json(['data' => TrenStnkmService::profil($v['id_kelas'], $v['id_periode'], $v['sumber'] ?? 'AKADEMIK', $v['metode'] ?? 'THEIL_SEN', (int) ($v['derajat'] ?? 1))]);
    }

    public function analisis(Request $request, SoalAIService $ai)
    {
        $v = $this->saring($request, [
            'ai_mode' => ['required', Rule::in(SoalAIService::MODES)],
            'id_siswa' => 'nullable|string|max:50',
        ]);
        $sumber = $v['sumber'] ?? 'AKADEMIK';
        $metode = $v['metode'] ?? 'THEIL_SEN';
        $derajat = (int) ($v['derajat'] ?? 1);
        $tren = TrenStnkmService::kelas($v['id_kelas'], $v['id_periode'], $sumber, $metode, $derajat);
        $profil = TrenStnkmService::profil($v['id_kelas'], $v['id_periode'], $sumber, $metode, $derajat, $tren);

        // Kode Siswa-NN menurut urutan nama di kelas; nama asli tidak pernah dikirim ke AI
        $kode = [];
        foreach ($tren['siswa'] as $i => $s) $kode[$s['id_siswa']] = sprintf('Siswa-%02d', $i + 1);
        $siswa = collect($tren['siswa']);
        if (!empty($v['id_siswa'])) {
            abort_unless(isset($kode[$v['id_siswa']]), 422, 'Siswa bukan anggota kelas ini pada periode tersebut.');
            $siswa = $siswa->where('id_siswa', $v['id_siswa']);
        }
        abort_unless($siswa->contains(fn($s) => $s['status'] !== 'kurang') || $tren['kelas_tren']['status'] !== 'kurang', 422,
            'Data belum cukup: metode ini butuh minimal ' . $tren['metode']['min_titik'] . ' hari penilaian.');

        $angka = [
            'kelas' => $tren['kelas']?->nama_kelas,
            'periode' => $tren['periode'] ? "{$tren['periode']->tahun_ajaran} {$tren['periode']->semester}" : null,
            'sumber' => $sumber,
            'skala' => $sumber === 'JURNAL' ? 'skor jurnal anekdotal -5..+5' : 'poin 0-100',
            'fokus' => empty($v['id_siswa']) ? 'kelas' : $kode[$v['id_siswa']],
            'metode' => ['nama' => $tren['metode']['nama'], 'derajat' => $tren['metode']['derajat'], 'arti_angka' => $tren['metode']['penjelasan']],
            'kelas_tren' => collect($tren['kelas_tren'])->except(['titik', 'kurva'])->all(),
            'ringkas' => $tren['ringkas'],
            'siswa' => $siswa->map(fn($s) => [
                'kode' => $kode[$s['id_siswa']],
                'n' => $s['n'], 'rata' => $s['rata'], 'laju_bulan' => $s['laju_bulan'], 'p' => $s['p'], 'status' => $s['status'],
                'rinci' => $s['rinci'], 'prakiraan' => $s['prakiraan'] ?? null,
                'dimensi' => $s['dimensi'],
                'penguasaan_stes_aset' => array_filter($profil['stes']['siswa'][$s['id_siswa']] ?? []),
            ])->values()->all(),
            // Profil kelas tanpa nama: sebaran rata-rata siswa, kelompok suku (≥ 5 siswa), penguasaan STES × Aset kelas
            'profil' => empty($v['id_siswa']) ? [
                'sebaran' => collect($profil['sebaran'])->except(['kelas', 'kde', 'normal'])->all()
                    + ['histogram' => collect($profil['sebaran']['kelas'] ?? [])->map(fn($k) => "{$k['dari']}–{$k['sampai']}: {$k['jumlah']} siswa")->all()],
                'suku' => collect($profil['suku']['kelompok'])->map(fn($g) => collect($g)->except(['id_suku'])->all())->all(),
                'stes_aset_kelas' => $profil['stes']['kelas'],
            ] : null,
        ];
        $hasil = $ai->analisisTrenStnkm($angka, $v['ai_mode']);
        if ($hasil === null) return response()->json(['message' => $ai->galat() ?: 'AI tidak memberi jawaban.'], 422);

        // Pulihkan nama asli di keluaran
        $nama = [];
        foreach ($tren['siswa'] as $s) $nama[$kode[$s['id_siswa']]] = $s['nama_siswa'];
        $pulihkan = fn($t) => mb_substr(trim(strtr((string) $t, $nama)), 0, 2000);
        $daftar = fn($x) => collect(is_array($x) ? $x : [])->filter(fn($b) => is_string($b) && trim($b) !== '')->take(6)->map($pulihkan)->values()->all();

        return response()->json(['data' => [
            'isi' => [
                'ringkasan' => $pulihkan($hasil['ringkasan'] ?? ''),
                'sorotan' => $daftar($hasil['sorotan'] ?? []),
                'saran' => $daftar($hasil['saran'] ?? []),
                'keterbatasan' => $pulihkan($hasil['keterbatasan'] ?? ''),
            ],
            'angka' => ['metode' => $tren['metode']['kode'], 'derajat' => $tren['metode']['derajat'], 'kelas_tren' => $angka['kelas_tren'], 'ringkas' => $angka['ringkas'], 'siswa' => count($angka['siswa'])],
        ]]);
    }

    public function catatan(Request $request)
    {
        $v = $this->saring($request);
        return response()->json(['data' => CatatanTrenStnkm::with(['pembuat:id,name,id_guru', 'siswa:id_siswa,nama_siswa'])
            ->where('id_kelas', $v['id_kelas'])->where('id_periode', $v['id_periode'])
            ->orderByDesc('created_at')->limit(50)->get()]);
    }

    public function simpan(Request $request)
    {
        $v = $this->saring($request, [
            'id_siswa' => 'nullable|string|max:50|exists:students,id_siswa',
            'ai_mode' => ['nullable', Rule::in(SoalAIService::MODES)],
            'isi' => 'required|array',
            'isi.ringkasan' => 'required|string|max:2000',
            'isi.sorotan' => 'nullable|array|max:6', 'isi.sorotan.*' => 'string|max:2000',
            'isi.saran' => 'nullable|array|max:6', 'isi.saran.*' => 'string|max:2000',
            'isi.keterbatasan' => 'nullable|string|max:2000',
            'angka' => 'nullable|array',
        ]);
        $c = CatatanTrenStnkm::create([
            'id_kelas' => $v['id_kelas'], 'id_periode' => $v['id_periode'], 'id_siswa' => $v['id_siswa'] ?? null,
            'sumber' => $v['sumber'] ?? 'AKADEMIK', 'ai_mode' => $v['ai_mode'] ?? null,
            'isi' => [
                'ringkasan' => $v['isi']['ringkasan'], 'sorotan' => array_values($v['isi']['sorotan'] ?? []),
                'saran' => array_values($v['isi']['saran'] ?? []), 'keterbatasan' => $v['isi']['keterbatasan'] ?? '',
            ],
            'angka' => $request->input('angka'),
            'dibuat_oleh' => $request->user()->id,
        ]);
        return response()->json(['data' => $c->load(['pembuat:id,name,id_guru', 'siswa:id_siswa,nama_siswa'])], 201);
    }

    public function hapus(Request $request, int $id)
    {
        $c = CatatanTrenStnkm::findOrFail($id);
        $u = $request->user();
        abort_unless($u->menjangkauKelas($c->id_kelas), 403);
        abort_unless($c->dibuat_oleh === $u->id || $u->isAdmin() || $u->isKepsek(), 403, 'Catatan hanya bisa dihapus pembuatnya atau pimpinan sekolah.');
        $c->delete();
        return response()->json(['message' => 'Catatan dihapus.']);
    }

    private function saring(Request $request, array $tambahan = []): array
    {
        $v = $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_periode' => 'required|exists:master_periode,id_periode',
            'sumber' => ['nullable', Rule::in(TrenStnkmService::SUMBER)],
            'metode' => ['nullable', Rule::in(array_keys(StatistikTren::METODE))],
            'derajat' => 'nullable|integer|in:1,2',
        ] + $tambahan);
        abort_unless($request->user()->menjangkauKelas($v['id_kelas']), 403, 'Laporan kelas ini hanya untuk guru pengampu, wali kelas, dan pimpinan sekolah.');
        return $v;
    }
}
