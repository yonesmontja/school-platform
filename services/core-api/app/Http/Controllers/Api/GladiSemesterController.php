<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GladiSemester;
use App\Models\GladiSemesterItem;
use App\Models\MasterPeriode;
use App\Services\AuditTrail;
use App\Services\TteService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Menu Gladi Tutup Semester (admin & kepala sekolah): antrekan gladi pada salinan database, pantau kemajuannya, baca
 * setiap pemeriksaan/temuan, catat tindak lanjut, dan sahkan berita acaranya (kepala sekolah, PIN tanda tangan).
 */
class GladiSemesterController extends Controller
{
    public function index()
    {
        $aktif = MasterPeriode::where('status_aktif', 'AKTIF')->first();
        $usulan = $aktif ? (app(TutupSemesterController::class)->periksa()->getData(true)['usulan'] ?? null) : null;
        $tujuan = $usulan && !empty($usulan['id_periode']) ? MasterPeriode::find($usulan['id_periode']) : null;
        $daftar = GladiSemester::latest('id')->limit(30)->get(['id', 'kode', 'id_periode_asal', 'label_asal', 'label_tujuan', 'status', 'tahap',
            'jumlah_ok', 'jumlah_gagal', 'jumlah_perhatian', 'nama_user', 'peran', 'mulai_pada', 'selesai_pada', 'durasi_detik', 'id_tte', 'created_at']);
        $belum = GladiSemesterItem::whereIn('id_gladi', $daftar->pluck('id'))->where('tindak_lanjut', 'BELUM')->selectRaw('id_gladi, count(*) n')->groupBy('id_gladi')->pluck('n', 'id_gladi');
        return response()->json([
            'aktif' => $aktif?->only(['id_periode', 'tahun_ajaran', 'semester', 'tanggal_mulai', 'tanggal_selesai']),
            'usulan' => $usulan ? $usulan + ['tanggal_mulai' => $tujuan?->tanggal_mulai?->toDateString(), 'tanggal_selesai' => $tujuan?->tanggal_selesai?->toDateString()] : null,
            'data' => $daftar->map(fn($g) => $g->toArray() + ['belum_ditindaklanjuti' => (int) ($belum[$g->id] ?? 0)]),
        ]);
    }

    public function store(Request $request)
    {
        $v = $request->validate([
            'tanggal_mulai' => 'nullable|date_format:Y-m-d',
            'tanggal_selesai' => 'nullable|date_format:Y-m-d|after:tanggal_mulai',
            'salin_jadwal' => 'nullable|boolean',
        ]);
        $aktif = MasterPeriode::where('status_aktif', 'AKTIF')->first();
        abort_unless($aktif, 422, 'Belum ada semester aktif.');
        abort_if(GladiSemester::whereIn('status', ['ANTRE', 'BERJALAN'])->exists(), 409, 'Masih ada gladi yang berjalan. Tunggu sampai selesai.');
        $u = $request->user();
        do { $kode = 'GL' . strtoupper(Str::random(8)); } while (GladiSemester::where('kode', $kode)->exists());
        $g = GladiSemester::create([
            'kode' => $kode, 'id_periode_asal' => $aktif->id_periode, 'label_asal' => "{$aktif->tahun_ajaran} {$aktif->semester}",
            'opsi' => ['tanggal_mulai' => $v['tanggal_mulai'] ?? null, 'tanggal_selesai' => $v['tanggal_selesai'] ?? null, 'salin_jadwal' => (bool) ($v['salin_jadwal'] ?? true)],
            'status' => 'ANTRE', 'id_user' => $u->id, 'nama_user' => $u->name, 'peran' => $u->role,
        ]);
        AuditTrail::catat(['aksi' => 'GLADI_SEMESTER', 'kategori' => 'TAMBAH', 'modul' => 'Semester',
            'deskripsi' => "Menjalankan gladi Tutup Semester {$g->label_asal} (kode {$g->kode}) pada salinan data", 'meta' => ['id' => $g->id, 'opsi' => $g->opsi]]);
        // Langsung dijalankan di latar belakang; scheduler setiap menit menjadi cadangan
        // PHPUnit di konsol tidak memicu proses latar; API tes e2e (APP_ENV=testing lewat HTTP) tetap memicunya
        if (!(app()->runningInConsole() && app()->runningUnitTests())) $this->jalankanLatar();
        return response()->json(['message' => 'Gladi diantrekan. Prosesnya 1-3 menit; halaman ini memperbarui kemajuannya.', 'data' => $g], 201);
    }

