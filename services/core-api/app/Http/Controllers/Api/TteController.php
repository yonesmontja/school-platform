<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolSetting;
use App\Models\Teacher;
use App\Models\TtePengesahan;
use App\Models\TteProfil;
use App\Models\User;
use App\Services\AuditTrail;
use App\Services\TteService;
use Illuminate\Http\Request;

/**
 * Menu Tanda Tangan Digital: setiap kepala sekolah/guru membuat tanda tangannya sendiri (goresan di layar atau blok TTE)
 * dan PIN tanda tangan; admin & kepala sekolah memantau status semua penanda tangan, mereset PIN, dan mengatur stempel.
 * Kode pengesahan bisa dicek siapa pun lewat GET /verifikasi-tte/{kode}.
 */
class TteController extends Controller
{
    private function penandaTangan(Request $request): User
    {
        $u = $request->user();
        abort_unless(TteService::bolehMenandatangani($u), 403, 'Tanda tangan digital hanya untuk kepala sekolah dan guru yang tertaut ke data guru.');
        return $u;
    }

    public function saya(Request $request)
    {
        $u = $this->penandaTangan($request);
        $riwayat = TtePengesahan::where('id_user', $u->id)->latest('id')->limit(30)
            ->get(['kode', 'jenis', 'judul', 'jabatan', 'bentuk', 'stempel', 'dicabut_pada', 'created_at']);
        return response()->json(['data' => TteService::status($u) + ['riwayat' => $riwayat, 'stempel_sekolah' => $this->stempel()]]);
    }

    public function ubahBentuk(Request $request)
    {
        $u = $this->penandaTangan($request);
        $v = $request->validate(['bentuk' => 'required|in:' . implode(',', TteService::BENTUK)]);
        TteService::profil($u)->fill(['bentuk' => $v['bentuk']])->save();
        return response()->json(['message' => $v['bentuk'] === 'BLOK' ? 'Bentuk tanda tangan: Blok TTE.' : 'Bentuk tanda tangan: goresan.', 'data' => TteService::status($u)]);
    }

    public function simpanGoresan(Request $request)
    {
        $u = $this->penandaTangan($request);
        $request->validate(['gambar' => 'required|string|max:3000000']);
        TteService::simpanGoresan($u, $request->input('gambar'));
        return response()->json(['message' => 'Goresan tanda tangan disimpan. Dokumen yang memuat tanda tangan Anda kini memakai goresan ini.', 'data' => TteService::status($u)]);
    }

    public function hapusGoresan(Request $request)
    {
        $u = $this->penandaTangan($request);
        TteService::hapusGoresan($u);
        return response()->json(['message' => 'Goresan tanda tangan dihapus.', 'data' => TteService::status($u)]);
    }

    public function aturPin(Request $request)
    {
        $u = $this->penandaTangan($request);
        $request->validate([
            'pin' => 'required|string|confirmed',
            'sandi' => 'required|string',
        ], ['pin.confirmed' => 'Ulangi PIN tidak sama.']);
        $baru = !TteProfil::whereKey($u->id)->whereNotNull('pin_hash')->exists();
        TteService::aturPin($u, (string) $request->input('pin'), (string) $request->input('sandi'));
        return response()->json(['message' => $baru ? 'PIN tanda tangan dibuat.' : 'PIN tanda tangan diganti.', 'data' => TteService::status($u)]);
    }

    /** Coba PIN tanpa menandatangani apa pun (ikut dihitung untuk penguncian). */
    public function cekPin(Request $request)
    {
        $u = $this->penandaTangan($request);
        TteService::periksaPin($u, (string) $request->input('pin'));
        return response()->json(['message' => 'PIN benar.']);
    }

