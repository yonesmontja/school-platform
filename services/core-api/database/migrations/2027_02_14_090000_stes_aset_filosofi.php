<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * STES × Aset (kurikulum PBPM: aset Manusia–Budaya–Alam + STES Sains–Teknologi–Entrepreneurship–Sosial).
 * - master_materi.tag_stes / tag_aset: penanda materi (JSON daftar kode). null = belum ditandai guru →
 *   analitik memakai penanda cabang Peta Tema kelasnya. Penanda cabang tema disimpan di peta_tema.jaring (tanpa kolom).
 * - school_settings.filosofi_lembaga: filosofi Yayasan Pendidikan Alirena {visi, misi[], rumus, uraian}; null = bawaan.
 *   tampilkan_filosofi: tampil singkat di beranda publik (bawaan mati sampai kepala sekolah memeriksa isinya).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('master_materi', function (Blueprint $table) {
            $table->json('tag_stes')->nullable();
            $table->json('tag_aset')->nullable();
        });
        Schema::table('school_settings', function (Blueprint $table) {
            $table->json('filosofi_lembaga')->nullable();
            $table->boolean('tampilkan_filosofi')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('master_materi', function (Blueprint $table) {
            $table->dropColumn(['tag_stes', 'tag_aset']);
        });
        Schema::table('school_settings', function (Blueprint $table) {
            $table->dropColumn(['filosofi_lembaga', 'tampilkan_filosofi']);
        });
    }
};
