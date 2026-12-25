<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AtlasWilayah;
use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\MasterSuku;
use App\Models\PetaTema;
use App\Models\Student;
use App\Services\StesAsetService;
use App\Support\AtlasPapua;
use Illuminate\Http\Request;

/**
 * Atlas Papua (kurikulum PBPM: Mencintai & Memiliki Daerahnya): peta Tanah Papua → Papua Tengah → Nabire dengan isi
 * sosial-budaya per wilayah yang diisi kepala sekolah/admin, ditautkan ke materi bertanda Aset dan Peta Tema.
 * Sebaran siswa hanya jumlah per suku, disembunyikan bila kurang dari MIN_SISWA. Tanpa alamat atau lokasi siswa.
 */
class AtlasPapuaController extends Controller
{
    public const MIN_SISWA = 5;

    public function index(Request $request)
    {
        $isi = AtlasWilayah::with('pengubah:id,name,id_guru')->get()->keyBy('kode');
        $suku = $this->jumlahSuku();

        // Kumpulkan tautan semua wilayah agar materi & tema dimuat sekali
        $idMateri = $isi->flatMap(fn($w) => $w->tautan['materi'] ?? [])->unique()->values()->all();
        $idTema = $isi->flatMap(fn($w) => $w->tautan['tema'] ?? [])->unique()->values()->all();
        $materi = $this->materi(fn($q) => $q->whereIn('id_materi', $idMateri))->keyBy('id_materi');
        $tema = PetaTema::with('kelas:id_kelas,nama_kelas')->whereIn('id_peta', $idTema)->get(['id_peta', 'judul', 'id_kelas', 'status'])->keyBy('id_peta');

        $wilayah = collect(AtlasPapua::wilayah())->map(function ($w) use ($isi, $suku, $materi, $tema) {
            $x = $isi[$w['kode']] ?? null;
            if (!$x) return $w + ['isi' => null];
            return $w + ['isi' => [
                'suku' => collect($x->suku ?? [])->map(fn($s) => $s + ['jumlah_siswa' => isset($s['id_suku']) ? ($suku[$s['id_suku']]['jumlah'] ?? null) : null])->values()->all(),
                'bahasa' => $x->bahasa ?? [],
                'potensi_alam' => $x->potensi_alam, 'budaya' => $x->budaya, 'catatan' => $x->catatan, 'sumber' => $x->sumber,
                'materi' => collect($x->tautan['materi'] ?? [])->map(fn($id) => $materi[$id] ?? null)->filter()->values()->all(),
                'tema' => collect($x->tautan['tema'] ?? [])->map(fn($id) => ($t = $tema[$id] ?? null) ? [
                    'id_peta' => $t->id_peta, 'judul' => $t->judul, 'kelas' => $t->kelas?->nama_kelas, 'status' => $t->status,
                ] : null)->filter()->values()->all(),
                'diperbarui' => $x->updated_at?->toIso8601String(),
                'pengubah' => $x->pengubah?->name,
            ]];
        })->values();

        return response()->json(['data' => [
            'wilayah' => $wilayah,
            'suku' => array_values($suku),
            'min_siswa' => self::MIN_SISWA,
            'sumber' => AtlasPapua::SUMBER,
            'boleh_ubah' => $this->bolehUbah($request),
        ]]);
    }

    /** Pilihan untuk formulir: suku dari data induk, materi bertanda Aset semester aktif, dan Peta Tema semester aktif. */
    public function pilihan(Request $request)
    {
        abort_unless($this->bolehUbah($request), 403);
        $periode = MasterPeriode::where('status_aktif', 'AKTIF')->value('id_periode');
        return response()->json(['data' => [
            'suku' => MasterSuku::orderBy('nama_suku')->get(['id_suku', 'nama_suku']),
            'materi' => $periode ? $this->materi(fn($q) => $q->where('id_periode', $periode))->filter(fn($m) => $m['aset'])->values() : [],
            'tema' => $periode ? PetaTema::with('kelas:id_kelas,nama_kelas')->where('id_periode', $periode)->orderBy('judul')->get(['id_peta', 'judul', 'id_kelas', 'status'])
                ->map(fn($t) => ['id_peta' => $t->id_peta, 'judul' => $t->judul, 'kelas' => $t->kelas?->nama_kelas, 'status' => $t->status]) : [],
        ]]);
    }

