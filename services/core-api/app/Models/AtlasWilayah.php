<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AtlasWilayah extends Model
{
    protected $table = 'atlas_wilayah';
    protected $primaryKey = 'kode';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['kode', 'suku', 'bahasa', 'potensi_alam', 'budaya', 'catatan', 'tautan', 'sumber', 'diperbarui_oleh'];
    protected $casts = ['suku' => 'array', 'bahasa' => 'array', 'tautan' => 'array'];

    public function pengubah(): BelongsTo { return $this->belongsTo(User::class, 'diperbarui_oleh'); }
}
