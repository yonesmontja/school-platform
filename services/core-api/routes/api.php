<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AdministrasiController;
use App\Http\Controllers\Api\SpmbController;
use App\Http\Controllers\Api\TrenStnkmController;
use App\Http\Controllers\Api\KeuanganController;
use App\Http\Controllers\Api\SuratController;
use App\Http\Controllers\Api\InventarisController;
use App\Http\Controllers\Api\SpmbPublikController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\StudentController;
use App\Http\Controllers\Api\KeluargaController;
use App\Http\Controllers\Api\SchoolSettingController;
use App\Http\Controllers\Api\TeacherController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Response;
use App\Http\Controllers\Api\ClassesController;
use App\Http\Controllers\Api\SubjectController;
use App\Http\Controllers\Api\NilaiController;
use App\Http\Controllers\Api\BankSoalController;
use App\Http\Controllers\Api\StimulusController;
use App\Http\Controllers\Api\KisiKisiController;
use App\Http\Controllers\Api\PaketSoalController;
use App\Http\Controllers\Api\PerangkatAjarController;
use App\Http\Controllers\Api\ModulAjarController;
use App\Http\Controllers\Api\PetaTemaController;
use App\Http\Controllers\Api\DokumenRujukanController;
use App\Http\Controllers\Api\DokumentasiApiController;
use App\Http\Controllers\Api\DokumenTeknisController;
use App\Http\Controllers\Api\PemakaianController;
use App\Http\Controllers\Api\CanvaController;
use App\Http\Controllers\Api\VideoBelajarController;
use App\Http\Controllers\Api\RenderInternalController;
use App\Http\Controllers\Api\UjianController;
use App\Http\Controllers\Api\SesiUjianController;
use App\Http\Controllers\Api\RemedialController;
use App\Http\Controllers\Api\HariLiburController;
use App\Http\Controllers\Api\RenderApiAdminController;
use App\Http\Controllers\Api\V1\RenderController as RenderV1Controller;
use App\Http\Controllers\Api\PeriodeController;
use App\Http\Controllers\Api\KategoriPenilaianController;
use App\Http\Controllers\Api\MBKController;
use App\Http\Controllers\Api\IndikatorController;
use App\Http\Controllers\Api\MateriController;
use App\Http\Controllers\Api\JurnalController;
use App\Http\Controllers\Api\LaporanController;
use App\Http\Controllers\Api\RaporController;
use App\Http\Controllers\Api\WhatsAppController;
use App\Http\Controllers\Api\PresensiController;
use App\Http\Controllers\Api\PembinaanPresensiController;
use App\Http\Controllers\Api\P5Controller;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\JadwalController;
use App\Http\Controllers\Api\JadwalPaketController;
use App\Http\Controllers\Api\ProgramAjarController;
use App\Http\Controllers\Api\RuanganController;

use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\KirimAksesController;
use App\Http\Controllers\Api\LogAktivitasController;
use App\Http\Controllers\Api\NotifikasiController;
use App\Http\Controllers\Api\PanduanKerjaController;
use App\Http\Controllers\Api\DiagnostikController;
use App\Http\Controllers\Api\PortalController;
use App\Http\Controllers\Api\FotoSiswaController;

/*
| Peran: admin, kepsek, guru (staf) · siswa, ortu (portal baca).
| Middleware 'role' menolak akun nonaktif; 'role:a,b' membatasi ke peran tertentu.
| Batasan data per guru (mapel diampu, kelas binaan, data milik sendiri) dicek di controller.
*/

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');

// Internal: layanan video-render (kunci bersama RENDER_SECRET, dicek di controller)
Route::prefix('internal/render')->middleware('throttle:120,1')->group(function () {
    Route::get('/berikut', [RenderInternalController::class, 'berikut']);
    Route::post('/suara', [RenderInternalController::class, 'suara']);
    Route::post('/{id}/selesai', [RenderInternalController::class, 'selesai']);
    Route::post('/{id}/gagal', [RenderInternalController::class, 'gagal']);
});

// API render publik v1 untuk aplikasi luar (mis. asisten AI "Muse"): kunci API, bukan login pengguna
Route::prefix('v1')->group(function () {
    // Unduh hasil lewat tautan bertanda tangan (berlaku 7 hari) yang dikembalikan GET /v1/renders/{id}
    Route::get('/renders/{id}/{jenis}', [RenderV1Controller::class, 'berkas'])->whereIn('jenis', ['video', 'poster'])->name('render-api.berkas')->middleware('throttle:60,1');
    Route::middleware(['kunci.api', 'throttle:render-api'])->group(function () {
        Route::get('/templates', [RenderV1Controller::class, 'templates']);
        Route::get('/places', [RenderV1Controller::class, 'places']);
        Route::post('/renders', [RenderV1Controller::class, 'store'])->middleware('throttle:10,1');
        Route::get('/renders/{id}', [RenderV1Controller::class, 'show']);
    });
});

// Callback OAuth Canva (E3): dibuka peramban dari Canva tanpa token login; dikenali lewat state sekali pakai
Route::get('/video-belajar/canva/kembali', [CanvaController::class, 'kembali'])->middleware('throttle:20,1');

// Server MCP SAPrapor (Asisten AI Tahap D): satu pengguna yang ditunjuk, token sendiri (bukan login Sanctum).
// Claude Code: header Authorization: Bearer <token>; connector claude.ai: URL rahasia /mcp/<token>.
Route::match(['GET', 'POST', 'DELETE'], '/mcp/{token?}', [\App\Http\Controllers\Api\McpController::class, 'tangani'])
    ->where('token', 'smcp_[A-Za-z0-9]{40}')->middleware('throttle:60,1');

// Pemantau uptime (mis. UptimeRobot) dan healthcheck Docker: API hidup dan database terjangkau
Route::get('/health', function () {
    try {
        DB::select('select 1');
        return response()->json(['status' => 'ok']);
    } catch (\Throwable $e) {
        report($e);
        return response()->json(['status' => 'database tidak terjangkau'], 503);
    }
});

// Logo resmi sekolah (publik: dipakai juga di halaman masuk)
Route::get('/logo-sekolah', [SchoolSettingController::class, 'logo']);
// Identitas sekolah untuk beranda publik (nama, kota, alamat, NPSN; tanpa data pribadi)
Route::get('/sekolah-publik', [SchoolSettingController::class, 'publik'])->middleware('throttle:60,1');
// Pengumuman yang ditampilkan di beranda publik (tanpa login; hanya judul, tanggal, dan ringkasan)
Route::get('/pengumuman-publik', [\App\Http\Controllers\Api\PengumumanController::class, 'publik'])->middleware('throttle:60,1');
// Ikon aplikasi (favicon/PWA): logo sekolah bila diaktifkan admin, selain itu dialihkan ke ikon bawaan
Route::get('/ikon-aplikasi/{nama}', [SchoolSettingController::class, 'ikon'])->where('nama', '[a-z0-9-]+(\.png)?');
// Situs uji coba (demo.saprapor.com): status & hitung mundur untuk banner (publik; di situs asli menjawab demo=false)
Route::get('/demo/status', [\App\Http\Controllers\Api\UjiCobaController::class, 'status'])->middleware('throttle:120,1');

// SPMB tanpa login (Fase 26 Tahap B): formulir daring; status/perbaikan/berkas/daftar ulang memakai nomor + kode akses
Route::prefix('spmb')->group(function () {
    Route::get('/info', [SpmbPublikController::class, 'info'])->middleware('throttle:60,1');
    Route::post('/daftar', [SpmbPublikController::class, 'daftar'])->middleware('throttle:spmb-daftar');
    Route::middleware('throttle:spmb')->group(function () {
        Route::post('/status', [SpmbPublikController::class, 'status']);
        Route::put('/data', [SpmbPublikController::class, 'ubah']);
        Route::post('/berkas', [SpmbPublikController::class, 'unggah']);
        Route::post('/ajukan-ulang', [SpmbPublikController::class, 'ajukanUlang']);
        Route::post('/daftar-ulang', [SpmbPublikController::class, 'daftarUlang']);
    });
});
// Verifikasi keaslian surat keluar dari kode yang tercetak di surat (Fase 26 Tahap D)
// Pas foto siswa lewat tautan bertanda tangan (dibuat untuk akun yang boleh melihat siswa itu; dipakai <img> & cetak rapor)
Route::get('/siswa/{id}/foto', [FotoSiswaController::class, 'tampil'])->name('siswa.foto')->middleware(['signed:relative', 'throttle:240,1']);
// Berkas siswa privat (rekaman ujian, lembar jawaban, lampiran catatan & jurnal) lewat tautan bertanda tangan (HIGH-3)
Route::get('/berkas-privat/{path}', [\App\Http\Controllers\Api\TautanPrivatController::class, 'tampil'])->where('path', '(rekaman|lampiran|jurnal|lembar)/[\w./-]+')->name('berkas.privat')->middleware(['signed:relative', 'throttle:600,1']);
// Berkas e-portofolio siswa lewat tautan bertanda tangan (diberikan hanya kepada akun yang boleh melihat siswa itu)
Route::get('/portofolio/{id}/berkas', [\App\Http\Controllers\Api\PortofolioController::class, 'berkas'])->whereNumber('id')->name('portofolio.berkas')->middleware(['signed:relative', 'throttle:600,1']);
// Lampiran tugas & berkas kiriman tugas lewat tautan bertanda tangan (diberikan hanya kepada akun yang boleh melihatnya)
Route::get('/tugas/{id}/lampiran/{n}/berkas', [\App\Http\Controllers\Api\TugasController::class, 'berkasLampiran'])->whereNumber(['id', 'n'])->name('tugas.lampiran')->middleware(['signed:relative', 'throttle:600,1']);
Route::get('/tugas-kiriman/{id}/berkas/{n}', [\App\Http\Controllers\Api\TugasController::class, 'berkasKiriman'])->whereNumber(['id', 'n'])->name('tugas.kiriman')->middleware(['signed:relative', 'throttle:600,1']);
Route::get('/pengumuman/{id}/lampiran/{n}/berkas', [\App\Http\Controllers\Api\PengumumanController::class, 'berkasLampiran'])->whereNumber(['id', 'n'])->name('pengumuman.lampiran')->middleware(['signed:relative', 'throttle:600,1']);
Route::get('/verifikasi-siswa/{kode}', [\App\Http\Controllers\Api\KartuSiswaController::class, 'verifikasi'])->where('kode', '[A-Za-z0-9]{12}')->middleware('throttle:30,1');
Route::get('/verifikasi-rapor/{kode}', [\App\Http\Controllers\Api\RaporTerbitController::class, 'verifikasi'])->where('kode', '[A-Za-z0-9]{6,16}')->middleware('throttle:30,1');
Route::get('/verifikasi-surat/{kode}', [SuratController::class, 'verifikasi'])->where('kode', '[A-Za-z0-9]{6,16}')->middleware('throttle:30,1');
Route::get('/verifikasi-tte/{kode}', [\App\Http\Controllers\Api\TteController::class, 'verifikasi'])->where('kode', '[A-Za-z0-9]{6,16}')->middleware('throttle:30,1');

// Gambar tanda tangan: hanya akun staf yang masuk (berkas lama di disk publik dilayani sampai `php artisan ttd:amankan`)
Route::get('/signature/{filename}', [\App\Http\Controllers\Api\TandaTanganController::class, 'tampil'])->middleware('throttle:120,1');

