<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Indikator Ketercapaian Tujuan Pembelajaran (IKTP) milik satu materi.
 * Nilai terikat ke id_indikator (bukan teks), jadi mengubah deskripsi atau urutan tidak mengubah nilai yang tercatat.
 * Salinan mapel gabungan (id_indikator_sumber) selalu mengikuti deskripsi indikator asalnya.
 */
class MasterIndikator extends Model {
    protected $table = 'master_indikator';
    protected $primaryKey = 'id_indikator';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id_indikator', 'id_materi', 'deskripsi', 'urutan', 'aktif', 'dibuat_oleh'];
    protected $casts = ['aktif' => 'boolean', 'urutan' => 'integer', 'deskripsi_diubah_pada' => 'datetime'];

    protected static function booted(): void
    {
        // Deskripsi yang diubah setelah dibuat ditandai (ikut sidik rapor terbit) dan diteruskan ke salinan mapel gabungan
        static::updating(function (self $i) {
            if ($i->isDirty('deskripsi')) $i->deskripsi_diubah_pada = now();
        });
        static::updated(function (self $i) {
            if (!$i->wasChanged('deskripsi')) return;
            self::where('id_indikator_sumber', $i->id_indikator)->where('deskripsi', '!=', $i->deskripsi)->get()
                ->each(fn(self $salinan) => $salinan->update(['deskripsi' => $i->deskripsi]));
        });
    }

    public function materi(): BelongsTo { return $this->belongsTo(MasterMateri::class, 'id_materi', 'id_materi'); }
    public function sumber(): BelongsTo { return $this->belongsTo(self::class, 'id_indikator_sumber', 'id_indikator'); }
    public function nilai(): HasMany { return $this->hasMany(TransNilaiIndikator::class, 'id_indikator', 'id_indikator'); }

    /** Sudah dipakai menilai: tidak boleh dihapus, hanya dinonaktifkan. */
    public function sudahDipakai(): bool { return $this->nilai()->exists(); }

    /** Salinan mapel gabungan: deskripsinya diubah di indikator asal. */
    public function salinan(): bool { return !empty($this->id_indikator_sumber); }
}
