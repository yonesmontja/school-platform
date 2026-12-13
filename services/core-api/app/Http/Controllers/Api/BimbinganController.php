<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BkKasus;
use App\Models\BkPanggilan;
use App\Models\BkSesi;
use App\Models\Classes;
use App\Models\KarCatatan;
use App\Models\MasterPeriode;
use App\Models\Student;
use App\Services\BimbinganService as Bk;
use App\Services\RiwayatRombel;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Bimbingan & konseling (fitur C Tahap B): kasus, sesi rahasia, panggilan orang tua, rekap BK. */
class BimbinganController extends Controller
{
    private function lihat(Request $r): void
    {
        abort_unless(Bk::bolehLihat($r->user()), 403, 'Bimbingan untuk petugas BK (submodul Bimbingan), wali kelas, dan pengelola sekolah.');
    }

    private function kasus(Request $r, int $id, bool $tangani = true): BkKasus
    {
        $k = BkKasus::findOrFail($id);
        abort_unless(Bk::terlihat($r->user())->whereKey($id)->exists(), 403, 'Kasus ini tidak dapat diakses dari akun Anda.');
        if ($tangani) abort_unless(Bk::bolehTangani($r->user(), $k), 403, 'Kasus ditangani petugas BK, wali kelas siswa, atau konselornya.');
        return $k;
    }

    public function pilihan(Request $r)
    {
        $this->lihat($r);
        $u = $r->user();
        $nonaktif = Classes::idNonaktif();
        $kelas = Classes::orderBy('nama_kelas')->when(!$u->bolehAdministrasi(Bk::KODE), fn($q) => $q->whereIn('id_kelas', $u->kelasBinaan()))
            ->get(['id_kelas', 'nama_kelas'])->reject(fn($k) => in_array($k->id_kelas, $nonaktif, true))->values();
        $opsi = fn($a) => collect($a)->map(fn($n, $k) => ['kode' => $k, 'nama' => $n])->values();
        return response()->json(['data' => [
            'kategori' => $opsi(BkKasus::KATEGORI), 'status' => $opsi(BkKasus::STATUS), 'sumber' => $opsi(BkKasus::SUMBER),
            'jenis_sesi' => $opsi(BkSesi::JENIS), 'status_panggilan' => $opsi(BkPanggilan::STATUS),
            'kelas' => $kelas, 'konselor' => Bk::calonKonselor(), 'hari_ini' => Bk::hariIni(), 'id_periode' => RiwayatRombel::periodeAktif(),
            'periode' => MasterPeriode::orderByDesc('id_periode')->limit(8)->get(['id_periode', 'tahun_ajaran', 'semester']),
            'boleh' => ['semua' => $u->bolehAdministrasi(Bk::KODE), 'petugas' => Bk::petugas($u), 'buka' => !$u->isPeninjau()],
        ]]);
    }

