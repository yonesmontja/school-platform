<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/** Satu salinan fisik buku dengan kode label QR sendiri (BK-000123). */
class PusEksemplar extends Model
{
    protected $table = 'pus_eksemplar';

    public const KONDISI = ['BAIK' => 'Baik', 'RUSAK' => 'Rusak', 'HILANG' => 'Hilang', 'DITARIK' => 'Ditarik dari koleksi'];

    protected $fillable = ['id_buku', 'kode', 'kondisi', 'sumber', 'tanggal_masuk', 'catatan'];

    protected $casts = ['tanggal_masuk' => 'date:Y-m-d'];

    public function buku(): BelongsTo { return $this->belongsTo(PusBuku::class, 'id_buku'); }
    public function pinjam(): HasMany { return $this->hasMany(PusPinjam::class, 'id_eksemplar'); }
    public function pinjamAktif(): HasOne { return $this->hasOne(PusPinjam::class, 'id_eksemplar')->where('status', 'DIPINJAM'); }

    public static function kodeDari(int $id): string
    {
        return 'BK-' . str_pad((string) $id, 6, '0', STR_PAD_LEFT);
    }
}
