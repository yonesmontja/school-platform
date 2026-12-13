<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Aturan poin karakter (satu baris): ambang "perlu bimbingan", rentang harinya, dan batas hari mengubah catatan. */
class KarAturan extends Model
{
    protected $table = 'kar_aturan';

    protected $fillable = ['ambang_pembinaan', 'rentang_hari', 'ubah_hari', 'diubah_oleh'];

    protected $casts = ['ambang_pembinaan' => 'integer', 'rentang_hari' => 'integer', 'ubah_hari' => 'integer'];

    public static function sekarang(): self
    {
        return self::query()->first() ?? self::create([]);
    }
}
