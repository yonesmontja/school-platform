<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Pengumuman;
use App\Services\PengumumanService;
use App\Services\RiwayatRombel;
use App\Services\TugasService;
use App\Services\VersiCatatan;
use App\Support\HtmlAman;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Pengumuman: kepala sekolah/admin/operator ditunjuk untuk seluruh sekolah; wali kelas ke kelas binaannya; pembina ke
 * anggota ekskulnya. Tayang di dasbor & portal sesuai sasaran, dengan jadwal tayang, kedaluwarsa (arsip), sematkan,
 * lampiran privat, riwayat versi, dan tanda dibaca per akun.
 */
class PengumumanController extends Controller
{
    private function milik(Request $request, int $id): Pengumuman
    {
        $p = Pengumuman::findOrFail($id);
        abort_unless(PengumumanService::bolehKelola($request->user(), $p), 403, 'Pengumuman ini hanya bisa diubah pembuatnya, kepala sekolah, atau admin.');
        return $p;
    }

    public function index(Request $request)
    {
        $request->validate(['arsip' => 'nullable|boolean', 'kelola' => 'nullable|boolean']);
        $u = $request->user();
        $bolehBuat = PengumumanService::bolehBuat($u);
        if ($request->boolean('kelola') && !$u->isPortal()) {
            $daftar = Pengumuman::query()->when(!PengumumanService::bolehLihatSemua($u), fn($q) => $q->where('dibuat_oleh', $u->id))
                ->orderByDesc('tayang_mulai')->orderByDesc('id')->limit(300)->get();
            $jumlahBaca = DB::table('pengumuman_dibaca')->whereIn('id_pengumuman', $daftar->pluck('id'))->selectRaw('id_pengumuman, count(*) as n')
                ->groupBy('id_pengumuman')->pluck('n', 'id_pengumuman');
            $data = $daftar->map(fn($p) => PengumumanService::ringkas($p, $u) + ['jumlah_dibaca' => (int) ($jumlahBaca[$p->id] ?? 0)]);
        } else {
            $daftar = PengumumanService::untukAkun($u, $request->boolean('arsip'));
            $baca = PengumumanService::dibaca($u, $daftar->pluck('id'));
            $data = $daftar->map(fn($p) => PengumumanService::ringkas($p, $u, $baca[$p->id] ?? null));
        }
        return response()->json([
            'data' => $data->values(),
            'boleh_buat' => $bolehBuat,
            'boleh_lihat_semua' => PengumumanService::bolehLihatSemua($u),
            'pilihan' => $bolehBuat ? PengumumanService::pilihan($u) : null,
            'belum' => PengumumanService::belumDibaca($u)->count(),
        ]);
    }

    /** Pengumuman tayang yang belum dibaca (untuk lencana & pita Darurat). */
    public function belum(Request $request)
    {
        $belum = PengumumanService::belumDibaca($request->user());
        return response()->json([
            'jumlah' => $belum->count(),
            'darurat' => $belum->where('kategori', 'DARURAT')->take(3)->map(fn($p) => ['id' => $p->id, 'judul' => $p->judul,
                'tayang_lokal' => PengumumanService::waktuLokal($p->tayang_mulai)])->values(),
        ]);
    }

    public function show(Request $request, int $id)
    {
        $u = $request->user();
        $p = Pengumuman::findOrFail($id);
        $milik = (int) $p->dibuat_oleh === (int) $u->id;
        $penerima = (PengumumanService::pencocok($u))($p);
        $kelola = !$u->isPortal() && PengumumanService::bolehLihatSemua($u);
        abort_unless($milik || $kelola || ($penerima && $p->status() !== 'TERJADWAL'), 404, 'Pengumuman tidak ditemukan.');
        if ($penerima && !$milik && $p->status() === 'AKTIF') PengumumanService::tandaiDibaca($u, $p);
        $baca = PengumumanService::dibaca($u, collect([$p->id]));
        $boleh = PengumumanService::bolehKelola($u, $p) || PengumumanService::bolehRekap($u, $p);
        return response()->json(['data' => PengumumanService::ringkas($p, $u, $baca[$p->id] ?? null) + [
            'versi' => $boleh ? (VersiCatatan::riwayat('pengumuman', [(string) $p->id])[(string) $p->id] ?? collect())->values() : [],
        ]]);
    }

