<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Panggilan/undangan orang tua untuk sebuah kasus bimbingan (dicetak sebagai surat bertanda tangan). */
class BkPanggilan extends Model
{
    protected $table = 'bk_panggilan';

    public const STATUS = ['DIUNDANG' => 'Diundang', 'HADIR' => 'Hadir', 'TIDAK_HADIR' => 'Tidak hadir', 'DIJADWAL_ULANG' => 'Dijadwal ulang'];

    protected $fillable = ['id_kasus', 'nomor', 'tanggal_surat', 'tanggal_temu', 'jam_temu', 'tempat', 'keperluan', 'status', 'hasil', 'dibuat_oleh'];

    protected $casts = ['tanggal_surat' => 'date:Y-m-d', 'tanggal_temu' => 'date:Y-m-d'];
}
