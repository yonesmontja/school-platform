<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\PusAturan;
use App\Models\PusBuku;
use App\Models\PusEksemplar;
use App\Models\PusPinjam;
use App\Models\Student;
use App\Models\Teacher;
use App\Services\PerpustakaanService as Pus;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Perpustakaan Tahap A (submodul Administrasi PERPUSTAKAAN): katalog & eksemplar berlabel QR, sirkulasi lewat pindai,
 * pinjam kelas, laporan. Wali kelas melihat pinjaman kelasnya; guru/staf melihat pinjamannya sendiri.
 */
class PerpustakaanController extends Controller
{
    private function lihat(Request $r): void
    {
        abort_unless(Pus::bolehLihat($r->user()), 403, 'Submodul Perpustakaan belum diberikan kepada akun Anda. Hubungi kepala sekolah.');
    }

    private function kelola(Request $r): void
    {
        abort_unless(Pus::bolehKelola($r->user()), 403, 'Hanya petugas perpustakaan yang dapat mengubah data ini.');
    }

    public function pilihan(Request $r)
    {
        $u = $r->user();
        $nonaktif = Classes::idNonaktif();
        return response()->json(['data' => [
            'kategori' => collect(PusBuku::KATEGORI)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values(),
            'jenjang' => collect(PusBuku::JENJANG)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values(),
            'kondisi' => collect(PusEksemplar::KONDISI)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values(),
            'tindak' => collect(PusPinjam::TINDAK)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values(),
            'aturan' => PusAturan::sekarang()->only(['lama_pinjam', 'lama_pinjam_kelas', 'maks_siswa', 'maks_guru', 'maks_perpanjang']),
            'kelas' => Pus::bolehLihat($u) ? Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))->values() : [],
            'hari_ini' => Pus::hariIni(),
            'boleh' => ['lihat' => Pus::bolehLihat($u), 'kelola' => Pus::bolehKelola($u), 'aturan' => $u->isAdmin() || $u->isKepsek(),
                'wali' => $u->kelasBinaan() !== [], 'saya' => (bool) $u->id_guru,
                'literasi' => Pus::bolehLihat($u) || $u->isPengelola() || $u->kelasBinaan() !== []],
        ]]);
    }

    public function ringkasan(Request $r)
    {
        $this->lihat($r);
        return response()->json(['data' => Pus::ringkasan()]);
    }

    // ================================================================ katalog

    public function buku(Request $r)
    {
        $this->lihat($r);
        $r->validate(['q' => 'nullable|string|max:100', 'kategori' => 'nullable|string|max:30', 'jenjang' => 'nullable|string|max:10', 'nonaktif' => 'nullable|boolean']);
        $q = PusBuku::query()->where('aktif', !$r->boolean('nonaktif'))
            ->when($r->kategori, fn($x) => $x->where('kategori', $r->kategori))
            ->when($r->jenjang, fn($x) => $x->where('jenjang', $r->jenjang))
            ->when($r->q, function ($x) use ($r) {
                $kata = '%' . str_replace(['%', '_'], ['\%', '\_'], $r->q) . '%';
                $kode = Pus::kodeBuku($r->q);
                $x->where(fn($w) => $w->where('judul', 'ilike', $kata)->orWhere('penulis', 'ilike', $kata)->orWhere('isbn', 'ilike', $kata)
                    ->orWhere('penerbit', 'ilike', $kata)->when($kode, fn($k) => $k->orWhereHas('eksemplar', fn($e) => $e->where('kode', $kode))));
            })
            ->withCount([
                'eksemplar as eksemplar' => fn($e) => $e->whereNotIn('kondisi', ['HILANG', 'DITARIK']),
                'eksemplar as dipinjam' => fn($e) => $e->whereHas('pinjamAktif'),
            ])
            ->orderBy('judul')->limit(1000)->get();
        return response()->json(['data' => $q->map(fn($b) => $b->only(['id', 'judul', 'penulis', 'penerbit', 'tahun', 'isbn', 'kategori', 'jenjang', 'lokasi_rak', 'sampul_url', 'aktif'])
            + ['eksemplar' => $b->eksemplar, 'dipinjam' => $b->dipinjam, 'tersedia' => max(0, $b->eksemplar - $b->dipinjam)])->values()]);
    }

    private function aturanBuku(): array
    {
        return [
            'judul' => 'required|string|max:200', 'penulis' => 'nullable|string|max:150', 'penerbit' => 'nullable|string|max:120',
            'tahun' => 'nullable|integer|min:1900|max:' . (now()->year + 1), 'isbn' => 'nullable|string|max:20',
            'kategori' => ['required', Rule::in(array_keys(PusBuku::KATEGORI))], 'jenjang' => ['nullable', Rule::in(array_keys(PusBuku::JENJANG))],
            'lokasi_rak' => 'nullable|string|max:60', 'sinopsis' => 'nullable|string|max:2000',
        ];
    }

    private function tambahSalinan(PusBuku $b, int $jumlah, ?string $sumber, ?string $tanggal): void
    {
        for ($i = 0; $i < $jumlah; $i++) {
            $e = PusEksemplar::create(['id_buku' => $b->id, 'kode' => 'TMP-' . Str::random(12), 'kondisi' => 'BAIK', 'sumber' => $sumber, 'tanggal_masuk' => $tanggal ?? Pus::hariIni()]);
            $e->update(['kode' => PusEksemplar::kodeDari($e->id)]);
        }
    }

    public function simpanBuku(Request $r)
    {
        $this->kelola($r);
        $d = $r->validate($this->aturanBuku() + ['jumlah' => 'required|integer|min:0|max:200', 'sumber' => 'nullable|string|max:60', 'tanggal_masuk' => 'nullable|date']);
        $b = DB::transaction(function () use ($d, $r) {
            $b = PusBuku::create(collect($d)->except(['jumlah', 'sumber', 'tanggal_masuk'])->all() + ['dibuat_oleh' => $r->user()->id]);
            $this->tambahSalinan($b, (int) $d['jumlah'], $d['sumber'] ?? null, $d['tanggal_masuk'] ?? null);
            return $b;
        });
        return response()->json(['message' => 'Buku ditambahkan ke katalog.', 'data' => ['id' => $b->id]], 201);
    }

    public function ubahBuku(Request $r, int $id)
    {
        $this->kelola($r);
        $b = PusBuku::findOrFail($id);
        $b->update($r->validate($this->aturanBuku()));
        return response()->json(['message' => 'Data buku disimpan.']);
    }

    /** Nonaktifkan (keluarkan dari katalog) atau aktifkan kembali. Riwayat peminjaman tetap tersimpan. */
    public function aktifBuku(Request $r, int $id)
    {
        $this->kelola($r);
        $aktif = $r->validate(['aktif' => 'required|boolean'])['aktif'];
        $b = PusBuku::findOrFail($id);
        if (!$aktif && PusPinjam::whereIn('id_eksemplar', $b->eksemplar()->pluck('id'))->where('status', 'DIPINJAM')->exists()) {
            abort(422, 'Masih ada salinan buku ini yang dipinjam. Catat pengembaliannya dulu.');
        }
        $b->update(['aktif' => $aktif]);
        return response()->json(['message' => $aktif ? 'Buku kembali tampil di katalog.' : 'Buku dikeluarkan dari katalog.']);
    }

    public function detailBuku(Request $r, int $id)
    {
        $this->lihat($r);
        $b = PusBuku::with(['eksemplar' => fn($q) => $q->orderBy('id'), 'eksemplar.pinjamAktif'])->findOrFail($id);
        $b->eksemplar->each(fn($e) => $e->pinjamAktif?->load(['eksemplar:id,id_buku,kode', 'eksemplar.buku:id,judul,penulis', 'siswa:id_siswa,nama_siswa', 'guru:id_guru,nama_guru', 'kelas:id_kelas,nama_kelas']));
        $riwayat = Pus::denganRelasi()->whereIn('id_eksemplar', $b->eksemplar->pluck('id'))->orderByDesc('tgl_pinjam')->orderByDesc('id')->limit(100)->get();
        return response()->json(['data' => $b->only(['id', 'judul', 'penulis', 'penerbit', 'tahun', 'isbn', 'kategori', 'jenjang', 'lokasi_rak', 'sinopsis', 'sampul_url', 'aktif']) + [
            'eksemplar' => $b->eksemplar->map(fn($e) => Pus::bentukEksemplar($e))->values(),
            'riwayat' => $riwayat->map(fn($p) => Pus::bentukPinjam($p))->values(),
            'kali_dipinjam' => PusPinjam::whereIn('id_eksemplar', $b->eksemplar->pluck('id'))->count(),
        ]]);
    }

    public function sampul(Request $r, int $id)
    {
        $this->kelola($r);
        $b = PusBuku::findOrFail($id);
        if ($r->isMethod('delete')) {
            if ($b->sampul_path) Storage::disk('public')->delete($b->sampul_path);
            $b->update(['sampul_path' => null]);
            return response()->json(['message' => 'Sampul dihapus.']);
        }
        $r->validate(['sampul' => 'required|file|mimes:jpg,jpeg,png,webp|max:2048']);
        $lama = $b->sampul_path;
        $path = $r->file('sampul')->storeAs('pustaka-sampul', "buku_{$b->id}_" . Str::lower(Str::random(8)) . '.' . $r->file('sampul')->extension(), 'public');
        $b->update(['sampul_path' => $path]);
        if ($lama) Storage::disk('public')->delete($lama);
        return response()->json(['message' => 'Sampul disimpan.', 'data' => ['sampul_url' => $b->fresh()->sampul_url]]);
    }

    public function tambahEksemplar(Request $r, int $id)
    {
        $this->kelola($r);
        $d = $r->validate(['jumlah' => 'required|integer|min:1|max:200', 'sumber' => 'nullable|string|max:60', 'tanggal_masuk' => 'nullable|date']);
        $b = PusBuku::findOrFail($id);
        DB::transaction(fn() => $this->tambahSalinan($b, (int) $d['jumlah'], $d['sumber'] ?? null, $d['tanggal_masuk'] ?? null));
        return response()->json(['message' => "{$d['jumlah']} salinan ditambahkan. Cetak labelnya dari daftar salinan."]);
    }

    public function ubahEksemplar(Request $r, int $id)
    {
        $this->kelola($r);
        $d = $r->validate(['kondisi' => ['required', Rule::in(array_keys(PusEksemplar::KONDISI))], 'catatan' => 'nullable|string|max:255', 'sumber' => 'nullable|string|max:60']);
        $e = PusEksemplar::with('pinjamAktif')->findOrFail($id);
        if ($e->pinjamAktif && in_array($d['kondisi'], ['HILANG', 'DITARIK'], true)) {
            abort(422, 'Salinan ini sedang dipinjam. Untuk buku yang hilang saat dipinjam, pakai tombol Hilang pada peminjamannya.');
        }
        $e->update($d);
        return response()->json(['message' => 'Salinan diperbarui.']);
    }

    /** Impor katalog dari baris Excel yang sudah dibaca di peramban. */
    public function impor(Request $r)
    {
        $this->kelola($r);
        $r->validate(['baris' => 'required|array|min:1|max:2000']);
        $aturan = $this->aturanBuku() + ['jumlah' => 'nullable|integer|min:0|max:200'];
        $galat = [];
        $siap = [];
        $namaKategori = collect(PusBuku::KATEGORI)->mapWithKeys(fn($n, $k) => [Str::lower($k) => $k, Str::lower($n) => $k]);
        foreach ($r->baris as $i => $x) {
            $x = array_map(fn($v) => is_string($v) ? trim($v) : $v, (array) $x);
            $x['kategori'] = $namaKategori[Str::lower((string) ($x['kategori'] ?? ''))] ?? (($x['kategori'] ?? '') === '' ? 'CERITA' : $x['kategori']);
            $x['jenjang'] = ($x['jenjang'] ?? '') === '' ? null : str_replace([' ', '–', 'Kelas', 'kelas'], ['', '-', '', ''], (string) $x['jenjang']);
            foreach (['penulis', 'penerbit', 'tahun', 'isbn', 'lokasi_rak', 'sinopsis'] as $k) if (($x[$k] ?? '') === '') $x[$k] = null;
            $v = validator($x, $aturan);
            if ($v->fails()) { $galat[] = 'Baris ' . ($i + 2) . ': ' . $v->errors()->first(); continue; }
            $siap[] = $v->validated() + ['jumlah' => (int) ($x['jumlah'] ?? 1)];
        }
        if ($galat) return response()->json(['message' => 'Ada baris yang belum benar; tidak ada yang disimpan.', 'galat' => array_slice($galat, 0, 30),
            'errors' => ['baris' => ['Tidak ada yang disimpan. ' . implode(' · ', array_slice($galat, 0, 5)) . (count($galat) > 5 ? ' · dan ' . (count($galat) - 5) . ' baris lain.' : '')]]], 422);
        $salinan = 0;
        DB::transaction(function () use ($siap, $r, &$salinan) {
            foreach ($siap as $d) {
                $b = PusBuku::create(collect($d)->except('jumlah')->all() + ['dibuat_oleh' => $r->user()->id]);
                $this->tambahSalinan($b, $d['jumlah'], 'Impor', null);
                $salinan += $d['jumlah'];
            }
        });
        return response()->json(['message' => count($siap) . " judul dan {$salinan} salinan diimpor."]);
    }

    /** Data label QR: salinan dari beberapa buku atau salinan tertentu. */
    public function label(Request $r)
    {
        $this->lihat($r);
        $r->validate(['id_buku' => 'nullable|array|max:500', 'id_buku.*' => 'integer', 'id' => 'nullable|array|max:2000', 'id.*' => 'integer']);
        $e = PusEksemplar::with('buku:id,judul,penulis,lokasi_rak')
            ->when($r->id_buku, fn($q) => $q->whereIn('id_buku', $r->id_buku))
            ->when($r->id, fn($q) => $q->whereIn('id', $r->id))
            ->when(!$r->id_buku && !$r->id, fn($q) => $q->whereRaw('false'))
            ->whereNotIn('kondisi', ['HILANG', 'DITARIK'])->orderBy('id_buku')->orderBy('id')->get();
        return response()->json(['data' => $e->map(fn($x) => ['kode' => $x->kode, 'judul' => $x->buku->judul, 'penulis' => $x->buku->penulis, 'rak' => $x->buku->lokasi_rak])->values()]);
    }

    // ================================================================ sirkulasi

    public function pindai(Request $r)
    {
        $this->lihat($r);
        $kode = $r->validate(['kode' => 'required|string|max:300'])['kode'];
        return response()->json(['data' => Pus::pindai($kode)]);
    }

    /** Cari peminjam (siswa aktif & guru/staf) menurut nama. */
    public function cariPeminjam(Request $r)
    {
        $this->lihat($r);
        $q = $r->validate(['q' => 'required|string|min:2|max:60'])['q'];
        $kata = '%' . str_replace(['%', '_'], ['\%', '\_'], $q) . '%';
        $nonaktif = Classes::idNonaktif();
        $siswa = Student::with('kelas:id_kelas,nama_kelas')->where('nama_siswa', 'ilike', $kata)
            ->where(fn($w) => $w->whereNull('status_siswa')->orWhere('status_siswa', 'aktif'))
            ->orderBy('nama_siswa')->limit(15)->get(['id_siswa', 'nama_siswa', 'id_kelas'])
            ->reject(fn($s) => $s->id_kelas && in_array($s->id_kelas, $nonaktif, true));
        $guru = Teacher::where('nama_guru', 'ilike', $kata)->orderBy('nama_guru')->limit(8)->get(['id_guru', 'nama_guru']);
        return response()->json(['data' => [
            ...$siswa->map(fn($s) => ['jenis' => 'SISWA', 'id' => $s->id_siswa, 'nama' => $s->nama_siswa, 'kelas' => $s->kelas?->nama_kelas])->values(),
            ...$guru->map(fn($g) => ['jenis' => 'GURU', 'id' => $g->id_guru, 'nama' => $g->nama_guru, 'kelas' => null])->values(),
        ]]);
    }

    public function peminjam(Request $r, string $jenis, string $id)
    {
        $this->lihat($r);
        abort_unless(in_array($jenis, array_keys(PusPinjam::JENIS), true), 404);
        return response()->json(['data' => Pus::bentukPeminjam($jenis, $id)]);
    }

    public function pinjam(Request $r)
    {
        $this->kelola($r);
        $d = $r->validate([
            'jenis' => ['required', Rule::in(array_keys(PusPinjam::JENIS))], 'id' => 'required|string|max:50',
            'kode' => 'required|array|min:1|max:60', 'kode.*' => 'string|max:30',
            'jatuh_tempo' => 'nullable|date', 'catatan' => 'nullable|string|max:255',
        ]);
        $hasil = Pus::pinjam($r->user(), $d['jenis'], $d['id'], $d['kode'], $d['jatuh_tempo'] ?? null, $d['catatan'] ?? null);
        return response()->json(['message' => count($hasil) . ' buku dipinjamkan, kembali ' . \Carbon\Carbon::parse($hasil[0]['jatuh_tempo'])->locale('id')->translatedFormat('j F Y') . '.', 'data' => $hasil], 201);
    }

    public function kembali(Request $r, int $id)
    {
        $this->kelola($r);
        $d = $r->validate(['kondisi' => ['nullable', Rule::in(['BAIK', 'RUSAK'])], 'catatan' => 'nullable|string|max:255']);
        $p = Pus::kembali($r->user(), PusPinjam::findOrFail($id), $d['kondisi'] ?? 'BAIK', $d['catatan'] ?? null);
        return response()->json(['message' => 'Pengembalian dicatat.', 'data' => Pus::bentukPinjam($p)]);
    }

    /** Kembalikan dengan memindai label buku saja. */
    public function kembaliKode(Request $r)
    {
        $this->kelola($r);
        $d = $r->validate(['kode' => 'required|string|max:300', 'kondisi' => ['nullable', Rule::in(['BAIK', 'RUSAK'])]]);
        $kode = Pus::kodeBuku($d['kode']) ?? abort(422, 'Pindai label buku (BK-…).');
        $p = PusPinjam::whereHas('eksemplar', fn($q) => $q->where('kode', $kode))->where('status', 'DIPINJAM')->first()
            ?? abort(422, "{$kode} tidak sedang dipinjam.");
        $p = Pus::kembali($r->user(), $p, $d['kondisi'] ?? 'BAIK');
        $b = Pus::bentukPinjam($p);
        return response()->json(['message' => "{$b['judul']} dikembalikan oleh {$b['peminjam']}.", 'data' => $b]);
    }

    public function perpanjang(Request $r, int $id)
    {
        $this->kelola($r);
        $p = Pus::perpanjang(PusPinjam::findOrFail($id));
        return response()->json(['message' => 'Diperpanjang sampai ' . $p->jatuh_tempo->locale('id')->translatedFormat('j F Y') . '.', 'data' => Pus::bentukPinjam($p)]);
    }

    public function hilang(Request $r, int $id)
    {
        $this->kelola($r);
        $d = $r->validate(['tindak_lanjut' => ['required', Rule::in(array_keys(PusPinjam::TINDAK))], 'catatan' => 'nullable|string|max:255']);
        $p = Pus::hilang($r->user(), PusPinjam::findOrFail($id), $d['tindak_lanjut'], $d['catatan'] ?? null);
        return response()->json(['message' => 'Kehilangan dicatat (' . strtolower(PusPinjam::TINDAK[$d['tindak_lanjut']]) . ').', 'data' => Pus::bentukPinjam($p)]);
    }

    public function daftarPinjam(Request $r)
    {
        $this->lihat($r);
        $r->validate(['status' => 'nullable|in:AKTIF,TERLAMBAT,KEMBALI,HILANG,SEMUA', 'jenis' => 'nullable|in:SISWA,GURU,KELAS',
            'id_kelas' => 'nullable|string|max:50', 'q' => 'nullable|string|max:100', 'bulan' => 'nullable|date_format:Y-m']);
        $hari = Pus::hariIni();
        $status = $r->status ?: 'AKTIF';
        $q = Pus::denganRelasi()
            ->when($status === 'AKTIF', fn($x) => $x->where('status', 'DIPINJAM'))
            ->when($status === 'TERLAMBAT', fn($x) => $x->where('status', 'DIPINJAM')->where('jatuh_tempo', '<', $hari))
            ->when($status === 'KEMBALI', fn($x) => $x->where('status', 'KEMBALI'))
            ->when($status === 'HILANG', fn($x) => $x->where('status', 'HILANG'))
            ->when($r->jenis, fn($x) => $x->where('jenis', $r->jenis))
            ->when($r->id_kelas, fn($x) => $x->where('id_kelas', $r->id_kelas))
            ->when($r->bulan, fn($x) => $x->whereBetween('tgl_pinjam', [$r->bulan . '-01', \Carbon\Carbon::parse($r->bulan . '-01')->endOfMonth()->toDateString()]))
            ->when($r->q, function ($x) use ($r) {
                $kata = '%' . str_replace(['%', '_'], ['\%', '\_'], $r->q) . '%';
                $x->where(fn($w) => $w->whereHas('eksemplar.buku', fn($b) => $b->where('judul', 'ilike', $kata))
                    ->orWhereHas('eksemplar', fn($e) => $e->where('kode', 'ilike', $kata))
                    ->orWhereHas('siswa', fn($s) => $s->where('nama_siswa', 'ilike', $kata))
                    ->orWhereHas('guru', fn($g) => $g->where('nama_guru', 'ilike', $kata)));
            })
            ->orderBy($status === 'KEMBALI' ? 'tgl_kembali' : 'jatuh_tempo', $status === 'KEMBALI' ? 'desc' : 'asc')->orderByDesc('id')->limit(500)->get();
        return response()->json(['data' => $q->map(fn($p) => Pus::bentukPinjam($p, $hari))->values()]);
    }

    public function laporan(Request $r)
    {
        $this->lihat($r);
        $bulan = $r->validate(['bulan' => 'nullable|date_format:Y-m'])['bulan'] ?? substr(Pus::hariIni(), 0, 7);
        return response()->json(['data' => Pus::laporan($bulan)]);
    }

    public function aturan(Request $r)
    {
        $u = $r->user();
        abort_unless($u->isAdmin() || $u->isKepsek(), 403, 'Aturan peminjaman diatur admin atau kepala sekolah.');
        $d = $r->validate(['lama_pinjam' => 'required|integer|min:1|max:60', 'lama_pinjam_kelas' => 'required|integer|min:1|max:366',
            'maks_siswa' => 'required|integer|min:1|max:20', 'maks_guru' => 'required|integer|min:1|max:50', 'maks_perpanjang' => 'required|integer|min:0|max:10']);
        PusAturan::sekarang()->update($d + ['diubah_oleh' => $u->id]);
        return response()->json(['message' => 'Aturan peminjaman disimpan.']);
    }

    /** Wali kelas: pinjaman siswa kelas binaan dan pinjaman kelas. */
    public function kelas(Request $r)
    {
        return response()->json(['data' => Pus::untukWali($r->user())]);
    }

    /** Guru/staf: buku yang sedang dipinjamnya. */
    public function saya(Request $r)
    {
        return response()->json(['data' => Pus::untukGuru($r->user())]);
    }
}
