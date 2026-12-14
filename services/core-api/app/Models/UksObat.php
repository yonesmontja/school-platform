<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Obat/bahan P3K di UKS beserta stok, batas minimum, dan tanggal kedaluwarsa. */
class UksObat extends Model
{
    protected $table = 'uks_obat';

    protected $fillable = ['nama', 'satuan', 'stok', 'stok_minimum', 'kedaluwarsa', 'keterangan', 'aktif'];

    protected $casts = ['kedaluwarsa' => 'date:Y-m-d', 'aktif' => 'boolean', 'stok' => 'integer', 'stok_minimum' => 'integer'];

    public function mutasi(): HasMany { return $this->hasMany(UksObatMutasi::class, 'id_obat'); }
}
