<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Tindak lanjut hasil supervisi dengan tenggat (RENCANA → SELESAI + catatan hasil). */
class SupervisiTindakLanjut extends Model
{
    protected $table = 'supervisi_tindak_lanjut';
    protected $fillable = ['id_supervisi', 'jenis', 'uraian', 'tenggat', 'status', 'hasil', 'selesai_pada', 'selesai_oleh', 'dibuat_oleh'];
    protected $casts = ['tenggat' => 'date:Y-m-d', 'selesai_pada' => 'datetime'];

    public const JENIS = [
        'COACHING' => 'Coaching', 'PELATIHAN' => 'Pelatihan/workshop', 'OBSERVASI_ULANG' => 'Observasi ulang',
        'TEMAN_SEJAWAT' => 'Belajar dari teman sejawat', 'LAINNYA' => 'Lainnya',
    ];

    public function supervisi(): BelongsTo { return $this->belongsTo(Supervisi::class, 'id_supervisi'); }
}
