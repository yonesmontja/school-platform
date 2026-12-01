<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Satu pemeriksaan/temuan gladi beserta tindak lanjutnya. */
class GladiSemesterItem extends Model
{
    protected $table = 'gladi_semester_item';
    public $timestamps = false;
    protected $fillable = ['id_gladi', 'urutan', 'bagian', 'status', 'pesan', 'rincian', 'href', 'tindak_lanjut', 'catatan_tindak_lanjut', 'ditindaklanjuti_oleh', 'ditindaklanjuti_pada'];
    protected $casts = ['rincian' => 'array', 'ditindaklanjuti_pada' => 'datetime'];
}
