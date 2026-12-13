<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu catatan jurnal membaca siswa (diisi siswa/orang tua dari portal, diperiksa wali kelas). */
class PusJurnal extends Model
{
    protected $table = 'pus_jurnal';

    protected $fillable = [
        'id_siswa', 'id_periode', 'id_kelas', 'tanggal', 'id_buku', 'judul', 'penulis', 'halaman', 'menit', 'selesai', 'kesan',
        'dicatat_oleh', 'nama_pencatat', 'diperiksa_oleh', 'diperiksa_pada', 'tanggapan',
    ];

    protected $casts = ['tanggal' => 'date:Y-m-d', 'selesai' => 'boolean', 'halaman' => 'integer', 'menit' => 'integer', 'diperiksa_pada' => 'datetime'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function buku(): BelongsTo { return $this->belongsTo(PusBuku::class, 'id_buku'); }
    public function pemeriksa(): BelongsTo { return $this->belongsTo(User::class, 'diperiksa_oleh'); }
}
