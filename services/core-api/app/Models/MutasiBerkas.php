<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Berkas pengajuan mutasi (disk privat); lokasi berkas tidak pernah dikirim ke peramban. */
class MutasiBerkas extends Model
{
    protected $table = 'mutasi_berkas';

    protected $fillable = ['id_mutasi', 'jenis', 'path', 'nama', 'mime', 'ukuran', 'status', 'catatan', 'diunggah_oleh', 'diperiksa_oleh', 'diperiksa_pada'];

    protected $hidden = ['path'];

    protected $casts = ['diperiksa_pada' => 'datetime', 'ukuran' => 'integer'];

    public function mutasi(): BelongsTo { return $this->belongsTo(MutasiSiswa::class, 'id_mutasi'); }
    public function pengunggah(): BelongsTo { return $this->belongsTo(User::class, 'diunggah_oleh'); }
}
