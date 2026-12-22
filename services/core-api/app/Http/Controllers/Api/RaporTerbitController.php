<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Classes;
use App\Models\MasterPeriode;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\TransRaporTerbit;
use App\Services\AuditTrail;
use App\Services\PengaturanRaporService;
use App\Services\RaporTerbit;
use App\Services\RiwayatRombel;
use App\Services\TteService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\Rule;

/**
 * Rapor digital terverifikasi:
 *  - wali kelas menerbitkan rapor resmi satu kelas (cuplikan nilai seperti tercetak + sidik data sumber + kode QR);
 *  - kepala sekolah mengesahkan (tanda tangan elektronik) per kelas;
 *  - orang tua/siswa menyatakan sudah menerima & membaca di portal;
 *  - siapa pun bisa memeriksa keaslian rapor dari kode QR (publik).
 */
class RaporTerbitController extends Controller
{
    /** Salah tebak huruf awal per kode rapor sebelum dikunci, dan lama kuncinya (detik). */
    public const BATAS_SALAH_INISIAL = 10;
    public const JEDA_KUNCI_INISIAL = 1800;

    private function cekKelas(Request $request): void
    {
        abort_unless($request->user()->bolehKelolaKelas($request->id_kelas), 403, 'Penerbitan rapor hanya untuk wali kelas, kepala sekolah, atau admin.');
    }

    private function cekKunci(Request $request): void
    {
        $p = MasterPeriode::find($request->id_periode);
        abort_if($p?->terkunci && !$request->user()->isAdmin(), 423, "Semester {$p->tahun_ajaran} {$p->semester} sudah dikunci. Hanya admin yang bisa menerbitkan atau mengesahkan rapornya.");
    }

    /** Status penerbitan satu kelas: rapor berlaku per siswa, tanda perubahan data, pengesahan, dan tanda terima. */
    public function index(Request $request)
    {
        $request->validate(['id_kelas' => 'required|exists:classes,id_kelas', 'id_periode' => 'required|exists:master_periode,id_periode']);
        $this->cekKelas($request);
        $anggota = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->orderBy('nama_siswa')->get(['id_siswa', 'nama_siswa']);
        $terbit = TteService::lampirkanRapor(TransRaporTerbit::berlaku()->where('id_periode', $request->id_periode)->whereIn('id_siswa', $anggota->pluck('id_siswa'))
            ->with('penerima:id,name,role')->get())->keyBy('id_siswa');
        $sidik = RaporTerbit::sidikKelas($request->id_kelas, $request->id_periode, $anggota->pluck('id_siswa')->all());
        $atur = PengaturanRaporService::untuk($request->id_periode);
        // Berubah: data sumber berubah sesudah terbit, atau pengaturan rapor resmi semester berbeda dari saat terbit
        $berubah = fn($t) => !hash_equals($t->sidik, $sidik[$t->id_siswa] ?? '') || !PengaturanRaporService::sesuai($t, $atur);

        return response()->json([
            'data' => $anggota->map(fn($s) => [
                'id_siswa' => $s->id_siswa, 'nama_siswa' => $s->nama_siswa,
                'terbit' => ($t = $terbit->get($s->id_siswa)) ? [
                    'id' => $t->id, 'versi' => $t->versi, 'kode_verifikasi' => $t->kode_verifikasi, 'tanggal_rapor' => $t->tanggal_rapor?->toDateString(),
                    'mode_kalkulasi' => $t->mode_kalkulasi, 'bobot' => $t->bobot, 'nomor_sk' => $t->nomor_sk,
                    'diterbitkan_pada' => $t->diterbitkan_pada, 'nama_wali' => $t->nama_wali,
                    'disahkan_pada' => $t->disahkan_pada, 'nama_kepsek' => $t->nama_kepsek,
                    'diterima_pada' => $t->diterima_pada, 'penerima' => $t->penerima ? ['name' => $t->penerima->name, 'role' => $t->penerima->role] : null,
                    'tanggapan_ortu' => $t->tanggapan_ortu,
                    'tte_wali' => $t->tte_wali, 'tte_kepsek' => $t->tte_kepsek,
                    'berubah' => $berubah($t),
                ] : null,
            ])->values(),
            'ringkas' => [
                'siswa' => $anggota->count(),
                'terbit' => $terbit->count(),
                'disahkan' => $terbit->whereNotNull('disahkan_pada')->count(),
                'diterima' => $terbit->whereNotNull('diterima_pada')->count(),
                'berubah' => $terbit->filter($berubah)->count(),
            ],
            'boleh_sahkan' => $request->user()->isAdmin() || $request->user()->isKepsek(),
            // Penanda tangan wajib memasukkan PIN (sudah membuat PIN di menu Tanda Tangan Digital)
            'perlu_pin' => TteService::punyaPin($request->user()),
            'pengaturan' => $atur,
        ]);
    }

