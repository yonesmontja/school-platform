<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mutasi siswa (roadmap baris 41, Tahap A: mutasi keluar). Orang tua mengajukan pindah sekolah dari portal (atau TU atas
 * nama orang tua), mengunggah permohonan & pernyataan bermaterai; operator memeriksa berkas; kepala sekolah menyetujui
 * dan Surat Persetujuan Mutasi terbit lewat Surat & Arsip (nomor, tanda tangan elektronik, QR); operator mencatat
 * langkah Dapodik dan mengunggah Surat Keterangan Mutasi dari Dapodik, lalu status siswa menjadi Mutasi.
 * Kolom `jenis` disiapkan untuk mutasi masuk (Tahap B, jalur Pindahan di SPMB).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mutasi_siswa', function (Blueprint $t) {
            $t->id();
            $t->string('nomor', 30)->unique();                 // MUT-2026-0001
            $t->string('jenis', 6)->default('KELUAR');         // KELUAR | MASUK
            $t->string('id_siswa', 50)->index();
            $t->string('id_kelas', 50)->nullable();            // rombel saat diajukan
            $t->string('id_periode', 50)->nullable();
            $t->string('status', 16)->default('DIAJUKAN')->index(); // DIAJUKAN | PERLU_PERBAIKAN | DIVERIFIKASI | DISETUJUI | SELESAI | DITOLAK | DIBATALKAN
            // Sekolah tujuan
            $t->string('sekolah_tujuan', 150);
            $t->string('npsn_tujuan', 20)->nullable();
            $t->string('kecamatan_tujuan', 100)->nullable();
            $t->string('kabupaten_tujuan', 100)->nullable();
            $t->string('provinsi_tujuan', 100)->nullable();
            $t->boolean('antar_kabupaten')->default(false);
            $t->string('alasan', 500);
            $t->date('rencana_pindah')->nullable();
            // Pemohon (orang tua/wali yang menandatangani permohonan)
            $t->string('nama_pemohon', 150);
            $t->string('hubungan_pemohon', 20);                // AYAH | IBU | WALI
            $t->string('alamat_pemohon', 300)->nullable();
            $t->string('wa_pemohon', 30)->nullable();
            $t->string('sumber', 8)->default('PORTAL');        // PORTAL | STAF
            $t->foreignId('diajukan_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diajukan_pada')->nullable();
            // Pemeriksaan operator
            $t->string('catatan_perbaikan', 500)->nullable();
            $t->foreignId('diverifikasi_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diverifikasi_pada')->nullable();
            // Persetujuan kepala sekolah → Surat Persetujuan Mutasi (Surat & Arsip)
            $t->foreignId('id_surat')->nullable()->constrained('surat_keluar')->nullOnDelete();
            $t->foreignId('disetujui_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('disetujui_pada')->nullable();
            $t->string('alasan_tolak', 500)->nullable();
            // Dapodik & penyelesaian
            $t->boolean('dapodik_keluar')->default(false);
            $t->string('nomor_sk_dapodik', 100)->nullable();
            $t->foreignId('dapodik_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('dapodik_pada')->nullable();
            $t->date('tanggal_keluar')->nullable();
            $t->foreignId('diselesaikan_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diselesaikan_pada')->nullable();
            $t->string('alasan_batal', 300)->nullable();
            $t->timestamps();
        });

        Schema::create('mutasi_berkas', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_mutasi')->constrained('mutasi_siswa')->cascadeOnDelete();
            $t->string('jenis', 20); // PERMOHONAN | PERNYATAAN | KESEDIAAN_TUJUAN | REKOMENDASI_DINAS | SK_DAPODIK | LAINNYA
            $t->string('path', 255);
            $t->string('nama', 200)->nullable();
            $t->string('mime', 120)->nullable();
            $t->unsignedInteger('ukuran')->default(0);
            $t->string('status', 10)->default('MENUNGGU'); // MENUNGGU | SAH | DITOLAK
            $t->string('catatan', 300)->nullable();
            $t->foreignId('diunggah_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('diperiksa_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diperiksa_pada')->nullable();
            $t->timestamps();
            $t->index(['id_mutasi', 'jenis']);
        });

        // Bentuk cetak surat keluar: BIASA (nomor/sifat/perihal/kepada) atau KETERANGAN (judul di tengah + nomor, seperti
        // surat persetujuan mutasi dan surat keterangan).
        Schema::table('surat_keluar', function (Blueprint $t) {
            $t->string('bentuk', 12)->default('BIASA');
        });
    }

    public function down(): void
    {
        Schema::table('surat_keluar', fn(Blueprint $t) => $t->dropColumn('bentuk'));
        Schema::dropIfExists('mutasi_berkas');
        Schema::dropIfExists('mutasi_siswa');
    }
};
