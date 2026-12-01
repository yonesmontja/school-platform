<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Nomor SK kepala sekolah tentang rapor semester: diisi di Pengaturan Rapor Semester dan dibekukan pada rapor resmi
 * saat terbit (atau saat disahkan bila waktu terbit belum ada nomornya). Dicetak di kaki setiap halaman rapor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pengaturan_rapor', function (Blueprint $table) {
            $table->string('nomor_sk', 100)->nullable()->after('tampilan_kokurikuler');
        });
        Schema::table('trans_rapor_terbit', function (Blueprint $table) {
            $table->string('nomor_sk', 100)->nullable()->after('tanggal_rapor');
        });
    }

    public function down(): void
    {
        Schema::table('pengaturan_rapor', function (Blueprint $table) {
            $table->dropColumn('nomor_sk');
        });
        Schema::table('trans_rapor_terbit', function (Blueprint $table) {
            $table->dropColumn('nomor_sk');
        });
    }
};
