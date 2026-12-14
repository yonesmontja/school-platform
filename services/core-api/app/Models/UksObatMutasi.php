<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Mutasi stok obat UKS: masuk, keluar (kunjungan), buang (kedaluwarsa/rusak), opname (koreksi hitung fisik). */
class UksObatMutasi extends Model
{
    protected $table = 'uks_obat_mutasi';

    public const JENIS = ['MASUK' => 'Masuk', 'KELUAR' => 'Keluar', 'BUANG' => 'Dibuang', 'OPNAME' => 'Opname'];

    protected $fillable = ['id_obat', 'tanggal', 'jenis', 'jumlah', 'stok_setelah', 'id_kunjungan', 'keterangan', 'oleh', 'nama_oleh'];

    protected $casts = ['tanggal' => 'date:Y-m-d', 'jumlah' => 'integer', 'stok_setelah' => 'integer'];

    public function obat(): BelongsTo { return $this->belongsTo(UksObat::class, 'id_obat'); }
}
