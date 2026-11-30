<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sakelar NISN: NISN yang tersimpan belum tentu NISN resmi dari pemerintah (sekolah mengisi nomor sementara).
 * Bila mati (bawaan), NISN dikosongkan di rapor, buku induk, kartu, surat, ekspor, portal, dan verifikasi publik;
 * layar internal staf tetap menampilkannya. Login siswa/orang tua (username) tidak terpengaruh.
 * students.nisn_diubah_pada mencatat kapan NISN terakhir diubah, agar admin tahu berapa NISN yang belum
 * diperbarui ke nomor resmi sebelum menyalakan sakelar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->boolean('tampilkan_nisn')->default(false)->after('tampilkan_nip');
        });
        Schema::table('students', function (Blueprint $table) {
            $table->timestamp('nisn_diubah_pada')->nullable()->after('nisn');
        });
    }

    public function down(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->dropColumn('tampilkan_nisn');
        });
        Schema::table('students', function (Blueprint $table) {
            $table->dropColumn('nisn_diubah_pada');
        });
    }
};
