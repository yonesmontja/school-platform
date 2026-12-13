<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Presensi harian seorang guru/staf (satu baris per akun per tanggal). Status dihitung di KehadiranStafService. */
class KehadiranStaf extends Model
{
    protected $table = 'kehadiran_staf';
    protected $fillable = [
        'id_user', 'tanggal', 'jam_masuk', 'jam_pulang', 'jadwal_masuk', 'jadwal_pulang', 'toleransi_menit',
        'lokasi_masuk', 'lokasi_pulang', 'jarak_masuk', 'jarak_pulang', 'akurasi_masuk', 'akurasi_pulang', 'offline_masuk', 'offline_pulang',
        'keterangan_status', 'keterangan', 'id_izin', 'sumber', 'perlu_tinjau', 'tinjauan', 'catatan_tinjauan', 'ditinjau_oleh', 'ditinjau_pada', 'diubah_oleh',
    ];
    protected $casts = [
        'tanggal' => 'date:Y-m-d', 'offline_masuk' => 'boolean', 'offline_pulang' => 'boolean', 'perlu_tinjau' => 'boolean',
        'ditinjau_pada' => 'datetime', 'jarak_masuk' => 'integer', 'jarak_pulang' => 'integer', 'toleransi_menit' => 'integer',
    ];

    /** Keterangan tidak hadir yang dicatat kepala sekolah/petugas (Tahap B: lewat pengajuan izin). */
    public const KETERANGAN = ['IZIN' => 'Izin', 'SAKIT' => 'Sakit', 'CUTI' => 'Cuti', 'DINAS_LUAR' => 'Dinas luar'];

    public function user(): BelongsTo { return $this->belongsTo(User::class, 'id_user'); }
}
