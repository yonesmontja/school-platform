<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Dijalankan oleh layanan "scheduler" (php artisan schedule:work) di docker-compose
Schedule::command('log:arsipkan')->dailyAt('02:00')->timezone(config('app.zona_sekolah'))->withoutOverlapping();
// Token login yang lewat masa berlaku (sanctum.expiration) dibersihkan meski pemiliknya tidak login lagi
Schedule::command('sanctum:prune-expired --hours=24')->dailyAt('02:30')->timezone(config('app.zona_sekolah'));

// API render v1: berkas hasil render lebih dari 30 hari dihapus (tautan unduh hanya berlaku 7 hari)
Artisan::command('render-api:bersihkan', function () {
    $n = 0;
    \App\Models\RenderApi::where('status', 'done')->whereNotNull('file_path')->where('selesai_pada', '<', now()->subDays(30))->each(function ($j) use (&$n) {
        \Illuminate\Support\Facades\Storage::disk('local')->delete(array_filter([$j->file_path, $j->poster_path]));
        $j->update(['file_path' => null, 'poster_path' => null]);
        $n++;
    });
    $this->info("{$n} hasil render API dibersihkan.");
})->purpose('Hapus berkas hasil API render yang lebih dari 30 hari');
Schedule::command('render-api:bersihkan')->dailyAt('03:00')->timezone(config('app.zona_sekolah'));

// Status sesi jadwal mengikuti jam sekolah (Menunggu → Berlangsung → Selesai); Batal tidak disentuh
Artisan::command('jadwal:status-otomatis', function () {
    $n = \App\Models\TransJadwal::perbaruiStatusOtomatis();
    if ($n) $this->info("{$n} status sesi diperbarui.");
})->purpose('Selaraskan status sesi jadwal dengan waktu sekarang');
Schedule::command('jadwal:status-otomatis')->everyMinute()->withoutOverlapping();
// Gladi Tutup Semester yang diantrekan dari aplikasi (cadangan bila proses latar belakang tidak sempat berjalan)
Schedule::command('semester:gladi-antrean')->everyMinute()->withoutOverlapping(40)->runInBackground();

// Asisten AI (baris 43): percakapan yang tidak disentuh ± satu semester dihapus beserta lampirannya, kecuali disematkan
Artisan::command('asisten:bersihkan', function () {
    $n = 0;
    \App\Models\AsistenPercakapan::where('disematkan', false)
        ->where('updated_at', '<', now()->subDays(\App\Models\AsistenPercakapan::SIMPAN_HARI))
        ->each(function ($p) use (&$n) { $p->hapusLengkap(); $n++; });
    $this->info("{$n} percakapan Asisten AI dihapus.");
})->purpose('Hapus percakapan Asisten AI yang lebih dari satu semester tidak dipakai');
Schedule::command('asisten:bersihkan')->dailyAt('03:15')->timezone(config('app.zona_sekolah'));

// Pemantau uptime (Fase 11): situs publik diperiksa tiap 5 menit; WA ke admin bila mati > ± 10 menit dan saat pulih
Schedule::command('situs:pantau')->everyFiveMinutes()->withoutOverlapping();

// Pindahkan gambar tanda tangan lama dari /storage publik ke disk privat (sekali, saat menerbitkan pengamanan tanda tangan)
Artisan::command('ttd:amankan', function () {
    [$n, $kosong] = \App\Services\BerkasTtd::amankanBerkasLama();
    $this->info("{$n} berkas tanda tangan dipindahkan ke penyimpanan privat.");
    if ($kosong) $this->warn("{$kosong} salinan publik tidak bisa dihapus (izin berkas di host), isinya dikosongkan.");
})->purpose('Pindahkan berkas tanda tangan dari disk publik ke disk privat');

// Mapel gabungan (PJOK): salin materi, indikator, dan nilai materi yang dicentang di lembar verifikasi menjadi milik mapel
// gabungan, dan selaraskan salinan yang masih mengikuti nilai asalnya. Penyelarasan juga berjalan otomatis saat nilai
// asal berubah; jadwal malam ini jaring pengaman (mis. nilai yang diubah langsung lewat import).
Artisan::command('mapel-gabungan:selaraskan {--mapel= : id_mapel gabungan (kosong = semua)}', function () {
    $s = \App\Services\MapelGabungan::selaraskan($this->option('mapel') ?: null);
    $this->info("Materi baru {$s['materi']}, indikator baru {$s['indikator']}, nilai baru {$s['nilai_baru']}, diperbarui {$s['nilai_diperbarui']}, dihapus {$s['nilai_dihapus']}.");
    if ($s['materi'] + $s['nilai_baru'] + $s['nilai_diperbarui'] + $s['nilai_dihapus'] > 0) {
        \App\Services\AuditTrail::catat([
            'user' => null, 'aksi' => 'SELARASKAN_MAPEL_GABUNGAN', 'kategori' => 'UBAH', 'modul' => 'Mata Pelajaran',
            'deskripsi' => "Regenerasi nilai mapel gabungan: {$s['materi']} materi, {$s['nilai_baru']} nilai baru, {$s['nilai_diperbarui']} diperbarui, {$s['nilai_dihapus']} dihapus",
            'meta' => $s + ['id_mapel' => $this->option('mapel')],
        ]);
    }
})->purpose('Salin dan selaraskan materi serta nilai mapel gabungan (PJOK) dari materi yang dicentang');
Schedule::command('mapel-gabungan:selaraskan')->dailyAt('01:30')->timezone(config('app.zona_sekolah'))->withoutOverlapping();

// Situs uji coba demo.saprapor.com: uji coba yang lewat 7×24 jam sejak login pertama penguji diakhiri otomatis
// (basis data demo dibuat ulang dari templat = semua data penguji terhapus, akun dinonaktifkan)
Schedule::command('demo:periksa')->everyMinute()->withoutOverlapping()->when(fn () => !\App\Services\SitusDemo::aktif());
