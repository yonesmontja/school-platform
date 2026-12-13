<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Bimbingan & konseling (roadmap baris 40, fitur C Tahap B): kasus bimbingan per siswa, sesi konseling dengan catatan
 * rahasia, panggilan orang tua (surat PDF bertanda tangan), dan rekap BK. Catatan konseling tidak pernah tampil di portal.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bk_kasus', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50);
            $t->string('id_kelas', 50)->nullable();
            $t->string('id_periode', 50)->nullable();
            $t->string('judul', 150);
            $t->string('kategori', 12); // BELAJAR | PRIBADI | SOSIAL | PERILAKU | KEHADIRAN
            $t->string('sumber', 12)->default('MANUAL'); // MANUAL | KARAKTER | PRESENSI | WALI
            $t->text('latar')->nullable();
            $t->string('status', 10)->default('DIBUKA'); // DIBUKA | DIPANTAU | SELESAI
            $t->foreignId('id_konselor')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('dibuka_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->date('tanggal_buka');
            $t->date('tanggal_selesai')->nullable();
            $t->text('ringkasan_akhir')->nullable();
            $t->timestamps();
            $t->index(['status', 'id_kelas']);
            $t->index(['id_siswa', 'status']);
        });

        Schema::create('bk_sesi', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_kasus')->constrained('bk_kasus')->cascadeOnDelete();
            $t->date('tanggal');
            $t->string('jenis', 12); // INDIVIDU | KELOMPOK | ORANG_TUA | KUNJUNGAN | OBSERVASI
            $t->text('catatan');
            $t->text('rencana')->nullable();
            $t->foreignId('dicatat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pencatat', 150)->nullable();
            $t->timestamps();
            $t->index(['id_kasus', 'tanggal']);
        });

        Schema::create('bk_panggilan', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_kasus')->constrained('bk_kasus')->cascadeOnDelete();
            $t->string('nomor', 60)->nullable();
            $t->date('tanggal_surat');
            $t->date('tanggal_temu');
            $t->string('jam_temu', 5);
            $t->string('tempat', 120);
            $t->string('keperluan', 500);
            $t->string('status', 12)->default('DIUNDANG'); // DIUNDANG | HADIR | TIDAK_HADIR | DIJADWAL_ULANG
            $t->text('hasil')->nullable();
            $t->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['status', 'tanggal_temu']);
        });

        Schema::table('kar_catatan', function (Blueprint $t) {
            $t->foreignId('id_kasus')->nullable()->after('id_jurnal')->constrained('bk_kasus')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('kar_catatan', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_kasus');
        });
        Schema::dropIfExists('bk_panggilan');
        Schema::dropIfExists('bk_sesi');
        Schema::dropIfExists('bk_kasus');
    }
};
