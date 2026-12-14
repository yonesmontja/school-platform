<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdmPengaturan;
use App\Models\MutasiBerkas;
use App\Models\MutasiSiswa;
use App\Models\Student;
use App\Services\MutasiService as Mutasi;
use App\Support\BerkasPrivat;
use App\Support\Mutasi as M;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Mutasi siswa (roadmap baris 41) Tahap A: mutasi keluar. Staf (submodul MUTASI, admin, kepala sekolah) di
 * /administrasi/mutasi; orang tua di /portal/mutasi.
 */
class MutasiController extends Controller
{
    private function aturan(bool $baru): array
    {
        return ($baru ? ['id_siswa' => 'required|string|max:50'] : []) + [
            'sekolah_tujuan' => 'required|string|min:3|max:150', 'npsn_tujuan' => ['nullable', 'regex:/^[0-9A-Za-z]{6,20}$/'],
            'kecamatan_tujuan' => 'nullable|string|max:100', 'kabupaten_tujuan' => 'required|string|max:100', 'provinsi_tujuan' => 'required|string|max:100',
            'antar_kabupaten' => 'nullable|boolean', 'alasan' => 'required|string|min:5|max:500', 'rencana_pindah' => 'nullable|date_format:Y-m-d',
            'nama_pemohon' => 'required|string|max:150', 'hubungan_pemohon' => ['required', Rule::in(array_keys(M::HUBUNGAN))],
            'alamat_pemohon' => 'nullable|string|max:300', 'wa_pemohon' => ['nullable', 'string', 'max:30', 'regex:/^[0-9+\-\s]{8,30}$/'],
        ];
    }

    private const PESAN = ['sekolah_tujuan.required' => 'Tulis nama sekolah tujuan.', 'kabupaten_tujuan.required' => 'Tulis kabupaten/kota sekolah tujuan.',
        'provinsi_tujuan.required' => 'Tulis provinsi sekolah tujuan.', 'alasan.required' => 'Tulis alasan pindah sekolah.', 'nama_pemohon.required' => 'Tulis nama orang tua/wali pemohon.',
        'wa_pemohon.regex' => 'Nomor WhatsApp tidak valid.', 'npsn_tujuan.regex' => 'NPSN berupa 8 angka (boleh dikosongkan).'];

    // ============================== STAF ==============================

    private function kelola(Request $r): void
    {
        abort_unless(Mutasi::bolehKelola($r->user()), 403, 'Mutasi siswa dikelola operator yang ditunjuk, admin, dan kepala sekolah.');
    }

    public function pilihan(Request $r)
    {
        return response()->json(['data' => Mutasi::pilihan() + [
            'hari_ini' => Mutasi::hariIni(),
            'boleh' => ['kelola' => Mutasi::bolehKelola($r->user()), 'setujui' => Mutasi::bolehSetujui($r->user()), 'kepsek' => $r->user()->isKepsek()],
            'jumlah' => MutasiSiswa::selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status'),
        ]]);
    }

    public function index(Request $r)
    {
        $v = $r->validate(['status' => 'nullable|string|max:20', 'q' => 'nullable|string|max:80', 'tahun' => 'nullable|integer']);
        $q = MutasiSiswa::query()
            ->when($v['status'] ?? null, fn($q, $s) => $s === 'BERJALAN' ? $q->whereIn('status', M::BERJALAN) : $q->where('status', $s))
            ->when($v['tahun'] ?? null, fn($q, $t) => $q->whereYear('created_at', $t))
            ->when($v['q'] ?? null, fn($q, $t) => $q->where(fn($w) => $w->where('nomor', 'ilike', "%{$t}%")->orWhere('sekolah_tujuan', 'ilike', "%{$t}%")
                ->orWhereHas('siswa', fn($s) => $s->where('nama_siswa', 'ilike', "%{$t}%"))));
        $d = $q->orderByRaw("case status when 'DIAJUKAN' then 0 when 'DIVERIFIKASI' then 1 when 'DISETUJUI' then 2 when 'PERLU_PERBAIKAN' then 3 else 4 end")->orderByDesc('id')->limit(500)->get();
        return response()->json(['data' => $d->map(fn($m) => Mutasi::bentuk($m, $r->user()))->values()]);
    }

