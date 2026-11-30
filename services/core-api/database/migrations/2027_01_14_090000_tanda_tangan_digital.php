<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tanda Tangan Digital (TTE tidak tersertifikasi) untuk kepala sekolah dan guru.
 * - tte_profil: satu per akun; bentuk GORESAN (goresan di layar, berkas privat) atau BLOK ("Ditandatangani secara
 *   elektronik"), PIN tanda tangan 6 angka (hash) dengan penguncian setelah salah berulang.
 * - tte_pengesahan: catatan setiap penandatanganan (siapa, jabatan, dokumen, sidik isi, stempel) yang bisa dicek
 *   publik lewat kode/QR di /verifikasi/tte/{kode}; tidak pernah diubah kecuali dicabut dengan alasan.
 * - school_settings: warna & teks stempel sekolah yang dibuat otomatis dari logo.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tte_profil', function (Blueprint $t) {
            $t->foreignId('id_user')->primary()->constrained('users')->cascadeOnDelete();
            $t->string('bentuk', 10)->default('GORESAN'); // GORESAN | BLOK
            $t->string('goresan_url')->nullable();
            $t->string('pin_hash')->nullable();
            $t->unsignedSmallInteger('pin_gagal')->default(0);
            $t->timestamp('pin_kunci_sampai')->nullable();
            $t->timestamp('pin_diatur_pada')->nullable();
            $t->timestamps();
        });

        Schema::create('tte_pengesahan', function (Blueprint $t) {
            $t->id();
            $t->string('kode', 12)->unique();
            $t->foreignId('id_user')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama', 150);
            $t->string('jabatan', 100);
            $t->string('nip', 40)->nullable();
            $t->string('bentuk', 10);
            $t->boolean('stempel')->default(false);
            $t->string('jenis', 30); // RAPOR, SURAT, KALDIK, KENAIKAN, BUKU_INDUK, ...
            $t->string('id_dokumen', 80);
            $t->string('judul', 250);
            $t->string('sidik', 64); // SHA-256 isi dokumen saat ditandatangani
            $t->jsonb('meta')->nullable();
            $t->timestamp('dicabut_pada')->nullable();
            $t->string('alasan_cabut', 300)->nullable();
            $t->timestamps();
            $t->index(['jenis', 'id_dokumen']);
        });

        Schema::table('school_settings', function (Blueprint $t) {
            $t->string('stempel_warna', 9)->nullable();
            $t->string('stempel_teks', 80)->nullable(); // teks lingkar bawah, bawaan: kota
        });
    }

    public function down(): void
    {
        Schema::table('school_settings', function (Blueprint $t) {
            $t->dropColumn(['stempel_warna', 'stempel_teks']);
        });
        Schema::dropIfExists('tte_pengesahan');
        Schema::dropIfExists('tte_profil');
    }
};
