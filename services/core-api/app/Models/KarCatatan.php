<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu catatan poin karakter seorang siswa (salinan nama/jenis/poin butir saat dicatat). */
class KarCatatan extends Model
{
    protected $table = 'kar_catatan';

    protected $fillable = [
        'id_siswa', 'id_kelas', 'id_periode', 'tanggal', 'id_butir', 'nama_butir', 'jenis', 'kategori', 'poin', 'keterangan', 'sensitif',
        'id_jurnal', 'id_guru', 'dicatat_oleh', 'nama_pencatat', 'tindak_lanjut', 'ditindak_oleh', 'ditindak_pada', 'id_kasus',
    ];

    protected $casts = ['tanggal' => 'date:Y-m-d', 'poin' => 'integer', 'sensitif' => 'boolean', 'ditindak_pada' => 'datetime'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function penindak(): BelongsTo { return $this->belongsTo(User::class, 'ditindak_oleh'); }
}
