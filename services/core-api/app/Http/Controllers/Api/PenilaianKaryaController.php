<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterMateri;
use App\Models\MasterPeriode;
use App\Models\PenilaianKarya;
use App\Models\PenilaianKaryaSiswa;
use App\Models\RubrikStnkm;
use App\Models\Subject;
use App\Models\TransPortofolio;
use App\Services\AuditTrail;
use App\Services\RiwayatRombel;
use App\Services\SoalAIService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Penilaian karya & jawaban uraian berbantuan AI dengan rubrik STNKM: rubrik umum (S-T-N-K-M) + spesifik (TP/IKTP) dibuat AI
 * atau guru; foto karya diambil dari kamera HP/unggahan (disimpan privat); AI mengusulkan level per kriteria, alasan, transkrip,
 * dan umpan balik; guru memeriksa & menyetujui; nilai dikirim ke Input Nilai (STNKM manual) dan karya bisa disimpan ke e-portofolio.
 */
class PenilaianKaryaController extends Controller
{
    private const MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    private const MAKS_FOTO = 4;

    private function cekAkses(Request $request, string $idKelas, string $idMapel): void
    {
        $u = $request->user();
        abort_unless($u->isAdmin() || $u->isKepsek() || $u->bolehNilaiMapel($idMapel, $idKelas), 403, 'Penilaian karya hanya untuk guru pengampu mapel ini, kepala sekolah, atau admin.');
    }

    private function penilaian(Request $request, int $id): PenilaianKarya
    {
        $p = PenilaianKarya::with('rubrik')->findOrFail($id);
        $this->cekAkses($request, $p->id_kelas, $p->id_mapel);
        return $p;
    }

    // ============================== RUBRIK ==============================
    public function rubrik(Request $request)
    {
        $request->validate(['id_mapel' => 'nullable|string|max:50', 'id_materi' => 'nullable|string|max:50']);
        $q = RubrikStnkm::query()->when($request->id_mapel, fn($w, $v) => $w->where(fn($x) => $x->where('id_mapel', $v)->orWhereNull('id_mapel')))
            ->latest('id')->limit(100)->get();
        return response()->json(['data' => $q->sortByDesc(fn($r) => (int) ($r->id_materi && $r->id_materi === $request->id_materi))->values()]);
    }

    public function simpanRubrik(Request $request, ?int $id = null)
    {
        $v = $request->validate([
            'judul' => 'required|string|max:200', 'id_mapel' => 'nullable|string|max:50', 'id_materi' => 'nullable|string|max:50',
            'jenis_karya' => ['nullable', Rule::in(RubrikStnkm::JENIS)], 'deskripsi_tugas' => 'nullable|string|max:3000',
            'kriteria' => 'required|array|min:1|max:15', 'sumber' => 'nullable|in:AI,MANUAL', 'ai_mode' => 'nullable|string|max:20',
        ]);
        $kriteria = RubrikStnkm::rapikan($v['kriteria']);
        abort_if(!$kriteria, 422, 'Rubrik perlu minimal satu kriteria berdimensi S, T, N, K, atau M.');
        $u = $request->user();
        $data = ['judul' => trim($v['judul']), 'id_mapel' => $v['id_mapel'] ?? null, 'id_materi' => $v['id_materi'] ?? null, 'jenis_karya' => $v['jenis_karya'] ?? null,
            'deskripsi_tugas' => $v['deskripsi_tugas'] ?? null, 'kriteria' => $kriteria];
        if ($id) {
            $r = RubrikStnkm::findOrFail($id);
            abort_unless($u->isAdmin() || $u->isKepsek() || $r->dibuat_oleh === $u->id, 403, 'Rubrik ini milik guru lain.');
            $r->update($data);
        } else {
            $r = RubrikStnkm::create($data + ['sumber' => $v['sumber'] ?? 'MANUAL', 'ai_mode' => $v['ai_mode'] ?? null, 'dibuat_oleh' => $u->id, 'nama_pembuat' => $u->name]);
        }
        return response()->json(['message' => 'Rubrik disimpan.', 'data' => $r]);
    }

