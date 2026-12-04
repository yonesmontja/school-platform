<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tugas/PR Tahap B: rubrik STNKM (dari Penilaian Karya) yang terakhir dipakai untuk usulan nilai AI pada tugas ini.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tugas', function (Blueprint $t) {
            $t->foreignId('id_rubrik')->nullable()->after('id_jenis')->constrained('rubrik_stnkm')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tugas', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_rubrik');
        });
    }
};
