<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kalender Akademik (Kaldik) satuan pendidikan, satu per tahun ajaran, ditetapkan kepala sekolah.
 * - kaldik: salinan kerja (rentang semester, hari sekolah, target minggu efektif) + status penetapan.
 * - kaldik_agenda: agenda bertanggal; pengaruh LIBUR (tanpa KBM), TIDAK_EFEKTIF (minggu tidak efektif), KEGIATAN (informasi).
 * - kaldik_versi: arsip setiap penetapan (isi, penetap yang dibekukan, alasan revisi, dampak) — tidak pernah diubah.
 * Saat ditetapkan, Kaldik disinkronkan ke master_periode (tanggal & minggu tidak efektif) dan hari_libur (id_kaldik).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kaldik', function (Blueprint $t) {
            $t->string('id_kaldik', 40)->primary();
            $t->string('tahun_ajaran', 20)->unique();
            $t->date('ganjil_mulai')->nullable();
            $t->date('ganjil_selesai')->nullable();
            $t->date('genap_mulai')->nullable();
            $t->date('genap_selesai')->nullable();
            $t->jsonb('hari_sekolah'); // ISO: 1 = Senin … 6 = Sabtu
            $t->unsignedSmallInteger('target_minggu')->default(18); // target minggu efektif per semester
            $t->string('rujukan', 300)->nullable(); // mis. SK Kaldik Dinas Pendidikan Kab. Nabire
            $t->text('catatan')->nullable();
            $t->string('status', 12)->default('DRAF'); // DRAF | DITETAPKAN | DIUBAH
            $t->unsignedInteger('versi')->default(0); // versi penetapan terakhir (0 = belum pernah)
            $t->timestamps();
        });

        Schema::create('kaldik_agenda', function (Blueprint $t) {
            $t->id();
            $t->string('id_kaldik', 40);
            $t->string('nama', 150);
            $t->string('kategori', 30);
            $t->string('pengaruh', 15); // LIBUR | TIDAK_EFEKTIF | KEGIATAN
            $t->date('mulai');
            $t->date('selesai');
            $t->string('sumber', 12)->default('SEKOLAH'); // NASIONAL | DAERAH | SEKOLAH
            $t->boolean('perlu_cek')->default(false);
            $t->string('warna', 9)->nullable();
            $t->text('keterangan')->nullable();
            $t->timestamps();
            $t->foreign('id_kaldik')->references('id_kaldik')->on('kaldik')->cascadeOnDelete();
            $t->index(['id_kaldik', 'mulai']);
        });

        Schema::create('kaldik_versi', function (Blueprint $t) {
            $t->id();
            $t->string('id_kaldik', 40);
            $t->unsignedInteger('versi');
            $t->string('nomor_sk', 120)->nullable();
            $t->date('tanggal_penetapan');
            $t->jsonb('penetap'); // {nama, nip, ttd_url, akun} dibekukan saat penetapan
            $t->text('alasan')->nullable(); // wajib untuk revisi (versi > 1)
            $t->jsonb('isi'); // salinan kaldik + agenda saat ditetapkan
            $t->jsonb('ringkasan')->nullable(); // minggu & hari efektif per semester
            $t->jsonb('dampak')->nullable();
            $t->foreignId('ditetapkan_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->foreign('id_kaldik')->references('id_kaldik')->on('kaldik')->cascadeOnDelete();
            $t->unique(['id_kaldik', 'versi']);
        });

        Schema::table('hari_libur', function (Blueprint $t) {
            $t->string('id_kaldik', 40)->nullable()->index(); // baris hasil sinkron Kaldik yang ditetapkan
        });
    }

    public function down(): void
    {
        Schema::table('hari_libur', fn(Blueprint $t) => $t->dropColumn('id_kaldik'));
        Schema::dropIfExists('kaldik_versi');
        Schema::dropIfExists('kaldik_agenda');
        Schema::dropIfExists('kaldik');
    }
};