    /** Tahap B: siswa pindahan (mutasi masuk) dari SPMB jalur Pindahan; diproses di menu SPMB. */
    public function masuk(Request $r)
    {
        $d = \App\Models\SpmbPendaftar::with(['gelombang', 'surat:id,nomor,status'])->whereHas('gelombang', fn($g) => $g->where('jalur', 'PINDAHAN'))
            ->orderByDesc('id')->limit(300)->get();
        return response()->json(['data' => [
            'boleh_spmb' => $r->user()->bolehAdministrasi('SPMB'),
            'ada_gelombang' => \App\Models\SpmbGelombang::where('jalur', 'PINDAHAN')->exists(),
            'daftar' => $d->map(fn($p) => ['id' => $p->id, 'nomor_daftar' => $p->nomor_daftar, 'nama_siswa' => $p->nama_siswa, 'nisn' => $p->nisn,
                'sekolah_asal' => $p->sekolah_asal, 'kelas_asal' => $p->kelas_asal, 'kabupaten_asal' => $p->kabupaten_asal, 'status' => $p->status,
                'nama_status' => \App\Support\Spmb::namaStatus($p), 'nomor_surat' => $p->surat?->status === 'TERBIT' ? $p->surat->nomor : null,
                'dibuat' => $p->created_at?->toDateString()])->values(),
        ]]);
    }

    public function show(Request $r, int $id)
    {
        return response()->json(['data' => Mutasi::bentuk(MutasiSiswa::findOrFail($id), $r->user(), true)]);
    }

    /** Siswa aktif yang dapat diajukan (TU mengisi atas nama orang tua yang datang ke sekolah). */
    public function siswa(Request $r)
    {
        $this->kelola($r);
        $v = $r->validate(['q' => 'required|string|min:2|max:80']);
        $s = Student::with(['kelas:id_kelas,nama_kelas', 'ortu', 'wali'])->where(fn($q) => $q->whereNull('status_siswa')->orWhere('status_siswa', 'aktif'))
            ->where('nama_siswa', 'ilike', "%{$v['q']}%")->orderBy('nama_siswa')->limit(30)->get();
        return response()->json(['data' => $s->map(fn($x) => ['id_siswa' => $x->id_siswa, 'nama_siswa' => $x->nama_siswa, 'nama_kelas' => $x->kelas?->nama_kelas,
            'nama_pemohon' => $x->ortu?->nama_ayah ?: ($x->ortu?->nama_ibu ?: $x->wali?->nama_wali), 'alamat_pemohon' => $x->jalan_siswa,
            'berjalan' => MutasiSiswa::where('id_siswa', $x->id_siswa)->whereIn('status', M::BERJALAN)->value('nomor')])->values()]);
    }

    public function store(Request $r)
    {
        $this->kelola($r);
        $v = $r->validate($this->aturan(true), self::PESAN);
        $m = Mutasi::ajukan($r->user(), Student::findOrFail($v['id_siswa']), $v, 'STAF');
        return response()->json(['message' => "Pengajuan mutasi {$m->nomor} dicatat. Unggah berkas permohonan orang tua.", 'data' => Mutasi::bentuk($m, $r->user(), true)], 201);
    }

    private function milik(Request $r, int $id): MutasiSiswa
    {
        $this->kelola($r);
        return MutasiSiswa::findOrFail($id);
    }

    public function update(Request $r, int $id)
    {
        $m = $this->milik($r, $id);
        $m = Mutasi::ubah($m, $r->validate($this->aturan(false), self::PESAN));
        return response()->json(['message' => 'Data pengajuan diperbarui.', 'data' => Mutasi::bentuk($m, $r->user(), true)]);
    }

