<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Rencana tindak lanjut ikut disalin ke mapel gabungan (PJOK) bersama nilai asal dan nilai remedialnya. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trans_rencana_remedial', function (Blueprint $t) {
            $t->string('id_rencana_sumber', 50)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('trans_rencana_remedial', fn(Blueprint $t) => $t->dropColumn('id_rencana_sumber'));
    }
};
