<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Profil kesehatan siswa (UKS): rahasia, diisi orang tua di portal, diperiksa petugas UKS. */
class UksProfil extends Model
{
    protected $table = 'uks_profil';

    public const GOLONGAN = ['A' => 'A', 'B' => 'B', 'AB' => 'AB', 'O' => 'O', 'TIDAK_TAHU' => 'Belum tahu'];
    public const STATUS = ['MENUNGGU' => 'Menunggu diperiksa', 'DIPERIKSA' => 'Sudah diperiksa'];

    protected $fillable = [
        'id_siswa', 'golongan_darah', 'alergi', 'kondisi', 'obat_rutin', 'darurat_nama', 'darurat_hubungan', 'darurat_wa',
        'izin_obat', 'izin_obat_oleh', 'izin_obat_pada', 'status', 'diisi_oleh', 'nama_pengisi', 'diisi_pada',
        'diperiksa_oleh', 'diperiksa_pada', 'catatan_petugas',
    ];

    protected $casts = ['izin_obat' => 'boolean', 'izin_obat_pada' => 'datetime', 'diisi_pada' => 'datetime', 'diperiksa_pada' => 'datetime'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function pemeriksa(): BelongsTo { return $this->belongsTo(User::class, 'diperiksa_oleh'); }
}
