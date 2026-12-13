<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Pengajuan izin/sakit/cuti/dinas luar seorang staf untuk rentang tanggal (DIAJUKAN → DISETUJUI/DITOLAK, atau DIBATALKAN). */
class KehadiranStafIzin extends Model
{
    protected $table = 'kehadiran_staf_izin';
    protected $fillable = ['id_user', 'jenis', 'mulai', 'selesai', 'alasan', 'lampiran', 'status', 'catatan_keputusan', 'diputuskan_oleh', 'diputuskan_pada', 'dibatalkan_oleh'];
    protected $casts = ['mulai' => 'date:Y-m-d', 'selesai' => 'date:Y-m-d', 'lampiran' => 'array', 'diputuskan_pada' => 'datetime'];

    public const STATUS = ['DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DIBATALKAN'];
    public const AKTIF = ['DIAJUKAN', 'DISETUJUI'];

    public function user(): BelongsTo { return $this->belongsTo(User::class, 'id_user'); }
    public function pengganti(): HasMany { return $this->hasMany(KehadiranStafPengganti::class, 'id_izin'); }
}
