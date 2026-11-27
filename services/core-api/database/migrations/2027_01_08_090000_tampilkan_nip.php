<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sakelar NIP: sekolah swasta (guru dan kepala sekolah bukan ASN) tidak memakai NIP. Bila mati, label "NIP" diganti
 * "NIK" dan baris "NIP. …" tidak dicetak di tanda tangan rapor, surat, buku induk, dan dokumen resmi lain.
 * Bawaan mati: sekolah pertama yang memakai aplikasi ini adalah sekolah swasta.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->boolean('tampilkan_nip')->default(false)->after('nip_kepsek');
        });
    }

    public function down(): void
    {
        Schema::table('school_settings', function (Blueprint $table) {
            $table->dropColumn('tampilkan_nip');
        });
    }
};
