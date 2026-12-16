<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Pengaturan rapor resmi satu semester (lihat App\Services\PengaturanRaporService). */
class PengaturanRapor extends Model
{
    protected $table = 'pengaturan_rapor';
    protected $primaryKey = 'id_periode';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = ['id_periode', 'tanggal_rapor', 'mode_kalkulasi', 'bobot', 'tampilan_kokurikuler', 'nomor_sk', 'tampilkan_pbpm', 'ditetapkan_oleh', 'tanggal_ditetapkan_pada', 'diubah_oleh'];
    protected $casts = ['tanggal_rapor' => 'date:Y-m-d', 'bobot' => 'array', 'tanggal_ditetapkan_pada' => 'datetime', 'tampilkan_pbpm' => 'boolean'];

    public function periode(): BelongsTo { return $this->belongsTo(MasterPeriode::class, 'id_periode', 'id_periode'); }
    public function penetap(): BelongsTo { return $this->belongsTo(User::class, 'ditetapkan_oleh'); }
    public function pengubah(): BelongsTo { return $this->belongsTo(User::class, 'diubah_oleh'); }
}
