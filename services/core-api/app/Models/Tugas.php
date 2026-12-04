<?php

namespace App\Models;

use App\Models\Concerns\TerkunciPeriode;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\URL;

/** Tugas/PR online untuk satu rombel + mapel (lampiran di disk local: tugas/{id}/...). */
class Tugas extends Model
{
    use TerkunciPeriode;

    public const CARA = ['FOTO_TEKS', 'KELAS'];

    protected $table = 'tugas';
    protected $fillable = ['judul', 'petunjuk', 'id_kelas', 'id_mapel', 'id_materi', 'id_jenis', 'id_rubrik', 'id_periode', 'id_guru', 'tanggal_beri', 'tenggat',
        'cara', 'ditutup', 'lampiran', 'dibuat_oleh', 'nama_pembuat', 'terkirim_pada'];
    protected $casts = ['tanggal_beri' => 'date:Y-m-d', 'tenggat' => 'datetime', 'ditutup' => 'boolean', 'lampiran' => 'array', 'terkirim_pada' => 'datetime'];
    protected $hidden = ['lampiran'];

    public function kiriman() { return $this->hasMany(TugasKiriman::class, 'id_tugas'); }

    /** Lampiran guru dengan tautan bertanda tangan (tanpa path di disk). */
    public function daftarLampiran(): array
    {
        return collect($this->lampiran ?? [])->values()->map(fn($l, $n) => [
            'n' => $n, 'nama' => $l['nama'] ?? 'lampiran', 'mime' => $l['mime'] ?? null, 'ukuran' => $l['ukuran'] ?? null,
            'url' => URL::temporarySignedRoute('tugas.lampiran', now()->startOfDay()->addDays(2), ['id' => $this->id, 'n' => $n], absolute: false),
        ])->all();
    }

    /** Tenggat sudah lewat (waktu sekolah). */
    public function lewatTenggat(): bool
    {
        return $this->tenggat && now()->greaterThan($this->tenggat);
    }
}
