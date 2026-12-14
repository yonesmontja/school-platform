<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MasterPeriode;
use App\Models\UksObat;
use App\Models\UksObatMutasi;
use App\Models\UksPemeriksaan;
use App\Services\RiwayatRombel;
use App\Services\UksObatService as Obat;
use App\Services\UksPemeriksaanService as Periksa;
use App\Services\UksService as Uks;
use App\Support\WhoImtU;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** UKS Tahap B: pemeriksaan berkala per semester (status gizi IMT/U WHO + skrining), rekap skrining, stok obat P3K. */
class UksLanjutController extends Controller
{
    // ============================== PEMERIKSAAN ==============================
    public function lembar(Request $r)
    {
        $v = $r->validate(['id_kelas' => 'required|string|max:50', 'id_periode' => 'nullable|string|max:50']);
        abort_unless(Periksa::boleh($r->user(), $v['id_kelas']), 403, 'Pemeriksaan diisi petugas UKS atau wali kelas untuk kelasnya.');
        $idPeriode = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        return response()->json(['data' => ['id_periode' => $idPeriode, 'siswa' => Periksa::lembar($v['id_kelas'], $idPeriode),
            'status' => WhoImtU::STATUS, 'skrining' => UksPemeriksaan::SKRINING]]);
    }

    public function simpanLembar(Request $r)
    {
        $v = $r->validate([
            'id_kelas' => 'required|string|max:50', 'id_periode' => 'required|string|exists:master_periode,id_periode', 'tanggal' => 'required|date_format:Y-m-d',
            'baris' => 'required|array|min:1|max:60', 'baris.*.id_siswa' => 'required|string|distinct|max:50',
            'baris.*.tinggi_cm' => 'nullable|numeric|min:60|max:200', 'baris.*.berat_kg' => 'nullable|numeric|min:8|max:150',
            'baris.*.mata' => ['nullable', Rule::in(array_keys(UksPemeriksaan::HASIL_SKRINING))], 'baris.*.telinga' => ['nullable', Rule::in(array_keys(UksPemeriksaan::HASIL_SKRINING))],
            'baris.*.gigi' => ['nullable', Rule::in(array_keys(UksPemeriksaan::HASIL_SKRINING))], 'baris.*.kebersihan' => ['nullable', Rule::in(array_keys(UksPemeriksaan::HASIL_SKRINING))],
            'baris.*.catatan' => 'nullable|string|max:500', 'baris.*.tindak_lanjut' => 'nullable|string|max:300',
        ], ['baris.*.tinggi_cm.*' => 'Tinggi badan 60–200 cm.', 'baris.*.berat_kg.*' => 'Berat badan 8–150 kg.']);
        abort_unless(Periksa::boleh($r->user(), $v['id_kelas']), 403, 'Pemeriksaan diisi petugas UKS atau wali kelas untuk kelasnya.');
        $n = Periksa::simpanKelas($r->user(), $v['id_kelas'], $v['id_periode'], $v['tanggal'], $v['baris']);
        return response()->json(['message' => "Pemeriksaan {$n} siswa disimpan.", 'data' => ['siswa' => Periksa::lembar($v['id_kelas'], $v['id_periode'])]]);
    }

    public function hapusPemeriksaan(Request $r, int $id)
    {
        $p = UksPemeriksaan::findOrFail($id);
        abort_unless(Periksa::boleh($r->user(), $p->id_kelas), 403, 'Pemeriksaan dihapus petugas UKS atau wali kelasnya.');
        $p->delete();
        return response()->json(['message' => 'Hasil pemeriksaan dihapus.']);
    }

    public function skrining(Request $r)
    {
        $u = $r->user();
        $v = $r->validate(['id_periode' => 'nullable|string|max:50', 'id_kelas' => 'nullable|string|max:50']);
        $semua = $u->bolehAdministrasi(Uks::KODE);
        abort_unless($semua || $u->kelasBinaan(), 403, 'Rekap skrining untuk petugas UKS, wali kelas, dan pengelola sekolah.');
        $kelas = $v['id_kelas'] ?? null;
        abort_if($kelas && !$semua && !Uks::wali($u, $kelas), 403, 'Pilih kelas binaan Anda.');
        $idPeriode = $v['id_periode'] ?? RiwayatRombel::periodeAktif();
        $d = Periksa::skrining($idPeriode, $kelas ? [$kelas] : ($semua ? null : $u->kelasBinaan()), !$u->isPeninjau());
        $p = MasterPeriode::find($idPeriode);
        return response()->json(['data' => $d + ['nama_periode' => $p ? "{$p->tahun_ajaran} {$p->semester}" : $idPeriode,
            'periode' => MasterPeriode::orderByDesc('id_periode')->limit(8)->get(['id_periode', 'tahun_ajaran', 'semester'])]]);
    }

