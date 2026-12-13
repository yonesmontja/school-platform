<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kehadiran guru & staf (roadmap baris 40, Tahap B): pengajuan izin dan guru pengganti.
 * kehadiran_staf_izin: pengajuan izin/sakit/cuti/dinas luar satu staf untuk rentang tanggal, dengan alasan dan lampiran
 *   privat (mis. surat dokter); diputuskan kepala sekolah (izin kepala sekolah sendiri langsung tercatat).
 *   Saat disetujui, setiap hari kerja dalam rentang mendapat baris kehadiran_staf berketerangan (id_izin menautkannya).
 * kehadiran_staf_pengganti: guru pengganti per sesi trans_jadwal milik guru yang izin; id_guru_pengganti null berarti
 *   sesi ditangani tanpa guru pengganti (tugas mandiri), dengan catatan tugas untuk kelas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kehadiran_staf_izin', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_user')->constrained('users')->cascadeOnDelete();
            $t->string('jenis', 12);                          // IZIN | SAKIT | CUTI | DINAS_LUAR
            $t->date('mulai');
            $t->date('selesai');
            $t->text('alasan');
            $t->json('lampiran')->nullable();                 // [{path, nama, mime, ukuran}] berkas privat
            $t->string('status', 10)->default('DIAJUKAN');    // DIAJUKAN | DISETUJUI | DITOLAK | DIBATALKAN
            $t->text('catatan_keputusan')->nullable();
            $t->unsignedBigInteger('diputuskan_oleh')->nullable();
            $t->timestamp('diputuskan_pada')->nullable();
            $t->unsignedBigInteger('dibatalkan_oleh')->nullable();
            $t->timestamps();
            $t->index(['id_user', 'mulai']);
            $t->index(['status', 'mulai']);
        });

        Schema::table('kehadiran_staf', function (Blueprint $t) {
            $t->foreignId('id_izin')->nullable()->after('keterangan')->constrained('kehadiran_staf_izin')->nullOnDelete();
        });

        Schema::create('kehadiran_staf_pengganti', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_izin')->constrained('kehadiran_staf_izin')->cascadeOnDelete();
            $t->string('id_jadwal', 50)->unique();
            $t->string('id_guru_asal', 50)->index();
            $t->string('id_guru_pengganti', 50)->nullable()->index(); // null = tanpa guru pengganti (tugas mandiri)
            $t->text('catatan')->nullable();                           // tugas/pesan untuk kelas atau pengganti
            $t->unsignedBigInteger('ditunjuk_oleh')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kehadiran_staf_pengganti');
        Schema::table('kehadiran_staf', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_izin');
        });
        Schema::dropIfExists('kehadiran_staf_izin');
    }
};
