<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Rekap pemakaian Asisten AI per akun per bulan (untuk kuota dan pantauan biaya kepala sekolah/admin). */
class AsistenPemakaian extends Model
{
    protected $table = 'asisten_pemakaian';
    public bool $tanpaAudit = true;

    protected $fillable = ['id_user', 'bulan', 'jumlah_giliran', 'token_masuk', 'token_keluar', 'biaya_usd'];
    protected $casts = ['biaya_usd' => 'float'];

    public static function bulanIni(): string
    {
        return now()->timezone(config('app.zona_sekolah'))->format('Y-m');
    }

    public static function terpakai(int $idUser): float
    {
        return (float) static::where('id_user', $idUser)->where('bulan', static::bulanIni())->value('biaya_usd');
    }

    public static function tambah(int $idUser, int $masuk, int $keluar, float $biaya): void
    {
        $r = static::firstOrCreate(['id_user' => $idUser, 'bulan' => static::bulanIni()]);
        $r->increment('jumlah_giliran', 1, [
            'token_masuk' => $r->token_masuk + $masuk,
            'token_keluar' => $r->token_keluar + $keluar,
            'biaya_usd' => round($r->biaya_usd + $biaya, 4),
        ]);
    }
}