    /** Draf rubrik dari AI (tidak disimpan; guru memeriksa lalu menyimpan). */
    public function rubrikAI(Request $request, SoalAIService $ai)
    {
        $v = $request->validate([
            'id_kelas' => 'required|string|max:50', 'id_mapel' => 'required|string|max:50', 'id_materi' => 'nullable|string|max:50',
            'jenis_karya' => ['nullable', Rule::in(RubrikStnkm::JENIS)], 'deskripsi_tugas' => 'nullable|string|max:3000',
            'ai_mode' => ['required', Rule::in(SoalAIService::MODES)],
        ]);
        $this->cekAkses($request, $v['id_kelas'], $v['id_mapel']);
        $kelas = Classes::find($v['id_kelas']);
        $materi = !empty($v['id_materi']) ? MasterMateri::with(['indikator' => fn($q) => $q->where('aktif', true)])->find($v['id_materi']) : null;
        $tingkat = (int) ($kelas?->tingkat ?? 0);
        $konteks = [
            'mapel' => Subject::whereKey($v['id_mapel'])->value('nama_mapel'), 'kelas' => $kelas?->nama_kelas,
            'fase' => $tingkat ? ($tingkat <= 2 ? 'A' : ($tingkat <= 4 ? 'B' : 'C')) : null,
            'materi' => $materi?->nama_materi, 'tujuan' => $materi?->deskripsi_kompetensi,
            'iktp' => $materi ? $materi->indikator->map(fn($i) => ['id' => (string) $i->id_indikator, 'deskripsi' => $i->deskripsi])->values()->all() : [],
            'jenis_karya' => $v['jenis_karya'] ?? null, 'deskripsi_tugas' => $v['deskripsi_tugas'] ?? null,
        ];
        $kriteria = $ai->rubrikKarya($konteks, $v['ai_mode']);
        if ($kriteria === null) return response()->json(['message' => $ai->galat()], 422);
        $idBoleh = collect($konteks['iktp'])->pluck('id')->all();
        $kriteria = array_map(fn($k) => ['id_indikator' => in_array((string) ($k['id_indikator'] ?? ''), $idBoleh, true) ? (string) $k['id_indikator'] : null] + $k, RubrikStnkm::rapikan($kriteria));
        return response()->json(['data' => $kriteria]);
    }

    // ============================== PENILAIAN ==============================
    public function index(Request $request)
    {
        $request->validate(['id_periode' => 'nullable|string|max:50', 'id_kelas' => 'nullable|string|max:50']);
        $u = $request->user();
        $q = PenilaianKarya::with('rubrik:id,judul')->withCount(['siswa as dinilai' => fn($w) => $w->where('status', 'DISETUJUI')])
            ->when($request->id_periode, fn($w, $v) => $w->where('id_periode', $v))
            ->when($request->id_kelas, fn($w, $v) => $w->where('id_kelas', $v))
            ->when($u->isGuru() && !$u->isAdmin() && !$u->isKepsek(), fn($w) => $w->whereIn('id_mapel', $u->mapelDiampu()))
            ->latest('tanggal')->latest('id')->limit(200)->get();
        $kelas = Classes::pluck('nama_kelas', 'id_kelas');
        $mapel = Subject::pluck('nama_mapel', 'id_mapel');
        return response()->json(['data' => $q->map(fn($p) => $p->toArray() + ['nama_kelas' => $kelas[$p->id_kelas] ?? $p->id_kelas, 'nama_mapel' => $mapel[$p->id_mapel] ?? $p->id_mapel])]);
    }