    public function simpan(Request $request, string $kode)
    {
        abort_unless($this->bolehUbah($request), 403, 'Atlas diisi kepala sekolah atau admin.');
        abort_unless(AtlasPapua::ada($kode), 404, 'Wilayah tidak dikenal.');
        $v = $request->validate([
            'suku' => 'nullable|array|max:30',
            'suku.*.id_suku' => 'nullable|string|exists:master_suku,id_suku',
            'suku.*.nama' => 'required|string|max:100',
            'bahasa' => 'nullable|array|max:30', 'bahasa.*' => 'nullable|string|max:100',
            'potensi_alam' => 'nullable|string|max:5000',
            'budaya' => 'nullable|string|max:5000',
            'catatan' => 'nullable|string|max:5000',
            'sumber' => 'nullable|string|max:2000',
            'materi' => 'nullable|array|max:50', 'materi.*' => 'string|exists:master_materi,id_materi',
            'tema' => 'nullable|array|max:30', 'tema.*' => 'string|exists:peta_tema,id_peta',
        ]);
        $bersih = fn($s) => ($t = trim((string) $s)) === '' ? null : $t;
        $w = AtlasWilayah::updateOrCreate(['kode' => $kode], [
            'suku' => collect($v['suku'] ?? [])->map(fn($s) => array_filter(['id_suku' => $s['id_suku'] ?? null, 'nama' => trim($s['nama'])]))->unique('nama')->values()->all(),
            'bahasa' => collect($v['bahasa'] ?? [])->map(fn($b) => trim((string) $b))->filter()->unique()->values()->all(),
            'potensi_alam' => $bersih($v['potensi_alam'] ?? null), 'budaya' => $bersih($v['budaya'] ?? null),
            'catatan' => $bersih($v['catatan'] ?? null), 'sumber' => $bersih($v['sumber'] ?? null),
            'tautan' => ['materi' => array_values(array_unique($v['materi'] ?? [])), 'tema' => array_values(array_unique($v['tema'] ?? []))],
            'diperbarui_oleh' => $request->user()->id,
        ]);
        return response()->json(['message' => 'Isi atlas disimpan.', 'data' => ['kode' => $w->kode]]);
    }

    private function bolehUbah(Request $request): bool
    {
        $u = $request->user();
        return $u->isAdmin() || $u->isKepsek();
    }

    /** id_suku => {id_suku, nama_suku, jumlah (null bila < MIN_SISWA), sedikit} untuk siswa di kelas aktif. */
    private function jumlahSuku(): array
    {
        $nonaktif = Classes::idNonaktif();
        $hitung = Student::whereNotNull('id_kelas')->whereNotNull('id_suku')
            ->when($nonaktif, fn($q) => $q->whereNotIn('id_kelas', $nonaktif))
            ->selectRaw('id_suku, count(*) as n')->groupBy('id_suku')->pluck('n', 'id_suku');
        $hasil = [];
        foreach (MasterSuku::orderBy('nama_suku')->get(['id_suku', 'nama_suku']) as $s) {
            $n = (int) ($hitung[$s->id_suku] ?? 0);
            $hasil[$s->id_suku] = ['id_suku' => $s->id_suku, 'nama_suku' => $s->nama_suku,
                'jumlah' => $n >= self::MIN_SISWA ? $n : null, 'sedikit' => $n > 0 && $n < self::MIN_SISWA];
        }
        return $hasil;
    }

    /** Materi dengan penanda STES × Aset efektif (milik sendiri atau warisan cabang Peta Tema). */
    private function materi(\Closure $saring)
    {
        $baris = MasterMateri::with(['indikator:id_indikator,id_materi', 'mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas'])
            ->tap($saring)->orderBy('nama_materi')->get();
        $tema = PetaTema::whereIn('id_kelas', $baris->pluck('id_kelas')->unique())->get(['id_peta', 'judul', 'id_kelas', 'status', 'jaring', 'id_periode']);
        return $baris->map(function ($m) use ($tema) {
            [$stes, $aset] = StesAsetService::penandaEfektif($m, $tema->filter(fn($t) => !$t->id_periode || $t->id_periode === $m->id_periode));
            return ['id_materi' => $m->id_materi, 'nama_materi' => $m->nama_materi, 'mapel' => $m->mapel?->nama_mapel, 'kelas' => $m->kelas?->nama_kelas,
                'stes' => $stes, 'aset' => $aset];
        });
    }
}