    /**
     * Terbitkan rapor resmi untuk siswa yang dikirim. Cuplikan nilai per mapel dihitung di halaman Rapor (mode & bobot
     * yang dipilih) dan disimpan apa adanya; kehadiran, identitas, dan keputusan kenaikan diambil dari server.
     * Rapor yang isi dan datanya tidak berubah tidak dibuat versi baru.
     */
    public function terbitkan(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas',
            'id_periode' => 'required|exists:master_periode,id_periode',
            'mode_kalkulasi' => ['required', Rule::in(['1', '2', '3'])],
            'bobot' => 'nullable|array',
            'bobot.*' => 'numeric|min:0|max:10',
            'tanggal_rapor' => 'required|date',
            'siswa' => 'required|array|min:1|max:80',
            'siswa.*.id_siswa' => 'required|string|max:50',
            'siswa.*.rata_umum' => 'nullable|numeric|min:0|max:100',
            'siswa.*.mapel' => 'present|array|max:40',
            'siswa.*.mapel.*.nama' => 'required|string|max:120',
            'siswa.*.mapel.*.kkm' => 'nullable|numeric|min:0|max:100',
            'siswa.*.mapel.*.nilai' => 'nullable|numeric|min:0|max:100',
            // Arsip rapor final: isi rapor seperti tercetak (lihat arsipRapor di raporDokumen.jsx)
            'siswa.*.arsip' => 'nullable|array',
            'alasan' => 'nullable|string|max:500',
            'pin' => 'nullable|string|max:10',
        ]);
        $this->cekKelas($request);
        $this->cekKunci($request);
        // Rapor resmi selalu memakai pengaturan rapor semester yang ditetapkan kepala sekolah/admin
        $atur = PengaturanRaporService::untuk($request->id_periode);
        abort_unless($atur['tersimpan'] && $atur['tanggal_rapor'], 422, 'Tanggal rapor semester ini belum ditetapkan kepala sekolah atau admin. Rapor resmi bisa diterbitkan setelah pengaturan rapor semester ditetapkan.');
        abort_unless(PengaturanRaporService::sesuai((object) $request->only(['mode_kalkulasi', 'tanggal_rapor', 'bobot']), $atur), 422,
            'Pengaturan rapor di halaman ini berbeda dengan pengaturan resmi semester (mungkin baru diubah kepala sekolah/admin). Muat ulang halaman lalu terbitkan lagi.');

        // Semester yang sudah dikunci: hanya admin (cekKunci) dan hanya sebagai versi pengganti yang beralasan
        $terkunci = (bool) MasterPeriode::whereKey($request->id_periode)->value('terkunci');
        abort_if($terkunci && mb_strlen(trim((string) $request->alasan)) < 10, 422,
            'Semester ini sudah dikunci. Versi pengganti rapor wajib disertai alasan koreksi (minimal 10 karakter); versi lama tetap tersimpan sebagai arsip.');
        foreach ($request->siswa as $k) {
            abort_if(isset($k['arsip']) && strlen(json_encode($k['arsip'])) > 400_000, 422, 'Arsip rapor terlalu besar.');
        }

        $anggota = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->get(['id_siswa', 'nama_siswa', 'nisn'])->keyBy('id_siswa');
        $kiriman = collect($request->siswa)->keyBy('id_siswa');
        $asing = $kiriman->keys()->diff($anggota->keys());
        abort_if($asing->isNotEmpty(), 422, 'Ada siswa yang bukan anggota rombel ini pada semester tersebut.');

        $kelas = Classes::find($request->id_kelas);
        $periode = MasterPeriode::find($request->id_periode);
        $guruWali = RiwayatRombel::wali($request->id_kelas, $request->id_periode, ['id_guru', 'nama_guru']);
        $wali = $guruWali?->nama_guru;
        // Wali kelas yang menerbitkan sendiri menandatangani dengan PIN (bila sudah membuat PIN); diperiksa sebelum data diubah
        $u = $request->user();
        $pemilikTtd = $u->isGuru() && $guruWali && $u->id_guru === $guruWali->id_guru && TteService::siap($u);
        $profilTtd = $pemilikTtd ? TteService::verifikasiPin($u, $request->input('pin')) : null;
        $sidik = RaporTerbit::sidikKelas($request->id_kelas, $request->id_periode, $kiriman->keys()->all());
        $tambahan = RaporTerbit::ringkasanServer($request->id_kelas, $request->id_periode, $kiriman->keys()->all());
        $bobot = $request->mode_kalkulasi === '3' ? collect($request->bobot ?? [])->only(['S', 'T', 'N', 'K', 'M'])->map(fn($v) => (float) $v)->all() : null;
        $hitung = ['baru' => 0, 'ulang' => 0, 'tetap' => 0];

        $dibuat = [];
        // Nomor SK kepala sekolah (Pengaturan Rapor Semester) dibekukan pada rapor yang terbit
        $nomorSk = \App\Models\PengaturanRapor::whereKey($periode->id_periode)->value('nomor_sk');
        DB::transaction(function () use ($kiriman, $anggota, $kelas, $periode, $wali, $sidik, $tambahan, $bobot, $request, $terkunci, $u, $profilTtd, $nomorSk, &$hitung, &$dibuat) {
            foreach ($kiriman as $id => $k) {
                $s = $anggota[$id];
                $ringkasan = [
                    'nama_siswa' => $s->nama_siswa, 'nisn' => $s->nisn, 'nama_kelas' => $kelas->nama_kelas,
                    'tahun_ajaran' => $periode->tahun_ajaran, 'semester' => $periode->semester,
                    'mapel' => collect($k['mapel'])->map(fn($m) => ['nama' => $m['nama'], 'kkm' => isset($m['kkm']) ? (float) $m['kkm'] : null,
                        'nilai' => isset($m['nilai']) ? (float) $m['nilai'] : null])->values()->all(),
                    'rata_umum' => isset($k['rata_umum']) ? (float) $k['rata_umum'] : null,
                ] + ($tambahan[$id] ?? []);
                $arsip = $k['arsip'] ?? null;
                $lama = TransRaporTerbit::berlaku()->where('id_siswa', $id)->where('id_periode', $periode->id_periode)->lockForUpdate()->first();
                if ($lama && $lama->sidik === $sidik[$id] && $lama->ringkasan == $ringkasan && $lama->mode_kalkulasi === $request->mode_kalkulasi
                    && $lama->bobot == $bobot && $lama->tanggal_rapor?->toDateString() === substr($request->tanggal_rapor, 0, 10)
                    && ($arsip === null || $lama->arsip === null || $lama->arsip == $arsip)) {
                    // Rapor lama yang belum punya arsip dilengkapi arsipnya tanpa versi baru (kode QR tetap)
                    if ($arsip !== null && $lama->arsip === null) $lama->update(['arsip' => $arsip]);
                    // Nomor SK yang baru diisi sesudah terbit dilengkapkan tanpa versi baru
                    if ($nomorSk && !$lama->nomor_sk) $lama->update(['nomor_sk' => $nomorSk]);
                    $hitung['tetap']++;
                    continue;
                }
                $lama?->update(['status' => 'DIGANTI']);
                $dibuat[] = TransRaporTerbit::create([
                    'id_siswa' => $id, 'id_kelas' => $kelas->id_kelas, 'id_periode' => $periode->id_periode,
                    'versi' => ($lama?->versi ?? 0) + 1, 'kode_verifikasi' => TransRaporTerbit::kodeBaru(), 'status' => 'BERLAKU',
                    'mode_kalkulasi' => $request->mode_kalkulasi, 'bobot' => $bobot, 'tanggal_rapor' => $request->tanggal_rapor, 'nomor_sk' => $nomorSk,
                    'ringkasan' => $ringkasan, 'sidik' => $sidik[$id], 'arsip' => $arsip,
                    'alasan_ganti' => $terkunci ? trim($request->alasan) : null,
                    'diterbitkan_oleh' => $request->user()->id, 'nama_wali' => $wali, 'diterbitkan_pada' => now(),
                ]);
                $hitung[$lama ? 'ulang' : 'baru']++;
            }
            // Satu tanda tangan elektronik wali kelas untuk rapor yang diterbitkan pada kesempatan ini
            if ($profilTtd && $dibuat) {
                $t = TteService::catat($u, $profilTtd, 'RAPOR_TERBIT', "{$kelas->id_kelas}|{$periode->id_periode}|" . now()->format('YmdHis'),
                    "Rapor {$kelas->nama_kelas} {$periode->tahun_ajaran} {$periode->semester} (" . count($dibuat) . ' siswa)',
                    hash('sha256', collect($dibuat)->map(fn($r) => $r->kode_verifikasi . ':' . $r->sidik)->sort()->implode('|')),
                    ['jabatan' => "Wali Kelas {$kelas->nama_kelas}", 'meta' => ['rapor' => collect($dibuat)->pluck('kode_verifikasi')->all()]]);
                TransRaporTerbit::whereIn('id', collect($dibuat)->pluck('id'))->update(['id_tte_wali' => $t->id]);
            }
        });

        AuditTrail::catat([
            'aksi' => 'TERBIT_RAPOR', 'kategori' => 'OUTPUT', 'modul' => 'Rapor',
            'deskripsi' => "Menerbitkan rapor resmi {$kelas->nama_kelas} {$periode->tahun_ajaran} {$periode->semester}: {$hitung['baru']} baru, {$hitung['ulang']} terbit ulang",
            'meta' => ['id_kelas' => $kelas->id_kelas, 'id_periode' => $periode->id_periode, 'alasan_ganti' => $terkunci ? trim($request->alasan) : null] + $hitung,
        ]);
        return response()->json(['message' => 'Rapor resmi diterbitkan.', 'hasil' => $hitung]);
    }

    /** Kepala sekolah/admin mengesahkan (atau membatalkan pengesahan) rapor berlaku satu kelas. */
    public function sahkan(Request $request)
    {
        $request->validate(['id_kelas' => 'required|exists:classes,id_kelas', 'id_periode' => 'required|exists:master_periode,id_periode', 'batal' => 'boolean', 'pin' => 'nullable|string|max:10']);
        $u = $request->user();
        abort_unless($u->isAdmin() || $u->isKepsek(), 403, 'Pengesahan rapor hanya oleh kepala sekolah atau admin.');
        $this->cekKunci($request);
        $idSiswa = RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->pluck('id_siswa');
        $q = TransRaporTerbit::berlaku()->where('id_periode', $request->id_periode)->whereIn('id_siswa', $idSiswa);
        abort_if(!$request->boolean('batal') && !(clone $q)->exists(), 422, 'Belum ada rapor yang diterbitkan untuk kelas ini.');
        if (!$request->boolean('batal')) {
            // Rapor yang datanya atau pengaturan semesternya berubah sesudah terbit tidak boleh disahkan sebelum diterbitkan ulang
            $sidik = RaporTerbit::sidikKelas($request->id_kelas, $request->id_periode, $idSiswa->all());
            $atur = PengaturanRaporService::untuk($request->id_periode);
            $basi = (clone $q)->whereNull('disahkan_pada')->get()->filter(fn($t) => !hash_equals($t->sidik, $sidik[$t->id_siswa] ?? '') || !PengaturanRaporService::sesuai($t, $atur));
            abort_if($basi->isNotEmpty(), 422, "{$basi->count()} rapor berubah setelah terbit (nilai, kehadiran, catatan, atau pengaturan rapor semester). Wali kelas perlu menerbitkan ulang dulu sebelum disahkan.");
        }
        // Kepala sekolah yang sudah membuat PIN mengesahkan dengan PIN: tanda tangan elektronik + stempel sekolah
        $profilTtd = !$request->boolean('batal') && $u->isKepsek() && TteService::siap($u) ? TteService::verifikasiPin($u, $request->input('pin')) : null;
        if ($request->boolean('batal')) {
            TteService::cabutBanyak((clone $q)->pluck('id_tte_kepsek'), 'Pengesahan rapor dibatalkan');
            $n = $q->update(['disahkan_oleh' => null, 'nama_kepsek' => null, 'disahkan_pada' => null, 'id_tte_kepsek' => null]);
        } else {
            $n = DB::transaction(function () use ($q, $u, $profilTtd, $request) {
                $sasaran = (clone $q)->whereNull('disahkan_pada')->get(['id', 'kode_verifikasi', 'sidik']);
                $ubah = ['disahkan_oleh' => $u->id, 'nama_kepsek' => SchoolSetting::first()?->nama_kepsek ?: $u->name, 'disahkan_pada' => now()];
                if ($profilTtd && $sasaran->isNotEmpty()) {
                    $kelas = Classes::find($request->id_kelas);
                    $periode = MasterPeriode::find($request->id_periode);
                    $ubah['id_tte_kepsek'] = TteService::catat($u, $profilTtd, 'RAPOR_SAH', "{$kelas->id_kelas}|{$periode->id_periode}|" . now()->format('YmdHis'),
                        "Pengesahan rapor {$kelas->nama_kelas} {$periode->tahun_ajaran} {$periode->semester} ({$sasaran->count()} siswa)",
                        hash('sha256', $sasaran->map(fn($r) => $r->kode_verifikasi . ':' . $r->sidik)->sort()->implode('|')),
                        ['meta' => ['rapor' => $sasaran->pluck('kode_verifikasi')->all()]])->id;
                }
                // Rapor yang terbit sebelum nomor SK diisi mendapat nomor SK saat disahkan
                $sk = \App\Models\PengaturanRapor::whereKey($request->id_periode)->value('nomor_sk');
                if ($sk) TransRaporTerbit::whereIn('id', $sasaran->pluck('id'))->whereNull('nomor_sk')->update(['nomor_sk' => $sk]);
                return TransRaporTerbit::whereIn('id', $sasaran->pluck('id'))->update($ubah);
            });
        }
        AuditTrail::catat([
            'aksi' => $request->boolean('batal') ? 'BATAL_SAH_RAPOR' : 'SAHKAN_RAPOR', 'kategori' => 'UBAH', 'modul' => 'Rapor',
            'deskripsi' => ($request->boolean('batal') ? 'Membatalkan pengesahan' : 'Mengesahkan') . " {$n} rapor kelas " . Classes::whereKey($request->id_kelas)->value('nama_kelas'),
            'meta' => $request->only(['id_kelas', 'id_periode']),
        ]);
        return response()->json(['message' => $request->boolean('batal') ? 'Pengesahan dibatalkan.' : 'Rapor disahkan.', 'jumlah' => $n]);
    }

    /**
     * Kepala sekolah/admin membatalkan tanda terima orang tua pada rapor berlaku seorang siswa (mis. tanda terima uji coba,
     * atau rapor akan diterbitkan ulang). Waktu, penerima, dan tanggapan lama disimpan di log aktivitas; orang tua bisa
     * menyatakan menerima lagi dari portal.
     */
    public function batalTerima(Request $request)
    {
        $request->validate([
            'id_kelas' => 'required|exists:classes,id_kelas', 'id_periode' => 'required|exists:master_periode,id_periode',
            'id_siswa' => 'required|string|max:50', 'alasan' => 'required|string|min:5|max:500',
        ]);
        $u = $request->user();
        abort_unless($u->isAdmin() || $u->isKepsek(), 403, 'Pembatalan tanda terima rapor hanya oleh kepala sekolah atau admin.');
        $this->cekKunci($request);
        abort_unless(RiwayatRombel::anggota($request->id_kelas, $request->id_periode)->whereKey($request->id_siswa)->exists(), 422, 'Siswa bukan anggota rombel ini pada semester tersebut.');
        $t = TransRaporTerbit::berlaku()->with('penerima:id,name,role')->where('id_siswa', $request->id_siswa)->where('id_periode', $request->id_periode)->first();
        abort_unless($t && $t->diterima_pada, 422, 'Rapor siswa ini belum dinyatakan diterima orang tua.');

        $lama = ['diterima_pada' => $t->diterima_pada?->toDateTimeString(), 'penerima' => $t->penerima?->name, 'tanggapan_ortu' => $t->tanggapan_ortu];
        $t->update(['diterima_oleh' => null, 'diterima_pada' => null, 'tanggapan_ortu' => null]);
        $nama = Student::whereKey($request->id_siswa)->value('nama_siswa');
        AuditTrail::catat([
            'aksi' => 'BATAL_TERIMA_RAPOR', 'kategori' => 'UBAH', 'modul' => 'Rapor',
            'deskripsi' => "Membatalkan tanda terima rapor {$nama} (versi {$t->versi}, kode {$t->kode_verifikasi}): " . trim($request->alasan),
            'meta' => ['id_siswa' => $request->id_siswa, 'id_periode' => $request->id_periode, 'id_rapor' => $t->id, 'alasan' => trim($request->alasan), 'sebelumnya' => $lama],
        ]);
        return response()->json(['message' => "Tanda terima rapor {$nama} dibatalkan. Orang tua bisa menyatakan menerima lagi dari portal."]);
    }

    /** Orang tua/siswa: sudah menerima & membaca rapor resmi yang sudah disahkan kepala sekolah, dengan tanggapan opsional. */
    public function terima(Request $request)
    {
        $request->validate(['id_siswa' => 'required|string|max:50', 'id_periode' => 'required|exists:master_periode,id_periode', 'tanggapan' => 'nullable|string|max:1000']);
        $u = $request->user();
        abort_unless($u->isPortal() && in_array($request->id_siswa, $u->siswaTerjangkau(), true), 403, 'Tanda terima rapor diisi oleh orang tua atau siswa sendiri.');
        $t = TransRaporTerbit::berlaku()->where('id_siswa', $request->id_siswa)->where('id_periode', $request->id_periode)->first();
        abort_unless($t, 404, 'Rapor resmi semester ini belum diterbitkan sekolah.');
        // Tanda terima baru bisa diisi setelah kepala sekolah mengesahkan (rapor sah dan berlaku)
        abort_unless($t->disahkan_pada || $t->diterima_pada, 422, 'Rapor ini belum disahkan kepala sekolah. Tanda terima bisa diisi setelah rapor disahkan.');
        $t->update([
            'diterima_oleh' => $t->diterima_oleh ?? $u->id,
            'diterima_pada' => $t->diterima_pada ?? now(),
            'tanggapan_ortu' => $request->filled('tanggapan') ? trim($request->tanggapan) : $t->tanggapan_ortu,
        ]);
        return response()->json(['message' => 'Terima kasih, tanda terima rapor tercatat.', 'data' => $t->only(['diterima_pada', 'tanggapan_ortu'])]);
    }

    /**
     * Publik: periksa keaslian rapor dari kode QR. Hanya data yang memang tercetak di rapor.
     * Status, identitas, dan pengesahan langsung tampil; nilai & keputusan kenaikan baru dikirim bila
     * dua huruf awal nama siswa (?inisial=) cocok, agar pemegang kode saja tidak langsung membaca nilai.
     */
    public function verifikasi(Request $request, string $kode)
    {
        $t = TransRaporTerbit::where('kode_verifikasi', strtoupper($kode))->first();
        if (!$t) return response()->json(['message' => 'Kode rapor tidak ditemukan. Rapor ini tidak tercatat sebagai rapor resmi sekolah.'], 404);
        $berubah = $t->status === 'BERLAKU' && !hash_equals($t->sidik, RaporTerbit::sidikKelas($t->id_kelas, $t->id_periode, [$t->id_siswa])[$t->id_siswa] ?? '');
        $r = $t->ringkasan;
        $s = SchoolSetting::first();

        $hurufAwal = fn(?string $v) => mb_substr(preg_replace('/[^\p{L}]/u', '', mb_strtoupper((string) $v)), 0, 2);
        $inisial = $request->query('inisial');
        $dicoba = is_string($inisial) && mb_strlen($hurufAwal($inisial)) === 2;
        // Dua huruf hanya 676 kemungkinan: salah tebak dibatasi per kode rapor (bukan per IP), lalu dikunci sementara
        $kunci = 'verifikasi-rapor-inisial:' . $t->kode_verifikasi;
        $terkunci = RateLimiter::tooManyAttempts($kunci, self::BATAS_SALAH_INISIAL);
        $cocok = $dicoba && !$terkunci && $hurufAwal($inisial) === $hurufAwal($r['nama_siswa'] ?? '');
        if ($dicoba && !$terkunci && !$cocok) RateLimiter::hit($kunci, self::JEDA_KUNCI_INISIAL);

        return response()->json(['data' => [
            'kode' => $t->kode_verifikasi,
            'status' => $t->status, 'versi' => $t->versi, 'berubah' => $berubah,
            // Nama & NISN baru dikirim setelah huruf awal cocok, agar pemegang kode tidak bisa membaca nama lalu menebaknya
            'nama_siswa' => $cocok ? ($r['nama_siswa'] ?? null) : null,
            'nisn' => $cocok ? SchoolSetting::nisnDokumen($r['nisn'] ?? null) : null, 'nama_kelas' => $r['nama_kelas'] ?? null,
            'tahun_ajaran' => $r['tahun_ajaran'] ?? null, 'semester' => $r['semester'] ?? null,
            'perlu_inisial' => !$cocok, 'inisial_salah' => is_string($inisial) && $inisial !== '' && !$cocok && !$terkunci,
            'inisial_terkunci' => !$cocok && $terkunci ? (int) ceil(RateLimiter::availableIn($kunci) / 60) : null,
            'mapel' => $cocok ? ($r['mapel'] ?? []) : [], 'rata_umum' => $cocok ? ($r['rata_umum'] ?? null) : null,
            'kenaikan' => $cocok ? ($r['kenaikan'] ?? null) : null,
            'tanggal_rapor' => $t->tanggal_rapor?->toDateString(), 'nomor_sk' => $t->nomor_sk,
            'nama_wali' => $t->nama_wali, 'diterbitkan_pada' => $t->diterbitkan_pada?->toIso8601String(),
            'nama_kepsek' => $t->nama_kepsek, 'disahkan_pada' => $t->disahkan_pada?->toIso8601String(),
            // Kode tanda tangan elektronik (tanpa berkas goresan) untuk dicek di /verifikasi/tte/{kode}
            'tte' => collect([$t->id_tte_wali, $t->id_tte_kepsek])->filter()->map(fn($id) => TteService::ringkas([$id])[$id] ?? null)->filter()
                ->map(fn($x) => array_intersect_key($x, array_flip(['kode', 'nama', 'jabatan', 'stempel', 'waktu', 'dicabut'])))->values(),
            // NIP hanya bila sekolah memakai NIP dan kepala sekolah yang mengesahkan masih tercatat di pengaturan
            'nip_kepsek' => $t->disahkan_pada && $s?->tampilkan_nip && $s?->nip_kepsek && $s->nama_kepsek === $t->nama_kepsek ? $s->nip_kepsek : null,
            'sekolah' => $s?->nama_sekolah,
            'kop' => [
                'nama' => $s?->nama_sekolah, 'npsn' => $s?->npsn, 'alamat' => $s?->alamat_sekolah, 'kota' => $s?->kota,
                'ada_logo' => (bool) ($s?->logo_sekolah_url && \Illuminate\Support\Facades\Storage::disk('public')->exists('logo/' . basename($s->logo_sekolah_url))),
            ],
            'diperiksa_pada' => now()->toIso8601String(),
        ]], 200, ['Cache-Control' => 'no-store']);
    }
}
