<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Karya seorang siswa pada satu penilaian: foto, usulan AI, nilai yang disetujui guru. */
class PenilaianKaryaSiswa extends Model
{
    protected $table = 'penilaian_karya_siswa';
    protected $fillable = ['id_penilaian', 'id_siswa', 'foto', 'status', 'skor', 'alasan', 'transkrip', 'umpan_balik', 'nilai', 'poin', 'ai_mode',
        'dibaca_pada', 'disetujui_oleh', 'disetujui_pada', 'id_portofolio'];
    protected $casts = ['foto' => 'array', 'skor' => 'array', 'alasan' => 'array', 'poin' => 'array', 'nilai' => 'float',
        'dibaca_pada' => 'datetime', 'disetujui_pada' => 'datetime'];
    protected $hidden = ['foto'];
    protected $appends = ['jumlah_foto'];

    public function getJumlahFotoAttribute(): int { return count($this->foto ?? []); }
}
