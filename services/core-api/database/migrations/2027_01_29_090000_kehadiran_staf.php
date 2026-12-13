<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Kehadiran guru & staf (roadmap baris 40, Tahap A).
 * kehadiran_staf_aturan: satu baris aturan sekolah — titik lokasi sekolah, radius, jam masuk/pulang per hari (ISO 1–7),
 *   toleransi terlambat. Koordinat yang disimpan hanya koordinat sekolah.
 * kehadiran_staf: satu baris per akun staf per tanggal (zona sekolah). Jam disimpan sebagai jam lokal sekolah.
 *   Dari HP hanya jarak ke sekolah (meter) dan tanda dalam/luar radius yang disimpan, bukan koordinat orangnya.
 *   jadwal_masuk/jadwal_pulang dibekukan saat presensi agar perubahan aturan tidak mengubah status hari yang lalu.
 *   keterangan_status (IZIN|SAKIT|CUTI|DINAS_LUAR) diisi kepala sekolah/petugas; Tahap B menambah pengajuan izin.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kehadiran_staf_aturan', function (Blueprint $t) {
            $t->id();
            $t->decimal('lintang', 10, 7)->nullable();
            $t->decimal('bujur', 10, 7)->nullable();
            $t->unsignedSmallInteger('radius_m')->default(150);
            $t->json('jam');                                  // {"1": {"masuk": "07:00", "pulang": "13:00"}, …}
            $t->unsignedSmallInteger('toleransi_menit')->default(15);
            $t->unsignedBigInteger('diubah_oleh')->nullable();
            $t->timestamps();
        });

        Schema::create('kehadiran_staf', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_user')->constrained('users')->cascadeOnDelete();
            $t->date('tanggal');
            $t->string('jam_masuk', 8)->nullable();           // HH:MM:SS lokal sekolah
            $t->string('jam_pulang', 8)->nullable();
            $t->string('jadwal_masuk', 5)->nullable();        // dibekukan dari aturan
            $t->string('jadwal_pulang', 5)->nullable();
            $t->unsignedSmallInteger('toleransi_menit')->nullable();
            $t->string('lokasi_masuk', 6)->nullable();        // DALAM | LUAR | TANPA (GPS mati/ditolak)
            $t->string('lokasi_pulang', 6)->nullable();
            $t->unsignedInteger('jarak_masuk')->nullable();   // meter ke titik sekolah
            $t->unsignedInteger('jarak_pulang')->nullable();
            $t->unsignedInteger('akurasi_masuk')->nullable(); // akurasi GPS (meter) yang dilaporkan HP
            $t->unsignedInteger('akurasi_pulang')->nullable();
            $t->boolean('offline_masuk')->default(false);     // jam dicatat di HP saat sinyal putus, terkirim belakangan
            $t->boolean('offline_pulang')->default(false);
            $t->string('keterangan_status', 12)->nullable();  // IZIN | SAKIT | CUTI | DINAS_LUAR
            $t->text('keterangan')->nullable();
            $t->string('sumber', 8)->default('MANDIRI');      // MANDIRI | MANUAL
            $t->boolean('perlu_tinjau')->default(false);      // di luar radius / tanpa lokasi
            $t->string('tinjauan', 8)->nullable();            // DITERIMA | DITOLAK
            $t->text('catatan_tinjauan')->nullable();
            $t->unsignedBigInteger('ditinjau_oleh')->nullable();
            $t->timestamp('ditinjau_pada')->nullable();
            $t->unsignedBigInteger('diubah_oleh')->nullable(); // koreksi/catatan manual terakhir
            $t->timestamps();
            $t->unique(['id_user', 'tanggal']);
            $t->index('tanggal');
        });

        $jam = [];
        foreach ([1, 2, 3, 4, 5] as $h) $jam[$h] = ['masuk' => '07:00', 'pulang' => '13:00'];
        $sekarang = now();
        DB::table('kehadiran_staf_aturan')->insert(['jam' => json_encode($jam), 'radius_m' => 150, 'toleransi_menit' => 15,
            'created_at' => $sekarang, 'updated_at' => $sekarang]);
    }

    public function down(): void
    {
        Schema::dropIfExists('kehadiran_staf');
        Schema::dropIfExists('kehadiran_staf_aturan');
    }
};