    public function store(Request $request)
    {
        $v = $request->validate([
            'judul' => 'required|string|max:200', 'id_rubrik' => 'nullable|exists:rubrik_stnkm,id',
            'id_kelas' => 'required|exists:classes,id_kelas', 'id_mapel' => 'required|exists:subjects,id_mapel', 'id_materi' => 'nullable|exists:master_materi,id_materi',
            'id_periode' => 'required|exists:master_periode,id_periode', 'id_jenis' => 'nullable|exists:master_mbk,id_jenis', 'tanggal' => 'required|date_format:Y-m-d',
        ]);
        $this->cekAkses($request, $v['id_kelas'], $v['id_mapel']);
        $u = $request->user();
        $p = PenilaianKarya::create($v + ['id_guru' => $u->id_guru ?: Subject::whereKey($v['id_mapel'])->value('id_guru'), 'dibuat_oleh' => $u->id]);
        return response()->json(['message' => 'Penilaian karya dibuat.', 'data' => $p], 201);
    }

    public function update(Request $request, int $id)
    {
        $p = $this->penilaian($request, $id);
        $v = $request->validate(['judul' => 'sometimes|string|max:200', 'id_rubrik' => 'nullable|exists:rubrik_stnkm,id', 'id_materi' => 'nullable|exists:master_materi,id_materi',
            'id_jenis' => 'nullable|exists:master_mbk,id_jenis', 'tanggal' => 'sometimes|date_format:Y-m-d']);
        // Mengganti rubrik membuat skor lama tidak cocok: usulan & persetujuan diulang
        if (array_key_exists('id_rubrik', $v) && (int) $v['id_rubrik'] !== (int) $p->id_rubrik) {
            $p->siswa()->update(['status' => 'BELUM', 'skor' => null, 'alasan' => null, 'nilai' => null, 'poin' => null, 'disetujui_oleh' => null, 'disetujui_pada' => null]);
        }
        $p->update($v);
        return response()->json(['message' => 'Penilaian karya diperbarui.', 'data' => $p->fresh('rubrik')]);
    }

