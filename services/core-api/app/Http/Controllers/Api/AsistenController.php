<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AsistenPemakaian;
use App\Models\AsistenPercakapan;
use App\Models\AsistenPesan;
use App\Models\Notebook;
use App\Models\NotebookCatatan;
use Illuminate\Database\Eloquent\Model;
use App\Models\SchoolSetting;
use App\Models\User;
use App\Services\AsistenAIService;
use App\Services\AsistenAlat;
use App\Services\AuditTrail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Asisten AI (roadmap baris 43, Tahap A): chat dengan Claude untuk guru, wali kelas, kepala sekolah, dan admin.
 * - Percakapan pribadi pemiliknya; kepala sekolah/admin hanya melihat pemakaian & biaya, tidak pernah isinya.
 * - Log Aktivitas mencatat bahwa seseorang memakai asisten, tanpa isi pertanyaan maupun jawabannya.
 * - Kuota biaya per akun per bulan; percakapan maks. 30 per akun (yang paling lama tidak disematkan dihapus otomatis).
 */
class AsistenController extends Controller
{
    private const MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];

    private function percakapan(Request $request, int $id): AsistenPercakapan
    {
        return AsistenPercakapan::where('id_user', $request->user()->id)->findOrFail($id);
    }

    private function catat(string $aksi, string $deskripsi): void
    {
        AuditTrail::catat(['aksi' => $aksi, 'kategori' => 'DATA', 'modul' => 'Asisten AI', 'deskripsi' => $deskripsi]);
    }

    private function kuota(Request $request): array
    {
        $s = SchoolSetting::first();
        $batas = (float) ($s?->asisten_kuota_usd ?? 5);
        $terpakai = AsistenPemakaian::terpakai($request->user()->id);
        return ['batas_usd' => $batas, 'terpakai_usd' => round($terpakai, 4), 'sisa_usd' => round(max(0, $batas - $terpakai), 4)];
    }

    public function index(Request $request)
    {
        $s = SchoolSetting::first();
        $data = AsistenPercakapan::where('id_user', $request->user()->id)->withCount('pesan')
            ->orderByDesc('disematkan')->latest('updated_at')->get(['id', 'judul', 'model', 'disematkan', 'updated_at']);
        return response()->json([
            'data' => $data,
            'kuota' => $this->kuota($request),
            'aktif' => (bool) ($s?->asisten_aktif ?? true),
            'siap' => (bool) AsistenAIService::apiKey(),
            'mcp_saya' => \App\Models\AsistenMcp::where('id_user', $request->user()->id)->exists(),
            'maks_percakapan' => AsistenPercakapan::MAKS_PER_AKUN,
            'simpan_hari' => AsistenPercakapan::SIMPAN_HARI,
        ]);
    }

    public function show(Request $request, int $id)
    {
        $p = $this->percakapan($request, $id);
        $pesan = $p->pesan()->get(['id', 'peran', 'isi', 'lampiran', 'alat', 'model', 'biaya_usd', 'created_at', 'id_catatan_notebook'])
            ->map(fn($m) => $this->bentuk($m, $p->samaran));
        return response()->json(['data' => $p->only(['id', 'judul', 'model', 'disematkan', 'updated_at']) + ['pesan' => $pesan]]);
    }

    public function update(Request $request, int $id)
    {
        $p = $this->percakapan($request, $id);
        $data = $request->validate([
            'judul' => 'sometimes|required|string|max:200',
            'disematkan' => 'sometimes|boolean',
            'model' => ['sometimes', Rule::in(array_keys(AsistenAIService::MODEL))],
        ]);
        if (isset($data['judul'])) $data['judul'] = trim($data['judul']);
        $p->timestamps = false; // mengubah judul/sematan bukan aktivitas percakapan
        $p->update($data);
        $this->catat('UBAH', 'Mengubah percakapan Asisten AI');
        return response()->json(['success' => true, 'data' => $p->only(['id', 'judul', 'model', 'disematkan', 'updated_at'])]);
    }

    public function destroy(Request $request, int $id)
    {
        $this->percakapan($request, $id)->hapusLengkap();
        $this->catat('HAPUS', 'Menghapus percakapan Asisten AI');
        return response()->json(['success' => true, 'message' => 'Percakapan dihapus.']);
    }

    /** Kirim satu pesan (boleh berlampiran) dan terima jawaban Claude. Tanpa id_percakapan = percakapan baru. */
    public function kirim(Request $request, AsistenAIService $ai)
    {
        $request->validate([
            'pesan' => 'required|string|min:1|max:20000',
            'id_percakapan' => 'nullable|integer',
            'model' => ['required', Rule::in(array_keys(AsistenAIService::MODEL))],
            'lampiran' => 'nullable|array|max:3',
            'lampiran.*' => 'file|max:10240',
        ]);
        $u = $request->user();
        $s = SchoolSetting::first();
        abort_if(!($s?->asisten_aktif ?? true), 403, 'Asisten AI sedang dinonaktifkan oleh kepala sekolah/admin.');
        $kuota = $this->kuota($request);
        abort_if($kuota['sisa_usd'] <= 0, 422, 'Kuota Asisten AI Anda bulan ini sudah habis. Hubungi kepala sekolah atau admin bila perlu tambahan.');

        $p = $request->id_percakapan ? $this->percakapan($request, (int) $request->id_percakapan) : null;
        if ($p) {
            abort_if($p->pesan()->count() + 2 > AsistenPercakapan::MAKS_PESAN, 422, 'Percakapan ini sudah terlalu panjang. Mulai percakapan baru agar jawaban tetap cepat dan hemat.');
        } else {
            $this->siapkanRuang($u);
        }

        // Simpan lampiran dulu (disk privat); dibuang lagi bila Claude gagal menjawab
        $lampiran = [];
        foreach ($request->file('lampiran', []) as $f) {
            $ext = strtolower($f->getClientOriginalExtension());
            $mime = in_array($ext, ['md', 'csv', 'txt'], true) ? 'text/plain' : $f->getMimeType();
            abort_unless(in_array($mime, self::MIME, true), 422, "Jenis berkas {$f->getClientOriginalName()} belum didukung. Pakai PDF, gambar, atau teks (txt/md/csv).");
            $path = $f->storeAs("asisten/{$u->id}", Str::uuid() . '.' . ($ext ?: 'bin'), 'local');
            $lampiran[] = ['nama' => mb_substr($f->getClientOriginalName(), 0, 150), 'mime' => $mime, 'ukuran' => $f->getSize(), 'path' => $path];
        }

        // Nama lengkap siswa (kelas yang boleh diakses) diganti samarannya sebelum dikirim ke Claude
        $samaran = $p?->samaran ?? [];
        $alat = new AsistenAlat($u, $samaran);
        $teks = $alat->samarkanTeks(trim($request->pesan));
        $hasil = $ai->tanya($request->model, $ai->susunPesan($p, $teks, $lampiran), $alat);
        if (!$hasil) {
            if ($lampiran) Storage::disk('local')->delete(array_column($lampiran, 'path'));
            return response()->json(['message' => $ai->galat()], $ai->statusGalat());
        }

        $usage = $hasil['usage'];
        [$p, $tanya, $jawab] = DB::transaction(function () use ($p, $u, $request, $teks, $lampiran, $hasil, $usage, $alat) {
            $p ??= AsistenPercakapan::create(['id_user' => $u->id, 'judul' => Str::limit(preg_replace('/\s+/', ' ', $teks), 80, '…'), 'model' => $request->model]);
            $tanya = AsistenPesan::create(['id_percakapan' => $p->id, 'peran' => 'user', 'isi' => $teks, 'lampiran' => $lampiran ?: null]);
            $jawab = AsistenPesan::create([
                'id_percakapan' => $p->id, 'peran' => 'assistant', 'isi' => $hasil['teks'], 'konten' => ['pesan' => $hasil['giliran']], 'alat' => $hasil['alat'] ?: null, 'model' => $hasil['model'],
                'token_masuk' => (int) ($usage['input_tokens'] ?? 0), 'token_keluar' => (int) ($usage['output_tokens'] ?? 0),
                'token_cache_baca' => (int) ($usage['cache_read_input_tokens'] ?? 0), 'token_cache_tulis' => (int) ($usage['cache_creation_input_tokens'] ?? 0),
                'biaya_usd' => round($hasil['biaya'], 5),
            ]);
            $p->update(['model' => $request->model, 'samaran' => $alat->samaran() ?: null]);
            $p->touch();
            $masuk = (int) ($usage['input_tokens'] ?? 0) + (int) ($usage['cache_read_input_tokens'] ?? 0) + (int) ($usage['cache_creation_input_tokens'] ?? 0);
            AsistenPemakaian::tambah($u->id, $masuk, (int) ($usage['output_tokens'] ?? 0), $hasil['biaya']);
            return [$p, $tanya, $jawab];
        });
        $this->catat('KIRIM', 'Bertanya ke Asisten AI (' . ucfirst(strtolower($request->model)) . ($lampiran ? ', ' . count($lampiran) . ' lampiran' : '') . ')');

        return response()->json([
            'success' => true,
            'percakapan' => $p->only(['id', 'judul', 'model', 'disematkan', 'updated_at']),
            'pesan' => [$this->bentuk($tanya, $p->samaran), $this->bentuk($jawab, $p->samaran)],
            'terpotong' => $hasil['terpotong'],
            'kuota' => $this->kuota($request),
        ]);
    }

    /** Pesan untuk layar pemiliknya: samaran siswa dikembalikan ke nama asli; konten mentah & path berkas tidak dikirim. */
    private static array $namaKelas = [];
    private static array $namaMapel = [];

    private function bentuk(AsistenPesan $m, ?array $samaran): array
    {
        return [
            'id' => $m->id, 'peran' => $m->peran, 'isi' => AsistenAIService::tampilkan($m->isi, $samaran),
            'model' => $m->model, 'biaya_usd' => $m->biaya_usd, 'created_at' => $m->created_at, 'id_catatan_notebook' => $m->id_catatan_notebook,
            'alat' => collect($m->alat ?? [])->map(fn($a) => $a + array_filter([
                'nama_kelas' => isset($a['kelas']) ? (self::$namaKelas[$a['kelas']] ??= \App\Models\Classes::whereKey($a['kelas'])->value('nama_kelas')) : null,
                'nama_mapel' => isset($a['mapel']) ? (self::$namaMapel[$a['mapel']] ??= \App\Models\Subject::whereKey($a['mapel'])->value('nama_mapel')) : null,
            ]))->all(),
            'lampiran' => collect($m->lampiran ?? [])->map(fn($l) => ['nama' => $l['nama'], 'mime' => $l['mime'], 'ukuran' => $l['ukuran']])->all(),
        ];
    }

    /**
     * Tahap C: jawaban asisten disimpan sebagai catatan di notebook pribadi "Asisten AI", lalu dipakai alur Jadikan… Notebook
     * yang sudah ada (draf soal Bank Soal, ATP, modul ajar, peta tema; tetap diperiksa & disetujui seperti biasa).
     * Satu jawaban = satu catatan. Nama siswa tetap samaran karena catatan itu dikirim lagi ke AI sebagai bahan.
     * Tanpa audit model: log hanya mencatat tindakan, bukan isi (isi percakapan pribadi).
     */
    public function keNotebook(Request $request, int $idPesan)
    {
        $u = $request->user();
        $m = AsistenPesan::where('peran', 'assistant')->whereHas('percakapan', fn($q) => $q->where('id_user', $u->id))->findOrFail($idPesan);
        $c = $m->id_catatan_notebook ? NotebookCatatan::whereKey($m->id_catatan_notebook)
            ->whereHas('notebook', fn($q) => $q->where('dibuat_oleh', $u->id))->first() : null;
        if (!$c) {
            $tanya = AsistenPesan::where('id_percakapan', $m->id_percakapan)->where('peran', 'user')->where('id', '<', $m->id)->orderByDesc('id')->value('isi');
            $judul = trim(preg_replace('/\s+/', ' ', (string) ($tanya ?: $m->percakapan?->judul ?: 'Jawaban Asisten AI')));
            $c = Model::withoutEvents(function () use ($u, $m, $judul) {
                $nb = Notebook::firstOrCreate(['dibuat_oleh' => $u->id, 'judul' => NotebookCatatan::JUDUL_NOTEBOOK_ASISTEN]);
                $c = NotebookCatatan::create(['id_notebook' => $nb->id_notebook, 'jenis' => 'ASISTEN', 'judul' => Str::limit($judul, 290, '…'),
                    'isi' => $m->isi, 'rujukan' => [], 'dibuat_oleh' => $u->id]);
                $nb->touch();
                AsistenPesan::whereKey($m->id)->update(['id_catatan_notebook' => $c->id]);
                return $c;
            });
            $this->catat('TAMBAH', 'Menyimpan jawaban Asisten AI ke Notebook');
        }
        return response()->json(['data' => ['id' => $c->id, 'judul' => $c->judul, 'id_notebook' => $c->id_notebook]]);
    }

    /** Lampiran milik sendiri diunduh kembali. */
    public function lampiran(Request $request, int $idPesan, int $n)
    {
        $m = AsistenPesan::whereKey($idPesan)->whereHas('percakapan', fn($q) => $q->where('id_user', $request->user()->id))->firstOrFail();
        $l = ($m->lampiran ?? [])[$n] ?? null;
        abort_if(!$l || !Storage::disk('local')->exists($l['path']), 404, 'Lampiran tidak ditemukan.');
        return Storage::disk('local')->download($l['path'], $l['nama']);
    }

    /** Batas 30 percakapan: hapus yang paling lama tidak disematkan; bila semua disematkan, tolak. */
    private function siapkanRuang(User $u): void
    {
        $jumlah = AsistenPercakapan::where('id_user', $u->id)->count();
        if ($jumlah < AsistenPercakapan::MAKS_PER_AKUN) return;
        $tertua = AsistenPercakapan::where('id_user', $u->id)->where('disematkan', false)->oldest('updated_at')
            ->limit($jumlah - AsistenPercakapan::MAKS_PER_AKUN + 1)->get();
        abort_if($tertua->isEmpty(), 422, 'Sudah ada ' . AsistenPercakapan::MAKS_PER_AKUN . ' percakapan yang disematkan. Lepas sematan atau hapus salah satu dulu.');
        $tertua->each->hapusLengkap();
    }

    /** Pemakaian per akun per bulan (kepala sekolah/admin): jumlah giliran, token, biaya — tanpa isi percakapan. */
    public function pemakaian(Request $request)
    {
        $bulan = $request->validate(['bulan' => ['nullable', 'regex:/^\d{4}-\d{2}$/']])['bulan'] ?? AsistenPemakaian::bulanIni();
        $s = SchoolSetting::first();
        $baris = AsistenPemakaian::where('bulan', $bulan)->join('users', 'users.id', '=', 'asisten_pemakaian.id_user')
            ->orderByDesc('asisten_pemakaian.biaya_usd')
            ->get(['asisten_pemakaian.id_user', 'users.name', 'users.role', 'jumlah_giliran', 'token_masuk', 'token_keluar', 'asisten_pemakaian.biaya_usd']);
        $bulanAda = AsistenPemakaian::query()->distinct()->orderByDesc('bulan')->limit(12)->pluck('bulan');
        return response()->json([
            'bulan' => $bulan,
            'data' => $baris,
            'total_usd' => round((float) $baris->sum('biaya_usd'), 4),
            'bulan_tersedia' => $bulanAda->contains($bulan) ? $bulanAda : $bulanAda->prepend($bulan)->values(),
            'pengaturan' => ['aktif' => (bool) ($s?->asisten_aktif ?? true), 'kuota_usd' => (float) ($s?->asisten_kuota_usd ?? 5)],
        ]);
    }

    public function simpanPengaturan(Request $request)
    {
        $data = $request->validate(['aktif' => 'required|boolean', 'kuota_usd' => 'required|numeric|min:0|max:500']);
        $s = SchoolSetting::firstOrFail();
        $s->update(['asisten_aktif' => $data['aktif'], 'asisten_kuota_usd' => $data['kuota_usd']]);
        return response()->json(['success' => true, 'message' => 'Pengaturan Asisten AI disimpan.']);
    }
}
