<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tugas/PR online.
 * tugas: tugas dari guru pengampu/wali kelas untuk satu rombel + mapel (materi & jenis penilaian opsional, diperlukan
 *   untuk mengirim nilai ke Input Nilai), petunjuk, lampiran privat, tenggat, cara mengumpulkan (FOTO_TEKS lewat portal,
 *   KELAS = dikumpulkan di kelas saja), dan tanda ditutup.
 * tugas_kiriman: kiriman satu siswa (jawaban teks + foto/PDF privat) dari portal siswa/orang tua atau dicatat guru
 *   "dikumpulkan di kelas"; nilai + komentar guru, atau dikembalikan untuk diperbaiki.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tugas', function (Blueprint $t) {
            $t->id();
            $t->string('judul', 200);
            $t->text('petunjuk')->nullable();
            $t->string('id_kelas', 50)->index();
            $t->string('id_mapel', 50)->index();
            $t->string('id_materi', 50)->nullable();
            $t->string('id_jenis', 50)->nullable();
            $t->string('id_periode', 50)->index();
            $t->string('id_guru', 50)->nullable();
            $t->date('tanggal_beri');
            $t->timestamp('tenggat');
            $t->string('cara', 10)->default('FOTO_TEKS'); // FOTO_TEKS | KELAS
            $t->boolean('ditutup')->default(false);
            $t->json('lampiran')->nullable(); // [{path, nama, mime, ukuran}]
            $t->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pembuat', 150)->nullable();
            $t->timestamp('terkirim_pada')->nullable();
            $t->timestamps();
        });

        Schema::create('tugas_kiriman', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_tugas')->constrained('tugas')->cascadeOnDelete();
            $t->string('id_siswa', 50)->index();
            $t->string('status', 15)->default('TERKUMPUL'); // TERKUMPUL | DIKEMBALIKAN | DINILAI
            $t->text('jawaban')->nullable();
            $t->json('berkas')->nullable(); // [{path, nama, mime, ukuran}]
            $t->string('lewat', 10)->default('PORTAL'); // PORTAL | KELAS
            $t->timestamp('dikumpul_pada')->nullable();
            $t->boolean('terlambat')->default(false);
            $t->foreignId('dikirim_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pengirim', 150)->nullable();
            $t->decimal('nilai', 5, 2)->nullable();
            $t->text('komentar')->nullable();
            $t->foreignId('dinilai_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_penilai', 150)->nullable();
            $t->timestamp('dinilai_pada')->nullable();
            $t->timestamps();
            $t->unique(['id_tugas', 'id_siswa']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tugas_kiriman');
        Schema::dropIfExists('tugas');
    }
};
