<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\URL;

/** Kiriman satu siswa untuk satu tugas (berkas di disk local: tugas/{id_tugas}/kiriman/...). */
class TugasKiriman extends Model
{
    public const STATUS = ['TERKUMPUL', 'DIKEMBALIKAN', 'DINILAI'];

    protected $table = 'tugas_kiriman';
    protected $fillable = ['id_tugas', 'id_siswa', 'status', 'jawaban', 'berkas', 'lewat', 'dikumpul_pada', 'terlambat', 'dikirim_oleh', 'nama_pengirim',
        'nilai', 'komentar', 'dinilai_oleh', 'nama_penilai', 'dinilai_pada'];
    protected $casts = ['berkas' => 'array', 'dikumpul_pada' => 'datetime', 'terlambat' => 'boolean', 'nilai' => 'float', 'dinilai_pada' => 'datetime'];
    protected $hidden = ['berkas'];

    public function tugas() { return $this->belongsTo(Tugas::class, 'id_tugas'); }

    public function daftarBerkas(): array
    {
        return collect($this->berkas ?? [])->values()->map(fn($b, $n) => [
            'n' => $n, 'nama' => $b['nama'] ?? 'berkas', 'mime' => $b['mime'] ?? null, 'ukuran' => $b['ukuran'] ?? null,
            'url' => URL::temporarySignedRoute('tugas.kiriman', now()->startOfDay()->addDays(2), ['id' => $this->id, 'n' => $n], absolute: false),
        ])->all();
    }

    /** Bentuk untuk frontend: kolom + berkas bertanda tangan. */
    public function ringkas(): array
    {
        return $this->only(['id', 'id_siswa', 'status', 'jawaban', 'lewat', 'terlambat', 'nama_pengirim', 'dikirim_oleh', 'nilai', 'komentar', 'nama_penilai', 'dinilai_oleh'])
            + ['dikumpul_pada' => $this->dikumpul_pada?->toIso8601String(), 'dinilai_pada' => $this->dinilai_pada?->toIso8601String(), 'berkas' => $this->daftarBerkas()];
    }
}
