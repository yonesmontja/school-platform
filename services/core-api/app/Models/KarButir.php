<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Butir perilaku pada katalog poin karakter: apresiasi atau pembinaan, dengan poin dan dimensi STNKM. */
class KarButir extends Model
{
    protected $table = 'kar_butir';

    public const JENIS = ['APRESIASI' => 'Apresiasi', 'PEMBINAAN' => 'Perlu pembinaan'];
    public const DIMENSI = ['S' => 'Skill', 'T' => 'Teori', 'N' => 'Nalar', 'K' => 'Karakter', 'M' => 'Minat'];
    /** Kategori bawaan: 7 Kebiasaan Anak Indonesia Hebat dan dimensi Profil Lulusan (boleh ditambah). */
    public const KATEGORI = [
        'Bangun pagi', 'Beribadah', 'Berolahraga', 'Makan sehat dan bergizi', 'Gemar belajar', 'Bermasyarakat', 'Tidur cepat',
        'Keimanan dan ketakwaan', 'Kewargaan', 'Penalaran kritis', 'Kreativitas', 'Kolaborasi', 'Kemandirian', 'Kesehatan', 'Komunikasi',
    ];

    protected $fillable = ['nama', 'jenis', 'kategori', 'poin', 'dimensi', 'aktif', 'urutan'];

    protected $casts = ['poin' => 'integer', 'aktif' => 'boolean', 'urutan' => 'integer'];
}
