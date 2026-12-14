<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Pemeriksaan kesehatan berkala UKS per siswa per semester (antropometri + skrining). */
class UksPemeriksaan extends Model
{
    protected $table = 'uks_pemeriksaan';

    public const SKRINING = ['mata' => 'Mata', 'telinga' => 'Telinga', 'gigi' => 'Gigi', 'kebersihan' => 'Kuku & rambut'];
    public const HASIL_SKRINING = ['BAIK' => 'Baik', 'PERLU' => 'Perlu perhatian'];

    protected $fillable = [
        'id_siswa', 'id_kelas', 'id_periode', 'tanggal', 'umur_bulan', 'jenis_kelamin', 'tinggi_cm', 'berat_kg', 'imt', 'z_imt', 'status_gizi',
        'mata', 'telinga', 'gigi', 'kebersihan', 'catatan', 'tindak_lanjut', 'diperiksa_oleh', 'nama_pemeriksa',
    ];

    protected $casts = ['tanggal' => 'date:Y-m-d', 'tinggi_cm' => 'float', 'berat_kg' => 'float', 'imt' => 'float', 'z_imt' => 'float'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
}
