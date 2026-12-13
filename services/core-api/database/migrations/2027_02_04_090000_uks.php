<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * UKS (roadmap baris 40, fitur D Tahap A): profil kesehatan siswa (rahasia, diisi orang tua di portal, diperiksa petugas UKS)
 * dengan izin obat umum, dan kunjungan UKS harian (keluhan, pemeriksaan, tindakan, obat, hasil). Tidak masuk nilai rapor.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('uks_profil', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50)->unique();
            $t->string('golongan_darah', 10)->nullable(); // A | B | AB | O | TIDAK_TAHU
            $t->text('alergi')->nullable();
            $t->text('kondisi')->nullable();     // kondisi yang perlu diperhatikan (asma, epilepsi, ...)
            $t->text('obat_rutin')->nullable();
            $t->string('darurat_nama', 150)->nullable();
            $t->string('darurat_hubungan', 60)->nullable();
            $t->string('darurat_wa', 30)->nullable();
            $t->boolean('izin_obat')->default(false); // izin orang tua memberi obat umum (parasetamol, minyak kayu putih, ...)
            $t->foreignId('izin_obat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('izin_obat_pada')->nullable();
            $t->string('status', 10)->default('MENUNGGU'); // MENUNGGU | DIPERIKSA
            $t->foreignId('diisi_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pengisi', 150)->nullable();
            $t->timestamp('diisi_pada')->nullable();
            $t->foreignId('diperiksa_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('diperiksa_pada')->nullable();
            $t->string('catatan_petugas', 500)->nullable();
            $t->timestamps();
            $t->index('status');
        });

        Schema::create('uks_kunjungan', function (Blueprint $t) {
            $t->id();
            $t->string('id_siswa', 50);
            $t->string('id_kelas', 50)->nullable();
            $t->string('id_periode', 50)->nullable();
            $t->date('tanggal');
            $t->string('jam', 5);
            $t->string('keluhan_kategori', 12); // PUSING | DEMAM | PERUT | MUAL | LUKA | SESAK | GIGI | MATA | LAINNYA
            $t->string('keluhan', 300);
            $t->decimal('suhu', 4, 1)->nullable();
            $t->text('pemeriksaan')->nullable();
            $t->text('tindakan')->nullable();
            $t->string('obat', 200)->nullable();
            $t->boolean('obat_konfirmasi_ortu')->default(false); // obat diberikan setelah menghubungi orang tua (tanpa izin umum)
            $t->string('hasil', 10); // KEMBALI | ISTIRAHAT | PULANG | RUJUK
            $t->string('rujukan', 150)->nullable();
            $t->string('dijemput', 150)->nullable();
            $t->boolean('presensi_sakit')->default(false);
            $t->string('wa_status', 12)->nullable(); // TERKIRIM | SIAP | TENANG | TANPA_NOMOR
            $t->timestamp('wa_pada')->nullable();
            $t->foreignId('dicatat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->string('nama_pencatat', 150)->nullable();
            $t->foreignId('dilengkapi_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('dilengkapi_pada')->nullable();
            $t->timestamps();
            $t->index(['tanggal', 'id_kelas']);
            $t->index(['id_siswa', 'tanggal']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('uks_kunjungan');
        Schema::dropIfExists('uks_profil');
    }
};