Route::middleware(['auth:sanctum', 'role'])->group(function () {
    // ===== SEMUA PERAN =====
    Route::get('/me', [AuthController::class, 'me']);
    Route::get('/user', [AuthController::class, 'me']);
    Route::post('/akun/password', [AuthController::class, 'gantiPassword'])->middleware('throttle:10,1');
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/settings', [SchoolSettingController::class, 'show']);
    // Tindakan di browser (cetak, ekspor, chat WA, buka halaman) untuk audit trail
    Route::post('/log-aktivitas/event', [LogAktivitasController::class, 'event'])->middleware('throttle:120,1');
    // Error JavaScript yang menjatuhkan halaman (error boundary web) → storage/logs untuk diagnosis
    Route::post('/log-aktivitas/error-klien', [LogAktivitasController::class, 'errorKlien'])->middleware('throttle:20,1');
    // Pusat notifikasi "Perlu Tindakan" (isi disesuaikan peran di NotifikasiService)
    Route::get('/notifikasi', [NotifikasiController::class, 'index']);
    // Peta kerja guru: progres alur kerja semester (Panduan & Dashboard)
    Route::get('/panduan/kerja', [PanduanKerjaController::class, 'index']);
    // Kalender hari libur selain Minggu: semua akun membaca; admin & kepala sekolah mengelola
    Route::get('/hari-libur', [HariLiburController::class, 'index']);
    // Kalender Akademik: semua akun membaca; admin & kepala sekolah menyusun; hanya kepala sekolah menetapkan
    Route::get('/kaldik', [\App\Http\Controllers\Api\KaldikController::class, 'index']);
    Route::get('/kaldik/berlaku', [\App\Http\Controllers\Api\KaldikController::class, 'berlaku']);
    Route::get('/kaldik/{id}', [\App\Http\Controllers\Api\KaldikController::class, 'show']);
    Route::get('/kaldik/{id}/versi/{versi}', [\App\Http\Controllers\Api\KaldikController::class, 'versi'])->whereNumber('versi');
    Route::get('/kaldik/{id}/ekspor', [\App\Http\Controllers\Api\KaldikController::class, 'ekspor']);
    Route::middleware('role:admin,kepsek')->controller(\App\Http\Controllers\Api\KaldikController::class)->group(function () {
        Route::post('/kaldik', 'store');
        Route::put('/kaldik/{id}', 'update');
        Route::delete('/kaldik/{id}', 'destroy');
        Route::get('/kaldik/{id}/dampak', 'dampak');
        Route::post('/kaldik/{id}/simulasi', 'simulasi');
        Route::get('/kaldik/{id}/isi-tanggal', 'isiTanggal');
        Route::post('/kaldik/{id}/salin', 'salin');
        Route::post('/kaldik/{id}/agenda', 'simpanAgenda');
        Route::put('/kaldik-agenda/{agenda}', 'ubahAgenda')->whereNumber('agenda');
        Route::delete('/kaldik-agenda/{agenda}', 'hapusAgenda')->whereNumber('agenda');
    });
    Route::post('/kaldik/{id}/tetapkan', [\App\Http\Controllers\Api\KaldikController::class, 'tetapkan'])->middleware('role:kepsek');
    // Tanda Tangan Digital: milik sendiri (kepala sekolah & guru), kelola status/PIN/stempel (admin & kepala sekolah)
    Route::middleware('role:kepsek,guru')->prefix('tte/saya')->controller(\App\Http\Controllers\Api\TteController::class)->group(function () {
        Route::get('/', 'saya');
        Route::put('/', 'ubahBentuk');
        Route::post('/goresan', 'simpanGoresan');
        Route::delete('/goresan', 'hapusGoresan');
        Route::post('/pin', 'aturPin')->middleware('throttle:10,1');
        Route::post('/cek-pin', 'cekPin')->middleware('throttle:20,1');
        Route::post('/ekspor', 'tandatanganiEkspor')->middleware('throttle:30,1');
    });
    Route::middleware('role:admin,kepsek')->controller(\App\Http\Controllers\Api\TteController::class)->group(function () {
        Route::get('/tte/kelola', 'kelola');
        Route::post('/tte/kelola/{id}/reset-pin', 'resetPin')->whereNumber('id');
        Route::put('/tte/stempel', 'simpanStempel');
    });
    Route::middleware('role:admin,kepsek')->group(function () {
        Route::post('/hari-libur', [HariLiburController::class, 'store']);
        Route::get('/pengampu', [\App\Http\Controllers\Api\PengampuController::class, 'index']);
        // Pemetaan rombel siswa yang naik kelas
        Route::get('/pemetaan-rombel', [\App\Http\Controllers\Api\KenaikanController::class, 'pemetaan']);
        Route::put('/pemetaan-rombel', [\App\Http\Controllers\Api\KenaikanController::class, 'simpanPemetaan']);
        Route::post('/hari-libur/tandai-cek', [HariLiburController::class, 'tandaiCek']);
        Route::put('/hari-libur/{id}', [HariLiburController::class, 'update'])->whereNumber('id');
        Route::delete('/hari-libur/{id}', [HariLiburController::class, 'destroy'])->whereNumber('id');
    });
    Route::post('/notifikasi/baca', [NotifikasiController::class, 'baca']);

    // Log Aktivitas: admin & kepsek melihat semua, guru hanya miliknya (dicek di controller)
    Route::middleware('role:admin,kepsek,guru')->prefix('log-aktivitas')->group(function () {
        Route::get('/', [LogAktivitasController::class, 'index']);
        Route::get('/ringkasan', [LogAktivitasController::class, 'ringkasan']);
        Route::get('/opsi', [LogAktivitasController::class, 'opsi']);
        Route::get('/{id}', [LogAktivitasController::class, 'show'])->whereNumber('id');
    });
    // ===== ADMINISTRASI SEKOLAH (Fase 26) =====
    // Tahap A: ringkasan untuk akun yang punya submodul; daftar operator dilihat pengelola, diubah kepala sekolah.
    // Submodul berikutnya memakai ->middleware('administrasi:KODE') (SPMB, KEUANGAN, SURAT, INVENTARIS).
    Route::prefix('administrasi')->group(function () {
        Route::get('/', [AdministrasiController::class, 'ringkasan'])->middleware('administrasi');
        Route::middleware('role:admin,kepsek')->group(function () {
            Route::get('/operator', [AdministrasiController::class, 'operator']);
            Route::get('/kandidat', [AdministrasiController::class, 'kandidat']);
        });
        Route::middleware('role:kepsek')->group(function () {
            Route::post('/operator', [AdministrasiController::class, 'tunjuk']);
            Route::put('/operator/{id}', [AdministrasiController::class, 'ubah'])->whereNumber('id');
            Route::delete('/operator/{id}', [AdministrasiController::class, 'cabut'])->whereNumber('id');
        });
        // Submodul SPMB (Tahap B): operator bertugas SPMB + admin/kepsek; peninjau hanya membaca
        Route::prefix('spmb')->middleware('administrasi:SPMB')->group(function () {
            Route::get('/pilihan', [SpmbController::class, 'pilihan']);
            Route::get('/gelombang', [SpmbController::class, 'gelombang']);
            Route::post('/gelombang', [SpmbController::class, 'simpanGelombang']);
            Route::put('/gelombang/{id}', [SpmbController::class, 'ubahGelombang'])->whereNumber('id');
            Route::delete('/gelombang/{id}', [SpmbController::class, 'hapusGelombang'])->whereNumber('id');
            Route::post('/gelombang/{id}/umumkan', [SpmbController::class, 'umumkan'])->whereNumber('id');
            Route::get('/pendaftar', [SpmbController::class, 'pendaftar']);
            Route::get('/pendaftar/{id}', [SpmbController::class, 'detail'])->whereNumber('id');
            Route::put('/pendaftar/{id}', [SpmbController::class, 'ubah'])->whereNumber('id');
            Route::delete('/pendaftar/{id}', [SpmbController::class, 'hapus'])->whereNumber('id');
            Route::post('/pendaftar/{id}/verifikasi', [SpmbController::class, 'verifikasi'])->whereNumber('id');
            Route::post('/pendaftar/{id}/hasil', [SpmbController::class, 'hasil'])->whereNumber('id');
            Route::post('/pendaftar/{id}/selesaikan', [SpmbController::class, 'selesaikan'])->whereNumber('id');
            Route::post('/pendaftar/{id}/kode-baru', [SpmbController::class, 'kodeBaru'])->whereNumber('id');
            // Jalur pindahan (mutasi masuk, roadmap baris 41 Tahap B)
            Route::post('/pendaftar/{id}/setujui', [SpmbController::class, 'setujuiPindahan'])->whereNumber('id');
            Route::post('/pendaftar/{id}/tolak-pindahan', [SpmbController::class, 'tolakPindahan'])->whereNumber('id');
            Route::get('/pendaftar/{id}/surat', [SpmbController::class, 'surat'])->whereNumber('id');
            Route::get('/berkas/{id}', [SpmbController::class, 'berkas'])->whereNumber('id');
        });
        // Submodul Keuangan (Tahap C): jenis biaya, beasiswa, tagihan, pembayaran + kuitansi, tunggakan, kas
        Route::prefix('keuangan')->middleware('administrasi:KEUANGAN')->group(function () {
            Route::get('/pilihan', [KeuanganController::class, 'pilihan']);
            Route::get('/ringkasan', [KeuanganController::class, 'ringkasan']);
            Route::post('/jenis-biaya', [KeuanganController::class, 'simpanJenis']);
            Route::put('/jenis-biaya/{id}', [KeuanganController::class, 'ubahJenis'])->whereNumber('id');
            Route::delete('/jenis-biaya/{id}', [KeuanganController::class, 'hapusJenis'])->whereNumber('id');
            Route::get('/beasiswa', [KeuanganController::class, 'beasiswa']);
            Route::post('/beasiswa', [KeuanganController::class, 'simpanBeasiswa']);
            Route::put('/beasiswa/{id}', [KeuanganController::class, 'ubahBeasiswa'])->whereNumber('id');
            Route::delete('/beasiswa/{id}', [KeuanganController::class, 'hapusBeasiswa'])->whereNumber('id');
            Route::get('/tagihan', [KeuanganController::class, 'tagihan']);
            Route::post('/tagihan/buat', [KeuanganController::class, 'buatTagihan']);
            Route::put('/tagihan/{id}', [KeuanganController::class, 'ubahTagihan'])->whereNumber('id');
            Route::post('/tagihan/{id}/batal', [KeuanganController::class, 'batalTagihan'])->whereNumber('id');
            Route::get('/siswa', [KeuanganController::class, 'siswa']);
            Route::get('/siswa/{id}', [KeuanganController::class, 'detailSiswa']);
            Route::get('/pembayaran', [KeuanganController::class, 'pembayaran']);
            Route::post('/pembayaran', [KeuanganController::class, 'simpanPembayaran']);
            Route::get('/pembayaran/{id}', [KeuanganController::class, 'kuitansi'])->whereNumber('id');
            Route::post('/pembayaran/{id}/batal', [KeuanganController::class, 'batalPembayaran'])->whereNumber('id');
            Route::get('/tunggakan', [KeuanganController::class, 'tunggakan']);
            Route::post('/pengingat', [KeuanganController::class, 'pengingat']);
            Route::post('/pengingat/{id}/catat', [KeuanganController::class, 'catatPengingat']);
            Route::get('/kas', [KeuanganController::class, 'kas']);
            Route::post('/kas', [KeuanganController::class, 'simpanKas']);
            Route::delete('/kas/{id}', [KeuanganController::class, 'hapusKas'])->whereNumber('id');
            Route::post('/tujuan-bayar', [KeuanganController::class, 'simpanTujuan']);
            Route::put('/tujuan-bayar/{id}', [KeuanganController::class, 'ubahTujuan'])->whereNumber('id');
            Route::delete('/tujuan-bayar/{id}', [KeuanganController::class, 'hapusTujuan'])->whereNumber('id');
        });
        // Submodul Surat & Arsip (Tahap D)
        Route::prefix('surat')->middleware('administrasi:SURAT')->group(function () {
            Route::get('/pilihan', [SuratController::class, 'pilihan']);
            Route::put('/pengaturan', [SuratController::class, 'simpanPengaturan']);
            Route::post('/templat', [SuratController::class, 'simpanTemplat']);
            Route::post('/templat/contoh', [SuratController::class, 'contohTemplat']);
            Route::put('/templat/{id}', [SuratController::class, 'ubahTemplat'])->whereNumber('id');
            Route::delete('/templat/{id}', [SuratController::class, 'hapusTemplat'])->whereNumber('id');
            Route::get('/templat/{id}/isi', [SuratController::class, 'isiTemplat'])->whereNumber('id');
            Route::get('/keluar', [SuratController::class, 'keluar']);
            Route::post('/keluar', [SuratController::class, 'simpanKeluar']);
            Route::get('/keluar/{id}', [SuratController::class, 'detailKeluar'])->whereNumber('id');
            Route::put('/keluar/{id}', [SuratController::class, 'ubahKeluar'])->whereNumber('id');
            Route::delete('/keluar/{id}', [SuratController::class, 'hapusKeluar'])->whereNumber('id');
            Route::post('/keluar/{id}/ajukan', [SuratController::class, 'ajukanKeluar'])->whereNumber('id');
            Route::post('/keluar/{id}/terbitkan', [SuratController::class, 'terbitkan'])->whereNumber('id');
            Route::post('/keluar/{id}/tandatangani', [SuratController::class, 'tandatangani'])->whereNumber('id');
            Route::post('/keluar/{id}/batal', [SuratController::class, 'batalKeluar'])->whereNumber('id');
            Route::get('/masuk', [SuratController::class, 'masuk']);
            Route::post('/masuk', [SuratController::class, 'simpanMasuk']);
            Route::post('/masuk/{id}', [SuratController::class, 'ubahMasuk'])->whereNumber('id');
            Route::delete('/masuk/{id}', [SuratController::class, 'hapusMasuk'])->whereNumber('id');
            Route::get('/masuk/{id}/berkas', [SuratController::class, 'berkasMasuk'])->whereNumber('id');
            Route::post('/masuk/{id}/disposisi', [SuratController::class, 'disposisi'])->whereNumber('id');
            Route::post('/masuk/{id}/selesai', [SuratController::class, 'selesaiMasuk'])->whereNumber('id');
            Route::get('/arsip', [SuratController::class, 'arsip']);
            Route::post('/arsip', [SuratController::class, 'simpanArsip']);
            Route::post('/arsip/{id}', [SuratController::class, 'ubahArsip'])->whereNumber('id');
            Route::delete('/arsip/{id}', [SuratController::class, 'hapusArsip'])->whereNumber('id');
            Route::get('/arsip/{id}/berkas', [SuratController::class, 'berkasArsip'])->whereNumber('id');
        });
        // Mutasi siswa (roadmap baris 41, Tahap A: mutasi keluar): operator bertugas MUTASI + admin/kepsek; persetujuan kepala sekolah
        Route::prefix('mutasi')->middleware('administrasi:MUTASI')->controller(\App\Http\Controllers\Api\MutasiController::class)->group(function () {
            Route::get('/masuk', 'masuk'); // Tahap B: ringkasan siswa pindahan (SPMB jalur Pindahan)
            Route::get('/pilihan', 'pilihan');
            Route::get('/', 'index');
            Route::get('/siswa', 'siswa');
            Route::post('/', 'store')->middleware('throttle:30,1');
            Route::put('/pengaturan', 'simpanPengaturan');
            Route::get('/{id}', 'show')->whereNumber('id');
            Route::put('/{id}', 'update')->whereNumber('id');
            Route::delete('/{id}', 'destroy')->whereNumber('id');
            Route::post('/{id}/berkas', 'unggah')->whereNumber('id')->middleware('throttle:40,1');
            Route::post('/berkas/{id}/periksa', 'periksaBerkas')->whereNumber('id');
            Route::delete('/berkas/{id}', 'hapusBerkas')->whereNumber('id');
            Route::get('/berkas/{id}', 'lihatBerkas')->whereNumber('id');
            Route::post('/{id}/perbaikan', 'perbaikan')->whereNumber('id');
            Route::post('/{id}/verifikasi', 'verifikasi')->whereNumber('id');
            Route::post('/{id}/setujui', 'setujui')->whereNumber('id');
            Route::post('/{id}/tolak', 'tolak')->whereNumber('id');
            Route::post('/{id}/batal', 'batal')->whereNumber('id');
            Route::post('/{id}/selesaikan', 'selesaikan')->whereNumber('id');
            Route::get('/{id}/cetak', 'cetak')->whereNumber('id');
            Route::get('/{id}/surat', 'surat')->whereNumber('id');
        });
        // Submodul Inventaris (Tahap E)
        Route::prefix('inventaris')->middleware('administrasi:INVENTARIS')->group(function () {
            Route::get('/pilihan', [InventarisController::class, 'pilihan']);
            Route::get('/ringkasan', [InventarisController::class, 'ringkasan']);
            Route::get('/barang', [InventarisController::class, 'barang']);
            Route::post('/barang', [InventarisController::class, 'simpanBarang']);
            Route::get('/barang/{id}', [InventarisController::class, 'detailBarang'])->whereNumber('id');
            Route::put('/barang/{id}', [InventarisController::class, 'ubahBarang'])->whereNumber('id');
            Route::post('/barang/{id}/hapus', [InventarisController::class, 'hapusBarang'])->whereNumber('id');
            Route::post('/barang/{id}/periksa', [InventarisController::class, 'periksa'])->whereNumber('id');
            Route::get('/peminjaman', [InventarisController::class, 'peminjaman']);
            Route::post('/peminjaman', [InventarisController::class, 'pinjam']);
            Route::post('/peminjaman/{id}/kembali', [InventarisController::class, 'kembali'])->whereNumber('id');
            Route::get('/stok', [InventarisController::class, 'stok']);
            Route::post('/stok', [InventarisController::class, 'simpanStok']);
            Route::get('/stok/{id}', [InventarisController::class, 'detailStok'])->whereNumber('id');
            Route::put('/stok/{id}', [InventarisController::class, 'ubahStok'])->whereNumber('id');
            Route::post('/stok/{id}/mutasi', [InventarisController::class, 'mutasi'])->whereNumber('id');
            Route::get('/pengadaan', [InventarisController::class, 'pengadaan']);
            Route::post('/pengadaan', [InventarisController::class, 'simpanPengadaan']);
            Route::put('/pengadaan/{id}', [InventarisController::class, 'ubahPengadaan'])->whereNumber('id');
            Route::delete('/pengadaan/{id}', [InventarisController::class, 'hapusPengadaan'])->whereNumber('id');
            Route::post('/pengadaan/{id}/putuskan', [InventarisController::class, 'putuskan'])->whereNumber('id');
            Route::post('/pengadaan/{id}/selesaikan', [InventarisController::class, 'selesaikan'])->whereNumber('id');
        });
    });
    // Perpustakaan (roadmap baris 40 fitur B, Tahap A): hak petugas/wali/guru dicek di controller
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('perpustakaan')->controller(\App\Http\Controllers\Api\PerpustakaanController::class)->group(function () {
        Route::get('/pilihan', 'pilihan');
        Route::get('/ringkasan', 'ringkasan');
        Route::get('/buku', 'buku');
        Route::post('/buku', 'simpanBuku');
        Route::post('/buku/impor', 'impor');
        Route::get('/buku/{id}', 'detailBuku')->whereNumber('id');
        Route::put('/buku/{id}', 'ubahBuku')->whereNumber('id');
        Route::post('/buku/{id}/aktif', 'aktifBuku')->whereNumber('id');
        Route::match(['post', 'delete'], '/buku/{id}/sampul', 'sampul')->whereNumber('id');
        Route::post('/buku/{id}/eksemplar', 'tambahEksemplar')->whereNumber('id');
        Route::put('/eksemplar/{id}', 'ubahEksemplar')->whereNumber('id');
        Route::get('/label', 'label');
        Route::post('/pindai', 'pindai');
        Route::get('/peminjam', 'cariPeminjam');
        Route::get('/peminjam/{jenis}/{id}', 'peminjam');
        Route::get('/pinjam', 'daftarPinjam');
        Route::post('/pinjam', 'pinjam');
        Route::post('/pinjam/{id}/kembali', 'kembali')->whereNumber('id');
        Route::post('/pinjam/{id}/perpanjang', 'perpanjang')->whereNumber('id');
        Route::post('/pinjam/{id}/hilang', 'hilang')->whereNumber('id');
        Route::post('/kembali', 'kembaliKode');
        Route::get('/laporan', 'laporan');
        Route::put('/aturan', 'aturan');
        Route::get('/kelas', 'kelas');
        Route::get('/saya', 'saya');
    });
    // Literasi (Perpustakaan Tahap B): rekap & pemeriksaan jurnal membaca oleh wali kelas, petugas, pengelola
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('perpustakaan/literasi')->controller(\App\Http\Controllers\Api\LiterasiController::class)->group(function () {
        Route::get('/pilihan', 'pilihan');
        Route::get('/rekap', 'rekap');
        Route::get('/jurnal', 'jurnal');
        Route::post('/periksa', 'periksa');
        Route::put('/target', 'simpanTarget');
    });
    // Poin karakter (fitur C Tahap A): semua guru mencatat; rekap untuk wali kelas & pengelola; katalog/aturan admin & kepsek
    Route::middleware('role:admin,kepsek,guru')->prefix('karakter')->controller(\App\Http\Controllers\Api\KarakterController::class)->group(function () {
        Route::get('/pilihan', 'pilihan');
        Route::get('/siswa', 'siswa');
        Route::post('/catat', 'catat')->middleware('throttle:60,1');
        Route::get('/catatan', 'catatan');
        Route::put('/catatan/{id}', 'ubah')->whereNumber('id');
        Route::delete('/catatan/{id}', 'hapus')->whereNumber('id');
        Route::get('/rekap', 'rekap');
        Route::get('/butir', 'butir');
        Route::post('/butir', 'simpanButir');
        Route::put('/butir/{id}', 'ubahButir')->whereNumber('id');
        Route::put('/aturan', 'aturan');
    });
    // UKS (fitur D Tahap A): semua guru mencatat kunjungan; petugas UKS (submodul UKS), wali kelas, pengelola; dicek di UksService
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('uks')->controller(\App\Http\Controllers\Api\UksController::class)->group(function () {
        Route::get('/pilihan', 'pilihan');
        Route::get('/siswa', 'cariSiswa');
        Route::get('/kunjungan', 'index');
        Route::post('/kunjungan', 'store')->middleware('throttle:60,1');
        Route::put('/kunjungan/{id}', 'update')->whereNumber('id');
        Route::delete('/kunjungan/{id}', 'destroy')->whereNumber('id');
        Route::post('/kunjungan/{id}/kabari', 'kabari')->whereNumber('id')->middleware('throttle:30,1');
        Route::post('/kunjungan/{id}/presensi', 'presensi')->whereNumber('id');
        Route::get('/profil', 'profilKelas');
        Route::put('/profil/{idSiswa}', 'simpanProfil');
        Route::put('/profil/{idSiswa}/periksa', 'periksaProfil');
        Route::delete('/profil/{idSiswa}', 'hapusProfil');
        Route::get('/rincian/{idSiswa}', 'rincianSiswa');
        Route::get('/rekap', 'rekap');
        // Tahap B: pemeriksaan berkala, rekap skrining, stok obat P3K
        Route::get('/pemeriksaan', [\App\Http\Controllers\Api\UksLanjutController::class, 'lembar']);
        Route::post('/pemeriksaan', [\App\Http\Controllers\Api\UksLanjutController::class, 'simpanLembar']);
        Route::delete('/pemeriksaan/{id}', [\App\Http\Controllers\Api\UksLanjutController::class, 'hapusPemeriksaan'])->whereNumber('id');
        Route::get('/skrining', [\App\Http\Controllers\Api\UksLanjutController::class, 'skrining']);
        Route::get('/obat', [\App\Http\Controllers\Api\UksLanjutController::class, 'obat']);
        Route::post('/obat', [\App\Http\Controllers\Api\UksLanjutController::class, 'simpanObat']);
        Route::put('/obat/{id}', [\App\Http\Controllers\Api\UksLanjutController::class, 'ubahObat'])->whereNumber('id');
        Route::delete('/obat/{id}', [\App\Http\Controllers\Api\UksLanjutController::class, 'hapusObat'])->whereNumber('id');
        Route::post('/obat/{id}/mutasi', [\App\Http\Controllers\Api\UksLanjutController::class, 'mutasi'])->whereNumber('id');
        Route::get('/obat/{id}/riwayat', [\App\Http\Controllers\Api\UksLanjutController::class, 'riwayat'])->whereNumber('id');
    });
    // Bimbingan & konseling (fitur C Tahap B): petugas BK (submodul BIMBINGAN), wali kelas, pengelola; dicek di BimbinganService
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('bimbingan')->controller(\App\Http\Controllers\Api\BimbinganController::class)->group(function () {
        Route::get('/pilihan', 'pilihan');
        Route::get('/siswa', 'siswa');
        Route::get('/kasus', 'index');
        Route::post('/kasus', 'store');
        Route::get('/kasus/{id}', 'show')->whereNumber('id');
        Route::put('/kasus/{id}', 'update')->whereNumber('id');
        Route::delete('/kasus/{id}', 'destroy')->whereNumber('id');
        Route::post('/kasus/{id}/sesi', 'simpanSesi')->whereNumber('id');
        Route::put('/sesi/{id}', 'ubahSesi')->whereNumber('id');
        Route::delete('/sesi/{id}', 'hapusSesi')->whereNumber('id');
        Route::post('/kasus/{id}/panggilan', 'simpanPanggilan')->whereNumber('id');
        Route::put('/panggilan/{id}', 'ubahPanggilan')->whereNumber('id');
        Route::get('/rekap', 'rekap');
    });
    // Disposisi surat untuk penerimanya (semua staf, tanpa perlu submodul Surat)
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('disposisi')->group(function () {
        Route::get('/', [SuratController::class, 'disposisiSaya']);
        Route::post('/{id}/baca', [SuratController::class, 'bacaDisposisi'])->whereNumber('id');
        Route::post('/{id}/selesai', [SuratController::class, 'selesaiDisposisi'])->whereNumber('id');
        Route::get('/{id}/berkas', [SuratController::class, 'berkasDisposisi'])->whereNumber('id');
    });
    // Dasbor pemakaian (masa pakai nyata): admin & kepala sekolah
    Route::get('/pemakaian', [PemakaianController::class, 'index'])->middleware('role:admin,kepsek');

    // ===== PORTAL SISWA & ORANG TUA =====
    Route::middleware(['role:siswa,ortu', 'portal.aktif'])->prefix('portal')->group(function () {
        Route::get('/video', [VideoBelajarController::class, 'portal']);
        Route::get('/tagihan', [KeuanganController::class, 'portal']);
    });
    // Data portal juga dibuka sebagai "dashboard pribadi siswa" untuk admin, kepsek, dan wali kelas (lihat User::siswaDashboard)
    // Rekam jejak (buku induk) siswa lintas semester: pengelola, wali kelas sekarang, siswa/orang tua sendiri
    Route::middleware('role:siswa,ortu,admin,kepsek,guru')->prefix('siswa/{id}/rekam-jejak')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\RekamJejakController::class, 'show']);
        Route::get('/nilai', [\App\Http\Controllers\Api\RekamJejakController::class, 'nilai']);
        Route::get('/jurnal', [\App\Http\Controllers\Api\RekamJejakController::class, 'jurnal']);
    });
    // E-portofolio siswa: staf (wali kelas/pengelola) langsung disetujui; siswa/orang tua menunggu tinjauan wali kelas
    Route::middleware(['role:siswa,ortu,admin,kepsek,guru', 'portal.aktif'])->group(function () {
        Route::get('/siswa/{id}/portofolio', [\App\Http\Controllers\Api\PortofolioController::class, 'siswa']);
        Route::get('/portofolio/kelas', [\App\Http\Controllers\Api\PortofolioController::class, 'kelas']);
        Route::post('/portofolio', [\App\Http\Controllers\Api\PortofolioController::class, 'store'])->middleware('throttle:40,1');
        Route::put('/portofolio/{id}', [\App\Http\Controllers\Api\PortofolioController::class, 'update'])->whereNumber('id');
        Route::post('/portofolio/{id}/tinjau', [\App\Http\Controllers\Api\PortofolioController::class, 'tinjau'])->whereNumber('id');
        Route::delete('/portofolio/{id}', [\App\Http\Controllers\Api\PortofolioController::class, 'destroy'])->whereNumber('id');
    });
    Route::middleware(['role:siswa,ortu,admin,kepsek,guru', 'portal.aktif'])->prefix('portal')->group(function () {
        Route::get('/anak', [PortalController::class, 'anak']);
        Route::get('/rapor', [PortalController::class, 'rapor']);
        Route::post('/rapor/terima', [\App\Http\Controllers\Api\RaporTerbitController::class, 'terima']);
        Route::post('/rapor/cetak', [\App\Http\Controllers\Api\RaporCetakController::class, 'catat'])->middleware('throttle:60,1');
        Route::get('/pekan', [PortalController::class, 'pekan']);
        Route::get('/pantauan-kenaikan', [\App\Http\Controllers\Api\PantauanKenaikanController::class, 'portal']);
        Route::get('/ekskul', [\App\Http\Controllers\Api\EkskulController::class, 'portal']);
        Route::get('/tugas', [\App\Http\Controllers\Api\TugasController::class, 'portal']);
        Route::post('/tugas/{id}/kirim', [\App\Http\Controllers\Api\TugasController::class, 'portalKirim'])->whereNumber('id')->middleware('throttle:40,1');
        Route::get('/literasi', [\App\Http\Controllers\Api\LiterasiController::class, 'portal']);
        Route::get('/karakter', [\App\Http\Controllers\Api\KarakterController::class, 'portal']);
        Route::get('/uks', [\App\Http\Controllers\Api\UksController::class, 'portal']);
        Route::post('/uks/profil', [\App\Http\Controllers\Api\UksController::class, 'portalProfil'])->middleware('throttle:20,1');
        // Pindah sekolah (mutasi keluar): orang tua mengajukan & mengunggah berkas; cetak permohonan/pernyataan & surat persetujuan
        Route::get('/mutasi', [\App\Http\Controllers\Api\MutasiController::class, 'portal']);
        Route::post('/mutasi', [\App\Http\Controllers\Api\MutasiController::class, 'portalAjukan'])->middleware('throttle:10,1');
        Route::put('/mutasi/{id}', [\App\Http\Controllers\Api\MutasiController::class, 'portalUbah'])->whereNumber('id');
        Route::post('/mutasi/{id}/berkas', [\App\Http\Controllers\Api\MutasiController::class, 'portalUnggah'])->whereNumber('id')->middleware('throttle:30,1');
        Route::delete('/mutasi/berkas/{id}', [\App\Http\Controllers\Api\MutasiController::class, 'portalHapusBerkas'])->whereNumber('id');
        Route::get('/mutasi/berkas/{id}', [\App\Http\Controllers\Api\MutasiController::class, 'lihatBerkas'])->whereNumber('id');
        Route::post('/mutasi/{id}/kirim-ulang', [\App\Http\Controllers\Api\MutasiController::class, 'portalKirimUlang'])->whereNumber('id');
        Route::post('/mutasi/{id}/batal', [\App\Http\Controllers\Api\MutasiController::class, 'portalBatal'])->whereNumber('id');
        Route::get('/mutasi/{id}/cetak', [\App\Http\Controllers\Api\MutasiController::class, 'cetak'])->whereNumber('id');
        Route::get('/mutasi/{id}/surat', [\App\Http\Controllers\Api\MutasiController::class, 'surat'])->whereNumber('id');
        Route::get('/literasi/buku', [\App\Http\Controllers\Api\LiterasiController::class, 'cariBuku'])->middleware('throttle:120,1');
        Route::post('/literasi', [\App\Http\Controllers\Api\LiterasiController::class, 'simpan'])->middleware('throttle:40,1');
        Route::put('/literasi/{id}', [\App\Http\Controllers\Api\LiterasiController::class, 'ubah'])->whereNumber('id');
        Route::delete('/literasi/{id}', [\App\Http\Controllers\Api\LiterasiController::class, 'hapus'])->whereNumber('id');
    });
    // Tugas/PR online: guru pengampu mapel, wali kelas, kepala sekolah, admin (dicek di TugasService::bolehKelola)
    Route::middleware('role:admin,kepsek,guru')->prefix('tugas')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\TugasController::class, 'index']);
        Route::post('/', [\App\Http\Controllers\Api\TugasController::class, 'store']);
        Route::get('/{id}', [\App\Http\Controllers\Api\TugasController::class, 'show'])->whereNumber('id');
        Route::put('/{id}', [\App\Http\Controllers\Api\TugasController::class, 'update'])->whereNumber('id');
        Route::delete('/{id}', [\App\Http\Controllers\Api\TugasController::class, 'destroy'])->whereNumber('id');
        Route::post('/{id}/lampiran', [\App\Http\Controllers\Api\TugasController::class, 'unggahLampiran'])->whereNumber('id')->middleware('throttle:60,1');
        Route::delete('/{id}/lampiran/{n}', [\App\Http\Controllers\Api\TugasController::class, 'hapusLampiran'])->whereNumber(['id', 'n']);
        Route::post('/{id}/siswa/{idSiswa}/kelas', [\App\Http\Controllers\Api\TugasController::class, 'kumpulKelas'])->whereNumber('id')->middleware('throttle:120,1');
        Route::delete('/{id}/siswa/{idSiswa}', [\App\Http\Controllers\Api\TugasController::class, 'hapusKiriman'])->whereNumber('id');
        Route::put('/{id}/siswa/{idSiswa}', [\App\Http\Controllers\Api\TugasController::class, 'nilai'])->whereNumber('id');
        Route::post('/{id}/kirim', [\App\Http\Controllers\Api\TugasController::class, 'kirim'])->whereNumber('id');
        Route::get('/beban', [\App\Http\Controllers\Api\TugasController::class, 'beban']);
        Route::get('/rekap', [\App\Http\Controllers\Api\TugasController::class, 'rekap']);
        Route::post('/{id}/siswa/{idSiswa}/ai', [\App\Http\Controllers\Api\TugasController::class, 'ai'])->whereNumber('id')->middleware('throttle:30,1');
        Route::post('/{id}/notifikasi', [\App\Http\Controllers\Api\TugasController::class, 'notifikasi'])->whereNumber('id');
    });
    // Ekstrakurikuler: semua staf melihat; pengelolaan & pengisian dicek di EkskulService (pembina, wali kelas untuk pelatih luar)
    Route::middleware('role:admin,kepsek,guru')->prefix('ekskul')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\EkskulController::class, 'index']);
        Route::post('/', [\App\Http\Controllers\Api\EkskulController::class, 'store']);
        Route::get('/{id}', [\App\Http\Controllers\Api\EkskulController::class, 'show'])->whereNumber('id');
        Route::put('/{id}', [\App\Http\Controllers\Api\EkskulController::class, 'update'])->whereNumber('id');
        Route::delete('/{id}', [\App\Http\Controllers\Api\EkskulController::class, 'destroy'])->whereNumber('id');
        Route::put('/{id}/anggota', [\App\Http\Controllers\Api\EkskulController::class, 'simpanAnggota'])->whereNumber('id');
        Route::post('/{id}/pertemuan', [\App\Http\Controllers\Api\EkskulController::class, 'simpanPertemuan'])->whereNumber('id');
        Route::delete('/pertemuan/{idPertemuan}', [\App\Http\Controllers\Api\EkskulController::class, 'hapusPertemuan'])->whereNumber('idPertemuan');
        Route::put('/{id}/nilai', [\App\Http\Controllers\Api\EkskulController::class, 'simpanNilai'])->whereNumber('id');
    });
    // Pengumuman: semua akun membaca sesuai sasaran; pembuatan & pengelolaan dicek di PengumumanService
    Route::middleware('role:admin,kepsek,guru,operator,siswa,ortu')->prefix('pengumuman')->controller(\App\Http\Controllers\Api\PengumumanController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('/belum', 'belum');
        Route::post('/', 'store')->middleware('throttle:60,1');
        Route::get('/{id}', 'show')->whereNumber('id');
        Route::put('/{id}', 'update')->whereNumber('id');
        Route::delete('/{id}', 'destroy')->whereNumber('id');
        Route::put('/{id}/arsip', 'arsip')->whereNumber('id');
        Route::put('/{id}/sematkan', 'sematkan')->whereNumber('id');
        Route::get('/{id}/rekap', 'rekap')->whereNumber('id');
        Route::get('/{id}/rekap-konfirmasi', 'rekapKonfirmasi')->whereNumber('id');
        Route::post('/{id}/konfirmasi', 'konfirmasi')->whereNumber('id')->middleware('throttle:60,1');
        Route::post('/{id}/kabari', 'kabari')->whereNumber('id')->middleware('throttle:20,1');
        Route::post('/{id}/ai', 'ai')->whereNumber('id')->middleware('throttle:20,1');
        Route::post('/{id}/lampiran', 'unggahLampiran')->whereNumber('id')->middleware('throttle:60,1');
        Route::delete('/{id}/lampiran/{n}', 'hapusLampiran')->whereNumber(['id', 'n']);
    });
    // Supervisi akademik: kepala sekolah menjadwalkan; supervisor menilai; guru mengisi pra-observasi & refleksi (dicek di SupervisiService)
    Route::middleware('role:admin,kepsek,guru')->prefix('supervisi')->controller(\App\Http\Controllers\Api\SupervisiController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::get('/sesi', 'sesi');
        Route::get('/modul', 'modul');
        Route::get('/instrumen', 'instrumen');
        Route::get('/rekap', 'rekap');
        Route::get('/riwayat', 'riwayat');
        Route::put('/tindak-lanjut/{idTl}', 'ubahTl')->whereNumber('idTl');
        Route::delete('/tindak-lanjut/{idTl}', 'hapusTl')->whereNumber('idTl');
        Route::put('/tindak-lanjut/{idTl}/status', 'statusTl')->whereNumber('idTl');
        Route::post('/{id}/tindak-lanjut', 'tambahTl')->whereNumber('id');
        Route::post('/{id}/ai', 'ai')->whereNumber('id')->middleware('throttle:20,1');
        Route::put('/instrumen/{kode}', 'simpanInstrumen')->whereIn('kode', \App\Models\SupervisiInstrumen::KODE);
        Route::get('/{id}', 'show')->whereNumber('id');
        Route::put('/{id}', 'update')->whereNumber('id');
        Route::delete('/{id}', 'destroy')->whereNumber('id');
        Route::put('/{id}/pra', 'pra')->whereNumber('id');
        Route::put('/{id}/penilaian', 'penilaian')->whereNumber('id');
        Route::post('/{id}/buka', 'buka')->whereNumber('id');
        Route::put('/{id}/refleksi', 'refleksi')->whereNumber('id');
        Route::post('/{id}/tandatangan', 'tandatangan')->whereNumber('id')->middleware('throttle:20,1');
        Route::post('/{id}/foto', 'unggahFoto')->whereNumber('id')->middleware('throttle:60,1');
        Route::get('/{id}/foto/{n}', 'foto')->whereNumber(['id', 'n']);
        Route::delete('/{id}/foto/{n}', 'hapusFoto')->whereNumber(['id', 'n']);
    });
    // Kehadiran guru & staf: presensi milik sendiri (guru, kepala sekolah, operator); pantauan, koreksi, tinjauan, rekap, aturan dicek di KehadiranStafService
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('kehadiran-staf')->controller(\App\Http\Controllers\Api\KehadiranStafController::class)->group(function () {
        Route::get('/saya', 'saya');
        Route::post('/saya', 'catatSaya')->middleware('throttle:30,1');
        Route::get('/harian', 'harian');
        Route::get('/rekap', 'rekap');
        Route::put('/catat', 'koreksi');
        Route::post('/{id}/tinjau', 'tinjau')->whereNumber('id');
        Route::get('/aturan', 'aturan');
        Route::put('/aturan', 'simpanAturan');
    });
    // Tahap B: pengajuan izin (keputusan kepala sekolah), lampiran privat, guru pengganti, rekap izin (hak dicek di IzinStafService)
    Route::middleware('role:admin,kepsek,guru,operator')->prefix('kehadiran-staf')->controller(\App\Http\Controllers\Api\IzinStafController::class)->group(function () {
        Route::get('/izin', 'index');
        Route::post('/izin', 'store')->middleware('throttle:30,1');
        Route::get('/izin-rekap', 'rekap');
        Route::get('/izin/{id}', 'show')->whereNumber('id');
        Route::post('/izin/{id}/putuskan', 'putuskan')->whereNumber('id');
        Route::post('/izin/{id}/batal', 'batal')->whereNumber('id');
        Route::get('/izin/{id}/lampiran/{n}', 'lampiran')->whereNumber(['id', 'n']);
        Route::get('/calon-pengganti/{idJadwal}', 'calon');
        Route::put('/pengganti', 'tunjuk');
        Route::delete('/pengganti/{idJadwal}', 'hapusPengganti');
    });
    // Pesan wali kelas - orang tua/siswa (akses per utas dicek di PesanService)
    Route::middleware(['role:siswa,ortu,admin,kepsek,guru', 'portal.aktif'])->prefix('pesan')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\PesanController::class, 'utas']);
        Route::get('/{id}', [\App\Http\Controllers\Api\PesanController::class, 'show']);
        Route::post('/{id}', [\App\Http\Controllers\Api\PesanController::class, 'kirim'])->middleware('throttle:30,1');
    });

    // ===== TES ONLINE SISWA (Fase 16 Tahap C) =====
    Route::middleware('role:siswa')->prefix('ujian')->group(function () {
        Route::get('/', [UjianController::class, 'index']);
        Route::get('/{id}', [UjianController::class, 'show']);
        Route::post('/{id}/mulai', [UjianController::class, 'mulai']);
        Route::put('/{id}/jawaban', [UjianController::class, 'simpan']);
        Route::post('/{id}/rekaman', [UjianController::class, 'rekam'])->middleware('throttle:30,1');
        Route::post('/{id}/selesai', [UjianController::class, 'selesai']);
    });

    // Penilaian karya & uraian berbantuan AI dengan rubrik STNKM (guru pengampu, kepala sekolah, admin; dicek di controller)
    Route::middleware('role:admin,kepsek,guru')->prefix('penilaian-karya')->group(function () {
        Route::get('/rubrik', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'rubrik']);
        Route::post('/rubrik', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'simpanRubrik']);
        Route::put('/rubrik/{id}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'simpanRubrik'])->whereNumber('id');
        Route::post('/rubrik/ai', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'rubrikAI'])->middleware('throttle:20,1');
        Route::get('/', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'index']);
        Route::post('/', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'store']);
        Route::get('/{id}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'show'])->whereNumber('id');
        Route::put('/{id}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'update'])->whereNumber('id');
        Route::delete('/{id}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'destroy'])->whereNumber('id');
        Route::post('/{id}/kirim', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'kirim'])->whereNumber('id');
        Route::post('/{id}/siswa/{idSiswa}/foto', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'unggahFoto'])->whereNumber('id')->middleware('throttle:120,1');
        Route::get('/{id}/siswa/{idSiswa}/foto/{n}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'foto'])->whereNumber(['id', 'n']);
        Route::delete('/{id}/siswa/{idSiswa}/foto/{n}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'hapusFoto'])->whereNumber(['id', 'n']);
        Route::post('/{id}/siswa/{idSiswa}/baca', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'baca'])->whereNumber('id')->middleware('throttle:40,1');
        Route::put('/{id}/siswa/{idSiswa}', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'simpanNilai'])->whereNumber('id');
        Route::post('/{id}/siswa/{idSiswa}/portofolio', [\App\Http\Controllers\Api\PenilaianKaryaController::class, 'portofolio'])->whereNumber('id');
    });

    // Gladi Tutup Semester pada salinan data (admin & kepala sekolah); berita acara disahkan kepala sekolah
    Route::middleware('role:admin,kepsek')->prefix('gladi-semester')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\GladiSemesterController::class, 'index']);
        Route::post('/', [\App\Http\Controllers\Api\GladiSemesterController::class, 'store'])->middleware('throttle:6,1');
        Route::get('/{id}', [\App\Http\Controllers\Api\GladiSemesterController::class, 'show'])->whereNumber('id');
        Route::patch('/{id}/item/{item}', [\App\Http\Controllers\Api\GladiSemesterController::class, 'tindakLanjut'])->whereNumber(['id', 'item']);
        Route::post('/{id}/sahkan', [\App\Http\Controllers\Api\GladiSemesterController::class, 'sahkan'])->whereNumber('id')->middleware('throttle:10,1');
    });

    // ===== KHUSUS ADMIN: master data inti, pengaturan sistem, akun pengguna =====
    Route::middleware('role:admin')->group(function () {
        Route::post('/settings', [SchoolSettingController::class, 'update']);
        Route::get('/settings/nisn', [SchoolSettingController::class, 'ringkasNisn']);
        // API render v1 (aplikasi luar): kunci API, riwayat job, tabel tempat peta terverifikasi
        Route::prefix('render-api')->group(function () {
            Route::get('/', [RenderApiAdminController::class, 'ringkasan']);
            Route::post('/klien', [RenderApiAdminController::class, 'buatKlien']);
            Route::patch('/klien/{id}', [RenderApiAdminController::class, 'ubahKlien'])->whereNumber('id');
            Route::delete('/klien/{id}', [RenderApiAdminController::class, 'hapusKlien'])->whereNumber('id');
            Route::delete('/job/{id}', [RenderApiAdminController::class, 'hapusJob']);
            Route::get('/tempat', [RenderApiAdminController::class, 'tempat']);
            Route::post('/tempat', [RenderApiAdminController::class, 'simpanTempat']);
            Route::put('/tempat/{id}', [RenderApiAdminController::class, 'simpanTempat'])->whereNumber('id');
            Route::delete('/tempat/{id}', [RenderApiAdminController::class, 'hapusTempat'])->whereNumber('id');
        });
        // Dokumentasi API (dibaca dari router; juga OpenAPI 3 untuk Postman/Insomnia)
        Route::get('/dokumentasi', [DokumentasiApiController::class, 'index']);
        Route::get('/dokumentasi/openapi.json', [DokumentasiApiController::class, 'openapi']);
        // Dokumen Teknis (konsep, analisis, perancangan, implementasi, pengujian) dari resources/dokumen-teknis
        Route::get('/dokumen-teknis', [DokumenTeknisController::class, 'index']);
        Route::get('/dokumen-teknis/pdf', [DokumenTeknisController::class, 'pdf'])->middleware('throttle:6,1');
        // Panduan Penilaian STNKM (Excel): parameter berlaku + data telusur satu rombel yang dianonimkan
        Route::get('/dokumen-teknis/penilaian', [\App\Http\Controllers\Api\DokumenPenilaianController::class, 'index']);
        // Situs uji coba demo.saprapor.com (Admin, situs asli): status, aktifkan/ulang (sandi sekali tampil), perpanjang, akhiri
        Route::prefix('uji-coba')->controller(\App\Http\Controllers\Api\UjiCobaController::class)->group(function () {
            Route::get('/', 'index');
            Route::post('/aktifkan', 'aktifkan')->middleware('throttle:6,1');
            Route::post('/perpanjang', 'perpanjang');
            Route::post('/akhiri', 'akhiri')->middleware('throttle:6,1');
        });

        Route::apiResource('/students', StudentController::class)->only(['store', 'update', 'destroy']);
        Route::post('/keluarga/{jenis}', [KeluargaController::class, 'store'])->whereIn('jenis', ['ortu', 'wali']);
        Route::put('/keluarga/{jenis}/{id}', [KeluargaController::class, 'update'])->whereIn('jenis', ['ortu', 'wali']);
        Route::delete('/keluarga/{jenis}/{id}', [KeluargaController::class, 'destroy'])->whereIn('jenis', ['ortu', 'wali']);
        Route::apiResource('/teachers', TeacherController::class)->only(['store', 'update', 'destroy']);
        Route::apiResource('/classes', ClassesController::class)->only(['store', 'update', 'destroy']);
        Route::put('/classes/{id}/aktif-semester', [ClassesController::class, 'aktifSemester']);
        Route::apiResource('/subjects', SubjectController::class)->only(['store', 'update', 'destroy']);
        Route::apiResource('/periodes', PeriodeController::class)->only(['store', 'update', 'destroy']);
        // Tutup Semester & kunci semester, pembagian mengajar (admin)
        Route::put('/periodes/{id}/kunci', [\App\Http\Controllers\Api\TutupSemesterController::class, 'kunci']);
        Route::get('/semester/tutup', [\App\Http\Controllers\Api\TutupSemesterController::class, 'periksa']);
        Route::post('/semester/tutup', [\App\Http\Controllers\Api\TutupSemesterController::class, 'jalankan']);
        Route::put('/pengampu', [\App\Http\Controllers\Api\PengampuController::class, 'simpan']);
        Route::apiResource('/kategori-penilaian', KategoriPenilaianController::class)->only(['store', 'update', 'destroy']);
        Route::apiResource('/mbk', MBKController::class)->only(['update', 'destroy']);
        Route::delete('/indikator/{indikator}', [IndikatorController::class, 'destroy']);
        Route::delete('/materi/{materi}', [MateriController::class, 'destroy']);

        Route::get('/users', [UserController::class, 'index']);
        Route::post('/users', [UserController::class, 'store']);
        Route::post('/users/generate', [UserController::class, 'generate']);
        Route::put('/users/{id}', [UserController::class, 'update']);
        Route::delete('/users/{id}', [UserController::class, 'destroy']);
        Route::post('/users/{id}/reset-password', [UserController::class, 'resetPassword']);
        // Pesan akses aplikasi lewat WhatsApp (jam efektif 07:30–12:00) beserta riwayatnya
        Route::get('/users/{id}/akses-wa', [KirimAksesController::class, 'show']);
        Route::post('/users/{id}/akses-wa', [KirimAksesController::class, 'siapkan'])->middleware('throttle:20,1');
        Route::post('/akses-wa/{id}/tindakan', [KirimAksesController::class, 'tindakan']);
        Route::get('/akses-wa/riwayat', [KirimAksesController::class, 'riwayat']);
    });

    // ===== STAF (ADMIN, KEPSEK, GURU) =====
    Route::middleware('role:admin,kepsek,guru')->group(function () {
        // Kenaikan kelas: wali kelas mengisi, kepala sekolah mengesahkan (dicek di controller)
        Route::get('/kenaikan', [\App\Http\Controllers\Api\KenaikanController::class, 'index']);
        Route::put('/kenaikan', [\App\Http\Controllers\Api\KenaikanController::class, 'simpan']);
        Route::post('/kenaikan/sahkan', [\App\Http\Controllers\Api\KenaikanController::class, 'sahkan']);
        // Pantauan kenaikan sepanjang tahun: wali kelas, kepala sekolah, admin (dicek di controller)
        Route::get('/pantauan-kenaikan', [\App\Http\Controllers\Api\PantauanKenaikanController::class, 'index']);
        Route::post('/pantauan-kenaikan/tindak', [\App\Http\Controllers\Api\PantauanKenaikanController::class, 'tindak']);
        // Master data: baca untuk semua staf (dropdown & halaman master kepsek)
        Route::get('/students/master-data', [StudentController::class, 'getMasterData']);
        // Pas foto siswa: admin, kepsek, atau wali kelasnya (dicek di controller)
        Route::prefix('siswa/{id}/foto')->controller(FotoSiswaController::class)->group(function () {
            Route::post('/', 'simpan');
            Route::delete('/', 'hapus');
            Route::get('/asli', 'asli');
            Route::post('/ai', 'ai')->middleware('throttle:10,1');
        });
        // Kartu pelajar berfoto & ber-QR (admin, kepsek, wali kelas)
        Route::get('/kartu-pelajar', [\App\Http\Controllers\Api\KartuSiswaController::class, 'index']);
        // Pencarian global (Ctrl+K)
        Route::get('/cari', [\App\Http\Controllers\Api\CariController::class, 'index'])->middleware('throttle:120,1');
        // Mode "Hari ini" untuk guru di HP: sesi, presensi kelas binaan, pengingat
        Route::get('/hari-ini', [\App\Http\Controllers\Api\HariIniController::class, 'index']);
        // Analitik lintas semester: pengelola & guru (dibatasi mapel diampu, dicek di controller)
        Route::get('/analitik/lintas-semester', [\App\Http\Controllers\Api\AnalitikController::class, 'index']);
        Route::post('/analitik/saran-tp', [\App\Http\Controllers\Api\AnalitikController::class, 'saranTp'])->middleware('throttle:10,1');
        // STES × Aset (PBPM): heatmap cakupan & capaian (guru: kelas diampu & binaan, dicek di layanan); Filosofi lembaga
        Route::get('/analitik/stes-aset', [\App\Http\Controllers\Api\StesAsetController::class, 'heatmap']);
        Route::get('/analitik/peta-pengetahuan', [\App\Http\Controllers\Api\StesAsetController::class, 'petaPengetahuan']);
        Route::controller(\App\Http\Controllers\Api\AtlasPapuaController::class)->prefix('atlas-papua')->group(function () {
            Route::get('/', 'index');
            Route::get('/pilihan', 'pilihan');
            Route::put('/{kode}', 'simpan')->where('kode', '[A-Za-z0-9:._ -]+')->middleware('role:admin,kepsek');
        });
        Route::get('/filosofi', [\App\Http\Controllers\Api\StesAsetController::class, 'filosofi']);
        Route::put('/filosofi', [\App\Http\Controllers\Api\StesAsetController::class, 'simpanFilosofi'])->middleware('role:admin,kepsek');
        // Peringatan dini siswa: pengelola & wali kelas (dicek di controller)
        Route::prefix('peringatan-dini')->controller(\App\Http\Controllers\Api\PeringatanDiniController::class)->group(function () {
            Route::get('/', 'index');
            Route::get('/{id}/riwayat', 'riwayat');
            Route::post('/{id}/tindak', 'tindak');
        });
        Route::apiResource('/students', StudentController::class)->only(['index']);
        Route::apiResource('/teachers', TeacherController::class)->only(['index']);
        Route::apiResource('/classes', ClassesController::class)->only(['index']);
        Route::apiResource('/subjects', SubjectController::class)->only(['index']);
        Route::apiResource('/periodes', PeriodeController::class)->only(['index']);
        Route::get('/pengampu/saya', [\App\Http\Controllers\Api\PengampuController::class, 'saya']);
        Route::apiResource('/kategori-penilaian', KategoriPenilaianController::class)->only(['index']);
        Route::get('/mbk', [MBKController::class, 'index']);
        Route::get('/materi/by-context', [MateriController::class, 'byContext']);
        Route::get('/materi', [MateriController::class, 'index']);
        Route::get('/indikator', [IndikatorController::class, 'index']);
        Route::get('/iktp/peta', [\App\Http\Controllers\Api\IktpController::class, 'peta']);

        // Nilai: guru dibatasi ke mapel yang diampu (dicek di controller)
        Route::prefix('nilai')->group(function () {
            Route::get('/', [NilaiController::class, 'index']);
            Route::get('/filters', [NilaiController::class, 'getFilters']);
            Route::get('/materi', [NilaiController::class, 'getMateriByContext']);
            Route::get('/students', [NilaiController::class, 'getStudentsWithNilai']);
            Route::get('/remedial', [NilaiController::class, 'getRemedial']);
            Route::get('/ringkasan', [NilaiController::class, 'ringkasan']);
            Route::post('/batch', [NilaiController::class, 'saveBatch']);
            Route::post('/pindah-lembar', [NilaiController::class, 'pindahLembar']);
            Route::delete('/{id}', [NilaiController::class, 'destroy']);
        });

        // Asesmen diagnostik awal semester: kognitif (lihat) & non-kognitif (diisi wali kelas/pengelola, dicek di controller)
        Route::prefix('diagnostik')->group(function () {
            Route::get('/kognitif', [DiagnostikController::class, 'kognitif']);
            Route::get('/nonkognitif', [DiagnostikController::class, 'nonkognitif']);
            Route::put('/nonkognitif', [DiagnostikController::class, 'simpanNonkognitif']);
        });

        // Rencana tindak lanjut remedial: hak akses mengikuti mapel nilai (dicek di controller)
        Route::prefix('remedial')->group(function () {
            Route::post('/', [RemedialController::class, 'store']);
            Route::post('/notifikasi', [RemedialController::class, 'notifikasi']);
            Route::put('/{id}', [RemedialController::class, 'update']);
            Route::delete('/{id}', [RemedialController::class, 'destroy']);
            Route::post('/{id}/bukti', [RemedialController::class, 'simpanBukti']);
            Route::delete('/{id}/bukti', [RemedialController::class, 'hapusBukti']);
        });

        // Foto/video yang disisipkan di editor catatan (pembinaan, catatan progres)
        Route::post('/lampiran', [\App\Http\Controllers\Api\LampiranController::class, 'store']);

        // Jurnal: semua kelas; guru hanya mengubah/menghapus catatan miliknya
        Route::prefix('jurnal')->group(function () {
            Route::get('/', [JurnalController::class, 'index']);
            Route::post('/analyze', [JurnalController::class, 'analyze']);
            Route::post('/store', [JurnalController::class, 'store']);
            Route::post('/import', [JurnalController::class, 'importBatch']);
            Route::put('/{id}', [JurnalController::class, 'update']);
            Route::patch('/{id}/sensitif', [JurnalController::class, 'tandaiSensitif']);
            Route::get('/{id}/riwayat', [JurnalController::class, 'riwayat']);
            Route::delete('/{id}', [JurnalController::class, 'destroy']);
        });

        Route::prefix('presensi')->group(function () {
            Route::get('/', [PresensiController::class, 'index']);
            Route::post('/batch', [PresensiController::class, 'saveBatch']);
            Route::delete('/tanggal', [PresensiController::class, 'hapusTanggal']);
            // Presensi per mapel oleh guru mapel (rapor tetap memakai presensi harian)
            Route::get('/mapel', [PresensiController::class, 'mapel']);
            Route::post('/mapel', [PresensiController::class, 'simpanMapel']);
            // Pembinaan siswa yang kehadirannya perlu perhatian
            Route::get('/pembinaan', [PembinaanPresensiController::class, 'index']);
            Route::get('/pembinaan/konteks', [PembinaanPresensiController::class, 'konteks']);
            Route::post('/pembinaan/ai', [PembinaanPresensiController::class, 'ai']);
            Route::get('/pembinaan/{id}', [PembinaanPresensiController::class, 'detail']);
            Route::post('/pembinaan/{id}/progres', [PembinaanPresensiController::class, 'progres']);
            Route::post('/pembinaan', [PembinaanPresensiController::class, 'store']);
            Route::put('/pembinaan/{id}', [PembinaanPresensiController::class, 'update']);
            Route::patch('/pembinaan/{id}/status', [PembinaanPresensiController::class, 'status']);
            Route::post('/pembinaan/{id}/jurnal', [PembinaanPresensiController::class, 'tautJurnal']);
            Route::delete('/pembinaan/{id}', [PembinaanPresensiController::class, 'destroy']);
        });

        // P5 & rapor: guru hanya kelas binaan (wali kelas)
        Route::prefix('p5')->group(function () {
            Route::get('/', [P5Controller::class, 'index']);
            Route::post('/proyek', [P5Controller::class, 'storeProyek']);
            Route::put('/proyek/{id}', [P5Controller::class, 'updateProyek']);
            Route::delete('/proyek/{id}', [P5Controller::class, 'destroyProyek']);
            Route::post('/catatan', [P5Controller::class, 'saveCatatan']);
            Route::post('/catatan/generate', [P5Controller::class, 'generateCatatan']);
            Route::post('/hitung', [P5Controller::class, 'hitung']);
            Route::put('/nilai/{id}', [P5Controller::class, 'updateNilai']);
        });
        Route::prefix('rapor')->group(function () {
            Route::get('/data', [RaporController::class, 'data']);
            Route::get('/rekap-penilaian', [RaporController::class, 'rekapPenilaian']);
            // Pengaturan rapor resmi per semester (tanggal, kalkulasi, kokurikuler); ditetapkan kepsek/admin (dicek di controller)
            Route::get('/pengaturan', [\App\Http\Controllers\Api\PengaturanRaporController::class, 'show']);
            Route::put('/pengaturan/{idPeriode}', [\App\Http\Controllers\Api\PengaturanRaporController::class, 'simpan']);
            Route::post('/catatan-wali', [RaporController::class, 'simpanCatatanWali']);
            Route::post('/catatan-wali/generate', [RaporController::class, 'generateCatatanWali']);
            // Rapor resmi: terbit (kode QR + tanda tangan elektronik wali), pengesahan kepala sekolah
            Route::get('/terbit', [\App\Http\Controllers\Api\RaporTerbitController::class, 'index']);
            Route::post('/terbit', [\App\Http\Controllers\Api\RaporTerbitController::class, 'terbitkan']);
            Route::post('/terbit/sahkan', [\App\Http\Controllers\Api\RaporTerbitController::class, 'sahkan']);
            // Batalkan tanda terima orang tua (kepala sekolah/admin, dengan alasan; tercatat di log aktivitas)
            Route::post('/terbit/batal-terima', [\App\Http\Controllers\Api\RaporTerbitController::class, 'batalTerima']);
            // Riwayat cetak rapor per siswa (dibuka untuk dicetak / disimpan PDF)
            Route::get('/cetak', [\App\Http\Controllers\Api\RaporCetakController::class, 'index']);
            Route::get('/cetak/ringkas', [\App\Http\Controllers\Api\RaporCetakController::class, 'ringkas']);
            Route::post('/cetak', [\App\Http\Controllers\Api\RaporCetakController::class, 'catat'])->middleware('throttle:60,1');
        });

        // Mapel gabungan (mis. PJOK): lembar verifikasi materi sumber & nilai proses; centang oleh kepsek/admin (dicek di controller)
        Route::prefix('mapel-gabungan')->controller(\App\Http\Controllers\Api\MapelGabunganController::class)->group(function () {
            Route::get('/', 'index');
            Route::get('/{id}/materi', 'materi');
            Route::put('/{id}/materi', 'simpan');
            Route::get('/{id}/nilai', 'nilai');
        });

        // Jadwal: guru membuat & mengubah jadwal miliknya sendiri
        Route::prefix('jadwal')->group(function () {
            Route::get('/', [JadwalController::class, 'index']);
            Route::get('/referensi', [JadwalController::class, 'referensi']);
            Route::get('/perangkat', [JadwalController::class, 'perangkat']);
            Route::get('/rencana-hari', [JadwalController::class, 'rencanaHari']);
            // Paket jadwal dari Promes: pola jam mingguan + ATP -> seluruh sesi semester, ditinjau lalu diaktifkan
            Route::get('/paket/referensi', [JadwalPaketController::class, 'referensi']);
            Route::post('/paket/pratinjau', [JadwalPaketController::class, 'pratinjau']);
            Route::post('/paket/aktifkan', [JadwalPaketController::class, 'aktifkan']);
            Route::get('/{id}/rencana', [JadwalController::class, 'rencana']);
            Route::get('/{id}', [JadwalController::class, 'show']);
            Route::post('/', [JadwalController::class, 'store']);
            Route::put('/{id}', [JadwalController::class, 'update']);
            Route::patch('/{id}/geser', [JadwalController::class, 'geser']);
            Route::patch('/{id}/status', [JadwalController::class, 'status']);
            Route::delete('/{id}', [JadwalController::class, 'destroy']);
        });
        Route::get('/ruangan', [RuanganController::class, 'index']);

        // Bank soal & kisi-kisi (Fase 16): guru untuk mapel yang diampu, persetujuan oleh kepala sekolah (dicek di controller)
        Route::prefix('bank-soal')->group(function () {
            Route::get('/', [BankSoalController::class, 'index']);
            Route::get('/referensi', [BankSoalController::class, 'referensi']);
            Route::post('/', [BankSoalController::class, 'store']);
            Route::post('/ajukan', [BankSoalController::class, 'ajukan']);
            Route::post('/setujui', [BankSoalController::class, 'setujui']);
            Route::post('/revisi', [BankSoalController::class, 'revisi']);
            Route::post('/ai/draf', [BankSoalController::class, 'drafAI']);
            Route::get('/cakupan', [BankSoalController::class, 'cakupan']);
            Route::get('/kembar', [BankSoalController::class, 'kembar']);
            Route::post('/{id}/varian', [BankSoalController::class, 'varianAI'])->middleware('throttle:20,1');
            Route::post('/ai/dari-riset', [BankSoalController::class, 'drafDariRiset'])->middleware('throttle:10,1');
            Route::post('/impor', [BankSoalController::class, 'impor']);
            Route::post('/gambar', [BankSoalController::class, 'unggahGambar']);
            Route::post('/ai/gambar', [BankSoalController::class, 'gambarAI'])->middleware('throttle:20,1');
            Route::get('/{id}', [BankSoalController::class, 'show']);
            Route::put('/{id}', [BankSoalController::class, 'update']);
            Route::delete('/{id}', [BankSoalController::class, 'destroy']);
            Route::post('/{id}/tarik', [BankSoalController::class, 'tarik']);
        });
        // Stimulus AKM bersama (CBT Tahap B): satu bacaan/tabel untuk beberapa soal
        Route::apiResource('/stimulus', StimulusController::class)->parameters(['stimulus' => 'id']);
        Route::apiResource('/kisi-kisi', KisiKisiController::class)->parameters(['kisi-kisi' => 'id']);
        // Paket soal (Fase 16 Tahap B): naskah, koreksi, kirim nilai ke Input Nilai, analisis butir
        Route::prefix('paket-soal')->group(function () {
            Route::get('/', [PaketSoalController::class, 'index']);
            Route::post('/', [PaketSoalController::class, 'store']);
            Route::get('/{id}', [PaketSoalController::class, 'show']);
            Route::put('/{id}', [PaketSoalController::class, 'update']);
            Route::delete('/{id}', [PaketSoalController::class, 'destroy']);
            Route::post('/{id}/butir', [PaketSoalController::class, 'tambahButir']);
            Route::put('/{id}/butir', [PaketSoalController::class, 'aturButir']);
            Route::delete('/{id}/butir/{idButir}', [PaketSoalController::class, 'hapusButir'])->whereNumber('idButir');
            Route::post('/{id}/isi-kisi', [PaketSoalController::class, 'isiDariKisi']);
            Route::get('/{id}/jawaban', [PaketSoalController::class, 'jawaban']);
            Route::put('/{id}/jawaban', [PaketSoalController::class, 'simpanJawaban']);
            Route::delete('/{id}/jawaban/{idSiswa}', [PaketSoalController::class, 'hapusJawaban']);
            Route::post('/{id}/jawaban/{idSiswa}/foto', [PaketSoalController::class, 'unggahFoto']);
            Route::delete('/{id}/jawaban/{idSiswa}/foto', [PaketSoalController::class, 'hapusFoto']);
            Route::post('/{id}/jawaban/{idSiswa}/baca', [PaketSoalController::class, 'bacaFoto']);
            Route::post('/{id}/jawaban/{idSiswa}/nilai-ai', [PaketSoalController::class, 'nilaiUraianAI']);
            Route::post('/{id}/kirim-nilai', [PaketSoalController::class, 'kirimNilai']);
            Route::get('/{id}/analisis', [PaketSoalController::class, 'analisis']);
            Route::put('/{id}/online', [PaketSoalController::class, 'aturOnline']);
            Route::get('/{id}/pantau', [PaketSoalController::class, 'pantau']);
            Route::get('/{id}/kartu-langsung', [PaketSoalController::class, 'kartuLangsung']);
            Route::put('/{id}/kartu-langsung', [PaketSoalController::class, 'kirimKartuLangsung']);
            Route::post('/{id}/jawaban/{idSiswa}/akhiri', [PaketSoalController::class, 'akhiriSesi']);
        });
        // Sesi ujian CBT (Tahap A): satu paket untuk beberapa kelas, token sesi, pantau pengawas, kartu peserta (hak akses dicek di controller)
        Route::prefix('sesi-ujian')->group(function () {
            Route::get('/', [SesiUjianController::class, 'index']);
            Route::get('/referensi', [SesiUjianController::class, 'referensi']);
            Route::post('/', [SesiUjianController::class, 'store']);
            Route::get('/{id}', [SesiUjianController::class, 'show']);
            Route::put('/{id}', [SesiUjianController::class, 'update']);
            Route::delete('/{id}', [SesiUjianController::class, 'destroy']);
            Route::get('/{id}/pantau', [SesiUjianController::class, 'pantau']);
            Route::get('/{id}/kartu', [SesiUjianController::class, 'kartu']);
            Route::get('/{id}/siswa/{idSiswa}/log', [SesiUjianController::class, 'log']);
            Route::post('/{id}/siswa/{idSiswa}/izinkan', [SesiUjianController::class, 'izinkan']);
            Route::post('/{id}/siswa/{idSiswa}/akhiri', [SesiUjianController::class, 'akhiri']);
        });
        // Video Belajar (Fase 19): pustaka video, tautan ke modul ajar & jadwal, persetujuan kepala sekolah (dicek di controller)
        Route::prefix('video-belajar')->group(function () {
            Route::get('/', [VideoBelajarController::class, 'index']);
            Route::post('/', [VideoBelajarController::class, 'store'])->middleware('throttle:20,1');
            Route::get('/tautan', [VideoBelajarController::class, 'tautan']);
            Route::get('/suara', [VideoBelajarController::class, 'suara']);
            Route::post('/templat', [VideoBelajarController::class, 'dariTemplat'])->middleware('throttle:20,1');
            Route::get('/studio', [VideoBelajarController::class, 'studio']);
            Route::put('/studio', [VideoBelajarController::class, 'aturStudio']);
            Route::post('/aset', [VideoBelajarController::class, 'aset'])->middleware('throttle:60,1');
            Route::get('/aset', [VideoBelajarController::class, 'daftarAset']);
            Route::patch('/aset/{id}', [VideoBelajarController::class, 'ubahAset'])->whereNumber('id');
            // Impor desain Canva (E3)
            Route::get('/canva', [CanvaController::class, 'status']);
            Route::post('/canva/sambung', [CanvaController::class, 'sambung'])->middleware('throttle:10,1');
            Route::delete('/canva/sambung', [CanvaController::class, 'putuskan']);
            Route::get('/canva/desain', [CanvaController::class, 'desain'])->middleware('throttle:60,1');
            Route::post('/canva/impor', [CanvaController::class, 'impor'])->middleware('throttle:15,1');
            Route::get('/templat-studio', [VideoBelajarController::class, 'daftarTemplatStudio']);
            Route::post('/papan-cerita', [VideoBelajarController::class, 'papanCerita'])->middleware('throttle:20,1');
            Route::post('/terapkan-gaya', [VideoBelajarController::class, 'terapkanGaya'])->middleware('throttle:60,1');
            Route::post('/templat-studio', [VideoBelajarController::class, 'simpanTemplatStudio']);
            Route::put('/templat-studio/{id}', [VideoBelajarController::class, 'simpanTemplatStudio']);
            Route::delete('/templat-studio/{id}', [VideoBelajarController::class, 'hapusTemplatStudio']);
            Route::post('/{id}/render', [VideoBelajarController::class, 'renderUlang'])->middleware('throttle:20,1');
            Route::post('/tautan', [VideoBelajarController::class, 'tautkan']);
            Route::delete('/tautan/{id}', [VideoBelajarController::class, 'lepas'])->whereNumber('id');
            Route::get('/{id}', [VideoBelajarController::class, 'show']);
            Route::post('/{id}', [VideoBelajarController::class, 'update']); // multipart (berkas pengganti)
            Route::delete('/{id}', [VideoBelajarController::class, 'destroy']);
            Route::post('/{id}/ajukan', [VideoBelajarController::class, 'ajukan']);
            Route::post('/{id}/setujui', [VideoBelajarController::class, 'setujui']);
            Route::post('/{id}/revisi', [VideoBelajarController::class, 'revisi']);
        });
        // Pustaka dokumen resmi untuk AI: admin & kepsek langsung aktif; guru (bila diizinkan admin) disetujui kepala sekolah
        Route::prefix('dokumen-rujukan')->group(function () {
            Route::get('/', [DokumenRujukanController::class, 'index']);
            Route::post('/', [DokumenRujukanController::class, 'store'])->middleware('throttle:30,1');
            Route::put('/pengaturan', [DokumenRujukanController::class, 'pengaturan']);
            Route::post('/cari', [DokumenRujukanController::class, 'cari']);
            // Impor Google Drive (Picker, izin drive.file; token Google tidak disimpan)
            Route::get('/drive/konfig', [\App\Http\Controllers\Api\DriveDokumenController::class, 'konfig']);
            Route::put('/drive/konfig', [\App\Http\Controllers\Api\DriveDokumenController::class, 'simpanKonfig']);
            Route::post('/drive/impor', [\App\Http\Controllers\Api\DriveDokumenController::class, 'impor'])->middleware('throttle:20,1');
            Route::post('/drive/perbarui', [\App\Http\Controllers\Api\DriveDokumenController::class, 'perbarui'])->middleware('throttle:10,1');
            Route::get('/{id}', [DokumenRujukanController::class, 'show']);
            Route::get('/{id}/unduh', [DokumenRujukanController::class, 'unduh']);
            Route::put('/{id}', [DokumenRujukanController::class, 'update']);
            Route::post('/{id}/perbarui', [DokumenRujukanController::class, 'perbarui'])->middleware('throttle:30,1');
            Route::post('/{id}/setujui', [DokumenRujukanController::class, 'setujui']);
            Route::post('/{id}/tolak', [DokumenRujukanController::class, 'tolak']);
            Route::post('/{id}/aktifkan', [DokumenRujukanController::class, 'aktifkan']);
            Route::post('/{id}/baca-ulang', [DokumenRujukanController::class, 'bacaUlang']);
            Route::post('/{id}/analisis', [DokumenRujukanController::class, 'analisis'])->middleware('throttle:20,1');
            // Notebook AI (Fase 23): riset per dokumen & tanya-jawab dengan rujukan bagian
            Route::get('/{id}/riset', [\App\Http\Controllers\Api\RisetDokumenController::class, 'index']);
            Route::post('/{id}/riset', [\App\Http\Controllers\Api\RisetDokumenController::class, 'riset'])->middleware('throttle:10,1');
            Route::post('/{id}/tanya', [\App\Http\Controllers\Api\RisetDokumenController::class, 'tanya'])->middleware('throttle:20,1');
            Route::delete('/{id}/riset/{idRiset}', [\App\Http\Controllers\Api\RisetDokumenController::class, 'hapus'])->whereNumber('idRiset');
            Route::delete('/{id}', [DokumenRujukanController::class, 'destroy']);
        });
        // Notebook riset beberapa dokumen (Fase 23 Tahap B): pribadi per akun; catatan menjadi bahan Jadikan…
        Route::prefix('notebook')->controller(\App\Http\Controllers\Api\NotebookController::class)->group(function () {
            Route::get('/', 'index');
            Route::post('/', 'store');
            Route::get('/catatan', 'semuaCatatan');
            Route::get('/{id}', 'show')->whereNumber('id');
            Route::put('/{id}', 'update')->whereNumber('id');
            Route::delete('/{id}', 'destroy')->whereNumber('id');
            Route::post('/{id}/tanya', 'tanya')->whereNumber('id')->middleware('throttle:20,1');
            Route::post('/{id}/catatan', 'simpanCatatan')->whereNumber('id');
            Route::put('/{id}/catatan/{idCatatan}', 'simpanCatatan')->whereNumber(['id', 'idCatatan']);
            Route::delete('/{id}/catatan/{idCatatan}', 'hapusCatatan')->whereNumber(['id', 'idCatatan']);
        });
        // Asisten AI (roadmap baris 43): chat Claude pribadi; kepala sekolah/admin hanya melihat pemakaian & biaya
        Route::prefix('asisten')->controller(\App\Http\Controllers\Api\AsistenController::class)->group(function () {
            Route::get('/', 'index');
            Route::post('/kirim', 'kirim')->middleware('throttle:20,1');
            Route::get('/pemakaian', 'pemakaian')->middleware('role:admin,kepsek');
            Route::put('/pengaturan', 'simpanPengaturan')->middleware('role:admin,kepsek');
            Route::get('/lampiran/{idPesan}/{n}', 'lampiran')->whereNumber(['idPesan', 'n']);
            Route::post('/pesan/{idPesan}/notebook', 'keNotebook')->whereNumber('idPesan');
            Route::get('/{id}', 'show')->whereNumber('id');
            Route::put('/{id}', 'update')->whereNumber('id');
            Route::delete('/{id}', 'destroy')->whereNumber('id');
        });
        // Akses MCP SAPrapor (Tahap D): kepala sekolah/admin menunjuk satu pengguna; pengguna itu mengunduh kamus samaran
        Route::prefix('asisten/mcp')->controller(\App\Http\Controllers\Api\McpController::class)->group(function () {
            Route::get('/', 'status')->middleware('role:admin,kepsek');
            Route::post('/', 'tunjuk')->middleware('role:admin,kepsek');
            Route::delete('/', 'cabut')->middleware('role:admin,kepsek');
            Route::get('/kamus', 'kamus');
        });
        // Prota & Promes (Fase 20): rencana dari ATP, realisasi dari jadwal
        Route::prefix('program-ajar')->group(function () {
            Route::get('/referensi', [ProgramAjarController::class, 'referensi']);
            Route::get('/promes', [ProgramAjarController::class, 'promes']);
            Route::get('/prota', [ProgramAjarController::class, 'prota']);
            Route::put('/kalender/{id}', [ProgramAjarController::class, 'simpanKalender'])->middleware('role:admin,kepsek');
        });
        // Perangkat ajar (Fase 17): CP & ATP; guru untuk mapel diampu, persetujuan ATP oleh kepala sekolah (dicek di controller)
        Route::prefix('perangkat-ajar')->group(function () {
            Route::get('/referensi', [PerangkatAjarController::class, 'referensi']);
            Route::get('/cp', [PerangkatAjarController::class, 'daftarCp']);
            Route::post('/cp', [PerangkatAjarController::class, 'simpanCp']);
            Route::post('/cp/pecah', [PerangkatAjarController::class, 'pecahCp']);
            Route::post('/cp/susun', [PerangkatAjarController::class, 'susunCp']);
            Route::get('/cp/dokumen/{id}/bagian', [PerangkatAjarController::class, 'bagianCpDokumen']);
            Route::post('/cp/dari-dokumen', [PerangkatAjarController::class, 'cpDariDokumen'])->middleware('throttle:10,1');
            Route::post('/cp/banyak', [PerangkatAjarController::class, 'simpanBanyakCp']);
            Route::put('/cp/{id}', [PerangkatAjarController::class, 'simpanCp']);
            Route::delete('/cp/{id}', [PerangkatAjarController::class, 'hapusCp']);
            Route::get('/atp', [PerangkatAjarController::class, 'daftarAtp']);
            Route::post('/atp', [PerangkatAjarController::class, 'simpanAtp']);
            Route::get('/atp/{id}', [PerangkatAjarController::class, 'lihatAtp']);
            Route::put('/atp/{id}', [PerangkatAjarController::class, 'simpanAtp']);
            Route::delete('/atp/{id}', [PerangkatAjarController::class, 'hapusAtp']);
            Route::post('/atp/{id}/ai', [PerangkatAjarController::class, 'susunAtpAI']);
            Route::post('/atp/{id}/ajukan', [PerangkatAjarController::class, 'ajukanAtp']);
            Route::post('/atp/{id}/tarik', [PerangkatAjarController::class, 'tarikAtp']);
            Route::post('/atp/{id}/setujui', [PerangkatAjarController::class, 'setujuiAtp']);
            Route::post('/atp/{id}/revisi', [PerangkatAjarController::class, 'revisiAtp']);
            Route::get('/modul', [ModulAjarController::class, 'index']);
            Route::post('/modul', [ModulAjarController::class, 'simpan']);
            Route::get('/modul/{id}', [ModulAjarController::class, 'show']);
            Route::put('/modul/{id}', [ModulAjarController::class, 'simpan']);
            Route::delete('/modul/{id}', [ModulAjarController::class, 'destroy']);
            Route::get('/modul/{id}/paket', [ModulAjarController::class, 'pilihanPaket']);
            Route::post('/modul/{id}/ai', [ModulAjarController::class, 'susunAI']);
            Route::post('/modul/{id}/ajukan', [ModulAjarController::class, 'ajukan']);
            Route::post('/modul/{id}/tarik', [ModulAjarController::class, 'tarik']);
            Route::post('/modul/{id}/setujui', [ModulAjarController::class, 'setujui']);
            Route::post('/modul/{id}/revisi', [ModulAjarController::class, 'revisi']);
            // Peta Tema / spider web kurikulum PBPM (lintas mapel; persetujuan kepala sekolah dicek di controller)
            Route::get('/tema/referensi', [PetaTemaController::class, 'referensi']);
            Route::get('/tema/high-level', [PetaTemaController::class, 'highLevel']);
            Route::post('/tema/high-level', [PetaTemaController::class, 'tambahHighLevel']);
            Route::get('/tema/keselarasan-nasional', [PetaTemaController::class, 'keselarasanNasional']);
            Route::get('/tema/dari-catatan/{idCatatan}', [PetaTemaController::class, 'saranCatatan'])->whereNumber('idCatatan');
            Route::get('/tema', [PetaTemaController::class, 'index']);
            Route::post('/tema', [PetaTemaController::class, 'simpan']);
            Route::get('/tema/{id}', [PetaTemaController::class, 'show']);
            Route::put('/tema/{id}', [PetaTemaController::class, 'simpan']);
            Route::delete('/tema/{id}', [PetaTemaController::class, 'destroy']);
            Route::post('/tema/{id}/ai', [PetaTemaController::class, 'susunAI']);
            Route::post('/tema/{id}/perdalam-ai', [PetaTemaController::class, 'perdalamAI']);
            Route::get('/tema/{id}/pola-jadwal', [PetaTemaController::class, 'polaJadwal']);
            Route::post('/tema/{id}/pola-ai', [PetaTemaController::class, 'polaAI']);
            Route::post('/tema/{id}/slot', [PetaTemaController::class, 'slot']);
            Route::post('/tema/{id}/tetapkan', [PetaTemaController::class, 'tetapkan']);
            Route::get('/tema/{id}/jadwal', [PetaTemaController::class, 'jadwalPratinjau']);
            Route::post('/tema/{id}/jadwal', [PetaTemaController::class, 'buatJadwal']);
            Route::get('/tema/{id}/cek', [PetaTemaController::class, 'cek']);
            Route::post('/tema/{id}/buka-kunci', [PetaTemaController::class, 'bukaKunci']);
            Route::post('/tema/{id}/ajukan', [PetaTemaController::class, 'ajukan']);
            Route::post('/tema/{id}/tarik', [PetaTemaController::class, 'tarik']);
            Route::post('/tema/{id}/setujui', [PetaTemaController::class, 'setujui']);
            Route::post('/tema/{id}/revisi', [PetaTemaController::class, 'revisi']);
        });

        Route::get('/dashboard', [DashboardController::class, 'index']);
        Route::get('/laporan/stnkm', [LaporanController::class, 'stnkm']);
        Route::get('/laporan/stnkm/siswa', [LaporanController::class, 'stnkmSiswa']);
        Route::controller(TrenStnkmController::class)->prefix('laporan/stnkm/tren')->group(function () {
            Route::get('/', 'index');
            Route::get('/profil', 'profil');
            Route::post('/analisis', 'analisis')->middleware('throttle:10,1');
            Route::get('/catatan', 'catatan');
            Route::post('/catatan', 'simpan');
            Route::delete('/catatan/{id}', 'hapus')->whereNumber('id');
        });
        Route::post('/whatsapp', [WhatsAppController::class, 'kirim']);
    });

    // ===== PENYUSUN REFERENSI PENILAIAN (ADMIN & GURU; KEPSEK LIHAT SAJA) =====
    // Guru dibatasi ke mapel yang diampu (dicek di controller); ubah/hapus aktivitas, hapus materi & indikator khusus admin
    Route::middleware('role:admin,guru')->group(function () {
        Route::post('/mbk', [MBKController::class, 'store']);
        Route::post('/materi', [MateriController::class, 'store']);
        Route::put('/materi/{materi}', [MateriController::class, 'update']);
        Route::post('/materi/rujukan-tp', [MateriController::class, 'rujukanTp']);
        Route::post('/materi/asisten-ai', [MateriController::class, 'asistenAI'])->middleware('throttle:20,1');
        Route::post('/indikator', [IndikatorController::class, 'store']);
        Route::put('/indikator/{indikator}', [IndikatorController::class, 'update']);
        Route::post('/iktp/rapikan', [\App\Http\Controllers\Api\IktpController::class, 'rapikan']);
    });

    // ===== PENGELOLA AKADEMIK (ADMIN & KEPSEK) =====
    Route::middleware('role:admin,kepsek')->group(function () {
        Route::get('/keluarga', [KeluargaController::class, 'index']);
        Route::apiResource('/ruangan', RuanganController::class)->only(['store', 'update', 'destroy']);
    });
});
