<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * UR-43 Perjalanan tema PBPM di rapor & portofolio: karya (penilaian karya) dan e-portofolio siswa tertaut ke peta tema
 * dan minggu temanya (otomatis menurut kelas & tanggal, bisa diubah), dan rapor sekolah memuat halaman "Perjalanan Tema
 * PBPM" (realita, imajinasi, makna, produk anak tanpa peringkat) di samping format nasional, diatur per semester.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['penilaian_karya', 'trans_portofolio'] as $tabel) {
            Schema::table($tabel, function (Blueprint $t) {
                $t->string('id_peta', 50)->nullable()->index();
                $t->unsignedSmallInteger('minggu_ke')->nullable();
            });
        }
        Schema::table('pengaturan_rapor', function (Blueprint $t) {
            $t->boolean('tampilkan_pbpm')->default(true);
        });
    }

    public function down(): void
    {
        Schema::table('pengaturan_rapor', fn(Blueprint $t) => $t->dropColumn('tampilkan_pbpm'));
        foreach (['penilaian_karya', 'trans_portofolio'] as $tabel) {
            Schema::table($tabel, fn(Blueprint $t) => $t->dropColumn(['id_peta', 'minggu_ke']));
        }
    }
};
