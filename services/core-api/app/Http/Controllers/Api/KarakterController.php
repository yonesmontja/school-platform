<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\KarAturan;
use App\Models\KarButir;
use App\Models\KarCatatan;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Services\KarakterService as Kar;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Poin karakter (fitur C Tahap A): katalog butir, catat cepat, rekap kelas, tindak lanjut, portal. */
class KarakterController extends Controller
{
    public function pilihan(Request $r)
    {
        $u = $r->user();
        $nonaktif = Classes::idNonaktif();
        $kelas = Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))->values();
        $binaan = $u->kelasBinaan();
        return response()->json(['data' => [
            'butir' => KarButir::where('aktif', true)->orderBy('jenis')->orderBy('urutan')->orderBy('nama')->get(['id', 'nama', 'jenis', 'kategori', 'poin', 'dimensi']),
            'kelas' => $kelas, 'kelas_binaan' => $binaan,
            'kelas_rekap' => $u->isPengelola() ? $kelas : $kelas->filter(fn($k) => in_array($k->id_kelas, $binaan, true))->values(),
            'periode' => MasterPeriode::orderByDesc('id_periode')->limit(8)->get(['id_periode', 'tahun_ajaran', 'semester']),
            'id_periode' => RiwayatRombel::periodeAktif(), 'hari_ini' => Kar::hariIni(),
            'kategori' => KarButir::KATEGORI, 'dimensi' => KarButir::DIMENSI,
            'aturan' => KarAturan::sekarang()->only(['ambang_pembinaan', 'rentang_hari', 'ubah_hari']),
            'boleh' => ['catat' => Kar::bolehCatat($u), 'katalog' => Kar::bolehKatalog($u), 'rekap' => $u->isPengelola() || $binaan !== []],
        ]]);
    }

    /** Siswa aktif satu kelas untuk dipilih saat mencatat. */
    public function siswa(Request $r)
    {
        abort_unless(Kar::bolehCatat($r->user()), 403, 'Poin karakter dicatat guru, wali kelas, atau kepala sekolah.');
        $id = $r->validate(['id_kelas' => 'required|string|max:50'])['id_kelas'];
        return response()->json(['data' => Student::where('id_kelas', $id)->where(fn($q) => $q->whereNull('status_siswa')->orWhere('status_siswa', '!=', 'lulus'))
            ->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'jenis_kelamin'])]);
    }

    public function catat(Request $r)
    {
        $u = $r->user();
        abort_unless(Kar::bolehCatat($u), 403, 'Poin karakter dicatat guru, wali kelas, atau kepala sekolah.');
        $v = $r->validate([
            'id_siswa' => 'required|array|min:1|max:60', 'id_siswa.*' => 'string|max:50', 'id_butir' => 'required|integer',
            'tanggal' => 'required|date_format:Y-m-d', 'keterangan' => 'nullable|string|max:500', 'sensitif' => 'nullable|boolean', 'jurnal' => 'nullable|boolean',
        ]);
        $c = Kar::catat($u, $v);
        $n = $c->count();
        return response()->json(['message' => ($c->first()->jenis === 'APRESIASI' ? 'Apresiasi' : 'Catatan pembinaan') . " dicatat untuk {$n} siswa."
            . (!empty($v['jurnal']) ? ' Jurnal anekdotal ikut dibuat.' : ''), 'data' => $c->map(fn($x) => Kar::bentuk($x, $u))->values()], 201);
    }

    /** Daftar catatan: per kelas (pengelola/wali), per siswa, atau catatan yang dibuat akun ini (saya=1). */
    public function catatan(Request $r)
    {
        $u = $r->user();
        $v = $r->validate(['id_kelas' => 'nullable|string|max:50', 'id_siswa' => 'nullable|string|max:50', 'id_periode' => 'nullable|string|max:50',
            'jenis' => 'nullable|in:APRESIASI,PEMBINAAN', 'saya' => 'nullable|boolean']);
        $periode = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        $q = KarCatatan::with('siswa:id_siswa,nama_siswa')->where('id_periode', $periode);
        if (!empty($v['saya'])) $q->where('dicatat_oleh', $u->id);
        else {
            abort_unless(!empty($v['id_kelas']) && Kar::bolehLihatKelas($u, $v['id_kelas']), 403, 'Catatan kelas ini dapat dilihat wali kelasnya dan pengelola sekolah.');
            $q->where('id_kelas', $v['id_kelas']);
        }
        $q->when($v['id_siswa'] ?? null, fn($w, $s) => $w->where('id_siswa', $s))->when($v['jenis'] ?? null, fn($w, $j) => $w->where('jenis', $j));
        return response()->json(['data' => $q->orderByDesc('tanggal')->orderByDesc('id')->limit(500)->get()->map(fn($c) => Kar::bentuk($c, $u))->values()]);
    }

    public function rekap(Request $r)
    {
        $v = $r->validate(['id_kelas' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        abort_unless(Kar::bolehLihatKelas($r->user(), $v['id_kelas']), 403, 'Rekap kelas ini dapat dilihat wali kelasnya dan pengelola sekolah.');
        return response()->json(['data' => Kar::rekapKelas($v['id_kelas'], $v['id_periode'] ?? RiwayatRombel::periodeAktif())
            + ['aturan' => KarAturan::sekarang()->only(['ambang_pembinaan', 'rentang_hari'])]]);
    }

    public function ubah(Request $r, int $id)
    {
        $u = $r->user();
        $c = KarCatatan::findOrFail($id);
        $v = $r->validate(['keterangan' => 'nullable|string|max:500', 'sensitif' => 'nullable|boolean', 'tindak_lanjut' => 'nullable|string|max:500']);
        $isi = [];
        if (array_key_exists('keterangan', $v) || array_key_exists('sensitif', $v)) {
            abort_unless(Kar::bolehUbah($u, $c), 403, 'Catatan hanya bisa diubah pencatatnya (dalam batas hari aturan), wali kelas, atau kepala sekolah.');
            if (array_key_exists('keterangan', $v)) $isi['keterangan'] = trim((string) $v['keterangan']) ?: null;
            if (array_key_exists('sensitif', $v)) $isi['sensitif'] = $c->jenis === 'PEMBINAAN' && (bool) $v['sensitif'];
        }
        if (array_key_exists('tindak_lanjut', $v)) {
            abort_unless(Kar::bolehTindak($u, $c->id_kelas), 403, 'Tindak lanjut dicatat wali kelas atau kepala sekolah.');
            abort_unless($c->jenis === 'PEMBINAAN', 422, 'Tindak lanjut hanya untuk catatan pembinaan.');
            $t = trim((string) $v['tindak_lanjut']) ?: null;
            $isi += ['tindak_lanjut' => $t, 'ditindak_oleh' => $t ? $u->id : null, 'ditindak_pada' => $t ? now() : null];
        }
        abort_if(!$isi, 422, 'Tidak ada yang diubah.');
        $c->update($isi);
        if (array_key_exists('sensitif', $isi) && $c->id_jurnal) \App\Models\TransJurnal::whereKey($c->id_jurnal)->update(['sensitif' => $isi['sensitif']]);
        return response()->json(['message' => array_key_exists('tindak_lanjut', $isi) ? 'Tindak lanjut disimpan.' : 'Catatan diperbarui.',
            'data' => Kar::bentuk($c->fresh('siswa'), $u)]);
    }

    public function hapus(Request $r, int $id)
    {
        $c = KarCatatan::findOrFail($id);
        abort_unless(Kar::bolehUbah($r->user(), $c), 403, 'Catatan hanya bisa dihapus pencatatnya (dalam batas hari aturan), wali kelas, atau kepala sekolah.');
        Kar::hapus($c);
        return response()->json(['message' => 'Catatan dihapus.']);
    }

    // ============================== KATALOG ==============================
    private function katalog(Request $r): void
    {
        abort_unless(Kar::bolehKatalog($r->user()), 403, 'Katalog butir diatur admin atau kepala sekolah.');
    }

    private function aturanButir(): array
    {
        return ['nama' => 'required|string|max:150', 'jenis' => ['required', Rule::in(array_keys(KarButir::JENIS))], 'kategori' => 'required|string|max:40',
            'poin' => 'required|integer|min:1|max:50', 'dimensi' => ['required', Rule::in(array_keys(KarButir::DIMENSI))], 'aktif' => 'nullable|boolean', 'urutan' => 'nullable|integer|min:0|max:999'];
    }

    public function butir(Request $r)
    {
        abort_unless($r->user()->isPengelola() || Kar::bolehCatat($r->user()), 403, 'Katalog butir hanya untuk staf sekolah.');
        return response()->json(['data' => KarButir::orderBy('jenis')->orderBy('urutan')->orderBy('nama')->get()
            ->map(fn($b) => $b->toArray() + ['dipakai' => KarCatatan::where('id_butir', $b->id)->count()])]);
    }

    public function simpanButir(Request $r)
    {
        $this->katalog($r);
        $b = KarButir::create($r->validate($this->aturanButir()) + ['aktif' => true]);
        return response()->json(['message' => 'Butir ditambahkan.', 'data' => $b], 201);
    }

    public function ubahButir(Request $r, int $id)
    {
        $this->katalog($r);
        $b = KarButir::findOrFail($id);
        $b->update($r->validate($this->aturanButir()));
        return response()->json(['message' => 'Butir disimpan. Catatan lama tetap memakai nama dan poin saat dicatat.', 'data' => $b]);
    }

    public function aturan(Request $r)
    {
        $this->katalog($r);
        $d = $r->validate(['ambang_pembinaan' => 'required|integer|min:1|max:50', 'rentang_hari' => 'required|integer|min:7|max:366', 'ubah_hari' => 'required|integer|min:0|max:60']);
        KarAturan::sekarang()->update($d + ['diubah_oleh' => $r->user()->id]);
        return response()->json(['message' => 'Aturan poin karakter disimpan.']);
    }

    // ============================== PORTAL ==============================
    public function portal(Request $r)
    {
        $v = $r->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        $s = Student::find($v['id_siswa']);
        abort_unless($s && $r->user()->bolehDashboardSiswa($s), 403, 'Poin karakter siswa ini tidak dapat diakses dari akun Anda.');
        return response()->json(Kar::untukSiswa($r->user(), $s, $v['id_periode'] ?? null));
    }
}
