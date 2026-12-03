<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Kegiatan ekstrakurikuler (WAJIB untuk tingkat sasaran atau PILIHAN dengan anggota per semester). */
class Ekskul extends Model
{
    protected $table = 'ekskul';
    protected $fillable = ['nama', 'jenis', 'tingkat', 'id_guru', 'nama_pembina_luar', 'hari', 'jam_mulai', 'jam_selesai', 'tempat', 'deskripsi', 'aktif', 'dibuat_oleh'];
    protected $casts = ['tingkat' => 'array', 'aktif' => 'boolean', 'hari' => 'integer'];

    public const JENIS = ['WAJIB', 'PILIHAN'];
    public const PREDIKAT = ['SB' => 'Sangat Baik', 'B' => 'Baik', 'C' => 'Cukup', 'K' => 'Kurang'];
    public const STATUS_HADIR = ['H', 'S', 'I', 'A'];

    public function pembina(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru', 'id_guru'); }
    public function anggota(): HasMany { return $this->hasMany(EkskulAnggota::class, 'id_ekskul'); }
    public function pertemuan(): HasMany { return $this->hasMany(EkskulPertemuan::class, 'id_ekskul'); }
    public function nilai(): HasMany { return $this->hasMany(EkskulNilai::class, 'id_ekskul'); }

    public function namaPembina(): ?string
    {
        return $this->pembina?->nama_guru ?: ($this->nama_pembina_luar ?: null);
    }
}
