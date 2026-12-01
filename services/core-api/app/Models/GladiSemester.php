<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Satu gladi Tutup Semester pada salinan database (lihat semester:gladi-antrean). */
class GladiSemester extends Model
{
    protected $table = 'gladi_semester';
    protected $fillable = ['kode', 'id_periode_asal', 'id_periode_tujuan', 'label_asal', 'label_tujuan', 'opsi', 'status', 'tahap',
        'jumlah_ok', 'jumlah_gagal', 'jumlah_perhatian', 'potret', 'ringkasan_tutup', 'sumber', 'pesan_galat',
        'id_user', 'nama_user', 'peran', 'mulai_pada', 'selesai_pada', 'durasi_detik', 'id_tte'];
    protected $casts = ['opsi' => 'array', 'potret' => 'array', 'ringkasan_tutup' => 'array', 'sumber' => 'array',
        'mulai_pada' => 'datetime', 'selesai_pada' => 'datetime'];

    public const SELESAI = ['LULUS', 'TEMUAN', 'GALAT'];

    public function item(): HasMany { return $this->hasMany(GladiSemesterItem::class, 'id_gladi')->orderBy('urutan'); }
}
