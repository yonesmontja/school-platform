<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Satu pertemuan ekskul: kegiatan dan kehadiran anggota. */
class EkskulPertemuan extends Model
{
    use \App\Models\Concerns\TerkunciPeriode;

    protected $table = 'ekskul_pertemuan';
    protected $fillable = ['id_ekskul', 'id_periode', 'tanggal', 'kegiatan', 'catatan', 'dibuat_oleh', 'nama_pengisi'];
    protected $casts = ['tanggal' => 'date:Y-m-d'];

    public function ekskul(): BelongsTo { return $this->belongsTo(Ekskul::class, 'id_ekskul'); }
    public function presensi(): HasMany { return $this->hasMany(EkskulPresensi::class, 'id_pertemuan'); }
}
