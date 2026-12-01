<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cap sekolah pada tanda tangan elektronik kepala sekolah: sumber cap (OTOMATIS dari logo atau UNGGAH gambar cap basah
 * yang latarnya sudah dihapus di peramban, disimpan privat lewat BerkasTtd), sakelar bubuhkan cap, dan cap yang dibekukan
 * pada setiap pengesahan (tte_pengesahan.stempel_url) agar mengganti cap kemudian tidak mengubah dokumen lama.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->string('stempel_sumber', 10)->default('OTOMATIS')->after('stempel_teks');
            $table->boolean('stempel_aktif')->default(true)->after('stempel_sumber');
            $table->string('stempel_url')->nullable()->after('stempel_aktif');
        });
        Schema::table('tte_pengesahan', function (Blueprint $table) {
            $table->string('stempel_url')->nullable()->after('stempel');
        });
        // Perbaikan: goresan_url tidak ikut tersimpan sejak Tahap B (tidak ada di $fillable). Tanda tangan bentuk goresan
        // yang belum punya goresan beku diisi dari goresan profil penanda tangannya saat ini.
        DB::statement("UPDATE tte_pengesahan t SET goresan_url = p.goresan_url FROM tte_profil p
            WHERE p.id_user = t.id_user AND t.bentuk = 'GORESAN' AND t.goresan_url IS NULL AND p.goresan_url IS NOT NULL");
    }

    public function down(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->dropColumn(['stempel_sumber', 'stempel_aktif', 'stempel_url']);
        });
        Schema::table('tte_pengesahan', function (Blueprint $table) {
            $table->dropColumn('stempel_url');
        });
    }
};
