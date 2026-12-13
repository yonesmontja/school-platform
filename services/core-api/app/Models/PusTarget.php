<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Target jumlah buku selesai dibaca per siswa untuk satu kelas pada satu semester. */
class PusTarget extends Model
{
    protected $table = 'pus_target';

    protected $fillable = ['id_kelas', 'id_periode', 'target_buku', 'catatan', 'diubah_oleh'];

    protected $casts = ['target_buku' => 'integer'];
}