    /**
     * Jalankan antrean di proses latar belakang. `artisan serve` hanya meneruskan sebagian variabel lingkungan, jadi
     * koneksi database yang sedang dipakai diteruskan eksplisit (selain itu proses membaca .env, yang bisa berbeda).
     * Diteruskan sebagai lingkungan proses, bukan di baris perintah, agar kata sandi database tidak terlihat lewat `ps`.
     */
    private function jalankanLatar(): void
    {
        $c = config('database.connections.' . config('database.default'));
        $env = ['DB_CONNECTION' => config('database.default'), 'DB_HOST' => $c['host'] ?? '', 'DB_PORT' => $c['port'] ?? '', 'DB_DATABASE' => $c['database'] ?? '',
            'DB_USERNAME' => $c['username'] ?? '', 'DB_PASSWORD' => $c['password'] ?? '', 'APP_ENV' => app()->environment()];
        $env = array_map('strval', $env + getenv());
        $p = proc_open(['sh', '-c', 'nohup php artisan semester:gladi-antrean > /dev/null 2>&1 &'],
            [0 => ['file', '/dev/null', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipa, base_path(), $env);
        if (is_resource($p)) proc_close($p); // sh langsung selesai; antrean tetap berjalan di latar
    }

    public function show(int $id)
    {
        $g = GladiSemester::with('item')->findOrFail($id);
        return response()->json(['data' => $g->toArray() + ['tte' => $g->id_tte ? (TteService::ringkas([$g->id_tte])[$g->id_tte] ?? null) : null]]);
    }

    public function tindakLanjut(Request $request, int $id, int $item)
    {
        $v = $request->validate(['selesai' => 'required|boolean', 'catatan' => 'nullable|string|max:1000']);
        $i = GladiSemesterItem::where('id_gladi', $id)->findOrFail($item);
        abort_unless(in_array($i->status, ['GAGAL', 'PERHATIAN'], true), 422, 'Tindak lanjut hanya untuk temuan (gagal atau perhatian).');
        $i->update([
            'tindak_lanjut' => $v['selesai'] ? 'SELESAI' : 'BELUM', 'catatan_tindak_lanjut' => trim((string) ($v['catatan'] ?? '')) ?: null,
            'ditindaklanjuti_oleh' => $request->user()->name, 'ditindaklanjuti_pada' => now(),
        ]);
        return response()->json(['message' => $v['selesai'] ? 'Temuan ditandai sudah dibenahi.' : 'Temuan ditandai belum dibenahi.', 'data' => $i]);
    }

    /** Kepala sekolah mengesahkan berita acara gladi dengan PIN tanda tangan (sidik = isi pemeriksaan & tindak lanjut). */
    public function sahkan(Request $request, int $id)
    {
        $u = $request->user();
        abort_unless($u->isKepsek(), 403, 'Berita acara gladi disahkan oleh kepala sekolah.');
        $g = GladiSemester::with('item')->findOrFail($id);
        abort_unless(in_array($g->status, ['LULUS', 'TEMUAN'], true), 422, 'Gladi belum selesai atau berakhir dengan galat.');
        abort_if($g->id_tte, 422, 'Berita acara ini sudah disahkan.');
        $sidik = hash('sha256', json_encode([$g->kode, $g->potret, $g->item->map->only(['bagian', 'status', 'pesan', 'tindak_lanjut', 'catatan_tindak_lanjut'])]));
        $t = TteService::tandatangani($u, $request->input('pin'), 'GLADI_SEMESTER', $g->kode, "Berita Acara Gladi Tutup Semester {$g->label_asal} ({$g->kode})", $sidik);
        $g->forceFill(['id_tte' => $t->id])->save();
        return response()->json(['message' => "Berita acara disahkan (kode tanda tangan {$t->kode}).", 'data' => TteService::ringkas([$t->id])[$t->id] ?? null]);
    }
}
