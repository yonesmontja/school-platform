<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Aturan peminjaman perpustakaan (satu baris). */
class PusAturan extends Model
{
    protected $table = 'pus_aturan';

    protected $fillable = ['lama_pinjam', 'lama_pinjam_kelas', 'maks_siswa', 'maks_guru', 'maks_perpanjang', 'diubah_oleh'];

    protected $casts = ['lama_pinjam' => 'integer', 'lama_pinjam_kelas' => 'integer', 'maks_siswa' => 'integer', 'maks_guru' => 'integer', 'maks_perpanjang' => 'integer'];

    public static function sekarang(): self
    {
        return self::query()->first() ?? self::create([]);
    }
}
