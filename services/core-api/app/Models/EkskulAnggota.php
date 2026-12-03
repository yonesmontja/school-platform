<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Anggota ekskul PILIHAN pada satu semester. */
class EkskulAnggota extends Model
{
    use \App\Models\Concerns\TerkunciPeriode;

    protected $table = 'ekskul_anggota';
    protected $fillable = ['id_ekskul', 'id_periode', 'id_siswa'];
}
