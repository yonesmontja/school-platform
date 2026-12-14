<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mutasi siswa Tahap B (roadmap baris 41) — mutasi masuk lewat SPMB jalur Pindahan: gelombang berjalur, data sekolah
 * asal & surat pindah pada pendaftar, Surat Persetujuan Mutasi Siswa (menerima) dari Surat & Arsip, dan langkah
 * "Tarik Data PD Mutasi" di Dapodik sebelum menjadi siswa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('spmb_gelombang', function (Blueprint $t) {
            $t->string('jalur', 12)->default('REGULER')->after('tahun_ajaran');
        });

        Schema::table('spmb_pendaftar', function (Blueprint $t) {
            $t->string('kelas_asal', 30)->nullable()->after('sekolah_asal');
            $t->string('npsn_asal', 20)->nullable();
            $t->string('kecamatan_asal', 100)->nullable();
            $t->string('kabupaten_asal', 100)->nullable();
            $t->string('provinsi_asal', 100)->nullable();
            $t->boolean('antar_kabupaten')->default(false);
            $t->string('alasan_pindah', 500)->nullable();
            $t->string('nomor_surat_pindah', 100)->nullable();
            $t->date('tgl_surat_pindah')->nullable();
            $t->string('nomor_rekomendasi', 100)->nullable();
            $t->date('tgl_rekomendasi')->nullable();
            $t->foreignId('id_surat')->nullable()->constrained('surat_keluar')->nullOnDelete();
            $t->foreignId('disetujui_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('disetujui_at')->nullable();
            $t->boolean('dapodik_tarik')->default(false);
            $t->foreignId('dapodik_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('dapodik_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('spmb_pendaftar', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_surat');
            $t->dropConstrainedForeignId('disetujui_oleh');
            $t->dropConstrainedForeignId('dapodik_oleh');
            $t->dropColumn(['kelas_asal', 'npsn_asal', 'kecamatan_asal', 'kabupaten_asal', 'provinsi_asal', 'antar_kabupaten', 'alasan_pindah',
                'nomor_surat_pindah', 'tgl_surat_pindah', 'nomor_rekomendasi', 'tgl_rekomendasi', 'disetujui_at', 'dapodik_tarik', 'dapodik_at']);
        });
        Schema::table('spmb_gelombang', fn(Blueprint $t) => $t->dropColumn('jalur'));
    }
};
