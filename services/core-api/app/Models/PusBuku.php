<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;

/** Judul buku di katalog perpustakaan; tiap salinan fisik adalah PusEksemplar. */
class PusBuku extends Model
{
    protected $table = 'pus_buku';

    public const KATEGORI = [
        'CERITA' => 'Cerita / fiksi',
        'PENGETAHUAN' => 'Pengetahuan',
        'PELAJARAN' => 'Buku pelajaran',
        'REFERENSI' => 'Referensi (kamus, atlas, ensiklopedia)',
        'MAJALAH' => 'Majalah / komik',
    ];

    public const JENJANG = ['1-2' => 'Kelas 1–2', '3-4' => 'Kelas 3–4', '5-6' => 'Kelas 5–6', 'GURU' => 'Guru'];

    protected $fillable = ['judul', 'penulis', 'penerbit', 'tahun', 'isbn', 'kategori', 'jenjang', 'lokasi_rak', 'sinopsis', 'sampul_path', 'aktif', 'dibuat_oleh'];

    protected $casts = ['aktif' => 'boolean', 'tahun' => 'integer'];

    protected $appends = ['sampul_url'];

    public function eksemplar(): HasMany { return $this->hasMany(PusEksemplar::class, 'id_buku'); }

    public function getSampulUrlAttribute(): ?string
    {
        return $this->sampul_path ? Storage::disk('public')->url($this->sampul_path) . '?v=' . ($this->updated_at?->timestamp ?? 0) : null;
    }
}
