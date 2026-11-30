<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Arsip penetapan Kaldik; dibuat sekali dan tidak pernah diubah. */
class KaldikVersi extends Model
{
    protected $table = 'kaldik_versi';
    protected $fillable = ['id_kaldik', 'versi', 'nomor_sk', 'tanggal_penetapan', 'penetap', 'alasan', 'isi', 'ringkasan', 'dampak', 'ditetapkan_oleh', 'id_tte'];
    protected $casts = ['tanggal_penetapan' => 'date:Y-m-d', 'penetap' => 'array', 'isi' => 'array', 'ringkasan' => 'array', 'dampak' => 'array', 'versi' => 'integer'];

    public function kaldik()
    {
        return $this->belongsTo(Kaldik::class, 'id_kaldik', 'id_kaldik');
    }
}
