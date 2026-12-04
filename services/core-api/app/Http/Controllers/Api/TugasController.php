<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\MasterMBK;
use App\Models\MasterPeriode;
use App\Models\RubrikStnkm;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\Subject;
use App\Models\Tugas;
use App\Models\TugasKiriman;
use App\Services\AuditTrail;
use App\Services\RiwayatRombel;
use App\Services\SoalAIService;
use App\Services\TugasService;
use App\Services\WhatsAppService;
use Illuminate\Support\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Tugas/PR online: guru pengampu/wali kelas memberi tugas per rombel + mapel; siswa/orang tua mengumpulkan foto/PDF dan
 * jawaban teks dari portal (boleh diganti sebelum dinilai, kiriman lewat tenggat ditandai Terlambat); guru bisa mencatat
 * "dikumpulkan di kelas" untuk siswa tanpa HP, menilai + berkomentar atau mengembalikan untuk diperbaiki, lalu mengirim
 * nilai ke Input Nilai (lembar jenis penilaian pilihan, mis. Tugas Harian). Berkas privat lewat tautan bertanda tangan.
 */
class TugasController extends Controller
{
    private function tugas(Request $request, int $id): Tugas
    {
        $t = Tugas::findOrFail($id);
        abort_unless(TugasService::bolehKelola($request->user(), $t->id_kelas, $t->id_mapel), 403, 'Tugas ini dikelola guru pengampu mapelnya, wali kelas, kepala sekolah, atau admin.');
        return $t;
    }

    private function anggota(Tugas $t, string $idSiswa): Student
    {
        $s = RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->whereKey($idSiswa)->first();
        abort_unless($s, 404, 'Siswa bukan anggota kelas tugas ini.');
        return $s;
    }

    // ============================== GURU ==============================
    public function index(Request $request)
    {
        $request->validate(['id_periode' => 'nullable|string|max:50', 'id_kelas' => 'nullable|string|max:50']);
        $u = $request->user();
        $periode = $request->id_periode ?: RiwayatRombel::periodeAktif();
        $data = Tugas::where('id_periode', $periode)->when($request->id_kelas, fn($q, $v) => $q->where('id_kelas', $v))
            ->withCount(['kiriman as terkumpul' => fn($q) => $q->where('status', '!=', 'DIKEMBALIKAN'),
                'kiriman as perlu_periksa' => fn($q) => $q->where('status', 'TERKUMPUL'),
                'kiriman as dinilai' => fn($q) => $q->where('status', 'DINILAI')])
            ->orderByDesc('tenggat')->orderByDesc('id')->limit(300)->get()
            ->filter(fn($t) => TugasService::bolehKelola($u, $t->id_kelas, $t->id_mapel))->values();
        $kelas = Classes::pluck('nama_kelas', 'id_kelas');
        $mapel = Subject::pluck('nama_mapel', 'id_mapel');
        $jumlah = [];
        // Pilihan formulir: wali kelas boleh memberi tugas semua mapel di kelasnya, guru lain hanya mapel yang diampu
        $semuaMapel = $u->isPengelola() || $u->kelasBinaan();
        return response()->json([
            'id_periode' => $periode,
            'pilihan' => [
                'periodes' => MasterPeriode::orderByDesc('tahun_ajaran')->orderByDesc('semester')->get(['id_periode', 'tahun_ajaran', 'semester', 'status_aktif', 'terkunci']),
                'kelas' => Classes::untukPengguna($u)->orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas']),
                'mapel' => Subject::when(!$semuaMapel, fn($q) => $q->whereIn('id_mapel', $u->mapelDiampu()))->orderBy('nama_mapel')->get(['id_mapel', 'nama_mapel']),
                'jenis' => MasterMBK::orderBy('kategori_penilaian')->get(['id_jenis', 'kategori_penilaian']),
            ],
            'data' =>$data->map(function ($t) use ($kelas, $mapel, &$jumlah) {
                $jumlah[$t->id_kelas] ??= RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->count();
                return TugasService::ringkas($t) + ['nama_kelas' => $kelas[$t->id_kelas] ?? $t->id_kelas, 'nama_mapel' => $mapel[$t->id_mapel] ?? $t->id_mapel,
                    'jumlah_siswa' => $jumlah[$t->id_kelas]];
            }),
        ]);
    }