    /**
     * Tandatangani dokumen ekspor/cetak (laporan, buku induk) dengan PIN. Kepala sekolah selalu sebagai Kepala Sekolah
     * (berstempel); guru dengan jabatan di dokumen itu (mis. Wali Kelas 4A, Guru Mata Pelajaran). Sidik = SHA-256 isi
     * dokumen yang dihitung di peramban. Mengembalikan tanda tangan untuk dicetak (goresan, stempel, kode).
     */
    public function tandatanganiEkspor(Request $request)
    {
        $u = $this->penandaTangan($request);
        $v = $request->validate([
            'jenis' => ['required', 'string', 'max:30', 'regex:/^[A-Z_]+$/'],
            'id_dokumen' => 'required|string|max:80',
            'judul' => 'required|string|max:250',
            'sidik' => ['required', 'regex:/^[0-9a-f]{64}$/'],
            'jabatan' => 'nullable|string|max:100',
            'pin' => 'nullable|string|max:10',
        ]);
        $p = TteService::verifikasiPin($u, $request->input('pin'));
        $t = \Illuminate\Support\Facades\DB::transaction(fn() => TteService::catat($u, $p, 'EKSPOR_' . $v['jenis'], $v['id_dokumen'], $v['judul'], $v['sidik'],
            $u->isKepsek() ? [] : ['jabatan' => $v['jabatan'] ?: 'Guru']));
        return response()->json(['message' => "Ditandatangani secara elektronik (kode {$t->kode}).", 'data' => TteService::ringkas([$t->id])[$t->id]]);
    }

    /** Status tanda tangan digital semua kepala sekolah & guru aktif (tanpa membuat profil baru). */
    public function kelola()
    {
        $akun = User::where('aktif', true)
            ->where(fn($q) => $q->where('role', 'kepsek')->orWhere(fn($w) => $w->where('role', 'guru')->whereNotNull('id_guru')))
            ->orderByRaw("CASE WHEN role = 'kepsek' THEN 0 ELSE 1 END")->orderBy('name')->get(['id', 'name', 'username', 'role', 'id_guru']);
        $profil = TteProfil::whereIn('id_user', $akun->pluck('id'))->get()->keyBy('id_user');
        $guru = Teacher::whereIn('id_guru', $akun->pluck('id_guru')->filter())->get(['id_guru', 'nama_guru', 'ttd_guru_url'])->keyBy('id_guru');
        $ttdKepsek = SchoolSetting::query()->value('ttd_kepsek_url');
        $jumlah = TtePengesahan::whereIn('id_user', $akun->pluck('id'))->selectRaw('id_user, count(*) as n, max(created_at) as terakhir')->groupBy('id_user')->get()->keyBy('id_user');
        $data = $akun->map(function (User $u) use ($profil, $guru, $ttdKepsek, $jumlah) {
            $p = $profil[$u->id] ?? null;
            $lama = $u->role === 'kepsek' ? $ttdKepsek : ($guru[$u->id_guru]->ttd_guru_url ?? null);
            return [
                'id' => $u->id, 'nama' => $u->role === 'kepsek' ? $u->name : ($guru[$u->id_guru]->nama_guru ?? $u->name), 'username' => $u->username, 'role' => $u->role,
                'bentuk' => $p?->bentuk ?? 'GORESAN',
                'ada_goresan' => (bool) ($p ? $p->goresan_url : $lama),
                'goresan_lama' => !$p && (bool) $lama,
                'pin_diatur' => (bool) $p?->pin_hash,
                'pin_terkunci_sampai' => $p?->pin_kunci_sampai?->isFuture() ? $p->pin_kunci_sampai->toIso8601String() : null,
                'jumlah_pengesahan' => (int) ($jumlah[$u->id]->n ?? 0),
                'terakhir' => $jumlah[$u->id]->terakhir ?? null,
            ];
        });
        return response()->json(['data' => $data, 'stempel' => $this->stempel()]);
    }

    public function resetPin(Request $request, int $id)
    {
        $target = User::findOrFail($id);
        abort_unless(TteService::bolehMenandatangani($target), 422, 'Akun ini tidak punya tanda tangan digital.');
        TteService::resetPin($target);
        AuditTrail::catat(['aksi' => 'RESET_PIN_TTE', 'kategori' => 'AUTH', 'modul' => 'Tanda Tangan Digital',
            'deskripsi' => "Mereset PIN tanda tangan {$target->name}", 'meta' => ['id_user' => $target->id]]);
        return response()->json(['message' => "PIN tanda tangan {$target->name} direset. Pemiliknya membuat PIN baru di menu Tanda Tangan Digital."]);
    }