    public function unggah(Request $r, int $id)
    {
        $m = $this->milik($r, $id);
        $v = $r->validate(['jenis' => ['required', Rule::in(array_keys(M::BERKAS))], 'berkas' => 'required|file|max:' . BerkasPrivat::MAKS_KB], ['berkas.max' => 'Ukuran berkas maksimal 10 MB.', 'berkas.required' => 'Pilih berkas.']);
        Mutasi::unggah($r->user(), $m, $v['jenis'], $r->file('berkas'));
        return response()->json(['message' => M::BERKAS[$v['jenis']] . ' diunggah.', 'data' => Mutasi::bentuk($m->fresh(), $r->user(), true)], 201);
    }

    private function berkasStaf(Request $r, int $id): MutasiBerkas
    {
        $this->kelola($r);
        return MutasiBerkas::with('mutasi')->findOrFail($id);
    }

    public function periksaBerkas(Request $r, int $id)
    {
        $b = $this->berkasStaf($r, $id);
        $v = $r->validate(['status' => 'required|in:SAH,DITOLAK', 'catatan' => 'nullable|required_if:status,DITOLAK|string|max:300'], ['catatan.required_if' => 'Tulis alasan berkas ditolak.']);
        Mutasi::periksaBerkas($r->user(), $b, $v['status'], $v['catatan'] ?? null);
        return response()->json(['message' => $v['status'] === 'SAH' ? 'Berkas ditandai sah.' : 'Berkas ditolak.', 'data' => Mutasi::bentuk($b->mutasi->fresh(), $r->user(), true)]);
    }

    public function hapusBerkas(Request $r, int $id)
    {
        $b = $this->berkasStaf($r, $id);
        $m = $b->mutasi;
        Mutasi::hapusBerkas($r->user(), $b);
        return response()->json(['message' => 'Berkas dihapus.', 'data' => Mutasi::bentuk($m->fresh(), $r->user(), true)]);
    }

    /** Lihat berkas: staf pengelola mutasi, atau orang tua siswa itu. */
    public function lihatBerkas(Request $r, int $id)
    {
        $b = MutasiBerkas::with('mutasi.siswa')->findOrFail($id);
        $u = $r->user();
        $boleh = $u->isPortal() ? ($b->mutasi->siswa && $u->bolehDashboardSiswa($b->mutasi->siswa)) : $u->bolehAdministrasi(M::KODE);
        abort_unless($boleh, 403, 'Berkas ini tidak dapat diakses dari akun Anda.');
        return BerkasPrivat::respons($b->path, $b->nama, $b->mime);
    }

    public function perbaikan(Request $r, int $id)
    {
        $m = $this->milik($r, $id);
        $v = $r->validate(['catatan' => 'required|string|min:5|max:500'], ['catatan.required' => 'Tulis apa yang perlu diperbaiki orang tua.']);
        Mutasi::mintaPerbaikan($r->user(), $m, $v['catatan']);
        return response()->json(['message' => 'Pengajuan dikembalikan ke orang tua untuk diperbaiki.', 'data' => Mutasi::bentuk($m->fresh(), $r->user(), true)]);
    }

    public function verifikasi(Request $r, int $id)
    {
        $m = Mutasi::verifikasi($r->user(), $this->milik($r, $id));
        return response()->json(['message' => 'Berkas diverifikasi. Surat Persetujuan Mutasi diajukan ke kepala sekolah.', 'data' => Mutasi::bentuk($m, $r->user(), true)]);
    }

    public function setujui(Request $r, int $id)
    {
        abort_unless(Mutasi::bolehSetujui($r->user()), 403, 'Mutasi disetujui kepala sekolah.');
        $m = Mutasi::setujui($r->user(), MutasiSiswa::findOrFail($id), $r->input('pin'));
        $s = $m->surat;
        return response()->json(['message' => "Mutasi disetujui. Surat Persetujuan Mutasi terbit dengan nomor {$s?->nomor}." . ($s?->ditandatangani_at ? ' Ditandatangani secara elektronik.' : ' Cetak lalu tandatangani basah.'),
            'data' => Mutasi::bentuk($m, $r->user(), true)]);
    }

