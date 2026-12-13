<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Kasus bimbingan seorang siswa: latar dan catatan sesinya rahasia (tidak pernah ke portal). */
class BkKasus extends Model
{
    protected $table = 'bk_kasus';

    public const KATEGORI = ['BELAJAR' => 'Belajar', 'PRIBADI' => 'Pribadi', 'SOSIAL' => 'Sosial', 'PERILAKU' => 'Perilaku', 'KEHADIRAN' => 'Kehadiran'];
    public const STATUS = ['DIBUKA' => 'Dibuka', 'DIPANTAU' => 'Dipantau', 'SELESAI' => 'Selesai'];
    public const SUMBER = ['MANUAL' => 'Dibuka langsung', 'KARAKTER' => 'Poin karakter', 'PRESENSI' => 'Kehadiran', 'WALI' => 'Rujukan wali kelas'];

    protected $fillable = [
        'id_siswa', 'id_kelas', 'id_periode', 'judul', 'kategori', 'sumber', 'latar', 'status', 'id_konselor', 'dibuka_oleh',
        'tanggal_buka', 'tanggal_selesai', 'ringkasan_akhir',
    ];

    protected $casts = ['tanggal_buka' => 'date:Y-m-d', 'tanggal_selesai' => 'date:Y-m-d'];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    public function konselor(): BelongsTo { return $this->belongsTo(User::class, 'id_konselor'); }
    public function pembuka(): BelongsTo { return $this->belongsTo(User::class, 'dibuka_oleh'); }
    public function sesi(): HasMany { return $this->hasMany(BkSesi::class, 'id_kasus'); }
    public function panggilan(): HasMany { return $this->hasMany(BkPanggilan::class, 'id_kasus'); }
}
