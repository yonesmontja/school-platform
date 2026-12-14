<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\Student;
use App\Models\UksKunjungan;
use App\Models\UksProfil;
use App\Services\RiwayatRombel;
use App\Services\UksService as Uks;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** UKS (fitur D Tahap A): kunjungan harian, profil kesehatan & izin obat, kabar orang tua, rekap bulanan, portal Kesehatan. */
class UksController extends Controller
{
    private function lihat(Request $r): void
    {
        abort_unless(Uks::bolehLihat($r->user()), 403, 'UKS untuk petugas UKS (submodul UKS), guru, dan pengelola sekolah.');
    }

    private function siswa(Request $r, string $id): Student
    {
        $s = Student::findOrFail($id);
        abort_unless(Uks::bolehProfil($r->user(), $s), 403, 'Profil kesehatan hanya untuk petugas UKS dan wali kelas siswa.');
        return $s;
    }

    public function pilihan(Request $r)
    {
        $this->lihat($r);
        $u = $r->user();
        $nonaktif = Classes::idNonaktif();
        $semua = $u->bolehAdministrasi(Uks::KODE);
        $kelas = Classes::orderBy('nama_kelas')->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))->values();
        $opsi = fn($a) => collect($a)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values();
        return response()->json(['data' => [
            'keluhan' => $opsi(UksKunjungan::KELUHAN), 'hasil' => $opsi(UksKunjungan::HASIL), 'golongan' => $opsi(UksProfil::GOLONGAN),
            'kelas' => $kelas, 'kelas_profil' => $semua ? $kelas : $kelas->whereIn('id_kelas', $u->kelasBinaan())->values(),
            'hari_ini' => Uks::hariIni(), 'jam' => now(config('app.zona_sekolah'))->format('H:i'),
            'obat' => Uks::bolehCatat($u) ? \App\Models\UksObat::where('aktif', true)->orderBy('nama')->get(['id', 'nama', 'satuan', 'stok']) : [],
            'id_periode' => RiwayatRombel::periodeAktif(), 'periode' => \App\Models\MasterPeriode::orderByDesc('id_periode')->limit(8)->get(['id_periode', 'tahun_ajaran', 'semester']),
            'boleh' => ['semua' => $semua, 'petugas' => Uks::petugas($u), 'catat' => Uks::bolehCatat($u), 'profil' => $semua || $u->kelasBinaan() !== []],
            'aturan' => ['sering' => Uks::SERING, 'sering_hari' => Uks::SERING_HARI],
        ]]);
    }

    /** Cari siswa untuk dicatat kunjungannya (semua guru): nama/kelas + label peringatan alergi, kondisi, izin obat. */
    public function cariSiswa(Request $r)
    {
        $this->lihat($r);
        abort_unless(Uks::bolehCatat($r->user()), 403, 'Akun Anda hanya dapat melihat rekap UKS.');
        $v = $r->validate(['q' => 'nullable|string|max:80', 'id_kelas' => 'nullable|string|max:50']);
        abort_unless(($v['q'] ?? '') !== '' || ($v['id_kelas'] ?? '') !== '', 422, 'Ketik nama siswa atau pilih kelas.');
        $siswa = Student::with('kelas:id_kelas,nama_kelas')->where(fn($q) => $q->whereNull('status_siswa')->orWhere('status_siswa', '!=', 'lulus'))
            ->when($v['id_kelas'] ?? null, fn($q, $k) => $q->where('id_kelas', $k))
            ->when($v['q'] ?? null, fn($q, $t) => $q->where('nama_siswa', 'ilike', "%{$t}%"))
            ->orderBy('nama_siswa')->limit(60)->get(['id_siswa', 'nama_siswa', 'id_kelas']);
        $profil = UksProfil::whereIn('id_siswa', $siswa->pluck('id_siswa'))->get()->keyBy('id_siswa');
        return response()->json(['data' => $siswa->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'id_kelas' => $s->id_kelas,
            'nama_kelas' => $s->kelas?->nama_kelas, 'label' => Uks::label($profil[$s->id_siswa] ?? null)])->values()]);
    }

    public function index(Request $r)
    {
        $this->lihat($r);
        $v = $r->validate(['dari' => 'nullable|date', 'sampai' => 'nullable|date', 'id_kelas' => 'nullable|string|max:50', 'id_siswa' => 'nullable|string|max:50', 'belum_lengkap' => 'nullable|boolean']);
        $u = $r->user();
        abort_if($u->isPeninjau(), 403, 'Akun peninjau melihat rekap UKS saja.');
        $hari = Uks::hariIni();
        $q = Uks::terlihat($u)->with(['siswa:id_siswa,nama_siswa', 'kelas:id_kelas,nama_kelas'])
            ->where('tanggal', '>=', $v['dari'] ?? $hari)->where('tanggal', '<=', $v['sampai'] ?? $hari)
            ->when($v['id_kelas'] ?? null, fn($w, $k) => $w->where('id_kelas', $k))
            ->when($v['id_siswa'] ?? null, fn($w, $s) => $w->where('id_siswa', $s))
            ->when($r->boolean('belum_lengkap'), fn($w) => $w->whereNull('dilengkapi_pada'));
        $d = $q->orderByDesc('tanggal')->orderByDesc('jam')->limit(500)->get();
        $profil = UksProfil::whereIn('id_siswa', $d->pluck('id_siswa')->unique())->get()->keyBy('id_siswa');
        return response()->json(['data' => $d->map(fn($k) => Uks::bentuk($k, $u) + ['label' => Uks::label($profil[$k->id_siswa] ?? null)])->values()]);
    }

    private function aturan(bool $baru): array
    {
        return ($baru ? ['id_siswa' => 'required|string|exists:students,id_siswa'] : []) + [
            'tanggal' => 'required|date_format:Y-m-d', 'jam' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'keluhan_kategori' => ['required', Rule::in(array_keys(UksKunjungan::KELUHAN))], 'keluhan' => 'required|string|min:3|max:300',
            'suhu' => 'nullable|numeric|min:34|max:43', 'pemeriksaan' => 'nullable|string|max:3000', 'tindakan' => 'nullable|string|max:3000',
            'obat' => 'nullable|string|max:200', 'obat_konfirmasi_ortu' => 'nullable|boolean',
            'id_obat' => 'nullable|integer|exists:uks_obat,id', 'jumlah_obat' => 'nullable|integer|min:1|max:50',
            'hasil' => ['required', Rule::in(array_keys(UksKunjungan::HASIL))], 'rujukan' => 'nullable|string|max:150', 'dijemput' => 'nullable|string|max:150',
            'tandai_sakit' => 'nullable|boolean', 'kabari' => 'nullable|boolean', 'kirim_otomatis' => 'nullable|boolean',
        ];
    }

    public function store(Request $r)
    {
        $this->lihat($r);
        abort_unless(Uks::bolehCatat($r->user()), 403, 'Akun Anda hanya dapat melihat rekap UKS.');
        $v = $r->validate($this->aturan(true), ['keluhan.required' => 'Tulis keluhan siswa.', 'suhu.min' => 'Suhu tidak wajar.', 'suhu.max' => 'Suhu tidak wajar.']);
        $h = Uks::simpan($r->user(), $v);
        return response()->json(['message' => 'Kunjungan UKS dicatat.', 'data' => Uks::bentuk($h['kunjungan'], $r->user()), 'presensi' => $h['presensi'], 'wa' => $h['wa']], 201);
    }

    private function kunjungan(Request $r, int $id): UksKunjungan
    {
        $k = UksKunjungan::with(['siswa', 'kelas:id_kelas,nama_kelas'])->findOrFail($id);
        abort_unless(Uks::terlihat($r->user())->whereKey($id)->exists(), 403, 'Kunjungan ini tidak dapat diakses dari akun Anda.');
        return $k;
    }

    public function update(Request $r, int $id)
    {
        $k = $this->kunjungan($r, $id);
        abort_unless(Uks::bolehUbah($r->user(), $k), 403, 'Kunjungan diubah petugas UKS, atau pencatatnya pada hari yang sama.');
        $v = $r->validate($this->aturan(false));
        $h = Uks::simpan($r->user(), $v, $k);
        return response()->json(['message' => 'Kunjungan UKS diperbarui.', 'data' => Uks::bentuk($h['kunjungan'], $r->user()), 'presensi' => $h['presensi'], 'wa' => $h['wa']]);
    }

    public function destroy(Request $r, int $id)
    {
        $k = $this->kunjungan($r, $id);
        abort_unless(Uks::bolehUbah($r->user(), $k), 403, 'Kunjungan dihapus petugas UKS, atau pencatatnya pada hari yang sama.');
        $dariStok = (bool) $k->id_obat;
        \Illuminate\Support\Facades\DB::transaction(function () use ($r, $k) {
            \App\Services\UksObatService::kembalikanKunjungan($r->user(), $k);
            $k->delete();
        });
        return response()->json(['message' => 'Kunjungan UKS dihapus. Presensi yang sudah dicatat tidak ikut berubah.' . ($dariStok ? ' Obat dikembalikan ke stok.' : '')]);
    }

    /** Kabari ulang orang tua (siapkan pesan/tautan; kirim otomatis bila WA API aktif dan di luar jam tenang). */
    public function kabari(Request $r, int $id)
    {
        $k = $this->kunjungan($r, $id);
        abort_unless(Uks::bolehUbah($r->user(), $k) || Uks::wali($r->user(), $k->id_kelas), 403, 'Kabar orang tua dikirim petugas UKS, pencatat, atau wali kelas.');
        $v = $r->validate(['kirim_otomatis' => 'nullable|boolean', 'tandai_terkirim' => 'nullable|boolean']);
        if ($r->boolean('tandai_terkirim')) {
            $k->update(['wa_status' => 'TERKIRIM', 'wa_pada' => now()]);
            return response()->json(['message' => 'Ditandai sudah dikabarkan.', 'data' => Uks::bentuk($k->fresh(), $r->user())]);
        }
        $wa = Uks::kabari($k, $r->user(), $r->boolean('kirim_otomatis'));
        return response()->json(['message' => $wa['keterangan'], 'wa' => $wa, 'data' => Uks::bentuk($k->fresh(), $r->user())]);
    }

    public function presensi(Request $r, int $id)
    {
        $k = $this->kunjungan($r, $id);
        abort_unless(Uks::bolehUbah($r->user(), $k) || Uks::wali($r->user(), $k->id_kelas), 403, 'Presensi dicatat petugas UKS, pencatat, atau wali kelas.');
        abort_unless(in_array($k->hasil, UksKunjungan::HASIL_KABARI, true), 422, 'Presensi Sakit hanya untuk siswa yang dipulangkan atau dirujuk.');
        $h = Uks::presensiSakit($k, $r->user());
        return response()->json(['message' => $h['pesan'], 'presensi' => $h, 'data' => Uks::bentuk($k->fresh(), $r->user())], $h['dicatat'] ? 200 : 422);
    }

    // ============================== PROFIL ==============================
    /** Daftar profil kesehatan satu kelas (petugas & wali kelas). */
    public function profilKelas(Request $r)
    {
        $this->lihat($r);
        $u = $r->user();
        $v = $r->validate(['id_kelas' => 'nullable|string|max:50', 'status' => 'nullable|in:MENUNGGU,DIPERIKSA,KOSONG,SEMUA']);
        abort_if($u->isPeninjau(), 403, 'Akun peninjau melihat rekap UKS saja.');
        $semua = Uks::petugas($u);
        $kelas = $v['id_kelas'] ?? null;
        abort_unless($semua || ($kelas && Uks::wali($u, $kelas)), 403, 'Pilih kelas binaan Anda.');
        $status = $v['status'] ?? 'SEMUA';
        if (!$kelas) {
            // Petugas tanpa kelas: profil yang menunggu diperiksa di seluruh sekolah
            $p = UksProfil::with(['siswa:id_siswa,nama_siswa,id_kelas', 'siswa.kelas:id_kelas,nama_kelas', 'pemeriksa:id,name'])->where('status', 'MENUNGGU')->orderBy('diisi_pada')->limit(300)->get();
            return response()->json(['data' => $p->map(fn($x) => ['id_siswa' => $x->id_siswa, 'nama_siswa' => $x->siswa?->nama_siswa, 'nama_kelas' => $x->siswa?->kelas?->nama_kelas,
                'profil' => Uks::profil($x)])->values()]);
        }
        $siswa = RiwayatRombel::anggota($kelas, RiwayatRombel::periodeAktif())->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $p = UksProfil::with('pemeriksa:id,name')->whereIn('id_siswa', $siswa->pluck('id_siswa'))->get()->keyBy('id_siswa');
        $nKunjungan = UksKunjungan::whereIn('id_siswa', $siswa->pluck('id_siswa'))->where('tanggal', '>=', now(config('app.zona_sekolah'))->subDays(90)->toDateString())
            ->selectRaw('id_siswa, count(*) as n')->groupBy('id_siswa')->pluck('n', 'id_siswa');
        $baris = $siswa->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'profil' => Uks::profil($p[$s->id_siswa] ?? null),
            'kunjungan_90' => (int) ($nKunjungan[$s->id_siswa] ?? 0)])
            ->filter(fn($b) => match ($status) { 'MENUNGGU' => ($b['profil']['status'] ?? null) === 'MENUNGGU', 'DIPERIKSA' => ($b['profil']['status'] ?? null) === 'DIPERIKSA', 'KOSONG' => !$b['profil'], default => true })
            ->values();
        return response()->json(['data' => $baris]);
    }

    private function aturanProfil(): array
    {
        return [
            'golongan_darah' => ['nullable', Rule::in(array_keys(UksProfil::GOLONGAN))], 'alergi' => 'nullable|string|max:1000', 'kondisi' => 'nullable|string|max:1000',
            'obat_rutin' => 'nullable|string|max:1000', 'darurat_nama' => 'nullable|string|max:150', 'darurat_hubungan' => 'nullable|string|max:60',
            'darurat_wa' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+\-\s]{8,30}$/'], 'izin_obat' => 'nullable|boolean',
        ];
    }

    /** Petugas mengubah/memeriksa profil (langsung berstatus diperiksa). */
    public function simpanProfil(Request $r, string $idSiswa)
    {
        $s = Student::findOrFail($idSiswa);
        abort_unless(Uks::petugas($r->user()), 403, 'Profil kesehatan diperiksa dan diubah petugas UKS.');
        $v = $r->validate($this->aturanProfil() + ['catatan_petugas' => 'nullable|string|max:500'], ['darurat_wa.regex' => 'Nomor WhatsApp tidak valid.']);
        $p = Uks::simpanProfil($r->user(), $s, $v);
        return response()->json(['message' => 'Profil kesehatan disimpan dan ditandai diperiksa.', 'data' => Uks::profil($p->load('pemeriksa:id,name'))]);
    }

    public function periksaProfil(Request $r, string $idSiswa)
    {
        abort_unless(Uks::petugas($r->user()), 403, 'Profil kesehatan diperiksa petugas UKS.');
        $v = $r->validate(['catatan_petugas' => 'nullable|string|max:500']);
        $p = UksProfil::where('id_siswa', $idSiswa)->firstOrFail();
        $p->update(['status' => 'DIPERIKSA', 'diperiksa_oleh' => $r->user()->id, 'diperiksa_pada' => now(), 'catatan_petugas' => $v['catatan_petugas'] ?? $p->catatan_petugas]);
        return response()->json(['message' => 'Profil kesehatan ditandai diperiksa.', 'data' => Uks::profil($p->fresh()->load('pemeriksa:id,name'))]);
    }

    /** Hapus profil yang keliru (petugas); orang tua bisa mengisinya lagi dari portal. */
    public function hapusProfil(Request $r, string $idSiswa)
    {
        abort_unless(Uks::petugas($r->user()), 403, 'Profil kesehatan dihapus petugas UKS.');
        UksProfil::where('id_siswa', $idSiswa)->delete();
        return response()->json(['message' => 'Profil kesehatan dihapus.']);
    }

    /** Rincian satu siswa: profil + riwayat kunjungan (petugas & wali kelas). */
    public function rincianSiswa(Request $r, string $idSiswa)
    {
        $s = $this->siswa($r, $idSiswa);
        $p = UksProfil::with('pemeriksa:id,name')->where('id_siswa', $s->id_siswa)->first();
        $k = UksKunjungan::with(['siswa:id_siswa,nama_siswa', 'kelas:id_kelas,nama_kelas'])->where('id_siswa', $s->id_siswa)->orderByDesc('tanggal')->orderByDesc('jam')->limit(100)->get();
        return response()->json(['data' => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'profil' => Uks::profil($p), 'kontak' => Uks::kontak($s),
            'kunjungan' => $k->map(fn($x) => Uks::bentuk($x, $r->user()))->values()]]);
    }

    public function rekap(Request $r)
    {
        $this->lihat($r);
        $u = $r->user();
        $v = $r->validate(['bulan' => ['required', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'], 'id_kelas' => 'nullable|string|max:50']);
        $semua = $u->bolehAdministrasi(Uks::KODE);
        abort_unless($semua || $u->kelasBinaan(), 403, 'Rekap UKS untuk petugas, wali kelas, dan pengelola sekolah.');
        $kelas = $v['id_kelas'] ?? null;
        abort_if($kelas && !$semua && !Uks::wali($u, $kelas), 403, 'Pilih kelas binaan Anda.');
        $rk = Uks::rekap($v['bulan'], $kelas ? [$kelas] : ($semua ? null : $u->kelasBinaan()));
        // Daftar siswa sering berkunjung hanya untuk petugas/wali (bukan peninjau)
        if (!$u->isPeninjau()) {
            $sering = Uks::sering($kelas ? [$kelas] : ($semua ? null : $u->kelasBinaan()));
            $rk['sering'] = Student::with('kelas:id_kelas,nama_kelas')->whereIn('id_siswa', array_keys($sering))->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa', 'id_kelas'])
                ->map(fn($s) => ['id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa, 'nama_kelas' => $s->kelas?->nama_kelas, 'jumlah' => $sering[$s->id_siswa]])->values();
        }
        return response()->json(['data' => $rk]);
    }

    // ============================== PORTAL ==============================
    private function siswaPortal(Request $r, ?string $id): Student
    {
        $s = Student::find($id);
        abort_unless($s && $r->user()->bolehDashboardSiswa($s), 403, 'Data kesehatan siswa ini tidak dapat diakses dari akun Anda.');
        return $s;
    }

    public function portal(Request $r)
    {
        $s = $this->siswaPortal($r, $r->validate(['id_siswa' => 'required|string|max:50'])['id_siswa']);
        return response()->json(Uks::untukSiswa($r->user(), $s));
    }

    /** Orang tua/siswa mengisi profil kesehatan dan izin obat umum (menunggu diperiksa petugas). */
    public function portalProfil(Request $r)
    {
        abort_unless($r->user()->isPortal(), 403, 'Profil kesehatan diisi orang tua/siswa dari portal.');
        $v = $r->validate(['id_siswa' => 'required|string|max:50'] + $this->aturanProfil(), ['darurat_wa.regex' => 'Nomor WhatsApp tidak valid.']);
        $s = $this->siswaPortal($r, $v['id_siswa']);
        Uks::simpanProfil($r->user(), $s, $v);
        return response()->json(['message' => 'Profil kesehatan disimpan. Petugas UKS akan memeriksanya.'] + Uks::untukSiswa($r->user(), $s));
    }
}