    public function tolak(Request $r, int $id)
    {
        abort_unless(Mutasi::bolehSetujui($r->user()), 403, 'Pengajuan mutasi ditolak kepala sekolah.');
        $v = $r->validate(['alasan' => 'required|string|min:5|max:500'], ['alasan.required' => 'Tulis alasan penolakan.']);
        $m = MutasiSiswa::findOrFail($id);
        Mutasi::tolakPengajuan($r->user(), $m, $v['alasan']);
        return response()->json(['message' => 'Pengajuan mutasi ditolak.', 'data' => Mutasi::bentuk($m->fresh(), $r->user(), true)]);
    }

    public function batal(Request $r, int $id)
    {
        $m = $this->milik($r, $id);
        $v = $r->validate(['alasan' => 'required|string|min:3|max:300'], ['alasan.required' => 'Tulis alasan pembatalan.']);
        Mutasi::batalkan($r->user(), $m, $v['alasan']);
        return response()->json(['message' => 'Pengajuan mutasi dibatalkan.', 'data' => Mutasi::bentuk($m->fresh(), $r->user(), true)]);
    }

    public function selesaikan(Request $r, int $id)
    {
        $m = $this->milik($r, $id);
        $v = $r->validate(['tanggal_keluar' => 'required|date_format:Y-m-d', 'nomor_sk_dapodik' => 'nullable|string|max:100', 'dapodik_keluar' => 'accepted'],
            ['dapodik_keluar.accepted' => 'Pastikan siswa sudah dikeluarkan di Dapodik (jenis keluar: Mutasi).', 'tanggal_keluar.required' => 'Isi tanggal keluar.']);
        $m = Mutasi::selesaikan($r->user(), $m, $v);
        return response()->json(['message' => "Mutasi selesai. {$m->siswa?->nama_siswa} tercatat pindah ke {$m->sekolah_tujuan}.", 'data' => Mutasi::bentuk($m, $r->user(), true)]);
    }

    public function destroy(Request $r, int $id)
    {
        Mutasi::hapus($this->milik($r, $id));
        return response()->json(['message' => 'Pengajuan mutasi dihapus.']);
    }

    /** Data cetak Surat Permohonan & Surat Pernyataan orang tua (staf atau orang tua siswa itu). */
    public function cetak(Request $r, int $id)
    {
        $m = $this->bolehLihat($r, $id);
        return response()->json(['data' => Mutasi::dataCetak($m)]);
    }

    /** Surat Persetujuan Mutasi (dari Surat & Arsip) untuk dicetak: staf atau orang tua setelah terbit. */
    public function surat(Request $r, int $id)
    {
        $m = $this->bolehLihat($r, $id);
        $s = $m->surat;
        abort_unless($s && ($s->status === 'TERBIT' || !$r->user()->isPortal()), 404, 'Surat persetujuan belum terbit.');
        return response()->json(['data' => $s]);
    }

    private function bolehLihat(Request $r, int $id): MutasiSiswa
    {
        $m = MutasiSiswa::with('siswa')->findOrFail($id);
        $u = $r->user();
        $boleh = $u->isPortal() ? ($m->siswa && $u->bolehDashboardSiswa($m->siswa)) : $u->bolehAdministrasi(M::KODE);
        abort_unless($boleh, 403, 'Pengajuan mutasi ini tidak dapat diakses dari akun Anda.');
        return $m;
    }

    public function simpanPengaturan(Request $r)
    {
        abort_unless($r->user()->isAdmin() || $r->user()->isKepsek(), 403, 'Pengaturan mutasi diubah admin atau kepala sekolah.');
        $v = $r->validate(['kode_klasifikasi' => 'nullable|string|max:20', 'rekomendasi_keluar_antar_kab' => 'required|boolean', 'rekomendasi_masuk_antar_kab' => 'required|boolean']);
        AdmPengaturan::simpan('mutasi', $v);
        return response()->json(['message' => 'Pengaturan mutasi disimpan.', 'data' => M::pengaturan()]);
    }