    private function validasi(Request $request): array
    {
        return $request->validate([
            'judul' => 'required|string|max:200',
            'isi' => 'nullable|string|max:100000',
            'kategori' => ['required', Rule::in(array_keys(Pengumuman::KATEGORI))],
            'sasaran' => ['required', Rule::in(Pengumuman::SASARAN)],
            'target' => 'nullable|array|max:100',
            'target.*' => 'nullable',
            'disematkan' => 'nullable|boolean',
            'tayang_mulai' => 'nullable|date_format:Y-m-d H:i',
            'kedaluwarsa' => 'nullable|date_format:Y-m-d H:i',
            'keterangan' => 'nullable|string|max:300',
        ], ['judul.required' => 'Judul pengumuman wajib diisi.']);
    }

    private static function waktu(?string $teks): ?Carbon
    {
        return $teks ? Carbon::createFromFormat('Y-m-d H:i', $teks, config('app.zona_sekolah'))->utc() : null;
    }

    /** Kolom tersimpan dari permintaan yang sudah divalidasi. */
    private function isian(Request $request, array $v, ?Pengumuman $lama = null): array
    {
        $u = $request->user();
        [$target, $peran] = PengumumanService::periksaSasaran($u, $v['sasaran'], (array) ($v['target'] ?? []));
        if ($lama && (int) $lama->dibuat_oleh !== (int) $u->id) $peran = $lama->peran_pembuat;
        $tayang = self::waktu($v['tayang_mulai'] ?? null) ?? ($lama?->tayang_mulai ?? now());
        $habis = self::waktu($v['kedaluwarsa'] ?? null);
        abort_if($habis && $habis->lte($tayang), 422, 'Tanggal kedaluwarsa harus sesudah waktu tayang.');
        $isi = HtmlAman::bersihkan($v['isi'] ?? null);
        abort_if(trim($v['judul']) === '', 422, 'Judul pengumuman wajib diisi.');
        return [
            'judul' => trim($v['judul']), 'isi' => $isi, 'kategori' => $v['kategori'], 'sasaran' => $v['sasaran'], 'target' => $target,
            'disematkan' => (bool) ($v['disematkan'] ?? false), 'tayang_mulai' => $tayang, 'kedaluwarsa' => $habis, 'peran_pembuat' => $peran,
        ];
    }

    public function store(Request $request)
    {
        $u = $request->user();
        abort_unless(PengumumanService::bolehBuat($u), 403, 'Pengumuman dibuat kepala sekolah, admin, operator yang ditunjuk, wali kelas, atau pembina ekskul.');
        $v = $this->validasi($request);
        $p = DB::transaction(function () use ($request, $v, $u) {
            $p = Pengumuman::create($this->isian($request, $v) + [
                'id_periode' => RiwayatRombel::periodeAktif(), 'dibuat_oleh' => $u->id, 'nama_pembuat' => $u->name,
            ]);
            LampiranController::tautkan('pengumuman', (string) $p->id, $p->isi);
            VersiCatatan::simpan('pengumuman', (string) $p->id, ['judul' => $p->judul, 'isi' => $p->isi], 'Dibuat', $u->id);
            return $p;
        });
        return response()->json(['message' => $p->status() === 'TERJADWAL' ? 'Pengumuman dijadwalkan.' : 'Pengumuman ditayangkan.', 'data' => PengumumanService::ringkas($p, $u)], 201);
    }

