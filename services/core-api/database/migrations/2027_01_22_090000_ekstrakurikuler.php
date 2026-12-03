<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Ekstrakurikuler.
 * ekskul: kegiatan (WAJIB untuk seluruh siswa tingkat sasaran, misalnya Pramuka; PILIHAN dengan anggota dicentang),
 *   pembina guru berakun (id_guru) atau pelatih luar (nama_pembina_luar), jadwal mingguan dan tempat.
 * ekskul_anggota: anggota ekskul PILIHAN per semester (ekskul WAJIB dihitung dari rombel tingkat sasaran).
 * ekskul_pertemuan + ekskul_presensi: kegiatan tiap pertemuan dan kehadiran H/S/I/A.
 * ekskul_nilai: predikat (SB/B/C/K) dan keterangan akhir semester yang tercetak di rapor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ekskul', function (Blueprint $t) {
            $t->id();
            $t->string('nama', 120);
            $t->string('jenis', 10)->default('PILIHAN'); // WAJIB | PILIHAN
            $t->json('tingkat')->nullable();             // tingkat sasaran, mis. [1,2,3]; kosong = semua tingkat
            $t->string('id_guru', 50)->nullable()->index(); // pembina guru berakun
            $t->string('nama_pembina_luar', 150)->nullable(); // pelatih dari luar sekolah (tanpa akun)
            $t->unsignedTinyInteger('hari')->nullable(); // 1 = Senin … 7 = Minggu
            $t->string('jam_mulai', 5)->nullable();
            $t->string('jam_selesai', 5)->nullable();
            $t->string('tempat', 120)->nullable();
            $t->text('deskripsi')->nullable();
            $t->boolean('aktif')->default(true);
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->timestamps();
        });
        Schema::create('ekskul_anggota', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_ekskul')->constrained('ekskul')->cascadeOnDelete();
            $t->string('id_periode', 50)->index();
            $t->string('id_siswa', 50)->index();
            $t->timestamps();
            $t->unique(['id_ekskul', 'id_periode', 'id_siswa']);
        });
        Schema::create('ekskul_pertemuan', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_ekskul')->constrained('ekskul')->cascadeOnDelete();
            $t->string('id_periode', 50)->index();
            $t->date('tanggal');
            $t->string('kegiatan', 300);
            $t->text('catatan')->nullable();
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->string('nama_pengisi', 150)->nullable();
            $t->timestamps();
            $t->unique(['id_ekskul', 'tanggal']);
        });
        Schema::create('ekskul_presensi', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_pertemuan')->constrained('ekskul_pertemuan')->cascadeOnDelete();
            $t->string('id_siswa', 50)->index();
            $t->string('status', 1); // H | S | I | A
            $t->timestamps();
            $t->unique(['id_pertemuan', 'id_siswa']);
        });
        Schema::create('ekskul_nilai', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_ekskul')->constrained('ekskul')->cascadeOnDelete();
            $t->string('id_periode', 50)->index();
            $t->string('id_siswa', 50)->index();
            $t->string('predikat', 2); // SB | B | C | K
            $t->text('keterangan')->nullable();
            $t->unsignedBigInteger('diisi_oleh')->nullable();
            $t->string('nama_pengisi', 150)->nullable();
            $t->timestamps();
            $t->unique(['id_ekskul', 'id_periode', 'id_siswa']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ekskul_nilai');
        Schema::dropIfExists('ekskul_presensi');
        Schema::dropIfExists('ekskul_pertemuan');
        Schema::dropIfExists('ekskul_anggota');
        Schema::dropIfExists('ekskul');
    }
};
