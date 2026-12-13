<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Satu sesi bimbingan/konseling pada sebuah kasus (catatan rahasia). */
class BkSesi extends Model
{
    protected $table = 'bk_sesi';

    public const JENIS = ['INDIVIDU' => 'Konseling individu', 'KELOMPOK' => 'Bimbingan kelompok', 'ORANG_TUA' => 'Pertemuan orang tua', 'KUNJUNGAN' => 'Kunjungan rumah', 'OBSERVASI' => 'Observasi'];

    protected $fillable = ['id_kasus', 'tanggal', 'jenis', 'catatan', 'rencana', 'dicatat_oleh', 'nama_pencatat'];

    protected $casts = ['tanggal' => 'date:Y-m-d'];
}
