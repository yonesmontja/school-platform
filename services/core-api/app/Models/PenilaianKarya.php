<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Satu tugas/karya satu kelas × mapel yang dinilai dengan rubrik STNKM. */
class PenilaianKarya extends Model
{
    protected $table = 'penilaian_karya';
    protected $fillable = ['judul', 'id_rubrik', 'id_kelas', 'id_mapel', 'id_materi', 'id_periode', 'id_jenis', 'tanggal', 'id_guru', 'dibuat_oleh', 'terkirim_pada'];
    protected $casts = ['tanggal' => 'date:Y-m-d', 'terkirim_pada' => 'datetime'];

    public function rubrik(): BelongsTo { return $this->belongsTo(RubrikStnkm::class, 'id_rubrik'); }
    public function siswa(): HasMany { return $this->hasMany(PenilaianKaryaSiswa::class, 'id_penilaian'); }
}
