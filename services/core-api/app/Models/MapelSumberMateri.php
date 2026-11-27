<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu materi mapel lain yang dicentang sebagai sumber nilai mapel gabungan (mis. PJOK). */
class MapelSumberMateri extends Model
{
    protected $table = 'mapel_sumber_materi';
    protected $fillable = ['id_mapel', 'id_materi', 'disetujui_oleh'];

    public function mapel(): BelongsTo { return $this->belongsTo(Subject::class, 'id_mapel', 'id_mapel'); }
    public function materi(): BelongsTo { return $this->belongsTo(MasterMateri::class, 'id_materi', 'id_materi'); }
    public function penyetuju(): BelongsTo { return $this->belongsTo(User::class, 'disetujui_oleh'); }
}