    public function update(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $u = $request->user();
        $v = $this->validasi($request);
        $isian = $this->isian($request, $v, $p);
        $sudahTayang = $p->tayang_mulai && $p->tayang_mulai->lte(now());
        $isiBerubah = $isian['judul'] !== $p->judul || (string) $isian['isi'] !== (string) $p->isi;
        DB::transaction(function () use ($p, $isian, $sudahTayang, $isiBerubah, $u, $v) {
            $p->update($isian + ($sudahTayang && $isiBerubah ? ['diperbarui_pada' => now()] : []));
            LampiranController::tautkan('pengumuman', (string) $p->id, $p->isi);
            VersiCatatan::simpan('pengumuman', (string) $p->id, ['judul' => $p->judul, 'isi' => $p->isi], $v['keterangan'] ?? ($sudahTayang ? 'Diperbarui setelah tayang' : 'Diubah'), $u->id);
        });
        return response()->json(['message' => 'Pengumuman tersimpan.', 'data' => PengumumanService::ringkas($p->fresh(), $u)]);
    }

    public function destroy(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        TugasService::hapusBerkas($p->lampiran ?? []);
        $p->delete();
        return response()->json(['message' => 'Pengumuman dihapus.']);
    }

    /** Akhiri tayang sekarang (masuk arsip) atau tayangkan lagi dari arsip. */
    public function arsip(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $v = $request->validate(['arsip' => 'required|boolean']);
        $p->update(['kedaluwarsa' => $v['arsip'] ? now() : null, 'disematkan' => $v['arsip'] ? false : $p->disematkan]);
        return response()->json(['message' => $v['arsip'] ? 'Pengumuman dipindah ke arsip.' : 'Pengumuman ditayangkan lagi.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function sematkan(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $v = $request->validate(['disematkan' => 'required|boolean']);
        $p->update(['disematkan' => $v['disematkan']]);
        return response()->json(['message' => $v['disematkan'] ? 'Pengumuman disematkan di atas.' : 'Sematan dilepas.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function rekap(Request $request, int $id)
    {
        $p = Pengumuman::findOrFail($id);
        abort_unless(PengumumanService::bolehRekap($request->user(), $p), 403, 'Rekap dibaca hanya untuk pembuat pengumuman, kepala sekolah, admin, dan peninjau.');
        return response()->json(['data' => PengumumanService::rekap($p)]);
    }

    public function unggahLampiran(Request $request, int $id)
    {
        $p = $this->milik($request, $id);
        $request->validate(['berkas' => 'required|file|max:10240'], ['berkas.max' => 'Ukuran berkas maksimal 10 MB.']);
        abort_if(count($p->lampiran ?? []) >= PengumumanService::MAKS_LAMPIRAN, 422, 'Maksimal ' . PengumumanService::MAKS_LAMPIRAN . ' lampiran per pengumuman.');
        $b = TugasService::simpanBerkas($request->file('berkas'), "pengumuman/{$p->id}");
        $p->update(['lampiran' => [...($p->lampiran ?? []), $b]]);
        return response()->json(['message' => 'Lampiran tersimpan.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    public function hapusLampiran(Request $request, int $id, int $n)
    {
        $p = $this->milik($request, $id);
        $daftar = array_values($p->lampiran ?? []);
        abort_unless(isset($daftar[$n]), 404, 'Lampiran tidak ditemukan.');
        TugasService::hapusBerkas([$daftar[$n]]);
        array_splice($daftar, $n, 1);
        $p->update(['lampiran' => $daftar]);
        return response()->json(['message' => 'Lampiran dihapus.', 'data' => PengumumanService::ringkas($p->fresh(), $request->user())]);
    }

    /** Berkas lampiran lewat tautan bertanda tangan (hanya diberikan kepada akun yang boleh membuka pengumumannya). */
    public function berkasLampiran(int $id, int $n)
    {
        $b = array_values(Pengumuman::findOrFail($id)->lampiran ?? [])[$n] ?? null;
        abort_unless($b && !empty($b['path']) && Storage::disk('local')->exists($b['path']), 404, 'Berkas tidak ditemukan.');
        $nama = Str::slug(pathinfo($b['nama'] ?? 'berkas', PATHINFO_FILENAME)) ?: 'berkas';
        return response()->file(Storage::disk('local')->path($b['path']), [
            'Content-Type' => $b['mime'] ?? 'application/octet-stream',
            'Content-Disposition' => 'inline; filename="' . $nama . '.' . pathinfo($b['path'], PATHINFO_EXTENSION) . '"',
            'Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
