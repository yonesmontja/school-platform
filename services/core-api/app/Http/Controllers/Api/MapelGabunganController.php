<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MapelSumberMateri;
use App\Models\MasterMateri;
use App\Models\Subject;
use App\Models\TransNilai;
use App\Services\AuditTrail;
use App\Services\MapelGabungan;
use App\Services\RemedialService;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Lembar verifikasi mapel gabungan (mis. PJOK): kepala sekolah/admin mencentang materi mapel lain yang menjadi materi
 * mapel gabungan. Materi dan nilainya disalin menjadi milik mapel gabungan (lihat MapelGabungan), sehingga gurunya bisa
 * melanjutkan penilaian di Input Nilai, dan nilai itu menjadi nilai proses dan nilai akhir rapor mapel gabungan.
 * Melihat: semua staf (guru pengampu dan wali kelas memeriksa nilainya). Mengubah centang: kepala sekolah & admin.
 */
class MapelGabunganController extends Controller
{
    /**
     * Kata kunci usulan materi olahraga/permainan (hanya tanda bantu; tidak pernah mencentang otomatis).
     * KATA_DASAR dicocokkan di bagian mana pun dalam kata agar kata berimbuhan ikut (melempar, menendang, gerakan);
     * KATA_UTUH harus berdiri sebagai kata (run, team, tim) agar tidak salah cocok di kata lain.
     */
    private const KATA_DASAR = [
        'bola', 'sepak', 'futsal', 'voli', 'basket', 'kasti', 'takraw', 'bulu tangkis', 'badminton', 'lempar', 'tangkap', 'tendang',
        'giring', 'lari', 'lompat', 'senam', 'olahraga', 'olah raga', 'jasmani', 'gerak', 'permainan', 'pemain', 'wasit', 'lapangan',
        'sportiv', 'pemanasan', 'kebugaran', 'renang', 'atletik', 'piala dunia', 'football',
    ];
    private const KATA_UTUH = [
        'oper', 'skor', 'babak', 'tim', 'posisi', 'ball', 'kick', 'goal', 'shoot', 'pass', 'run', 'jump', 'stretch', 'play', 'score',
        'team', 'referee', 'field', 'game', 'jersey', 'gloves', 'shoes', 'healthy',
    ];

    private function staf(Request $request): void
    {
        abort_if($request->user()->isPortal(), 403, 'Lembar verifikasi mapel hanya untuk staf sekolah.');
    }

    private function bolehUbah(Request $request): bool
    {
        return $request->user()->isAdmin() || $request->user()->isKepsek();
    }

    private static function usulan(string $teks): bool
    {
        $t = mb_strtolower($teks);
        foreach (self::KATA_DASAR as $k) if (str_contains($t, $k)) return true;
        foreach (self::KATA_UTUH as $k) if (preg_match('/(?<!\p{L})' . preg_quote($k, '/') . '(?!\p{L})/u', $t)) return true;
        return false;
    }

    /** Mapel yang sudah menjadi mapel gabungan beserta jumlah materi sumbernya. */
    public function index(Request $request)
    {
        $this->staf($request);
        $jumlah = MapelSumberMateri::selectRaw('id_mapel, count(*) as n')->groupBy('id_mapel')->pluck('n', 'id_mapel');
        return response()->json([
            'data' => Subject::with('guru:id_guru,nama_guru')->orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel', 'kelompok', 'kkm', 'id_guru'])
                ->map(fn($m) => [...$m->toArray(), 'jumlah_sumber' => (int) ($jumlah[$m->id_mapel] ?? 0)]),
            'boleh_ubah' => $this->bolehUbah($request),
        ]);
    }