    /**
     * Atur cap sekolah: warna & teks cap otomatis, sumber cap (OTOMATIS dari logo / UNGGAH gambar cap basah), sakelar
     * bubuhkan cap pada tanda tangan elektronik kepala sekolah. Gambar unggahan sudah dihapus latarnya di peramban.
     * Pengesahan yang sudah ada tidak berubah (capnya dibekukan saat menandatangani).
     */
    public function simpanStempel(Request $request)
    {
        $v = $request->validate([
            'warna' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'teks' => 'nullable|string|max:80',
            'sumber' => 'sometimes|in:OTOMATIS,UNGGAH',
            'aktif' => 'sometimes|boolean',
            'gambar' => 'nullable|string|max:3000000',
            'hapus_gambar' => 'sometimes|boolean',
        ], ['warna.regex' => 'Warna stempel harus kode warna seperti #1e3a8a.']);
        $s = SchoolSetting::firstOrFail();
        $sumber = $v['sumber'] ?? $s->stempel_sumber ?? 'OTOMATIS';
        abort_if($sumber === 'UNGGAH' && empty($v['gambar']) && !$s->stempel_url, 422, 'Unggah gambar cap dulu, atau pilih cap otomatis dari logo.');
        \Illuminate\Support\Facades\DB::transaction(function () use ($s, $v, $sumber) {
            $s->forceFill([
                'stempel_warna' => strtolower($v['warna']), 'stempel_teks' => trim((string) ($v['teks'] ?? '')) ?: null,
                'stempel_sumber' => $sumber, 'stempel_aktif' => (bool) ($v['aktif'] ?? $s->stempel_aktif ?? true),
            ])->save();
            TteService::simpanGambarStempel($v['gambar'] ?? null, (bool) ($v['hapus_gambar'] ?? false));
        });
        return response()->json(['message' => 'Stempel sekolah disimpan.', 'stempel' => $this->stempel()]);
    }

    private function stempel(): array
    {
        $s = SchoolSetting::first();
        return [
            'warna' => $s?->stempel_warna ?: '#1e3a8a',
            'teks' => $s?->stempel_teks,
            'teks_bawaan' => $s?->kota ?: null,
            'nama_sekolah' => $s?->nama_sekolah,
            'ada_logo' => (bool) $s?->logo_sekolah_url,
            'sumber' => $s?->stempel_sumber ?: 'OTOMATIS',
            'aktif' => (bool) ($s?->stempel_aktif ?? true),
            'gambar_url' => $s?->stempel_url, // berkas privat: dimuat lewat /signature/{nama} oleh akun staf
        ];
    }

    /** Publik: cek keaslian tanda tangan elektronik dari kode yang tercetak/QR. */
    public function verifikasi(string $kode)
    {
        $t = TtePengesahan::where('kode', strtoupper($kode))->first();
        if (!$t) return response()->json(['message' => 'Kode tanda tangan tidak ditemukan. Tanda tangan ini tidak tercatat di sistem sekolah.'], 404);
        return response()->json(['data' => [
            'kode' => $t->kode, 'nama' => $t->nama, 'jabatan' => $t->jabatan, 'nip' => $t->nip,
            'judul' => $t->judul, 'jenis' => $t->jenis, 'bentuk' => $t->bentuk, 'stempel' => $t->stempel,
            'ditandatangani_pada' => $t->created_at->toIso8601String(),
            'sidik' => substr($t->sidik, 0, 16),
            'dicabut' => (bool) $t->dicabut_pada,
            'dicabut_pada' => $t->dicabut_pada?->toIso8601String(),
            'alasan_cabut' => $t->dicabut_pada ? $t->alasan_cabut : null,
            'sekolah' => SchoolSetting::query()->value('nama_sekolah'),
        ]]);
    }
}
