<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Asisten AI Tahap C (roadmap baris 43): jawaban asisten yang disimpan ke Notebook (lalu Jadikan… soal/ATP/modul/peta tema)
 * diingat catatannya, agar menekan Jadikan… berkali-kali tidak membuat catatan kembar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('asisten_pesan', function (Blueprint $t) {
            $t->foreignId('id_catatan_notebook')->nullable()->after('alat')->constrained('notebook_catatan')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('asisten_pesan', function (Blueprint $t) {
            $t->dropConstrainedForeignId('id_catatan_notebook');
        });
    }
};
