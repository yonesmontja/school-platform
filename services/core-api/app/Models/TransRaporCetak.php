<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu kali rapor siswa dibuka untuk dicetak / disimpan PDF (staf atau portal). */
class TransRaporCetak extends Model
{
    protected $table = 'trans_rapor_cetak';
    public $timestamps = false;
    protected $fillable = ['id_siswa', 'id_kelas', 'id_periode', 'id_terbit', 'versi', 'kode_verifikasi', 'jenis_dokumen', 'sumber', 'id_user', 'nama_user', 'peran', 'dicetak_pada'];
    protected $casts = ['dicetak_pada' => 'datetime', 'versi' => 'integer'];

    public function terbit(): BelongsTo { return $this->belongsTo(TransRaporTerbit::class, 'id_terbit'); }
    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
}
