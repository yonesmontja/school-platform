<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Perpustakaan Tahap A (roadmap baris 40, fitur B): katalog buku, eksemplar berlabel QR, peminjaman oleh siswa,
 * guru/staf, atau satu kelas (wali kelas penanggung jawab), perpanjangan, keterlambatan tanpa denda, dan
 * buku hilang/rusak dengan tindak lanjut.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pus_aturan', function (Blueprint $t) {
            $t->id();
            $t->unsignedSmallInteger('lama_pinjam')->default(7);
            $t->unsignedSmallInteger('lama_pinjam_kelas')->default(180);
            $t->unsignedSmallInteger('maks_siswa')->default(2);
            $t->unsignedSmallInteger('maks_guru')->default(5);
            $t->unsignedSmallInteger('maks_perpanjang')->default(1);
            $t->foreignId('diubah_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });
        DB::table('pus_aturan')->insert(['created_at' => now(), 'updated_at' => now()]);

        Schema::create('pus_buku', function (Blueprint $t) {
            $t->id();
            $t->string('judul', 200);
            $t->string('penulis', 150)->nullable();
            $t->string('penerbit', 120)->nullable();
            $t->unsignedSmallInteger('tahun')->nullable();
            $t->string('isbn', 20)->nullable()->index();
            $t->string('kategori', 30);
            $t->string('jenjang', 10)->nullable();
            $t->string('lokasi_rak', 60)->nullable();
            $t->text('sinopsis')->nullable();
            $t->string('sampul_path')->nullable();
            $t->boolean('aktif')->default(true);
            $t->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['aktif', 'kategori']);
        });

        Schema::create('pus_eksemplar', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_buku')->constrained('pus_buku')->cascadeOnDelete();
            $t->string('kode', 20)->unique();
            $t->string('kondisi', 12)->default('BAIK');
            $t->string('sumber', 60)->nullable();
            $t->date('tanggal_masuk')->nullable();
            $t->string('catatan', 255)->nullable();
            $t->timestamps();
        });

        Schema::create('pus_pinjam', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_eksemplar')->constrained('pus_eksemplar')->cascadeOnDelete();
            $t->string('jenis', 6);
            $t->string('id_siswa', 50)->nullable()->index();
            $t->string('id_guru', 50)->nullable()->index();
            $t->string('id_kelas', 50)->nullable()->index();
            $t->date('tgl_pinjam');
            $t->date('jatuh_tempo');
            $t->date('tgl_kembali')->nullable();
            $t->unsignedTinyInteger('perpanjang')->default(0);
            $t->string('status', 10)->default('DIPINJAM');
            $t->string('kondisi_kembali', 12)->nullable();
            $t->string('tindak_lanjut', 12)->nullable();
            $t->string('catatan', 255)->nullable();
            $t->foreignId('dicatat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('diterima_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['status', 'jatuh_tempo']);
            $t->index(['id_eksemplar', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pus_pinjam');
        Schema::dropIfExists('pus_eksemplar');
        Schema::dropIfExists('pus_buku');
        Schema::dropIfExists('pus_aturan');
    }
};
