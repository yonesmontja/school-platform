<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pengumuman (Tahap B).
 * pengumuman: konfirmasi Setuju/Tidak dari orang tua (pertanyaan + tenggat), tayang di beranda publik, riwayat kabar
 *   WhatsApp, dan sumber (mis. agenda Kalender Akademik).
 * pengumuman_konfirmasi: jawaban per siswa (diberikan akun siswa atau orang tuanya; jawaban terakhir berlaku).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pengumuman', function (Blueprint $t) {
            $t->boolean('perlu_konfirmasi')->default(false);
            $t->string('pertanyaan_konfirmasi', 200)->nullable();
            $t->timestamp('tenggat_konfirmasi')->nullable();
            $t->boolean('publik')->default(false);
            $t->json('riwayat_wa')->nullable(); // [{waktu, mode, jumlah, terkirim, oleh}]
            $t->json('sumber')->nullable(); // {jenis: KALDIK, tahun_ajaran, nama, mulai, selesai}
        });

        Schema::create('pengumuman_konfirmasi', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_pengumuman')->constrained('pengumuman')->cascadeOnDelete();
            $t->string('id_siswa', 50)->index();
            $t->string('jawaban', 6); // SETUJU | TIDAK
            $t->text('alasan')->nullable();
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_penjawab', 150)->nullable();
            $t->timestamp('dijawab_pada');
            $t->timestamps();
            $t->unique(['id_pengumuman', 'id_siswa']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pengumuman_konfirmasi');
        Schema::table('pengumuman', function (Blueprint $t) {
            $t->dropColumn(['perlu_konfirmasi', 'pertanyaan_konfirmasi', 'tenggat_konfirmasi', 'publik', 'riwayat_wa', 'sumber']);
        });
    }
};
