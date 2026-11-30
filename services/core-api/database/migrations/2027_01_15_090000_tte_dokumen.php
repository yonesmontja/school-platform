<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tanda Tangan Digital Tahap B: pengesahan ber-PIN di dokumen.
 * - tte_pengesahan.goresan_url: goresan yang dipakai saat menandatangani (dibekukan; berkas tidak dihapus selama dirujuk).
 * - tautan tanda tangan elektronik pada rapor resmi (wali kelas & kepala sekolah), surat keluar, versi Kaldik, kenaikan kelas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tte_pengesahan', fn(Blueprint $t) => $t->string('goresan_url')->nullable()->after('bentuk'));
        Schema::table('trans_rapor_terbit', function (Blueprint $t) {
            $t->unsignedBigInteger('id_tte_wali')->nullable();
            $t->unsignedBigInteger('id_tte_kepsek')->nullable();
        });
        Schema::table('surat_keluar', fn(Blueprint $t) => $t->unsignedBigInteger('id_tte')->nullable());
        Schema::table('kaldik_versi', fn(Blueprint $t) => $t->unsignedBigInteger('id_tte')->nullable());
        Schema::table('trans_kenaikan', fn(Blueprint $t) => $t->unsignedBigInteger('id_tte')->nullable());
    }

    public function down(): void
    {
        Schema::table('trans_kenaikan', fn(Blueprint $t) => $t->dropColumn('id_tte'));
        Schema::table('kaldik_versi', fn(Blueprint $t) => $t->dropColumn('id_tte'));
        Schema::table('surat_keluar', fn(Blueprint $t) => $t->dropColumn('id_tte'));
        Schema::table('trans_rapor_terbit', fn(Blueprint $t) => $t->dropColumn(['id_tte_wali', 'id_tte_kepsek']));
        Schema::table('tte_pengesahan', fn(Blueprint $t) => $t->dropColumn('goresan_url'));
    }
};
