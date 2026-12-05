<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pengumuman (Tahap A).
 * pengumuman: isi kaya (HTML aman), kategori, sasaran (SEMUA | STAF | PORTAL | TINGKAT | KELAS | EKSKUL) + target
 *   (daftar tingkat / id_kelas / id_ekskul), semester acuan keanggotaan rombel/ekskul, disematkan, jadwal tayang,
 *   kedaluwarsa (lalu masuk arsip), lampiran privat, dan penanda diperbarui setelah tayang.
 * pengumuman_dibaca: tanda dibaca per akun.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pengumuman', function (Blueprint $t) {
            $t->id();
            $t->string('judul', 200);
            $t->text('isi')->nullable();
            $t->string('kategori', 15)->default('UMUM'); // UMUM | AKADEMIK | KEGIATAN | LIBUR | KEUANGAN | DARURAT
            $t->string('sasaran', 10)->default('SEMUA');
            $t->json('target')->nullable();
            $t->string('id_periode', 50)->nullable();
            $t->boolean('disematkan')->default(false);
            $t->timestamp('tayang_mulai')->index();
            $t->timestamp('kedaluwarsa')->nullable()->index();
            $t->json('lampiran')->nullable(); // [{path, nama, mime, ukuran}]
            $t->timestamp('diperbarui_pada')->nullable();
            $t->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pembuat', 150)->nullable();
            $t->string('peran_pembuat', 20)->nullable(); // SEKOLAH | WALI_KELAS | PEMBINA
            $t->timestamps();
        });

        Schema::create('pengumuman_dibaca', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_pengumuman')->constrained('pengumuman')->cascadeOnDelete();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $t->timestamp('dibaca_pada');
            $t->unique(['id_pengumuman', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pengumuman_dibaca');
        Schema::dropIfExists('pengumuman');
    }
};
