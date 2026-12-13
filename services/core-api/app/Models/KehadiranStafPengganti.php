<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Guru pengganti untuk satu sesi jadwal milik guru yang izinnya disetujui (pengganti null = tugas mandiri tanpa pengganti). */
class KehadiranStafPengganti extends Model
{
    protected $table = 'kehadiran_staf_pengganti';
    protected $fillable = ['id_izin', 'id_jadwal', 'id_guru_asal', 'id_guru_pengganti', 'catatan', 'ditunjuk_oleh'];

    public function izin(): BelongsTo { return $this->belongsTo(KehadiranStafIzin::class, 'id_izin'); }
    public function jadwal(): BelongsTo { return $this->belongsTo(TransJadwal::class, 'id_jadwal', 'id_jadwal'); }
    public function guruAsal(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru_asal', 'id_guru'); }
    public function guruPengganti(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru_pengganti', 'id_guru'); }
}
