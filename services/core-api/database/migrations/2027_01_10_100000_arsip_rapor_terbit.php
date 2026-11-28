<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Arsip rapor final: isi rapor resmi seperti tercetak saat terbit (identitas, nilai & deskripsi per mapel, KKM, kehadiran,
 * catatan, kokurikuler, wali kelas, kepala sekolah, pengaturan semester). Rapor semester yang sudah tetap ditampilkan dari
 * arsip ini, bukan dihitung ulang dari data yang hidup. alasan_ganti: alasan versi pengganti di semester yang dikunci.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trans_rapor_terbit', function (Blueprint $t) {
            $t->jsonb('arsip')->nullable();
            $t->string('alasan_ganti', 500)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('trans_rapor_terbit', fn(Blueprint $t) => $t->dropColumn(['arsip', 'alasan_ganti']));
    }
};
