<?php

use App\Models\SupervisiInstrumen;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Supervisi akademik.
 * supervisi_instrumen: tiga instrumen sekolah (TELAAH_MODUL, OBSERVASI, PASCA) berisi butir {kode, kelompok, uraian}
 *   skor 1–4; isi bawaan bisa diubah kepala sekolah.
 * supervisi: satu kegiatan supervisi seorang guru oleh kepala sekolah atau guru senior yang ditunjuk; butir instrumen
 *   dibekukan saat dijadwalkan, lalu pra-observasi (guru), penilaian (supervisor), refleksi (guru), tanda tangan keduanya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('supervisi_instrumen', function (Blueprint $t) {
            $t->id();
            $t->string('kode', 20)->unique();      // TELAAH_MODUL | OBSERVASI | PASCA
            $t->string('nama', 150);
            $t->text('petunjuk')->nullable();
            $t->json('butir');                     // [{kode, kelompok, uraian}]
            $t->unsignedTinyInteger('urutan')->default(0);
            $t->unsignedBigInteger('diubah_oleh')->nullable();
            $t->timestamps();
        });
        Schema::create('supervisi', function (Blueprint $t) {
            $t->id();
            $t->string('id_periode', 50)->index();
            $t->string('id_guru', 50)->index();          // guru yang disupervisi
            $t->foreignId('id_supervisor')->constrained('users'); // kepala sekolah atau guru senior yang ditunjuk
            $t->date('tanggal');
            $t->string('jam_mulai', 5)->nullable();
            $t->string('id_jadwal', 50)->nullable();     // sesi jadwal yang diobservasi
            $t->string('id_kelas', 50)->nullable();
            $t->string('id_mapel', 50)->nullable();
            $t->string('id_modul', 50)->nullable();      // modul ajar yang ditelaah
            $t->json('instrumen');                       // butir instrumen dibekukan: [{kode, nama, butir:[…]}]
            $t->string('status', 15)->default('DIJADWALKAN'); // DIJADWALKAN | SELESAI
            $t->json('pra')->nullable();                 // pra-observasi oleh guru: {tujuan, fokus, kendala}
            $t->timestamp('pra_diisi_pada')->nullable();
            $t->json('skor')->nullable();                // {kode_instrumen: {kode_butir: 1..4}}
            $t->json('catatan')->nullable();             // {kode_instrumen: teks}
            $t->text('kekuatan')->nullable();
            $t->text('perbaikan')->nullable();
            $t->text('rekomendasi')->nullable();
            $t->decimal('nilai', 5, 2)->nullable();
            $t->string('predikat', 20)->nullable();
            $t->json('foto')->nullable();                // bukti foto (berkas privat)
            $t->text('refleksi')->nullable();            // refleksi guru setelah hasil dibuka
            $t->timestamp('refleksi_pada')->nullable();
            $t->timestamp('selesai_pada')->nullable();
            $t->unsignedBigInteger('id_tte_supervisor')->nullable();
            $t->unsignedBigInteger('id_tte_guru')->nullable();
            $t->unsignedBigInteger('diisi_oleh')->nullable(); // akun yang terakhir mengisi penilaian
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->timestamps();
            $t->index(['id_periode', 'id_supervisor']);
        });

        $sekarang = now();
        foreach (SupervisiInstrumen::BAWAAN as $i => $x) {
            DB::table('supervisi_instrumen')->insert(['kode' => $x['kode'], 'nama' => $x['nama'], 'petunjuk' => $x['petunjuk'],
                'butir' => json_encode($x['butir'], JSON_UNESCAPED_UNICODE), 'urutan' => $i + 1, 'created_at' => $sekarang, 'updated_at' => $sekarang]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('supervisi');
        Schema::dropIfExists('supervisi_instrumen');
    }
};