    private function aturan(bool $baru): array
    {
        $s = $baru ? 'required' : 'sometimes|required';
        return [
            'judul' => "{$s}|string|max:200", 'petunjuk' => 'nullable|string|max:5000',
            'id_kelas' => "{$s}|exists:classes,id_kelas", 'id_mapel' => "{$s}|exists:subjects,id_mapel",
            'id_materi' => 'nullable|exists:master_materi,id_materi', 'id_jenis' => 'nullable|exists:master_mbk,id_jenis',
            'id_periode' => ($baru ? 'nullable' : 'prohibited') . '|exists:master_periode,id_periode',
            'tanggal_beri' => "{$s}|date_format:Y-m-d", 'tenggat' => "{$s}|date_format:Y-m-d H:i",
            'cara' => ['sometimes', Rule::in(Tugas::CARA)], 'ditutup' => 'sometimes|boolean',
        ];
    }

    public function store(Request $request)
    {
        $v = $request->validate($this->aturan(true));
        $u = $request->user();
        abort_unless(TugasService::bolehKelola($u, $v['id_kelas'], $v['id_mapel']), 403, 'Tugas hanya bisa dibuat guru pengampu mapel ini, wali kelasnya, kepala sekolah, atau admin.');
        $v['id_periode'] = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        abort_unless($v['id_periode'], 422, 'Belum ada semester aktif.');
        $v['tenggat'] = TugasService::tenggatDari($v['tenggat']);
        abort_if($v['tenggat']->copy()->setTimezone(config('app.zona_sekolah'))->toDateString() < $v['tanggal_beri'], 422, 'Tenggat tidak boleh sebelum tanggal tugas diberikan.');
        $v['id_jenis'] = $v['id_jenis'] ?? MasterMBK::where('kategori_penilaian', 'ilike', 'Tugas%')->value('id_jenis');
        $t = Tugas::create($v + ['id_guru' => $u->id_guru ?: Subject::whereKey($v['id_mapel'])->value('id_guru'), 'dibuat_oleh' => $u->id, 'nama_pembuat' => $u->name]);
        return response()->json(['message' => 'Tugas dibuat.', 'data' => TugasService::ringkas($t)], 201);
    }

    public function update(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        $v = $request->validate($this->aturan(false));
        if (isset($v['id_kelas']) || isset($v['id_mapel'])) {
            abort_unless(TugasService::bolehKelola($request->user(), $v['id_kelas'] ?? $t->id_kelas, $v['id_mapel'] ?? $t->id_mapel), 403, 'Anda tidak mengelola kelas/mapel itu.');
            abort_if(($v['id_kelas'] ?? $t->id_kelas) !== $t->id_kelas && $t->kiriman()->exists(), 422, 'Kelas tidak bisa diganti karena sudah ada kiriman siswa.');
        }
        if (isset($v['tenggat'])) $v['tenggat'] = TugasService::tenggatDari($v['tenggat']);
        $t->update($v);
        return response()->json(['message' => 'Tugas diperbarui.', 'data' => TugasService::ringkas($t->fresh())]);
    }

    public function destroy(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        abort_if($t->kiriman()->where('status', 'DINILAI')->exists(), 422, 'Tugas yang sudah ada nilainya tidak bisa dihapus. Tutup saja agar siswa tidak bisa mengirim lagi.');
        foreach ($t->kiriman as $k) TugasService::hapusBerkas($k->berkas ?? []);
        TugasService::hapusBerkas($t->lampiran ?? []);
        $t->delete();
        return response()->json(['message' => 'Tugas dihapus.']);
    }

