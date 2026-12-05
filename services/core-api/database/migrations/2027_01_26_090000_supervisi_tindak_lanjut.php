<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tindak lanjut supervisi akademik: coaching, pelatihan, observasi ulang, dll. dengan tenggat; ditandai selesai
 * oleh guru, supervisor, atau kepala sekolah beserta catatan hasilnya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('supervisi_tindak_lanjut', function (Blueprint $t) {
            $t->id();
            $t->foreignId('id_supervisi')->constrained('supervisi')->cascadeOnDelete();
            $t->string('jenis', 20)->default('COACHING'); // COACHING | PELATIHAN | OBSERVASI_ULANG | TEMAN_SEJAWAT | LAINNYA
            $t->text('uraian');
            $t->date('tenggat');
            $t->string('status', 10)->default('RENCANA'); // RENCANA | SELESAI
            $t->text('hasil')->nullable();
            $t->timestamp('selesai_pada')->nullable();
            $t->unsignedBigInteger('selesai_oleh')->nullable();
            $t->unsignedBigInteger('dibuat_oleh')->nullable();
            $t->timestamps();
            $t->index(['status', 'tenggat']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('supervisi_tindak_lanjut');
    }
};
