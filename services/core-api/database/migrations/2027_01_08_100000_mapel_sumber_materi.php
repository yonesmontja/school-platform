<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mapel gabungan (mis. PJOK): mapel yang tidak punya materi sendiri, tetapi nilainya diambil dari materi mapel lain yang
 * dicentang kepala sekolah/admin di lembar verifikasi. Nilai materi itu tetap dihitung di mapel asalnya, dan juga
 * menjadi nilai proses serta nilai akhir rapor mapel gabungan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mapel_sumber_materi', function (Blueprint $table) {
            $table->id();
            $table->string('id_mapel', 50);   // mapel gabungan (tujuan)
            $table->string('id_materi', 50);  // materi dari mapel lain
            $table->foreignId('disetujui_oleh')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['id_mapel', 'id_materi']);
            $table->index('id_materi');
            $table->foreign('id_mapel')->references('id_mapel')->on('subjects')->cascadeOnDelete();
            $table->foreign('id_materi')->references('id_materi')->on('master_materi')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mapel_sumber_materi');
    }
};
