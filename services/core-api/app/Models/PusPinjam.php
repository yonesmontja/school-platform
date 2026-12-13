<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Satu peminjaman eksemplar oleh siswa, guru/staf, atau satu kelas. */
class PusPinjam extends Model
{
    protected $table = 'pus_pinjam';

    public const JENIS = ['SISWA' => 'Siswa', 'GURU' => 'Guru/staf', 'KELAS' => 'Kelas'];
    public const STATUS = ['DIPINJAM' => 'Dipinjam', 'KEMBALI' => 'Dikembalikan', 'HILANG' => 'Hilang'];
    public const TINDAK = ['DIGANTI' => 'Diganti', 'DIMAAFKAN' => 'Dimaafkan', 'MENUNGGU' => 'Menunggu penggantian'];

    protected $fillable = [
        'id_eksemplar', 'jenis', 'id_siswa', 'id_guru', 'id_kelas', 'tgl_pinjam', 'jatuh_tempo', 'tgl_kembali', 'perpanjang',
        'status', 'kondisi_kembali', 'tindak_lanjut', 'catatan', 'dicatat_oleh', 'diterima_oleh',
    ];

    protected $casts = ['tgl_pinjam' => 'date:Y-m-d', 'jatuh_tempo' => 'date:Y-m-d', 'tgl_kembali' => 'date:Y-m-d', 'perpanjang' => 'integer'];

    public function eksemplar(): BelongsTo { return $this->belongsTo(PusEksemplar::class, 'id_eksemplar'); }
    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function guru(): BelongsTo { return $this->belongsTo(Teacher::class, 'id_guru', 'id_guru'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    public function pencatat(): BelongsTo { return $this->belongsTo(User::class, 'dicatat_oleh'); }
    public function penerima(): BelongsTo { return $this->belongsTo(User::class, 'diterima_oleh'); }
}
