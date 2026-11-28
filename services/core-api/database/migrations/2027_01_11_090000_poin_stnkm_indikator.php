<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Poin STNKM per IKTP: setiap indikator yang dinilai menyimpan poin S, T, N, K, M sendiri.
 * Poin STNKM materi (trans_nilai) = rata-rata poin IKTP yang dinilai per dimensi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trans_nilai_indikator', function (Blueprint $table) {
            foreach (['S', 'T', 'N', 'K', 'M'] as $d) {
                $table->decimal("poin_{$d}", 6, 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('trans_nilai_indikator', function (Blueprint $table) {
            $table->dropColumn(['poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M']);
        });
    }
};