    public function show(Request $request, int $id)
    {
        $p = $this->penilaian($request, $id);
        $baris = $p->siswa()->get()->keyBy('id_siswa');
        $anggota = RiwayatRombel::anggota($p->id_kelas, $p->id_periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'jenis_kelamin']);
        return response()->json(['data' => $p->toArray() + [
            'nama_kelas' => Classes::whereKey($p->id_kelas)->value('nama_kelas'), 'nama_mapel' => Subject::whereKey($p->id_mapel)->value('nama_mapel'),
            'materi' => $p->id_materi ? MasterMateri::whereKey($p->id_materi)->value('nama_materi') : null,
            'nama_guru' => $p->id_guru ? \App\Models\Teacher::whereKey($p->id_guru)->value('nama_guru') : null,
            'siswa' => $anggota->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'jenis_kelamin' => $s->jenis_kelamin] + ($baris->get($s->id_siswa)?->toArray() ?? ['status' => 'BELUM', 'jumlah_foto' => 0]))->values(),
        ]]);
    }

    public function destroy(Request $request, int $id)
    {
        $p = $this->penilaian($request, $id);
        foreach ($p->siswa as $s) foreach ($s->foto ?? [] as $f) Storage::disk('local')->delete($f);
        $p->delete();
        return response()->json(['message' => 'Penilaian karya dihapus.']);
    }

    private function baris(PenilaianKarya $p, string $idSiswa): PenilaianKaryaSiswa
    {
        abort_unless(RiwayatRombel::anggota($p->id_kelas, $p->id_periode)->whereKey($idSiswa)->exists(), 404, 'Siswa bukan anggota kelas ini.');
        return PenilaianKaryaSiswa::firstOrCreate(['id_penilaian' => $p->id, 'id_siswa' => $idSiswa], ['status' => 'BELUM']);
    }

    // ============================== FOTO ==============================
    public function unggahFoto(Request $request, int $id, string $idSiswa)
    {
        $p = $this->penilaian($request, $id);
        $request->validate(['berkas' => 'required|file|max:10240']);
        $b = $this->baris($p, $idSiswa);
        abort_if(count($b->foto ?? []) >= self::MAKS_FOTO, 422, 'Maksimal ' . self::MAKS_FOTO . ' foto per siswa.');
        $f = $request->file('berkas');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f->getRealPath());
        abort_unless(isset(self::MIME[$mime]), 422, 'Hanya foto JPG, PNG, atau WEBP.');
        abort_unless(@getimagesize($f->getRealPath()), 422, 'Berkas bukan gambar yang valid.');
        $path = "karya/{$p->id}/" . Str::random(32) . '.' . self::MIME[$mime];
        Storage::disk('local')->put($path, file_get_contents($f->getRealPath()));
        $b->update(['foto' => [...($b->foto ?? []), $path]]);
        return response()->json(['message' => 'Foto tersimpan.', 'data' => $b->fresh()]);
    }

    public function foto(Request $request, int $id, string $idSiswa, int $n)
    {
        $p = $this->penilaian($request, $id);
        $b = PenilaianKaryaSiswa::where('id_penilaian', $p->id)->where('id_siswa', $idSiswa)->firstOrFail();
        $path = ($b->foto ?? [])[$n] ?? null;
        abort_unless($path && Storage::disk('local')->exists($path), 404, 'Foto tidak ditemukan.');
        return response()->file(Storage::disk('local')->path($path), ['Cache-Control' => 'private, max-age=600']);
    }

    public function hapusFoto(Request $request, int $id, string $idSiswa, int $n)
    {
        $p = $this->penilaian($request, $id);
        $b = PenilaianKaryaSiswa::where('id_penilaian', $p->id)->where('id_siswa', $idSiswa)->firstOrFail();
        $foto = $b->foto ?? [];
        abort_unless(isset($foto[$n]), 404, 'Foto tidak ditemukan.');
        Storage::disk('local')->delete($foto[$n]);
        array_splice($foto, $n, 1);
        $b->update(['foto' => $foto]);
        return response()->json(['message' => 'Foto dihapus.', 'data' => $b->fresh()]);
    }

    // ============================== AI & PERSETUJUAN ==============================
    public function baca(Request $request, int $id, string $idSiswa, SoalAIService $ai)
    {
        $p = $this->penilaian($request, $id);
        $request->validate(['ai_mode' => ['required', Rule::in(SoalAIService::MODES_BERKAS)]]);
        abort_unless($p->rubrik, 422, 'Pilih atau buat rubrik dulu.');
        $b = $this->baris($p, $idSiswa);
        abort_if(!$b->foto, 422, 'Ambil atau unggah foto karya dulu.');
        abort_if($b->status === 'DISETUJUI', 422, 'Nilai siswa ini sudah disetujui. Ubah manual atau batalkan persetujuan dulu.');
        $berkas = collect($b->foto)->filter(fn($f) => Storage::disk('local')->exists($f))->map(function ($f) {
            $data = Storage::disk('local')->get($f);
            return ['mime' => (new \finfo(FILEINFO_MIME_TYPE))->buffer($data), 'data' => base64_encode($data)];
        })->values()->all();
        // Tanpa nama siswa: hanya tugas, rubrik, dan foto
        $tugas = ['judul' => $p->judul, 'mapel' => Subject::whereKey($p->id_mapel)->value('nama_mapel'), 'kelas' => Classes::whereKey($p->id_kelas)->value('nama_kelas'),
            'jenis_karya' => $p->rubrik->jenis_karya, 'deskripsi_tugas' => $p->rubrik->deskripsi_tugas];
        $rubrik = collect($p->rubrik->kriteria)->map(fn($k) => ['kode' => $k['kode'], 'nama' => $k['nama'], 'dimensi' => $k['dimensi'], 'deskripsi' => $k['deskripsi'],
            'level' => collect($k['level'])->map(fn($l) => ['skor' => $l['skor'], 'deskriptor' => $l['deskriptor']])->all()])->all();
        $hasil = $ai->nilaiKarya($rubrik, $tugas, $berkas, $request->ai_mode);
        if ($hasil === null) return response()->json(['message' => $ai->galat()], 422);

        $kode = collect($p->rubrik->kriteria)->pluck('kode')->all();
        $skor = $alasan = [];
        foreach ($hasil['kriteria'] as $k) {
            if (!is_array($k) || !in_array($k['kode'] ?? null, $kode, true)) continue;
            $lv = isset($k['level']) && is_numeric($k['level']) ? max(1, min(4, (int) round($k['level']))) : null;
            if ($lv) $skor[$k['kode']] = $lv;
            $alasan[$k['kode']] = mb_substr((string) ($k['alasan'] ?? ''), 0, 400);
        }
        $h = RubrikStnkm::hitung($p->rubrik->kriteria, $skor);
        $b->update(['status' => 'USULAN_AI', 'skor' => $skor, 'alasan' => $alasan, 'transkrip' => is_string($hasil['transkrip'] ?? null) ? mb_substr($hasil['transkrip'], 0, 5000) : null,
            'umpan_balik' => mb_substr((string) ($hasil['umpan_balik'] ?? ''), 0, 1000) ?: null, 'nilai' => $h['nilai'], 'poin' => $h['poin'],
            'ai_mode' => $request->ai_mode, 'dibaca_pada' => now()]);
        return response()->json(['message' => count($skor) . ' dari ' . count($kode) . ' kriteria dinilai AI. Periksa sebelum menyetujui.', 'data' => $b->fresh()]);
    }

    public function simpanNilai(Request $request, int $id, string $idSiswa)
    {
        $p = $this->penilaian($request, $id);
        abort_unless($p->rubrik, 422, 'Pilih atau buat rubrik dulu.');
        $v = $request->validate(['skor' => 'nullable|array', 'skor.*' => 'nullable|integer|between:1,4', 'umpan_balik' => 'nullable|string|max:1000',
            'transkrip' => 'nullable|string|max:5000', 'setujui' => 'required|boolean']);
        $b = $this->baris($p, $idSiswa);
        $kode = collect($p->rubrik->kriteria)->pluck('kode')->all();
        $skor = array_filter(array_intersect_key($v['skor'] ?? [], array_flip($kode)), fn($x) => $x !== null);
        if ($v['setujui'] && count($skor) < count($kode)) throw ValidationException::withMessages(['skor' => 'Isi level semua kriteria sebelum menyetujui.']);
        $h = RubrikStnkm::hitung($p->rubrik->kriteria, $skor);
        $b->update([
            'skor' => $skor, 'umpan_balik' => $v['umpan_balik'] ?? $b->umpan_balik, 'transkrip' => $v['transkrip'] ?? $b->transkrip, 'nilai' => $h['nilai'], 'poin' => $h['poin'],
            'status' => $v['setujui'] ? 'DISETUJUI' : ($b->dibaca_pada ? 'USULAN_AI' : 'BELUM'),
            'disetujui_oleh' => $v['setujui'] ? $request->user()->id : null, 'disetujui_pada' => $v['setujui'] ? now() : null,
        ]);
        return response()->json(['message' => $v['setujui'] ? 'Nilai disetujui.' : 'Tersimpan (belum disetujui).', 'data' => $b->fresh()]);
    }

    /** Kirim nilai yang disetujui ke Input Nilai (metode STNKM manual: nilai + poin S-T-N-K-M dari rubrik). */
    public function kirim(Request $request, int $id)
    {
        $p = $this->penilaian($request, $id);
        abort_unless($p->id_materi && $p->id_jenis, 422, 'Pilih materi (TP) dan jenis penilaian dulu agar nilai bisa masuk ke Input Nilai.');
        $setuju = $p->siswa()->where('status', 'DISETUJUI')->whereNotNull('nilai')->get();
        abort_if($setuju->isEmpty(), 422, 'Belum ada nilai siswa yang disetujui.');
        $records = $setuju->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nilai' => (float) $s->nilai] + collect(RubrikStnkm::DIMENSI)->mapWithKeys(fn($d) => ["poin_{$d}" => $s->poin[$d] ?? null])->all())->values()->all();
        $sub = Request::create('/', 'POST', [
            'id_kelas' => $p->id_kelas, 'id_mapel' => $p->id_mapel, 'id_periode' => $p->id_periode, 'id_jenis' => $p->id_jenis, 'id_materi' => $p->id_materi,
            'tanggal' => $p->tanggal->format('Y-m-d'), 'metode_stnkm' => 'MANUAL', 'records' => $records,
        ]);
        $sub->setUserResolver(fn() => $request->user());
        $res = app(NilaiController::class)->saveBatch($sub);
        $isi = $res->getData(true);
        if ($res->getStatusCode() >= 400) return response()->json(['message' => $isi['message'] ?? 'Gagal mengirim nilai.', 'errors' => $isi['errors'] ?? null], $res->getStatusCode());
        $p->update(['terkirim_pada' => now()]);
        AuditTrail::catat(['aksi' => 'KIRIM_NILAI_KARYA', 'kategori' => 'UBAH', 'modul' => 'Asesmen', 'deskripsi' => "Mengirim {$setuju->count()} nilai karya \"{$p->judul}\" ke Input Nilai", 'meta' => ['id' => $p->id]]);
        $belum = $p->siswa()->where('status', '!=', 'DISETUJUI')->count();
        return response()->json(['message' => "Nilai {$setuju->count()} siswa dikirim ke Input Nilai. " . ($isi['message'] ?? '') . ($belum ? " {$belum} siswa belum disetujui dan belum dikirim." : ''),
            'perlu_tindak_lanjut' => $isi['perlu_tindak_lanjut'] ?? 0]);
    }

    /** Simpan karya (foto pertama) ke e-portofolio siswa, deskripsi = umpan balik. */
    public function portofolio(Request $request, int $id, string $idSiswa)
    {
        $p = $this->penilaian($request, $id);
        $b = PenilaianKaryaSiswa::where('id_penilaian', $p->id)->where('id_siswa', $idSiswa)->firstOrFail();
        abort_if(!$b->foto, 422, 'Belum ada foto karya.');
        abort_if($b->id_portofolio && TransPortofolio::whereKey($b->id_portofolio)->exists(), 422, 'Karya ini sudah ada di portofolio.');
        $asal = $b->foto[0];
        abort_unless(Storage::disk('local')->exists($asal), 404, 'Foto tidak ditemukan.');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file(Storage::disk('local')->path($asal));
        $tujuan = 'portofolio/' . now()->format('Y/m') . '/' . Str::random(32) . '.' . (self::MIME[$mime] ?? 'jpg');
        Storage::disk('local')->copy($asal, $tujuan);
        $u = $request->user();
        $porto = TransPortofolio::create([
            'id_siswa' => $idSiswa, 'id_periode' => $p->id_periode, 'id_kelas' => $p->id_kelas, 'kategori' => 'KARYA',
            'judul' => mb_substr($p->judul, 0, 150), 'deskripsi' => $b->umpan_balik, 'tanggal' => $p->tanggal->format('Y-m-d'),
            'jenis' => 'FOTO', 'path' => $tujuan, 'mime' => $mime, 'ukuran' => Storage::disk('local')->size($tujuan),
            'status' => 'DISETUJUI', 'ditinjau_oleh' => $u->id, 'ditinjau_pada' => now(), 'dibuat_oleh' => $u->id,
        ]);
        $b->update(['id_portofolio' => $porto->id]);
        return response()->json(['message' => 'Karya tersimpan di e-portofolio siswa.', 'data' => $b->fresh()]);
    }
}
