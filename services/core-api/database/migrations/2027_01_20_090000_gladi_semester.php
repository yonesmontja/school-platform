<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Gladi Tutup Semester dari aplikasi (admin & kepala sekolah). Satu baris gladi_semester per gladi: opsi, pelaksana,
 * waktu, status, jumlah hasil, potret angka sebelum/sesudah, sumber salinan, kode & tanda tangan berita acara.
 * gladi_semester_item: setiap pemeriksaan/temuan (bagian, status, pesan, rincian terstruktur, tautan) beserta tindak lanjutnya.
 * Gladi dijalankan pada salinan database (<db>_gladi) yang dibuat dan dihapus otomatis; data asli tidak disentuh.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gladi_semester', function (Blueprint $t) {
            $t->id();
            $t->string('kode', 12)->unique();
            $t->string('id_periode_asal', 50)->index();
            $t->string('id_periode_tujuan', 50)->nullable();
            $t->string('label_asal', 80)->nullable();
            $t->string('label_tujuan', 80)->nullable();
            $t->json('opsi')->nullable(); // tanggal_mulai, tanggal_selesai, salin_jadwal
            $t->string('status', 12)->default('ANTRE')->index(); // ANTRE | BERJALAN | LULUS | TEMUAN | GALAT
            $t->string('tahap', 120)->nullable(); // keterangan kemajuan selama berjalan
            $t->unsignedInteger('jumlah_ok')->default(0);
            $t->unsignedInteger('jumlah_gagal')->default(0);
            $t->unsignedInteger('jumlah_perhatian')->default(0);
            $t->json('potret')->nullable();   // angka sebelum & sesudah (kelas, siswa, wali, pengampu, nilai, rapor, sesi jadwal, ...)
            $t->json('ringkasan_tutup')->nullable(); // ringkasan dari wizard Tutup Semester di salinan
            $t->json('sumber')->nullable();   // nama salinan, jumlah tabel & baris, versi aplikasi
            $t->text('pesan_galat')->nullable();
            $t->unsignedBigInteger('id_user')->nullable();
            $t->string('nama_user', 150)->nullable();
            $t->string('peran', 30)->nullable();
            $t->timestamp('mulai_pada')->nullable();
            $t->timestamp('selesai_pada')->nullable();
            $t->unsignedInteger('durasi_detik')->nullable();
            $t->unsignedBigInteger('id_tte')->nullable(); // pengesahan berita acara oleh kepala sekolah (PIN)
            $t->timestamps();
        });
        Schema::create('gladi_semester_item', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_gladi')->constrained('gladi_semester')->cascadeOnDelete();
            $t->unsignedInteger('urutan');
            $t->string('bagian', 80);
            $t->string('status', 10); // OK | GAGAL | PERHATIAN | INFO
            $t->text('pesan');
            $t->json('rincian')->nullable();
            $t->string('href', 200)->nullable();
            $t->string('tindak_lanjut', 10)->nullable(); // BELUM | SELESAI (hanya GAGAL & PERHATIAN)
            $t->text('catatan_tindak_lanjut')->nullable();
            $t->string('ditindaklanjuti_oleh', 150)->nullable();
            $t->timestamp('ditindaklanjuti_pada')->nullable();
            $t->index(['id_gladi', 'urutan']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gladi_semester_item');
        Schema::dropIfExists('gladi_semester');
    }
};
