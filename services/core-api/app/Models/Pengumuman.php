<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\URL;

/** Pengumuman sekolah/kelas/ekskul (lampiran di disk local: pengumuman/{id}/...). */
class Pengumuman extends Model
{
    public const KATEGORI = ['UMUM' => 'Umum', 'AKADEMIK' => 'Akademik', 'KEGIATAN' => 'Kegiatan', 'LIBUR' => 'Libur', 'KEUANGAN' => 'Keuangan', 'DARURAT' => 'Darurat'];
    public const SASARAN = ['SEMUA', 'STAF', 'PORTAL', 'TINGKAT', 'KELAS', 'EKSKUL'];

    protected $table = 'pengumuman';
    protected $fillable = ['judul', 'isi', 'kategori', 'sasaran', 'target', 'id_periode', 'disematkan', 'tayang_mulai', 'kedaluwarsa', 'lampiran',
        'diperbarui_pada', 'dibuat_oleh', 'nama_pembuat', 'peran_pembuat'];
    protected $casts = ['target' => 'array', 'disematkan' => 'boolean', 'tayang_mulai' => 'datetime', 'kedaluwarsa' => 'datetime',
        'lampiran' => 'array', 'diperbarui_pada' => 'datetime'];
    protected $hidden = ['lampiran'];

    /** Lampiran dengan tautan bertanda tangan (tanpa path di disk). */
    public function daftarLampiran(): array
    {
        return collect($this->lampiran ?? [])->values()->map(fn($l, $n) => [
            'n' => $n, 'nama' => $l['nama'] ?? 'lampiran', 'mime' => $l['mime'] ?? null, 'ukuran' => $l['ukuran'] ?? null,
            'url' => URL::temporarySignedRoute('pengumuman.lampiran', now()->startOfDay()->addDays(2), ['id' => $this->id, 'n' => $n], absolute: false),
        ])->all();
    }

    /** TERJADWAL (belum tayang) | AKTIF | ARSIP (lewat kedaluwarsa). */
    public function status(): string
    {
        $now = now();
        if ($this->tayang_mulai && $this->tayang_mulai->gt($now)) return 'TERJADWAL';
        if ($this->kedaluwarsa && $this->kedaluwarsa->lte($now)) return 'ARSIP';
        return 'AKTIF';
    }
}