    /** Siswa kelas untuk dipilih saat membuka kasus. */
    public function siswa(Request $r)
    {
        $this->lihat($r);
        $id = $r->validate(['id_kelas' => 'required|string|max:50'])['id_kelas'];
        $u = $r->user();
        abort_unless($u->bolehAdministrasi(Bk::KODE) || Bk::waliKasus($u, $id), 403, 'Pilih kelas binaan Anda.');
        return response()->json(['data' => Student::where('id_kelas', $id)->where(fn($q) => $q->whereNull('status_siswa')->orWhere('status_siswa', '!=', 'lulus'))
            ->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa'])]);
    }

    public function index(Request $r)
    {
        $this->lihat($r);
        $v = $r->validate(['status' => 'nullable|in:AKTIF,DIBUKA,DIPANTAU,SELESAI,SEMUA', 'id_kelas' => 'nullable|string|max:50', 'q' => 'nullable|string|max:100', 'id_siswa' => 'nullable|string|max:50']);
        $u = $r->user();
        $status = $v['status'] ?? 'AKTIF';
        $q = Bk::terlihat($u)->with(['siswa:id_siswa,nama_siswa', 'kelas:id_kelas,nama_kelas', 'konselor:id,name', 'sesi:id,id_kasus,tanggal', 'panggilan'])
            ->when($status === 'AKTIF', fn($w) => $w->whereIn('status', ['DIBUKA', 'DIPANTAU']))
            ->when(!in_array($status, ['AKTIF', 'SEMUA'], true), fn($w) => $w->where('status', $status))
            ->when($v['id_kelas'] ?? null, fn($w, $k) => $w->where('id_kelas', $k))
            ->when($v['id_siswa'] ?? null, fn($w, $s) => $w->where('id_siswa', $s))
            ->when($v['q'] ?? null, fn($w, $t) => $w->where(fn($x) => $x->where('judul', 'ilike', "%{$t}%")->orWhereHas('siswa', fn($s) => $s->where('nama_siswa', 'ilike', "%{$t}%"))));
        return response()->json(['data' => $q->orderByRaw("case status when 'DIBUKA' then 0 when 'DIPANTAU' then 1 else 2 end")->orderByDesc('tanggal_buka')->orderByDesc('id')
            ->limit(300)->get()->map(fn($k) => Bk::ringkas($k, $u))->values()]);
    }

    public function store(Request $r)
    {
        $this->lihat($r);
        $v = $r->validate([
            'id_siswa' => 'required|string|max:50', 'judul' => 'required|string|max:150', 'kategori' => ['required', Rule::in(array_keys(BkKasus::KATEGORI))],
            'sumber' => ['nullable', Rule::in(array_keys(BkKasus::SUMBER))], 'latar' => 'nullable|string|max:5000', 'id_konselor' => 'nullable|integer',
            'id_karakter' => 'nullable|array|max:50', 'id_karakter.*' => 'integer',
        ]);
        $s = Student::findOrFail($v['id_siswa']);
        abort_unless(Bk::bolehBuka($r->user(), $s), 403, 'Kasus bimbingan dibuka petugas BK atau wali kelas siswa.');
        $k = Bk::buka($r->user(), $s, $v);
        return response()->json(['message' => 'Kasus bimbingan dibuka.', 'data' => Bk::detail($k, $r->user())], 201);
    }

    public function show(Request $r, int $id)
    {
        $this->lihat($r);
        return response()->json(['data' => Bk::detail($this->kasus($r, $id, false), $r->user())]);
    }

    public function update(Request $r, int $id)
    {
        $k = $this->kasus($r, $id);
        $v = $r->validate([
            'judul' => 'sometimes|required|string|max:150', 'kategori' => ['sometimes', Rule::in(array_keys(BkKasus::KATEGORI))],
            'latar' => 'sometimes|nullable|string|max:5000', 'id_konselor' => 'sometimes|nullable|integer',
            'status' => ['sometimes', Rule::in(array_keys(BkKasus::STATUS))], 'ringkasan_akhir' => 'sometimes|nullable|string|max:5000',
        ]);
        if (array_key_exists('id_konselor', $v) && $v['id_konselor'] && !Bk::calonKonselor()->contains('id', (int) $v['id_konselor'])) abort(422, 'Konselor harus petugas Bimbingan, kepala sekolah, atau wali kelas.');
        if (($v['status'] ?? null) === 'SELESAI') {
            $ringkas = trim((string) ($v['ringkasan_akhir'] ?? $k->ringkasan_akhir ?? ''));
            abort_if($ringkas === '', 422, 'Tulis ringkasan akhir sebelum menutup kasus.');
            $v['tanggal_selesai'] = Bk::hariIni();
        } elseif (isset($v['status'])) $v['tanggal_selesai'] = null;
        $k->update($v);
        return response()->json(['message' => isset($v['status']) ? 'Status kasus: ' . BkKasus::STATUS[$v['status']] . '.' : 'Kasus disimpan.', 'data' => Bk::detail($k->fresh(), $r->user())]);
    }

    public function destroy(Request $r, int $id)
    {
        $k = $this->kasus($r, $id);
        abort_unless(Bk::petugas($r->user()), 403, 'Kasus hanya dihapus petugas BK atau kepala sekolah.');
        KarCatatan::where('id_kasus', $k->id)->update(['id_kasus' => null]);
        $k->delete();
        return response()->json(['message' => 'Kasus dihapus.']);
    }

    // ============================== SESI ==============================
    private const ATURAN_SESI = ['tanggal' => 'required|date_format:Y-m-d', 'catatan' => 'required|string|min:5|max:5000', 'rencana' => 'nullable|string|max:2000'];

    public function simpanSesi(Request $r, int $id)
    {
        $k = $this->kasus($r, $id);
        $v = $r->validate(self::ATURAN_SESI + ['jenis' => ['required', Rule::in(array_keys(BkSesi::JENIS))]]);
        abort_if($v['tanggal'] > Bk::hariIni(), 422, 'Tanggal sesi tidak boleh setelah hari ini.');
        abort_if($k->status === 'SELESAI', 422, 'Kasus sudah selesai. Buka kembali (Dipantau) untuk menambah sesi.');
        $k->sesi()->create($v + ['dicatat_oleh' => $r->user()->id, 'nama_pencatat' => $r->user()->name]);
        return response()->json(['message' => 'Sesi bimbingan dicatat.', 'data' => Bk::detail($k->fresh(), $r->user())], 201);
    }

    public function ubahSesi(Request $r, int $id)
    {
        $s = BkSesi::findOrFail($id);
        $k = $this->kasus($r, $s->id_kasus);
        abort_unless(Bk::petugas($r->user()) || $s->dicatat_oleh === $r->user()->id, 403, 'Sesi diubah pencatatnya atau petugas BK.');
        $v = $r->validate(self::ATURAN_SESI + ['jenis' => ['required', Rule::in(array_keys(BkSesi::JENIS))]]);
        abort_if($v['tanggal'] > Bk::hariIni(), 422, 'Tanggal sesi tidak boleh setelah hari ini.');
        $s->update($v);
        return response()->json(['message' => 'Sesi diperbarui.', 'data' => Bk::detail($k->fresh(), $r->user())]);
    }

    public function hapusSesi(Request $r, int $id)
    {
        $s = BkSesi::findOrFail($id);
        $k = $this->kasus($r, $s->id_kasus);
        abort_unless(Bk::petugas($r->user()) || $s->dicatat_oleh === $r->user()->id, 403, 'Sesi dihapus pencatatnya atau petugas BK.');
        $s->delete();
        return response()->json(['message' => 'Sesi dihapus.', 'data' => Bk::detail($k->fresh(), $r->user())]);
    }

    // ============================== PANGGILAN ==============================
    public function simpanPanggilan(Request $r, int $id)
    {
        $k = $this->kasus($r, $id);
        $v = $r->validate(['nomor' => 'nullable|string|max:60', 'tanggal_surat' => 'required|date_format:Y-m-d', 'tanggal_temu' => 'required|date_format:Y-m-d|after_or_equal:tanggal_surat',
            'jam_temu' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'], 'tempat' => 'required|string|max:120', 'keperluan' => 'required|string|max:500']);
        abort_if($k->status === 'SELESAI', 422, 'Kasus sudah selesai.');
        $k->panggilan()->create($v + ['status' => 'DIUNDANG', 'dibuat_oleh' => $r->user()->id]);
        return response()->json(['message' => 'Panggilan orang tua dibuat. Cetak suratnya lalu kirimkan.', 'data' => Bk::detail($k->fresh(), $r->user())], 201);
    }

    public function ubahPanggilan(Request $r, int $id)
    {
        $p = BkPanggilan::findOrFail($id);
        $k = $this->kasus($r, $p->id_kasus);
        $v = $r->validate(['status' => ['sometimes', Rule::in(array_keys(BkPanggilan::STATUS))], 'hasil' => 'sometimes|nullable|string|max:3000',
            'tanggal_temu' => 'sometimes|date_format:Y-m-d', 'jam_temu' => ['sometimes', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'], 'tempat' => 'sometimes|string|max:120',
            'keperluan' => 'sometimes|string|max:500', 'nomor' => 'sometimes|nullable|string|max:60']);
        $p->update($v);
        return response()->json(['message' => 'Panggilan diperbarui.', 'data' => Bk::detail($k->fresh(), $r->user())]);
    }

    public function rekap(Request $r)
    {
        $this->lihat($r);
        $p = $r->validate(['id_periode' => 'nullable|string|max:50'])['id_periode'] ?? RiwayatRombel::periodeAktif();
        return response()->json(['data' => Bk::rekap($r->user(), (string) $p)]);
    }
}
