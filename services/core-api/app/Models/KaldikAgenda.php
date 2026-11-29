<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class KaldikAgenda extends Model
{
    protected $table = 'kaldik_agenda';
    protected $fillable = ['id_kaldik', 'nama', 'kategori', 'pengaruh', 'mulai', 'selesai', 'sumber', 'perlu_cek', 'warna', 'keterangan'];
    protected $casts = ['mulai' => 'date:Y-m-d', 'selesai' => 'date:Y-m-d', 'perlu_cek' => 'boolean'];

    public function kaldik()
    {
        return $this->belongsTo(Kaldik::class, 'id_kaldik', 'id_kaldik');
    }
}