    public function show(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        $kiriman = $t->kiriman()->get()->keyBy('id_siswa');
        $siswa = RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'jenis_kelamin']);
        $periode = MasterPeriode::find($t->id_periode, ['id_periode', 'tahun_ajaran', 'semester', 'terkunci']);
        return response()->json(['data' => TugasService::ringkas($t) + [
            'nama_kelas' => Classes::whereKey($t->id_kelas)->value('nama_kelas'), 'nama_mapel' => Subject::whereKey($t->id_mapel)->value('nama_mapel'),
            'materi' => $t->id_materi ? MasterMateri::whereKey($t->id_materi)->value('nama_materi') : null,
            'jenis' => $t->id_jenis ? MasterMBK::whereKey($t->id_jenis)->value('kategori_penilaian') : null,
            'nama_guru' => $t->id_guru ? \App\Models\Teacher::whereKey($t->id_guru)->value('nama_guru') : null,
            'periode' => $periode, 'terkunci' => (bool) $periode?->terkunci,
            'siswa' => $siswa->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'jenis_kelamin' => $s->jenis_kelamin,
                'status' => TugasService::status($kiriman->get($s->id_siswa)), 'kiriman' => $kiriman->get($s->id_siswa)?->ringkas()])->values(),
        ]]);
    }

    public function unggahLampiran(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        $request->validate(['berkas' => 'required|file|max:10240'], ['berkas.max' => 'Ukuran berkas maksimal 10 MB.']);
        abort_if(count($t->lampiran ?? []) >= TugasService::MAKS_BERKAS, 422, 'Maksimal ' . TugasService::MAKS_BERKAS . ' lampiran per tugas.');
        $b = TugasService::simpanBerkas($request->file('berkas'), "tugas/{$t->id}/lampiran");
        $t->update(['lampiran' => [...($t->lampiran ?? []), $b]]);
        return response()->json(['message' => 'Lampiran tersimpan.', 'data' => TugasService::ringkas($t->fresh())]);
    }

    public function hapusLampiran(Request $request, int $id, int $n)
    {
        $t = $this->tugas($request, $id);
        $daftar = array_values($t->lampiran ?? []);
        abort_unless(isset($daftar[$n]), 404, 'Lampiran tidak ditemukan.');
        TugasService::hapusBerkas([$daftar[$n]]);
        array_splice($daftar, $n, 1);
        $t->update(['lampiran' => $daftar]);
        return response()->json(['message' => 'Lampiran dihapus.', 'data' => TugasService::ringkas($t->fresh())]);
    }

    /** Catat "dikumpulkan di kelas" (siswa tanpa HP): foto kertas opsional dipotret guru. */
    public function kumpulKelas(Request $request, int $id, string $idSiswa)
    {
        $t = $this->tugas($request, $id);
        $this->anggota($t, $idSiswa);
        $request->validate(['berkas' => 'nullable|array|max:' . TugasService::MAKS_BERKAS, 'berkas.*' => 'file|max:10240']);
        $k = TugasKiriman::firstOrNew(['id_tugas' => $t->id, 'id_siswa' => $idSiswa]);
        $lama = $k->berkas ?? [];
        abort_if(count($lama) + count($request->file('berkas', [])) > TugasService::MAKS_BERKAS, 422, 'Maksimal ' . TugasService::MAKS_BERKAS . ' berkas per siswa.');
        $baru = array_map(fn($f) => TugasService::simpanBerkas($f, "tugas/{$t->id}/kiriman"), $request->file('berkas', []));
        $u = $request->user();
        $k->fill([
            'berkas' => [...$lama, ...$baru], 'status' => $k->status === 'DINILAI' ? 'DINILAI' : 'TERKUMPUL',
            'lewat' => $k->exists && $k->lewat === 'PORTAL' ? 'PORTAL' : 'KELAS',
            'dikumpul_pada' => $k->dikumpul_pada ?? now(), 'terlambat' => $k->exists ? $k->terlambat : $t->lewatTenggat(),
            'dikirim_oleh' => $k->dikirim_oleh ?? $u->id, 'nama_pengirim' => $k->nama_pengirim ?? $u->name,
        ])->save();
        return response()->json(['message' => $baru ? 'Foto tugas tersimpan.' : 'Dicatat dikumpulkan di kelas.', 'data' => $k->fresh()->ringkas()]);
    }

    /** Hapus catatan kiriman satu siswa (mis. salah tandai "dikumpulkan di kelas"). */
    public function hapusKiriman(Request $request, int $id, string $idSiswa)
    {
        $t = $this->tugas($request, $id);
        $k = TugasKiriman::where('id_tugas', $t->id)->where('id_siswa', $idSiswa)->firstOrFail();
        abort_if($k->lewat === 'PORTAL', 422, 'Kiriman dari portal tidak dihapus guru; kembalikan saja dengan catatan agar siswa memperbaikinya.');
        TugasService::hapusBerkas($k->berkas ?? []);
        $k->delete();
        return response()->json(['message' => 'Catatan kiriman dihapus.']);
    }

    /** Nilai + komentar, atau kembalikan untuk diperbaiki. Menilai siswa tanpa kiriman mencatatnya dikumpulkan di kelas. */
    public function nilai(Request $request, int $id, string $idSiswa)
    {
        $t = $this->tugas($request, $id);
        $this->anggota($t, $idSiswa);
        $v = $request->validate([
            'aksi' => ['required', Rule::in(['NILAI', 'KEMBALIKAN'])],
            'nilai' => 'nullable|numeric|between:0,100', 'komentar' => 'nullable|string|max:1000|required_if:aksi,KEMBALIKAN',
        ], ['komentar.required_if' => 'Tuliskan apa yang perlu diperbaiki agar siswa bisa mengirim ulang.']);
        $u = $request->user();
        $k = TugasKiriman::firstOrNew(['id_tugas' => $t->id, 'id_siswa' => $idSiswa]);
        if (!$k->exists) {
            abort_if($v['aksi'] === 'KEMBALIKAN', 422, 'Siswa ini belum mengirim tugas.');
            $k->fill(['lewat' => 'KELAS', 'dikumpul_pada' => now(), 'terlambat' => $t->lewatTenggat(), 'dikirim_oleh' => $u->id, 'nama_pengirim' => $u->name]);
        }
        if ($v['aksi'] === 'KEMBALIKAN') {
            $k->fill(['status' => 'DIKEMBALIKAN', 'nilai' => null, 'komentar' => $v['komentar'], 'dinilai_oleh' => $u->id, 'nama_penilai' => $u->name, 'dinilai_pada' => now()]);
        } else {
            $ada = isset($v['nilai']) && $v['nilai'] !== null;
            $k->fill(['status' => $ada ? 'DINILAI' : 'TERKUMPUL', 'nilai' => $ada ? $v['nilai'] : null, 'komentar' => $v['komentar'] ?? null,
                'dinilai_oleh' => $ada ? $u->id : null, 'nama_penilai' => $ada ? $u->name : null, 'dinilai_pada' => $ada ? now() : null]);
        }
        $k->save();
        return response()->json(['message' => $v['aksi'] === 'KEMBALIKAN' ? 'Tugas dikembalikan dengan catatan.' : ($k->status === 'DINILAI' ? 'Nilai tersimpan.' : 'Nilai dikosongkan.'), 'data' => $k->ringkas()]);
    }

    /** Kirim nilai tugas ke Input Nilai (lembar jenis penilaian tugas pada tanggal pilihan). */
    public function kirim(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        $v = $request->validate(['tanggal' => 'required|date_format:Y-m-d']);
        abort_unless($t->id_materi && $t->id_jenis, 422, 'Pilih materi (TP) dan jenis penilaian di tugas ini dulu agar nilai bisa masuk ke Input Nilai.');
        $dinilai = $t->kiriman()->where('status', 'DINILAI')->whereNotNull('nilai')->get();
        abort_if($dinilai->isEmpty(), 422, 'Belum ada kiriman yang dinilai.');
        $sub = Request::create('/', 'POST', [
            'id_kelas' => $t->id_kelas, 'id_mapel' => $t->id_mapel, 'id_periode' => $t->id_periode, 'id_jenis' => $t->id_jenis, 'id_materi' => $t->id_materi,
            'tanggal' => $v['tanggal'], 'records' => $dinilai->map(fn($k) => ['id_siswa' => $k->id_siswa, 'nilai' => (float) $k->nilai])->values()->all(),
        ]);
        $sub->setUserResolver(fn() => $request->user());
        $res = app(NilaiController::class)->saveBatch($sub);
        $isi = $res->getData(true);
        if ($res->getStatusCode() >= 400) return response()->json(['message' => $isi['message'] ?? 'Gagal mengirim nilai.', 'errors' => $isi['errors'] ?? null], $res->getStatusCode());
        $t->update(['terkirim_pada' => now()]);
        AuditTrail::catat(['aksi' => 'KIRIM_NILAI_TUGAS', 'kategori' => 'UBAH', 'modul' => 'Asesmen', 'deskripsi' => "Mengirim {$dinilai->count()} nilai tugas \"{$t->judul}\" ke Input Nilai", 'meta' => ['id' => $t->id]]);
        $belum = RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->count() - $dinilai->count();
        return response()->json(['message' => "Nilai {$dinilai->count()} siswa dikirim ke Input Nilai. " . ($isi['message'] ?? '') . ($belum > 0 ? " {$belum} siswa belum dinilai dan belum dikirim." : ''),
            'perlu_tindak_lanjut' => $isi['perlu_tindak_lanjut'] ?? 0]);
    }

    // ============================== PORTAL ==============================
    /** Tugas kelas siswa pada semester itu + kiriman siswa tersebut (portal; juga dashboard pribadi siswa untuk staf). */
    public function portal(Request $request)
    {
        $request->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        $u = $request->user();
        $siswa = Student::find($request->id_siswa);
        abort_unless($siswa && $u->bolehDashboardSiswa($siswa), 403, 'Tugas siswa ini tidak dapat diakses dari akun Anda.');
        $periode = $request->id_periode ?: RiwayatRombel::periodeAktif();
        $kelas = $periode ? RiwayatRombel::kelasSiswa($siswa->id_siswa, $periode) : null;
        if (!$kelas) return response()->json(['data' => [], 'boleh_kirim' => false]);
        $tugas = Tugas::where('id_kelas', $kelas)->where('id_periode', $periode)->orderByDesc('tenggat')->get();
        $kiriman = TugasKiriman::whereIn('id_tugas', $tugas->pluck('id'))->where('id_siswa', $siswa->id_siswa)->get()->keyBy('id_tugas');
        $mapel = Subject::pluck('nama_mapel', 'id_mapel');
        $guru = \App\Models\Teacher::whereIn('id_guru', $tugas->pluck('id_guru')->filter()->unique())->pluck('nama_guru', 'id_guru');
        return response()->json([
            'boleh_kirim' => $u->isPortal() && $siswa->status_siswa !== 'lulus',
            'data' => $tugas->map(fn($t) => TugasService::ringkas($t) + ['nama_mapel' => $mapel[$t->id_mapel] ?? $t->id_mapel, 'nama_guru' => $guru[$t->id_guru] ?? null,
                'status' => TugasService::status($kiriman->get($t->id)), 'kiriman' => $kiriman->get($t->id)?->ringkas()])->values(),
        ]);
    }

    /** Siswa/orang tua mengumpulkan atau mengganti kiriman: jawaban teks dan/atau foto/PDF (pertahankan = indeks berkas lama yang disimpan). */
    public function portalKirim(Request $request, int $id)
    {
        $v = $request->validate([
            'id_siswa' => 'required|string|max:50', 'jawaban' => 'nullable|string|max:5000',
            'berkas' => 'nullable|array|max:' . TugasService::MAKS_BERKAS, 'berkas.*' => 'file|max:10240',
            'pertahankan' => 'nullable|array', 'pertahankan.*' => 'integer|min:0',
        ], ['berkas.*.max' => 'Ukuran berkas maksimal 10 MB.', 'berkas.*.uploaded' => 'Berkas gagal diunggah (maksimal 10 MB).']);
        $u = $request->user();
        abort_unless($u->isPortal() && in_array($v['id_siswa'], $u->siswaTerjangkau(), true), 403, 'Tugas hanya dikumpulkan untuk diri sendiri/anak Anda.');
        $t = Tugas::findOrFail($id);
        abort_unless(RiwayatRombel::kelasSiswa($v['id_siswa'], $t->id_periode) === $t->id_kelas, 403, 'Tugas ini bukan untuk kelas ananda.');
        abort_if($t->ditutup, 422, 'Tugas ini sudah ditutup guru.');
        abort_if($t->cara === 'KELAS', 422, 'Tugas ini dikumpulkan langsung di kelas.');
        $k = TugasKiriman::firstOrNew(['id_tugas' => $t->id, 'id_siswa' => $v['id_siswa']]);
        abort_if($k->status === 'DINILAI', 422, 'Tugas ini sudah dinilai dan tidak bisa diganti lagi.');

        $lama = array_values($k->berkas ?? []);
        $simpan = array_values(array_intersect_key($lama, array_flip($v['pertahankan'] ?? [])));
        $unggah = $request->file('berkas', []);
        abort_if(count($simpan) + count($unggah) > TugasService::MAKS_BERKAS, 422, 'Maksimal ' . TugasService::MAKS_BERKAS . ' berkas.');
        $jawaban = trim((string) ($v['jawaban'] ?? ''));
        abort_if($jawaban === '' && !$simpan && !$unggah, 422, 'Tulis jawaban atau lampirkan foto hasil kerja dulu.');
        $baru = array_map(fn($f) => TugasService::simpanBerkas($f, "tugas/{$t->id}/kiriman"), $unggah);
        TugasService::hapusBerkas(array_udiff($lama, $simpan, fn($a, $b) => strcmp($a['path'], $b['path'])));

        $k->fill([
            'jawaban' => $jawaban ?: null, 'berkas' => [...$simpan, ...$baru], 'status' => 'TERKUMPUL', 'lewat' => 'PORTAL',
            'dikumpul_pada' => now(), 'terlambat' => $t->lewatTenggat(), 'dikirim_oleh' => $u->id, 'nama_pengirim' => $u->name,
            'nilai' => null, 'dinilai_oleh' => null, 'nama_penilai' => null, 'dinilai_pada' => null,
        ])->save();
        return response()->json(['message' => $k->terlambat ? 'Tugas terkirim (melewati tenggat).' : 'Tugas terkirim. Guru akan memeriksanya.', 'data' => $k->fresh()->ringkas()]);
    }

    // ============================== BERKAS (tautan bertanda tangan) ==============================
    private static function kirimBerkas(?array $b)
    {
        abort_unless($b && !empty($b['path']) && Storage::disk('local')->exists($b['path']), 404, 'Berkas tidak ditemukan.');
        $nama = Str::slug(pathinfo($b['nama'] ?? 'berkas', PATHINFO_FILENAME)) ?: 'berkas';
        return response()->file(Storage::disk('local')->path($b['path']), [
            'Content-Type' => $b['mime'] ?? 'application/octet-stream',
            'Content-Disposition' => 'inline; filename="' . $nama . '.' . pathinfo($b['path'], PATHINFO_EXTENSION) . '"',
            'Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function berkasLampiran(int $id, int $n)
    {
        return self::kirimBerkas(array_values(Tugas::findOrFail($id)->lampiran ?? [])[$n] ?? null);
    }

    public function berkasKiriman(int $id, int $n)
    {
        return self::kirimBerkas(array_values(TugasKiriman::findOrFail($id)->berkas ?? [])[$n] ?? null);
    }

    // ============================== TAHAP B ==============================
    /** Tugas bertenggat dalam rentang tanggal (waktu sekolah) di kelas yang bisa dilihat akun ini, semua mapel: kalender beban. */
    public function beban(Request $request)
    {
        $v = $request->validate(['dari' => 'required|date_format:Y-m-d', 'sampai' => 'required|date_format:Y-m-d|after_or_equal:dari', 'id_kelas' => 'nullable|string|max:50']);
        abort_if(Carbon::parse($v['dari'])->diffInDays(Carbon::parse($v['sampai'])) > 62, 422, 'Rentang paling lama dua bulan.');
        $u = $request->user();
        $zona = config('app.zona_sekolah');
        $kelas = Classes::untukPengguna($u)->when($v['id_kelas'] ?? null, fn($q, $k) => $q->whereKey($k))->pluck('nama_kelas', 'id_kelas');
        $mapel = Subject::pluck('nama_mapel', 'id_mapel');
        $data = Tugas::whereIn('id_kelas', $kelas->keys())
            ->whereBetween('tenggat', [Carbon::parse($v['dari'], $zona)->startOfDay()->utc(), Carbon::parse($v['sampai'], $zona)->endOfDay()->utc()])
            ->orderBy('tenggat')->get();
        return response()->json(['data' => $data->map(fn($t) => [
            'id' => $t->id, 'judul' => $t->judul, 'id_kelas' => $t->id_kelas, 'nama_kelas' => $kelas[$t->id_kelas] ?? $t->id_kelas, 'id_mapel' => $t->id_mapel,
            'nama_mapel' => $mapel[$t->id_mapel] ?? $t->id_mapel, 'tenggat_lokal' => $t->tenggat->copy()->setTimezone($zona)->format('Y-m-d H:i'), 'cara' => $t->cara,
            'ditutup' => $t->ditutup, 'boleh' => TugasService::bolehKelola($u, $t->id_kelas, $t->id_mapel),
        ])->values()]);
    }

    /** Rekap satu kelas per semester: siswa × tugas (status, nilai, terlambat). Guru mapel hanya melihat tugas yang dikelolanya. */
    public function rekap(Request $request)
    {
        $v = $request->validate(['id_kelas' => 'required|exists:classes,id_kelas', 'id_periode' => 'nullable|exists:master_periode,id_periode']);
        $u = $request->user();
        abort_unless(Classes::untukPengguna($u)->whereKey($v['id_kelas'])->exists(), 403, 'Kelas ini tidak dapat diakses dari akun Anda.');
        $periode = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        $zona = config('app.zona_sekolah');
        $mapel = Subject::pluck('nama_mapel', 'id_mapel');
        $tugas = Tugas::where('id_kelas', $v['id_kelas'])->where('id_periode', $periode)->orderBy('tenggat')->orderBy('id')->get()
            ->filter(fn($t) => TugasService::bolehKelola($u, $t->id_kelas, $t->id_mapel))->values();
        $kiriman = TugasKiriman::whereIn('id_tugas', $tugas->pluck('id'))->get(['id_tugas', 'id_siswa', 'status', 'nilai', 'terlambat'])->groupBy('id_siswa');
        $siswa = RiwayatRombel::anggota($v['id_kelas'], $periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        return response()->json([
            'kelas' => Classes::find($v['id_kelas'], ['id_kelas', 'nama_kelas']),
            'periode' => MasterPeriode::find($periode, ['id_periode', 'tahun_ajaran', 'semester']),
            'wali' => RiwayatRombel::wali($v['id_kelas'], $periode)?->nama_guru,
            'tugas' => $tugas->map(fn($t) => ['id' => $t->id, 'judul' => $t->judul, 'nama_mapel' => $mapel[$t->id_mapel] ?? $t->id_mapel,
                'tenggat_lokal' => $t->tenggat->copy()->setTimezone($zona)->format('Y-m-d H:i')]),
            'siswa' => $siswa->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa,
                'sel' => (object) ($kiriman->get($s->id_siswa) ?? collect())->mapWithKeys(fn($k) => [$k->id_tugas => ['status' => $k->status, 'nilai' => $k->nilai, 'terlambat' => $k->terlambat]])->all()])->values(),
        ]);
    }

    /** Usulan nilai AI dari foto kiriman (dan jawaban teks) dengan rubrik STNKM; tidak disimpan ke kiriman. */
    public function ai(Request $request, int $id, string $idSiswa, SoalAIService $ai)
    {
        $t = $this->tugas($request, $id);
        $v = $request->validate(['id_rubrik' => 'required|exists:rubrik_stnkm,id', 'ai_mode' => ['required', Rule::in(SoalAIService::MODES_BERKAS)]]);
        $k = TugasKiriman::where('id_tugas', $t->id)->where('id_siswa', $idSiswa)->firstOrFail();
        $rubrik = RubrikStnkm::findOrFail($v['id_rubrik']);
        $foto = collect($k->berkas ?? [])->filter(fn($b) => isset(TugasService::MIME[$b['mime'] ?? '']) && Storage::disk('local')->exists($b['path']))
            ->map(fn($b) => ['mime' => $b['mime'], 'data' => base64_encode(Storage::disk('local')->get($b['path']))])->values()->all();
        abort_if(!$foto && !trim((string) $k->jawaban), 422, 'Kiriman ini tidak punya foto atau jawaban tertulis untuk dibaca AI.');
        // Tanpa nama siswa: hanya tugas, jawaban tertulis, rubrik, dan foto
        $konteks = ['judul' => $t->judul, 'petunjuk' => $t->petunjuk, 'mapel' => Subject::whereKey($t->id_mapel)->value('nama_mapel'),
            'kelas' => Classes::whereKey($t->id_kelas)->value('nama_kelas'), 'jenis_karya' => $rubrik->jenis_karya, 'jawaban_tertulis_siswa' => $k->jawaban];
        $rubrikAi = collect($rubrik->kriteria)->map(fn($x) => ['kode' => $x['kode'], 'nama' => $x['nama'], 'dimensi' => $x['dimensi'], 'deskripsi' => $x['deskripsi'] ?? null,
            'level' => collect($x['level'])->map(fn($l) => ['skor' => $l['skor'], 'deskriptor' => $l['deskriptor']])->all()])->all();
        $hasil = $ai->nilaiKarya($rubrikAi, $konteks, $foto, $v['ai_mode']);
        if ($hasil === null) return response()->json(['message' => $ai->galat()], 422);
        $kode = collect($rubrik->kriteria)->pluck('kode')->all();
        $skor = $alasan = [];
        foreach ($hasil['kriteria'] as $x) {
            if (!is_array($x) || !in_array($x['kode'] ?? null, $kode, true)) continue;
            $lv = isset($x['level']) && is_numeric($x['level']) ? max(1, min(4, (int) round($x['level']))) : null;
            if ($lv) $skor[$x['kode']] = $lv;
            $alasan[$x['kode']] = mb_substr((string) ($x['alasan'] ?? ''), 0, 400);
        }
        $h = RubrikStnkm::hitung($rubrik->kriteria, $skor);
        if ((int) $t->id_rubrik !== $rubrik->id) $t->update(['id_rubrik' => $rubrik->id]);
        return response()->json(['message' => count($skor) . ' dari ' . count($kode) . ' kriteria dinilai AI. Periksa sebelum menyimpan.', 'data' => [
            'kriteria' => collect($rubrik->kriteria)->map(fn($x) => ['kode' => $x['kode'], 'nama' => $x['nama'], 'dimensi' => $x['dimensi']])->values(),
            'skor' => (object) $skor, 'alasan' => (object) $alasan, 'nilai' => $h['nilai'], 'poin' => $h['poin'],
            'umpan_balik' => mb_substr((string) ($hasil['umpan_balik'] ?? ''), 0, 1000) ?: null,
            'transkrip' => is_string($hasil['transkrip'] ?? null) ? mb_substr($hasil['transkrip'], 0, 5000) : null,
        ]]);
    }

    /** Pesan WA untuk orang tua: BELUM (belum mengumpulkan / perlu diperbaiki) atau DINILAI (nilai + komentar). */
    public function notifikasi(Request $request, int $id)
    {
        $t = $this->tugas($request, $id);
        $v = $request->validate(['jenis' => 'required|in:BELUM,DINILAI', 'id_siswa' => 'required|array|min:1|max:60', 'id_siswa.*' => 'string|max:50']);
        $siswa = RiwayatRombel::anggota($t->id_kelas, $t->id_periode)->whereIn('students.id_siswa', $v['id_siswa'])
            ->with(['ortu:id_ortu,nama_ayah,nama_ibu,no_wa', 'wali:id_wali,nama_wali,no_wa'])->orderBy('nama_siswa')->get();
        $kiriman = $t->kiriman()->whereIn('id_siswa', $siswa->pluck('id_siswa'))->get()->keyBy('id_siswa');
        $settings = SchoolSetting::first();
        $sekolah = $settings?->nama_sekolah ?: 'sekolah';
        $u = $request->user();
        $guru = $u->guru?->nama_guru ?: $u->name;
        $mapel = Subject::whereKey($t->id_mapel)->value('nama_mapel');
        $tenggat = $t->tenggat->copy()->setTimezone(config('app.zona_sekolah'))->locale('id')->translatedFormat('l, j F Y H.i');
        $data = $siswa->map(function ($s) use ($t, $v, $kiriman, $sekolah, $guru, $mapel, $tenggat) {
            $k = $kiriman->get($s->id_siswa);
            if ($v['jenis'] === 'DINILAI' && $k?->status !== 'DINILAI') return null;
            if ($v['jenis'] === 'BELUM' && $k && $k->status !== 'DIKEMBALIKAN') return null;
            $namaOrtu = $s->ortu?->nama_ayah ?: ($s->ortu?->nama_ibu ?: $s->wali?->nama_wali);
            $sapaan = $namaOrtu ? "Bapak/Ibu {$namaOrtu}" : "Bapak/Ibu Orang Tua/Wali dari {$s->nama_siswa}";
            $konteks = "👦 Siswa: *{$s->nama_siswa}*\n📚 Mata pelajaran: {$mapel}\n📝 Tugas: *{$t->judul}*\n⏰ Tenggat: {$tenggat}\n";
            if ($v['jenis'] === 'DINILAI') {
                $isi = "Kami dari *{$sekolah}* menyampaikan hasil tugas ananda:\n\n{$konteks}✅ Nilai: *" . (fmod((float) $k->nilai, 1.0) == 0.0 ? (int) $k->nilai : $k->nilai) . "*\n"
                    . ($k->komentar ? "💬 Catatan guru: {$k->komentar}\n" : '') . "\nTerima kasih atas dukungan Bapak/Ibu mendampingi ananda belajar.";
            } elseif ($k) {
                $isi = "Kami dari *{$sekolah}* menginformasikan bahwa tugas ananda perlu diperbaiki:\n\n{$konteks}"
                    . "💬 Catatan guru: {$k->komentar}\n\nMohon bantu ananda memperbaiki lalu mengirim ulang lewat Portal → tab Tugas.";
            } else {
                $isi = "Kami dari *{$sekolah}* mengingatkan bahwa ananda *belum mengumpulkan* tugas berikut:\n\n{$konteks}"
                    . ($t->cara === 'KELAS' ? "\nMohon bantu ananda menyelesaikan dan membawanya ke sekolah." : "\nMohon bantu ananda menyelesaikan lalu mengirim foto hasil kerjanya lewat Portal → tab Tugas.");
            }
            return [
                'kunci' => $s->id_siswa, 'id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa,
                'nomor' => WhatsAppService::formatNomor($s->ortu?->no_wa ?: ($s->wali?->no_wa ?: $s->no_wa)),
                'message' => "Selamat pagi/siang {$sapaan},\n\n{$isi}\n\nSalam,\n*{$guru}*",
            ];
        })->filter()->values();
        return response()->json(['wa_otomatis' => (bool) ($settings?->status_wa_api && $settings?->wa_api_token), 'data' => $data]);
    }
}
