<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Penilaian karya & jawaban uraian berbantuan AI dengan rubrik STNKM.
 * rubrik_stnkm: rubrik yang bisa dipakai ulang; kriteria JSON = kriteria UMUM (lima dimensi S-T-N-K-M) dan SPESIFIK
 *   (dari TP/IKTP, tiap kriteria terpetakan ke satu dimensi, boleh tertaut ke IKTP), masing-masing 4 level berdeskriptor.
 * penilaian_karya: satu tugas/karya untuk satu kelas × mapel (× materi) yang dinilai dengan sebuah rubrik.
 * penilaian_karya_siswa: foto karya (privat), usulan AI (level, alasan, transkrip, umpan balik), nilai yang disetujui guru,
 *   poin STNKM, serta tautan ke Input Nilai dan e-portofolio.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rubrik_stnkm', function (Blueprint $t) {
            $t->id();
            $t->string('judul', 200);
            $t->string('id_mapel', 50)->nullable()->index();
            $t->string('id_materi', 50)->nullable()->index();
            $t->string('jenis_karya', 40)->nullable(); // TULISAN | GAMBAR | PRAKARYA | URAIAN | PROYEK | LAINNYA
            $t->text('deskripsi_tugas')->nullable();
            $t->json('kriteria');
            $t->string('sumber', 10)->default('MANUAL'); // AI | MANUAL
            $t->string('ai_mode', 20)->nullable();
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->string('nama_pembuat', 150)->nullable();
            $t->timestamps();
        });
        Schema::create('penilaian_karya', function (Blueprint $t) {
            $t->id();
            $t->string('judul', 200);
            $t->foreignId('id_rubrik')->nullable()->constrained('rubrik_stnkm')->nullOnDelete();
            $t->string('id_kelas', 50)->index();
            $t->string('id_mapel', 50)->index();
            $t->string('id_materi', 50)->nullable();
            $t->string('id_periode', 50)->index();
            $t->string('id_jenis', 50)->nullable();
            $t->date('tanggal');
            $t->string('id_guru', 50)->nullable();
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->timestamp('terkirim_pada')->nullable();
            $t->timestamps();
        });
        Schema::create('penilaian_karya_siswa', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_penilaian')->constrained('penilaian_karya')->cascadeOnDelete();
            $t->string('id_siswa', 50)->index();
            $t->json('foto')->nullable(); // path privat di disk local
            $t->string('status', 12)->default('BELUM'); // BELUM | USULAN_AI | DISETUJUI
            $t->json('skor')->nullable();   // {kode_kriteria: level 1-4}
            $t->json('alasan')->nullable(); // {kode_kriteria: alasan}
            $t->text('transkrip')->nullable();
            $t->text('umpan_balik')->nullable();
            $t->decimal('nilai', 5, 2)->nullable();
            $t->json('poin')->nullable();   // {S,T,N,K,M} 0-100
            $t->string('ai_mode', 20)->nullable();
            $t->timestamp('dibaca_pada')->nullable();
            $t->unsignedBigInteger('disetujui_oleh')->nullable();
            $t->timestamp('disetujui_pada')->nullable();
            $t->unsignedBigInteger('id_portofolio')->nullable();
            $t->timestamps();
            $t->unique(['id_penilaian', 'id_siswa']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('penilaian_karya_siswa');
        Schema::dropIfExists('penilaian_karya');
        Schema::dropIfExists('rubrik_stnkm');
    }
};
