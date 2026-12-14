<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * UKS Tahap B (roadmap baris 40, fitur D): pemeriksaan berkala per semester (tinggi, berat, IMT, status gizi IMT/U WHO
 * 5–19 tahun, mata, telinga, gigi, kebersihan kuku & rambut) dan stok obat P3K dengan kedaluwarsa serta mutasi stok;
 * kunjungan UKS boleh mengambil obat dari stok.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('uks_pemeriksaan', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50);
            $t->string('id_kelas', 50)->nullable();
            $t->string('id_periode', 50);
            $t->date('tanggal');
            $t->unsignedSmallInteger('umur_bulan')->nullable();
            $t->string('jenis_kelamin', 1)->nullable();
            $t->decimal('tinggi_cm', 5, 1)->nullable();
            $t->decimal('berat_kg', 5, 1)->nullable();
            $t->decimal('imt', 5, 2)->nullable();
            $t->decimal('z_imt', 5, 2)->nullable();
            $t->string('status_gizi', 10)->nullable(); // BURUK | KURANG | BAIK | LEBIH | OBESITAS
            $t->string('mata', 6)->nullable();        // BAIK | PERLU
            $t->string('telinga', 6)->nullable();
            $t->string('gigi', 6)->nullable();
            $t->string('kebersihan', 6)->nullable();  // kuku & rambut
            $t->string('catatan', 500)->nullable();   // catatan petugas (tidak tampil di portal)
            $t->string('tindak_lanjut', 300)->nullable(); // tampil di portal (mis. disarankan periksa mata ke puskesmas)
            $t->foreignId('diperiksa_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pemeriksa', 150)->nullable();
            $t->timestamps();
            $t->unique(['id_siswa', 'id_periode']);
            $t->index(['id_periode', 'id_kelas']);
        });

        Schema::create('uks_obat', function (Blueprint $t) {
            $t->id();
            $t->string('nama', 120);
            $t->string('satuan', 30)->default('tablet');
            $t->integer('stok')->default(0);
            $t->integer('stok_minimum')->default(0);
            $t->date('kedaluwarsa')->nullable();
            $t->string('keterangan', 300)->nullable();
            $t->boolean('aktif')->default(true);
            $t->timestamps();
        });

        Schema::create('uks_obat_mutasi', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_obat')->constrained('uks_obat')->cascadeOnDelete();
            $t->date('tanggal');
            $t->string('jenis', 8); // MASUK | KELUAR | BUANG | OPNAME
            $t->integer('jumlah');  // positif; OPNAME = selisih bertanda
            $t->integer('stok_setelah');
            $t->foreignId('id_kunjungan')->nullable()->constrained('uks_kunjungan')->nullOnDelete();
            $t->string('keterangan', 300)->nullable();
            $t->foreignId('oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_oleh', 150)->nullable();
            $t->timestamps();
            $t->index(['id_obat', 'tanggal']);
        });

        Schema::table('uks_kunjungan', function (Blueprint $t) {
            $t->foreignId('id_obat')->nullable()->after('obat')->constrained('uks_obat')->nullOnDelete();
            $t->unsignedSmallInteger('jumlah_obat')->nullable()->after('id_obat');
        });
    }

    public function down(): void
    {
        Schema::table('uks_kunjungan', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_obat');
            $t->dropColumn('jumlah_obat');
        });
        Schema::dropIfExists('uks_obat_mutasi');
        Schema::dropIfExists('uks_obat');
        Schema::dropIfExists('uks_pemeriksaan');
    }
};
