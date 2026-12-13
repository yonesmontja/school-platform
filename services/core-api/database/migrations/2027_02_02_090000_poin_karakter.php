<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Poin karakter (roadmap baris 40, fitur C Tahap A): katalog butir perilaku (apresiasi/pembinaan) beserta poinnya,
 * catatan per siswa yang dicatat guru, dan ambang "perlu bimbingan" bagi wali kelas. Tanpa sanksi otomatis,
 * tanpa peringkat, tidak masuk nilai rapor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kar_aturan', function (Blueprint $t) {
            $t->id();
            $t->unsignedSmallInteger('ambang_pembinaan')->default(3);
            $t->unsignedSmallInteger('rentang_hari')->default(30);
            $t->unsignedSmallInteger('ubah_hari')->default(7);
            $t->foreignId('diubah_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });
        DB::table('kar_aturan')->insert(['created_at' => now(), 'updated_at' => now()]);

        Schema::create('kar_butir', function (Blueprint $t) {
            $t->id();
            $t->string('nama', 150);
            $t->string('jenis', 10); // APRESIASI | PEMBINAAN
            $t->string('kategori', 40);
            $t->unsignedSmallInteger('poin')->default(1);
            $t->char('dimensi', 1)->default('K'); // dimensi STNKM bila dijadikan catatan anekdotal
            $t->boolean('aktif')->default(true);
            $t->unsignedSmallInteger('urutan')->default(0);
            $t->timestamps();
            $t->index(['aktif', 'jenis']);
        });

        $butir = [
            // Apresiasi
            ['Datang tepat waktu dan siap belajar', 'APRESIASI', 'Bangun pagi', 2, 'K'],
            ['Berdoa/beribadah dengan tertib', 'APRESIASI', 'Beribadah', 2, 'K'],
            ['Aktif berolahraga atau senam pagi', 'APRESIASI', 'Berolahraga', 2, 'M'],
            ['Membawa bekal sehat', 'APRESIASI', 'Makan sehat dan bergizi', 2, 'K'],
            ['Rajin bertanya dan menyelesaikan tugas', 'APRESIASI', 'Gemar belajar', 3, 'M'],
            ['Membaca buku di waktu luang', 'APRESIASI', 'Gemar belajar', 2, 'M'],
            ['Membantu teman yang kesulitan', 'APRESIASI', 'Bermasyarakat', 3, 'K'],
            ['Jujur, misalnya mengembalikan barang temuan', 'APRESIASI', 'Keimanan dan ketakwaan', 5, 'K'],
            ['Menjaga kebersihan kelas dan lingkungan', 'APRESIASI', 'Kewargaan', 2, 'K'],
            ['Berani tampil atau memimpin kegiatan', 'APRESIASI', 'Komunikasi', 3, 'M'],
            ['Bekerja sama dengan baik dalam kelompok', 'APRESIASI', 'Kolaborasi', 3, 'K'],
            ['Meraih prestasi lomba', 'APRESIASI', 'Kreativitas', 10, 'S'],
            // Pembinaan
            ['Terlambat masuk kelas', 'PEMBINAAN', 'Bangun pagi', 1, 'K'],
            ['Tidak mengerjakan tugas', 'PEMBINAAN', 'Gemar belajar', 1, 'K'],
            ['Mengganggu teman saat belajar', 'PEMBINAAN', 'Bermasyarakat', 1, 'K'],
            ['Berkata kasar atau mengejek teman', 'PEMBINAAN', 'Bermasyarakat', 2, 'K'],
            ['Tidak menjaga kebersihan', 'PEMBINAAN', 'Kewargaan', 1, 'K'],
            ['Tidak jujur, misalnya menyontek', 'PEMBINAAN', 'Keimanan dan ketakwaan', 3, 'K'],
            ['Merusak barang milik sekolah atau teman', 'PEMBINAAN', 'Kewargaan', 3, 'K'],
            ['Berkelahi', 'PEMBINAAN', 'Bermasyarakat', 5, 'K'],
        ];
        DB::table('kar_butir')->insert(array_map(fn($b, $i) => ['nama' => $b[0], 'jenis' => $b[1], 'kategori' => $b[2], 'poin' => $b[3], 'dimensi' => $b[4],
            'aktif' => true, 'urutan' => $i + 1, 'created_at' => now(), 'updated_at' => now()], $butir, array_keys($butir)));

        Schema::create('kar_catatan', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50);
            $t->string('id_kelas', 50)->nullable();
            $t->string('id_periode', 50)->nullable();
            $t->date('tanggal');
            $t->foreignId('id_butir')->nullable()->constrained('kar_butir')->nullOnDelete();
            $t->string('nama_butir', 150);
            $t->string('jenis', 10);
            $t->string('kategori', 40)->nullable();
            $t->unsignedSmallInteger('poin');
            $t->string('keterangan', 500)->nullable();
            $t->boolean('sensitif')->default(false);
            $t->string('id_jurnal', 50)->nullable();
            $t->string('id_guru', 50)->nullable();
            $t->foreignId('dicatat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pencatat', 150)->nullable();
            $t->string('tindak_lanjut', 500)->nullable();
            $t->foreignId('ditindak_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('ditindak_pada')->nullable();
            $t->timestamps();
            $t->index(['id_siswa', 'id_periode']);
            $t->index(['id_kelas', 'id_periode', 'jenis']);
            $t->index(['jenis', 'tanggal']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kar_catatan');
        Schema::dropIfExists('kar_butir');
        Schema::dropIfExists('kar_aturan');
    }
};