    // ============================== OBAT P3K ==============================
    private function petugas(Request $r): void
    {
        abort_unless(Uks::petugas($r->user()) || ($r->isMethod('get') && $r->user()->bolehAdministrasi(Uks::KODE)), 403, 'Stok obat UKS dikelola petugas UKS.');
    }

    public function obat(Request $r)
    {
        $this->petugas($r);
        $o = UksObat::orderByDesc('aktif')->orderBy('nama')->get();
        return response()->json(['data' => $o->map(fn($x) => Obat::bentuk($x))->values(), 'jenis_mutasi' => UksObatMutasi::JENIS]);
    }

    private function aturanObat(): array
    {
        return ['nama' => 'required|string|min:2|max:120', 'satuan' => 'required|string|max:30', 'stok_minimum' => 'nullable|integer|min:0|max:100000',
            'kedaluwarsa' => 'nullable|date_format:Y-m-d', 'keterangan' => 'nullable|string|max:300', 'aktif' => 'nullable|boolean'];
    }

    public function simpanObat(Request $r)
    {
        $this->petugas($r);
        $v = $r->validate($this->aturanObat() + ['stok_awal' => 'nullable|integer|min:0|max:100000']);
        abort_if(UksObat::whereRaw('lower(nama) = ?', [mb_strtolower(trim($v['nama']))])->where('satuan', $v['satuan'])->exists(), 422, 'Obat dengan nama dan satuan ini sudah ada; tambahkan stoknya lewat Stok masuk.');
        $o = UksObat::create(collect($v)->except('stok_awal')->all() + ['stok' => 0, 'stok_minimum' => $v['stok_minimum'] ?? 0]);
        if (($v['stok_awal'] ?? 0) > 0) Obat::mutasi($r->user(), $o->id, 'MASUK', (int) $v['stok_awal'], null, 'Stok awal');
        return response()->json(['message' => "{$o->nama} ditambahkan.", 'data' => Obat::bentuk($o->fresh())], 201);
    }

    public function ubahObat(Request $r, int $id)
    {
        $this->petugas($r);
        $o = UksObat::findOrFail($id);
        $v = $r->validate($this->aturanObat());
        $o->update($v + ['stok_minimum' => $v['stok_minimum'] ?? $o->stok_minimum]);
        return response()->json(['message' => 'Data obat disimpan.', 'data' => Obat::bentuk($o->fresh())]);
    }

    public function hapusObat(Request $r, int $id)
    {
        $this->petugas($r);
        $o = UksObat::findOrFail($id);
        if ($o->mutasi()->exists()) {
            $o->update(['aktif' => false]);
            return response()->json(['message' => "{$o->nama} sudah punya riwayat stok, jadi dinonaktifkan (tidak dihapus)."]);
        }
        $o->delete();
        return response()->json(['message' => 'Obat dihapus.']);
    }

    public function mutasi(Request $r, int $id)
    {
        $this->petugas($r);
        UksObat::findOrFail($id);
        $v = $r->validate(['jenis' => 'required|in:MASUK,BUANG,OPNAME', 'jumlah' => 'required|integer|min:0|max:100000', 'tanggal' => 'nullable|date_format:Y-m-d',
            'keterangan' => 'nullable|string|max:300', 'kedaluwarsa' => 'nullable|date_format:Y-m-d']);
        abort_if($v['jenis'] !== 'OPNAME' && $v['jumlah'] < 1, 422, 'Jumlah minimal 1.');
        abort_if(($v['tanggal'] ?? '') > Uks::hariIni(), 422, 'Tanggal tidak boleh di masa depan.');
        $m = Obat::mutasi($r->user(), $id, $v['jenis'], (int) $v['jumlah'], $v['tanggal'] ?? null, $v['keterangan'] ?? null);
        if ($v['jenis'] === 'MASUK' && !empty($v['kedaluwarsa'])) UksObat::whereKey($id)->update(['kedaluwarsa' => $v['kedaluwarsa']]);
        return response()->json(['message' => [ 'MASUK' => 'Stok masuk dicatat.', 'BUANG' => 'Obat dibuang dicatat.', 'OPNAME' => 'Hasil opname dicatat.'][$v['jenis']] . " Stok sekarang {$m->stok_setelah}.",
            'data' => Obat::bentuk(UksObat::find($id))]);
    }

    public function riwayat(Request $r, int $id)
    {
        $this->petugas($r);
        $o = UksObat::findOrFail($id);
        return response()->json(['data' => ['obat' => Obat::bentuk($o), 'mutasi' => $o->mutasi()->orderByDesc('tanggal')->orderByDesc('id')->limit(200)->get()
            ->map(fn($m) => ['id' => $m->id, 'tanggal' => $m->tanggal?->toDateString(), 'jenis' => $m->jenis, 'jumlah' => $m->jumlah, 'stok_setelah' => $m->stok_setelah,
                'keterangan' => $m->keterangan, 'nama_oleh' => $m->nama_oleh, 'id_kunjungan' => $m->id_kunjungan])->values()]]);
    }
}
