<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Pengaturan rapor resmi per semester (tanggal rapor, kalkulasi akademik, bobot STNKM, tampilan kokurikuler), ditetapkan
 * kepala sekolah/admin. Semua tampilan rapor semester itu (Pusat Rapor, portal, leger, e-Rapor, rekam jejak) mengikutinya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pengaturan_rapor', function (Blueprint $t) {
            $t->string('id_periode', 50)->primary();
            $t->foreign('id_periode')->references('id_periode')->on('master_periode')->cascadeOnDelete();
            $t->date('tanggal_rapor')->nullable();
            $t->string('mode_kalkulasi', 1)->default('2');
            $t->json('bobot')->nullable();
            // deskripsi | lengkap | tidak (kokurikuler tidak dipakai pada semester itu)
            $t->string('tampilan_kokurikuler', 20)->default('deskripsi');
            $t->foreignId('ditetapkan_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('tanggal_ditetapkan_pada')->nullable();
            $t->foreignId('diubah_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });

        // Semester Ganjil 2026/2027: tanggal resmi 2 Desember 2026 (keputusan sekolah 28 Nov 2026), Hibrida, deskripsi
        if (DB::table('master_periode')->where('id_periode', 'PER-1')->exists()) {
            $admin = DB::table('users')->where('role', 'admin')->orderBy('id')->value('id');
            DB::table('pengaturan_rapor')->insert([
                'id_periode' => 'PER-1', 'tanggal_rapor' => '2026-12-02', 'mode_kalkulasi' => '2', 'bobot' => null,
                'tampilan_kokurikuler' => 'deskripsi', 'ditetapkan_oleh' => $admin, 'tanggal_ditetapkan_pada' => now(),
                'diubah_oleh' => $admin, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pengaturan_rapor');
    }
};
