<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mapel gabungan (PJOK) punya materi, indikator, dan riwayat nilainya sendiri, disalin dari materi mapel lain yang
 * dicentang di lembar verifikasi. Kolom *_sumber menandai asal salinan; ikut_sumber = salinan nilai masih mengikuti
 * nilai asalnya (berhenti mengikuti setelah guru mapel gabungan mengubahnya).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('master_materi', function (Blueprint $t) {
            $t->string('id_materi_sumber', 50)->nullable()->index();
        });
        Schema::table('master_indikator', function (Blueprint $t) {
            $t->string('id_indikator_sumber', 50)->nullable()->index();
        });
        Schema::table('trans_nilai', function (Blueprint $t) {
            $t->string('id_nilai_sumber', 50)->nullable()->index();
            $t->boolean('ikut_sumber')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('trans_nilai', fn(Blueprint $t) => $t->dropColumn(['id_nilai_sumber', 'ikut_sumber']));
        Schema::table('master_indikator', fn(Blueprint $t) => $t->dropColumn('id_indikator_sumber'));
        Schema::table('master_materi', fn(Blueprint $t) => $t->dropColumn('id_materi_sumber'));
    }
};
