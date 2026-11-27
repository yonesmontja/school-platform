<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class TransNilai extends Model
{
    // Data semester yang sudah ditutup & dikunci hanya bisa dibaca (kecuali admin)
    use \App\Models\Concerns\TerkunciPeriode;

    protected $table = 'trans_nilai';
    protected $primaryKey = 'id_nilai';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id_nilai', 'tanggal', 'id_siswa', 'id_mapel', 'id_guru', 'diisi_oleh',
        'id_periode', 'id_jenis', 'id_materi', 'id_kelas', 'nilai',
        'poin_S', 'poin_T', 'poin_N', 'poin_K', 'poin_M', 'metode_stnkm',
        'tipe_nilai', 'id_rencana', 'id_nilai_sumber', 'ikut_sumber',
    ];

    protected $casts = ['ikut_sumber' => 'boolean'];

    protected static function booted(): void
    {
        // Nilai materi yang dicentang untuk mapel gabungan (PJOK) berubah: salinannya diselaraskan setelah respons
        static::saved(fn(TransNilai $n) => \App\Services\MapelGabungan::tandai($n));
        static::deleted(fn(TransNilai $n) => \App\Services\MapelGabungan::tandai($n));
    }

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function mapel(): BelongsTo { return $this->belongsTo(Subject::class, 'id_mapel', 'id_mapel'); }
    public function periode(): BelongsTo { return $this->belongsTo(MasterPeriode::class, 'id_periode', 'id_periode'); }
    public function jenis(): BelongsTo { return $this->belongsTo(MasterMBK::class, 'id_jenis', 'id_jenis'); }
    public function materi(): BelongsTo { return $this->belongsTo(MasterMateri::class, 'id_materi', 'id_materi'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    // Guru penilai (pemilik akun guru, atau guru pengampu mapel bila diisi admin/kepsek)
    public function guru(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru', 'id_guru'); }
    // Akun yang menginput nilai
    public function pengisi(): BelongsTo { return $this->belongsTo(User::class, 'diisi_oleh'); }

    // Nilai per indikator (IKTP); bila ada, kolom nilai = rata-ratanya
    public function nilaiIndikator(): HasMany { return $this->hasMany(TransNilaiIndikator::class, 'id_nilai', 'id_nilai'); }

    // Rencana tindak lanjut terbaru yang dipicu nilai ini
    public function rencana(): HasOne
    {
        return $this->hasOne(TransRencanaRemedial::class, 'id_nilai_asal', 'id_nilai')->latestOfMany('created_at');
    }

    // Untuk nilai REMEDIAL: rencana yang dituntaskannya
    public function rencanaAsal(): BelongsTo { return $this->belongsTo(TransRencanaRemedial::class, 'id_rencana', 'id_rencana'); }

    /**
     * Nilai yang dipakai rekap (rapor, laporan, dasbor): nilai yang sudah diperbaiki lewat remedial
     * digantikan oleh nilai remedialnya, sehingga satu capaian tidak terhitung dua kali.
     * Nilai asesmen diagnostik (pemetaan kemampuan awal) tidak ikut direkap.
     */
    public function scopeEfektif(Builder $query): Builder
    {
        return $query->bukanDiagnostik()->whereNotExists(fn($q) => $q->selectRaw('1')
            ->from('trans_rencana_remedial as rr')
            ->join('trans_nilai as rem', 'rem.id_rencana', '=', 'rr.id_rencana')
            ->whereColumn('rr.id_nilai_asal', 'trans_nilai.id_nilai'));
    }

    public function scopeBukanDiagnostik(Builder $query, string $kolom = 'trans_nilai.id_jenis'): Builder
    {
        return $query->where(fn($q) => $q->whereNull($kolom)->orWhereNotIn($kolom, self::jenisDiagnostik()));
    }

    /** id_jenis aktivitas berjenis asesmen DIAGNOSTIK */
    public static function jenisDiagnostik(): array
    {
        return MasterMBK::where('jenis_asesmen', 'DIAGNOSTIK')->pluck('id_jenis')->all();
    }
}
