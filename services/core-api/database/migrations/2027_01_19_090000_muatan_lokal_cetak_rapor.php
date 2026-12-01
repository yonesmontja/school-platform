<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * (1) Kelompok mapel menjadi pilihan tetap: "Mata Pelajaran Umum" atau "Muatan Lokal" (sebelumnya teks bebas, semua
 *     "Wajib"). subjects.nama_rapor: nama yang tercetak di rapor bila berbeda (mis. "Komunitas Sosial (Komsos)").
 *     Komsos (muatan lokal khas Sekolah Anak Papua) dan Bahasa Inggris (belum wajib di kelas 1-2; wajib mulai kelas 3
 *     pada 2027/2028) dipindah ke Muatan Lokal. Nilai yang sudah ada tidak berubah.
 * (2) trans_rapor_cetak: setiap kali rapor dibuka untuk dicetak / disimpan PDF (staf atau portal), per siswa.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subjects', function (Blueprint $table) {
            $table->string('nama_rapor', 150)->nullable()->after('nama_mapel');
        });
        DB::table('subjects')->where(fn($q) => $q->whereNull('kelompok')->orWhere('kelompok', '!=', 'Muatan Lokal'))->update(['kelompok' => 'Mata Pelajaran Umum']);
        DB::table('subjects')->where('nama_mapel', 'ilike', 'komsos')->update(['kelompok' => 'Muatan Lokal', 'nama_rapor' => 'Komunitas Sosial (Komsos)']);
        DB::table('subjects')->where('nama_mapel', 'ilike', 'bahasa inggris')->update(['kelompok' => 'Muatan Lokal']);

        Schema::create('trans_rapor_cetak', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50)->index();
            $t->string('id_kelas', 50)->nullable()->index();
            $t->string('id_periode', 50)->index();
            $t->unsignedBigInteger('id_terbit')->nullable()->index(); // rapor resmi yang dicetak; null = rapor sementara
            $t->unsignedInteger('versi')->nullable();
            $t->string('kode_verifikasi', 20)->nullable();
            $t->string('jenis_dokumen', 20)->default('lengkap'); // lengkap | akademik | p5
            $t->string('sumber', 10)->default('STAF'); // STAF | PORTAL
            $t->unsignedBigInteger('id_user')->nullable();
            $t->string('nama_user', 150)->nullable();
            $t->string('peran', 30)->nullable();
            $t->timestamp('dicetak_pada')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trans_rapor_cetak');
        Schema::table('subjects', function (Blueprint $table) {
            $table->dropColumn('nama_rapor');
        });
    }
};
