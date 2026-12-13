<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Perpustakaan Tahap B — literasi (roadmap baris 40, fitur B): jurnal membaca siswa yang diisi siswa/orang tua
 * dari portal dan diperiksa wali kelas, serta target jumlah buku per kelas per semester. Tanpa peringkat dan
 * tidak masuk nilai rapor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pus_jurnal', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50);
            $t->string('id_periode', 50);
            $t->string('id_kelas', 50)->nullable();
            $t->date('tanggal');
            $t->foreignId('id_buku')->nullable()->constrained('pus_buku')->nullOnDelete();
            $t->string('judul', 200);
            $t->string('penulis', 150)->nullable();
            $t->unsignedSmallInteger('halaman')->nullable();
            $t->unsignedSmallInteger('menit')->nullable();
            $t->boolean('selesai')->default(false);
            $t->text('kesan')->nullable();
            $t->foreignId('dicatat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pencatat', 150)->nullable();
            $t->foreignId('diperiksa_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diperiksa_pada')->nullable();
            $t->string('tanggapan', 255)->nullable();
            $t->timestamps();
            $t->index(['id_siswa', 'id_periode']);
            $t->index(['id_kelas', 'id_periode', 'diperiksa_pada']);
        });

        Schema::create('pus_target', function (Blueprint $t) {
            $t->id();
            $t->string('id_kelas', 50);
            $t->string('id_periode', 50);
            $t->unsignedSmallInteger('target_buku');
            $t->string('catatan', 255)->nullable();
            $t->foreignId('diubah_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['id_kelas', 'id_periode']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pus_target');
        Schema::dropIfExists('pus_jurnal');
    }
};
