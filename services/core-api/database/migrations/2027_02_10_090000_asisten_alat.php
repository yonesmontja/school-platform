<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Roadmap baris 43 Tahap B — Asisten AI membaca data SAPrapor lewat alat (tool use):
 * - asisten_percakapan.samaran: id_siswa → samaran tetap (Siswa-01, …) per percakapan; nama asli tidak pernah dikirim ke Claude
 *   dan dikembalikan hanya di layar pemiliknya.
 * - asisten_pesan.alat: alat yang dipakai untuk satu jawaban (nama + kelas/mapel), untuk tanda "Data dari SAPrapor".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('asisten_percakapan', fn(Blueprint $t) => $t->jsonb('samaran')->nullable());
        Schema::table('asisten_pesan', fn(Blueprint $t) => $t->jsonb('alat')->nullable());
    }

    public function down(): void
    {
        Schema::table('asisten_pesan', fn(Blueprint $t) => $t->dropColumn('alat'));
        Schema::table('asisten_percakapan', fn(Blueprint $t) => $t->dropColumn('samaran'));
    }
};