    /** Lembar verifikasi: semua materi mapel lain, ditandai yang sudah dicentang dan yang diusulkan. */
    public function materi(Request $request, string $id)
    {
        $this->staf($request);
        $mapel = Subject::with('guru:id_guru,nama_guru')->findOrFail($id);
        $dipilih = MapelSumberMateri::with('penyetuju:id,name')->where('id_mapel', $id)->get()->keyBy('id_materi');
        $jumlahNilai = TransNilai::efektif()->selectRaw('id_materi, count(*) as n')->groupBy('id_materi')->pluck('n', 'id_materi');
        $materi = MasterMateri::with(['mapel:id_mapel,nama_mapel', 'kelas:id_kelas,nama_kelas', 'periode:id_periode,tahun_ajaran,semester'])
            ->where('id_mapel', '!=', $id)->whereNull('id_materi_sumber') // salinan milik mapel gabungan bukan calon sumber
            ->get(['id_materi', 'id_mapel', 'id_kelas', 'id_periode', 'nama_materi', 'deskripsi_kompetensi'])
            ->map(fn($m) => [
                'id_materi' => $m->id_materi, 'nama_materi' => $m->nama_materi,
                'mapel' => $m->mapel?->nama_mapel, 'id_kelas' => $m->id_kelas, 'kelas' => $m->kelas?->nama_kelas,
                'id_periode' => $m->id_periode, 'periode' => $m->periode ? "{$m->periode->tahun_ajaran} {$m->periode->semester}" : null,
                'jumlah_nilai' => (int) ($jumlahNilai[$m->id_materi] ?? 0),
                'usulan' => self::usulan($m->nama_materi . ' ' . $m->deskripsi_kompetensi),
                'dipilih' => $dipilih->has($m->id_materi),
                'disetujui' => ($d = $dipilih->get($m->id_materi)) ? ['oleh' => $d->penyetuju?->name, 'pada' => $d->updated_at] : null,
            ])
            ->sortBy([['kelas', 'asc'], ['mapel', 'asc'], ['nama_materi', 'asc']])->values();

        return response()->json(['mapel' => $mapel, 'materi' => $materi, 'boleh_ubah' => $this->bolehUbah($request)]);
    }

    /** Simpan centang lembar verifikasi (menggantikan seluruh daftar materi sumber mapel ini). */
    public function simpan(Request $request, string $id)
    {
        $this->staf($request);
        abort_unless($this->bolehUbah($request), 403, 'Lembar verifikasi mapel gabungan hanya dicentang kepala sekolah atau admin.');
        $mapel = Subject::findOrFail($id);
        $request->validate(['id_materi' => 'present|array|max:500', 'id_materi.*' => 'string|distinct|exists:master_materi,id_materi']);
        $baru = collect($request->id_materi);
        abort_if(MasterMateri::whereIn('id_materi', $baru)->where('id_mapel', $id)->exists(), 422, 'Materi milik mapel ini sendiri tidak perlu dicentang.');

        abort_if(MasterMateri::whereIn('id_materi', $baru)->whereNotNull('id_materi_sumber')->exists(), 422, 'Materi salinan mapel gabungan tidak bisa dijadikan sumber.');

        $lama = MapelSumberMateri::where('id_mapel', $id)->pluck('id_materi');
        $tambah = $baru->diff($lama)->values();
        $hapus = $lama->diff($baru)->values();
        // Centang tidak boleh dilepas bila salinan materinya sudah berisi nilai/rencana milik guru mapel gabungan
        $terpakai = $hapus->filter(fn($m) => MapelGabungan::dataSendiri($id, $m) > 0);
        if ($terpakai->isNotEmpty()) {
            $nama = MasterMateri::whereIn('id_materi', $terpakai)->pluck('nama_materi')->map(fn($n) => Str::limit($n, 60))->implode('; ');
            abort(422, "Centang {$terpakai->count()} materi tidak bisa dilepas karena guru {$mapel->nama_mapel} sudah mengubah atau menambah nilai di materi itu: {$nama}.");
        }
        $dihapus = 0;
        DB::transaction(function () use ($id, $tambah, $hapus, $request, &$dihapus) {
            foreach ($hapus as $m) $dihapus += MapelGabungan::lepas($id, $m);
            MapelSumberMateri::where('id_mapel', $id)->whereIn('id_materi', $hapus)->delete();
            foreach ($tambah as $m) MapelSumberMateri::create(['id_mapel' => $id, 'id_materi' => $m, 'disetujui_oleh' => $request->user()->id]);
        });
        // Salin materi baru beserta nilainya (dan selaraskan yang lama) sekarang juga
        $s = MapelGabungan::selaraskan($id);

        AuditTrail::catat([
            'aksi' => 'VERIFIKASI_MAPEL_GABUNGAN', 'kategori' => 'UBAH', 'modul' => 'Mata Pelajaran',
            'deskripsi' => "Lembar verifikasi {$mapel->nama_mapel}: {$tambah->count()} materi dicentang, {$hapus->count()} dilepas (total {$baru->count()}); "
                . "{$s['nilai_baru']} nilai disalin, {$s['nilai_diperbarui']} diselaraskan, {$dihapus} salinan nilai dihapus",
            'meta' => ['id_mapel' => $id, 'tambah' => $tambah->all(), 'hapus' => $hapus->all(), 'salin' => $s, 'salinan_dihapus' => $dihapus],
        ]);
        $rinci = $s['nilai_baru'] || $dihapus ? " {$s['nilai_baru']} nilai disalin" . ($dihapus ? ", {$dihapus} salinan nilai dihapus" : '') . '.' : '';
        return response()->json(['message' => "Lembar verifikasi {$mapel->nama_mapel} disimpan: {$baru->count()} materi.{$rinci}", 'jumlah' => $baru->count(), 'salin' => $s]);
    }

