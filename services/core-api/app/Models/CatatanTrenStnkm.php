<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CatatanTrenStnkm extends Model
{
    protected $table = 'catatan_tren_stnkm';
    protected $fillable = ['id_kelas', 'id_periode', 'id_siswa', 'sumber', 'ai_mode', 'isi', 'angka', 'dibuat_oleh'];
    protected $casts = ['isi' => 'array', 'angka' => 'array'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function pembuat(): BelongsTo { return $this->belongsTo(User::class, 'dibuat_oleh'); }
}
