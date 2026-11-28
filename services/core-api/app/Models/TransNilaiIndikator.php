<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Nilai 0-100 satu indikator (IKTP) dalam satu baris trans_nilai, beserta poin STNKM IKTP itu. */
class TransNilaiIndikator extends Model {
    protected $table = 'trans_nilai_indikator';
    protected $fillable = ['id_nilai', 'id_indikator', 'nilai', 'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M'];
    protected $casts = ['nilai' => 'float', 'poin_S' => 'float', 'poin_T' => 'float', 'poin_N' => 'float', 'poin_K' => 'float', 'poin_M' => 'float'];

    public function indikator(): BelongsTo { return $this->belongsTo(MasterIndikator::class, 'id_indikator', 'id_indikator'); }
}