    /**
     * Nilai proses mapel gabungan satu rombel & semester: siswa × materi mapel gabungan (salinan materi yang dicentang dan
     * materi yang ditambah gurunya; rata-rata nilai efektif per materi, remedial dibatasi KKM sesuai pengaturan) dan
     * rata-rata keseluruhan (= nilai akhir mode Konvensional).
     */
    public function nilai(Request $request, string $id)
    {
        $this->staf($request);
        $request->validate(['id_kelas' => 'required|exists:classes,id_kelas', 'id_periode' => 'required|exists:master_periode,id_periode']);
        $mapel = Subject::with('guru:id_guru,nama_guru')->findOrFail($id);
        $sumber = MapelSumberMateri::where('id_mapel', $id)->pluck('id_materi');
        $siswa = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'nisn']);
        $nilai = RemedialService::batasiNilai(TransNilai::efektif()->where('id_mapel', $id)
            ->where('id_kelas', $request->id_kelas)->where('id_periode', $request->id_periode)->whereIn('id_siswa', $siswa->pluck('id_siswa'))
            ->whereNotNull('nilai')->get(['id_nilai', 'id_siswa', 'id_mapel', 'id_materi', 'tipe_nilai', 'nilai']));
        $materi = MasterMateri::with('sumber.mapel:id_mapel,nama_mapel')->whereIn('id_materi', $nilai->pluck('id_materi')->unique())
            ->get(['id_materi', 'id_mapel', 'id_materi_sumber', 'nama_materi'])
            ->map(fn($m) => ['id_materi' => $m->id_materi, 'nama_materi' => $m->nama_materi, 'mapel' => $m->sumber?->mapel?->nama_mapel ?? 'Materi sendiri'])
            ->sortBy([['mapel', 'asc'], ['nama_materi', 'asc']])->values();
        $per = $nilai->groupBy('id_siswa');

        return response()->json([
            'mapel' => $mapel,
            'materi' => $materi,
            'jumlah_sumber' => $sumber->count(),
            'siswa' => $siswa->map(function ($s) use ($per, $mapel) {
                $baris = collect($per->get($s->id_siswa, []));
                $rata = $baris->isEmpty() ? null : round($baris->avg(fn($n) => (float) $n->nilai), 1);
                return [
                    'id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'nisn' => $s->nisn,
                    'nilai' => $baris->groupBy('id_materi')->map(fn($g) => round($g->avg(fn($n) => (float) $n->nilai), 1)),
                    'rata' => $rata,
                    'tuntas' => $rata === null ? null : $rata >= ($mapel->kkm ?? 75),
                ];
            })->values(),
        ]);
    }
}
