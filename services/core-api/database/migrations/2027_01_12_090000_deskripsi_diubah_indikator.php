<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Penanda bahwa deskripsi IKTP pernah diubah setelah dibuat. Sidik rapor terbit menyertakan deskripsi indikator
 * yang bertanda ini, sehingga mengubah teks IKTP menandai rapor terbit sebagai berubah tanpa mengubah sidik lama.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('master_indikator', function (Blueprint $t) {
            $t->timestamp('deskripsi_diubah_pada')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('master_indikator', function (Blueprint $t) {
            $t->dropColumn('deskripsi_diubah_pada');
        });
    }
};
