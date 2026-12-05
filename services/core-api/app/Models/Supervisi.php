<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu kegiatan supervisi akademik seorang guru (DIJADWALKAN → SELESAI, lalu ditandatangani supervisor & guru). */
class Supervisi extends Model
{
    use \App\Models\Concerns\TerkunciPeriode;

    protected $table = 'supervisi';
    protected $fillable = [
        'id_periode', 'id_guru', 'id_supervisor', 'tanggal', 'jam_mulai', 'id_jadwal', 'id_kelas', 'id_mapel', 'id_modul', 'instrumen',
        'status', 'pra', 'pra_diisi_pada', 'skor', 'catatan', 'kekuatan', 'perbaikan', 'rekomendasi', 'nilai', 'predikat', 'foto',
        'refleksi', 'refleksi_pada', 'selesai_pada', 'id_tte_supervisor', 'id_tte_guru', 'diisi_oleh', 'dibuat_oleh',
    ];
    protected $casts = [
        'tanggal' => 'date:Y-m-d', 'instrumen' => 'array', 'pra' => 'array', 'skor' => 'array', 'catatan' => 'array', 'foto' => 'array',
        'nilai' => 'float', 'pra_diisi_pada' => 'datetime', 'refleksi_pada' => 'datetime', 'selesai_pada' => 'datetime',
    ];

    public const STATUS = ['DIJADWALKAN', 'SELESAI'];

    public function guru(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru', 'id_guru'); }
    public function supervisor(): BelongsTo { return $this->belongsTo(User::class, 'id_supervisor'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    public function mapel(): BelongsTo { return $this->belongsTo(Subject::class, 'id_mapel', 'id_mapel'); }
    public function modul(): BelongsTo { return $this->belongsTo(ModulAjar::class, 'id_modul', 'id_modul'); }
    public function tindakLanjut(): \Illuminate\Database\Eloquent\Relations\HasMany { return $this->hasMany(SupervisiTindakLanjut::class, 'id_supervisi')->orderBy('tenggat'); }
    public function periode(): BelongsTo { return $this->belongsTo(MasterPeriode::class, 'id_periode', 'id_periode'); }
}
