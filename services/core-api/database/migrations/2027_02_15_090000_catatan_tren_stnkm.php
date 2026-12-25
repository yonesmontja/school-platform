<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Catatan analisis tren STNKM yang disimpan guru dari panel "Analisis AI" di tab Tren Laporan STNKM.
 * id_siswa null = analisis satu kelas. isi = {ringkasan, sorotan[], saran[], keterbatasan} dengan nama asli
 * (AI hanya pernah menerima Siswa-NN; nama dipulihkan di server sebelum ditampilkan dan disimpan).
 * angka = cuplikan angka tren saat analisis dibuat, agar catatan tetap bisa dibaca walau data berubah.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('catatan_tren_stnkm', function (Blueprint $table) {
            $table->id();
            $table->string('id_kelas', 50);
            $table->string('id_periode', 50);
            $table->string('id_siswa', 50)->nullable();
            $table->string('sumber', 20)->default('AKADEMIK');
            $table->string('ai_mode', 20)->nullable();
            $table->json('isi');
            $table->json('angka')->nullable();
            $table->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['id_kelas', 'id_periode']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('catatan_tren_stnkm');
    }
};
