<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Jawaban konfirmasi satu pengumuman untuk satu siswa (Tahap B).
 * Diberikan akun siswa atau salah satu akun orang tua/walinya; jawaban terakhir yang berlaku.
 */
class PengumumanKonfirmasi extends Model
{
    protected $table = 'pengumuman_konfirmasi';
    protected $fillable = ['id_pengumuman', 'id_siswa', 'jawaban', 'alasan', 'user_id', 'nama_penjawab', 'dijawab_pada'];
    protected $casts = ['dijawab_pada' => 'datetime'];

    public function pengumuman() { return $this->belongsTo(Pengumuman::class, 'id_pengumuman'); }

    public function ringkas(): array
    {
        return [
            'id_siswa' => $this->id_siswa, 'jawaban' => $this->jawaban,
            'jawaban_label' => Pengumuman::JAWABAN[$this->jawaban] ?? $this->jawaban,
            'alasan' => $this->alasan, 'nama_penjawab' => $this->nama_penjawab,
            'dijawab_pada' => $this->dijawab_pada?->toIso8601String(),
        ];
    }
}
