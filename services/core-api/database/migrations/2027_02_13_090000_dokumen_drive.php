<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Impor Google Drive ke Pustaka Dokumen: sumber_tipe DRIVE menyimpan id berkas Drive dan waktu ubah terakhirnya,
 * agar "Perbarui dari Drive" hanya mengambil ulang berkas yang berubah. Tidak ada token Google yang disimpan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('dokumen_rujukan', function (Blueprint $t) {
            $t->string('drive_file_id', 120)->nullable()->index();
            $t->timestamp('drive_diubah')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('dokumen_rujukan', function (Blueprint $t) {
            $t->dropIndex(['drive_file_id']);
            $t->dropColumn(['drive_file_id', 'drive_diubah']);
        });
    }
};
