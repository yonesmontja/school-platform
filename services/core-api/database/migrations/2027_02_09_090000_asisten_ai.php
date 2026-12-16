<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Roadmap baris 43 Tahap A — Asisten AI: percakapan dengan Claude di dalam SAPrapor.
 * - asisten_percakapan: milik pribadi satu akun (maks. 30, terhapus otomatis setelah satu semester kecuali disematkan).
 * - asisten_pesan: isi pesan; konten mentah jawaban Claude disimpan untuk dikirim ulang apa adanya di giliran berikutnya.
 * - asisten_pemakaian: rekap token & biaya per akun per bulan (tetap ada walau percakapannya dihapus) untuk kuota dan
 *   pantauan kepala sekolah; kepala sekolah hanya melihat pemakaian, tidak pernah isi percakapan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('asisten_percakapan', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_user')->constrained('users')->cascadeOnDelete();
            $t->string('judul', 200);
            $t->string('model', 10)->default('SONNET');
            $t->boolean('disematkan')->default(false);
            $t->timestamps();
            $t->index(['id_user', 'updated_at']);
        });

        Schema::create('asisten_pesan', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_percakapan')->constrained('asisten_percakapan')->cascadeOnDelete();
            $t->string('peran', 10); // user | assistant
            $t->text('isi');
            $t->jsonb('konten')->nullable();   // blok konten mentah jawaban Claude (termasuk blok thinking)
            $t->jsonb('lampiran')->nullable(); // [{nama, mime, ukuran, path}]
            $t->string('model', 60)->nullable();
            $t->unsignedInteger('token_masuk')->default(0);
            $t->unsignedInteger('token_keluar')->default(0);
            $t->unsignedInteger('token_cache_baca')->default(0);
            $t->unsignedInteger('token_cache_tulis')->default(0);
            $t->decimal('biaya_usd', 10, 5)->default(0);
            $t->timestamps();
            $t->index(['id_percakapan', 'id']);
        });

        Schema::create('asisten_pemakaian', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_user')->constrained('users')->cascadeOnDelete();
            $t->char('bulan', 7); // YYYY-MM
            $t->unsignedInteger('jumlah_giliran')->default(0);
            $t->unsignedBigInteger('token_masuk')->default(0);
            $t->unsignedBigInteger('token_keluar')->default(0);
            $t->decimal('biaya_usd', 10, 4)->default(0);
            $t->timestamps();
            $t->unique(['id_user', 'bulan']);
        });

        Schema::table('school_settings', function (Blueprint $t) {
            $t->boolean('asisten_aktif')->default(true);
            $t->decimal('asisten_kuota_usd', 8, 2)->default(5);
        });
    }

    public function down(): void
    {
        Schema::table('school_settings', fn(Blueprint $t) => $t->dropColumn(['asisten_aktif', 'asisten_kuota_usd']));
        Schema::dropIfExists('asisten_pemakaian');
        Schema::dropIfExists('asisten_pesan');
        Schema::dropIfExists('asisten_percakapan');
    }
};
