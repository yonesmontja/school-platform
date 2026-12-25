<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Atlas Sosial-Budaya Papua: isi per wilayah (kode dari App\Support\AtlasPapua) yang diisi kepala sekolah/admin.
 * suku = daftar {id_suku?, nama} (id_suku menautkan ke master_suku agar jumlah siswa per suku bisa ditampilkan bila ≥ 5);
 * bahasa = daftar nama bahasa daerah; potensi_alam, budaya = uraian; tautan = {materi: [id_materi], tema: [id_peta]}.
 * Tidak ada data alamat atau lokasi siswa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('atlas_wilayah', function (Blueprint $table) {
            $table->string('kode', 60)->primary();
            $table->json('suku')->nullable();
            $table->json('bahasa')->nullable();
            $table->text('potensi_alam')->nullable();
            $table->text('budaya')->nullable();
            $table->text('catatan')->nullable();
            $table->json('tautan')->nullable();
            $table->text('sumber')->nullable();
            $table->foreignId('diperbarui_oleh')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('atlas_wilayah');
    }
};
