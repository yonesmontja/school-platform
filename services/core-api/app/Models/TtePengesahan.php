<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu penandatanganan elektronik: identitas penanda tangan dibekukan, sidik isi dokumen, kode verifikasi publik. */
class TtePengesahan extends Model
{
    protected $table = 'tte_pengesahan';

    protected $fillable = ['kode', 'id_user', 'nama', 'jabatan', 'nip', 'bentuk', 'goresan_url', 'stempel', 'stempel_url', 'jenis', 'id_dokumen', 'judul', 'sidik', 'meta', 'dicabut_pada', 'alasan_cabut'];
    protected $casts = ['stempel' => 'boolean', 'meta' => 'array', 'dicabut_pada' => 'datetime'];

    public function user(): BelongsTo { return $this->belongsTo(User::class, 'id_user'); }
}
