<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Subject extends Model {
    protected $table = 'subjects';
    protected $primaryKey = 'id_mapel';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id_mapel', 'nama_mapel', 'nama_rapor', 'kelompok', 'kkm', 'id_guru'];
    protected $casts = ['kkm' => 'integer'];

    public const UMUM = 'Mata Pelajaran Umum';
    public const MULOK = 'Muatan Lokal';

    /** Kelompok mapel hanya dua: Muatan Lokal, selain itu Mata Pelajaran Umum (isian lama/impor seperti "Wajib" ikut dinormalkan). */
    public function setKelompokAttribute($v): void
    {
        $this->attributes['kelompok'] = preg_match('/mulok|muatan\s*lokal/i', (string) $v) ? self::MULOK : self::UMUM;
    }

    public function setNamaRaporAttribute($v): void
    {
        $this->attributes['nama_rapor'] = trim((string) $v) ?: null;
    }

    public function guru(): BelongsTo {
        return $this->belongsTo(Teacher::class, 'id_guru', 'id_guru');
    }
}
