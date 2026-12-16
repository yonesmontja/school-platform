<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu pesan Asisten AI; `konten` = blok jawaban mentah Claude untuk dikirim ulang apa adanya (tidak dikirim ke frontend). */
class AsistenPesan extends Model
{
    protected $table = 'asisten_pesan';
    public bool $tanpaAudit = true;

    protected $fillable = ['id_percakapan', 'peran', 'isi', 'konten', 'lampiran', 'alat', 'model',
        'token_masuk', 'token_keluar', 'token_cache_baca', 'token_cache_tulis', 'biaya_usd'];
    protected $casts = ['konten' => 'array', 'lampiran' => 'array', 'alat' => 'array', 'biaya_usd' => 'float'];
    protected $hidden = ['konten'];

    public function percakapan(): BelongsTo { return $this->belongsTo(AsistenPercakapan::class, 'id_percakapan'); }
}
