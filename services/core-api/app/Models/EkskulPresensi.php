<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Kehadiran satu siswa pada satu pertemuan ekskul (H/S/I/A). Kunci semester diperiksa lewat pertemuannya. */
class EkskulPresensi extends Model
{
    protected $table = 'ekskul_presensi';
    protected $fillable = ['id_pertemuan', 'id_siswa', 'status'];
}