    // ============================== PORTAL ==============================

    private function siswaPortal(Request $r, ?string $id): Student
    {
        $s = Student::find($id);
        abort_unless($s && $r->user()->bolehDashboardSiswa($s), 403, 'Data siswa ini tidak dapat diakses dari akun Anda.');
        return $s;
    }

    public function portal(Request $r)
    {
        $s = $this->siswaPortal($r, $r->validate(['id_siswa' => 'required|string|max:50'])['id_siswa']);
        return response()->json(Mutasi::untukSiswa($r->user(), $s));
    }

    private function ortu(Request $r): void
    {
        abort_unless($r->user()->role === 'ortu', 403, 'Pengajuan pindah sekolah dibuat oleh akun orang tua/wali.');
    }

    public function portalAjukan(Request $r)
    {
        $this->ortu($r);
        $v = $r->validate($this->aturan(true), self::PESAN);
        $s = $this->siswaPortal($r, $v['id_siswa']);
        $m = Mutasi::ajukan($r->user(), $s, $v, 'PORTAL');
        return response()->json(['message' => "Pengajuan {$m->nomor} tersimpan. Cetak surat permohonan & pernyataan, tandatangani, lalu unggah hasil pindaiannya."] + Mutasi::untukSiswa($r->user(), $s), 201);
    }

    private function mutasiPortal(Request $r, int $id): MutasiSiswa
    {
        $this->ortu($r);
        $m = MutasiSiswa::with('siswa')->findOrFail($id);
        abort_unless($m->siswa && $r->user()->bolehDashboardSiswa($m->siswa), 403, 'Pengajuan ini tidak dapat diakses dari akun Anda.');
        return $m;
    }

    public function portalUbah(Request $r, int $id)
    {
        $m = $this->mutasiPortal($r, $id);
        Mutasi::ubah($m, $r->validate($this->aturan(false), self::PESAN));
        return response()->json(['message' => 'Data pengajuan diperbarui.'] + Mutasi::untukSiswa($r->user(), $m->siswa));
    }

    public function portalUnggah(Request $r, int $id)
    {
        $m = $this->mutasiPortal($r, $id);
        $v = $r->validate(['jenis' => ['required', Rule::in(M::BERKAS_ORTU)], 'berkas' => 'required|file|max:' . BerkasPrivat::MAKS_KB], ['berkas.max' => 'Ukuran berkas maksimal 10 MB.', 'berkas.required' => 'Pilih berkas.']);
        Mutasi::unggah($r->user(), $m, $v['jenis'], $r->file('berkas'));
        return response()->json(['message' => M::BERKAS[$v['jenis']] . ' diunggah.'] + Mutasi::untukSiswa($r->user(), $m->siswa), 201);
    }

    public function portalHapusBerkas(Request $r, int $id)
    {
        $b = MutasiBerkas::with('mutasi.siswa')->findOrFail($id);
        $m = $this->mutasiPortal($r, $b->id_mutasi);
        Mutasi::hapusBerkas($r->user(), $b);
        return response()->json(['message' => 'Berkas dihapus.'] + Mutasi::untukSiswa($r->user(), $m->siswa));
    }

    public function portalKirimUlang(Request $r, int $id)
    {
        $m = $this->mutasiPortal($r, $id);
        Mutasi::kirimUlang($m);
        return response()->json(['message' => 'Pengajuan dikirim ulang ke tata usaha.'] + Mutasi::untukSiswa($r->user(), $m->siswa));
    }

    public function portalBatal(Request $r, int $id)
    {
        $m = $this->mutasiPortal($r, $id);
        $v = $r->validate(['alasan' => 'required|string|min:3|max:300'], ['alasan.required' => 'Tulis alasan pembatalan.']);
        Mutasi::batalkan($r->user(), $m, $v['alasan']);
        return response()->json(['message' => 'Pengajuan pindah sekolah dibatalkan.'] + Mutasi::untukSiswa($r->user(), $m->siswa));
    }
}
