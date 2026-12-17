<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Asisten AI Tahap D (roadmap baris 43): server MCP SAPrapor untuk SATU pengguna yang ditunjuk kepala sekolah/admin,
 * dipakai dari Claude Code atau connector claude.ai. Token disimpan sebagai SHA-256 (aslinya ditampilkan sekali);
 * samaran nama siswa (Siswa-NN) tetap per pengguna agar konsisten antarpercakapan di Claude.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('asisten_mcp', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_user')->unique()->constrained('users')->cascadeOnDelete();
            $t->string('awalan', 12);
            $t->string('token_hash', 64)->unique();
            $t->jsonb('samaran')->nullable();
            $t->unsignedInteger('jumlah_panggilan')->default(0);
            $t->timestamp('terakhir_dipakai')->nullable();
            $t->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('asisten_mcp');
    }
};
