<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Pengajuan mutasi (pindah sekolah) satu siswa; Tahap A = mutasi keluar. */
class MutasiSiswa extends Model
{
    protected $table = 'mutasi_siswa';

    protected $fillable = [
        'nomor', 'jenis', 'id_siswa', 'id_kelas', 'id_periode', 'status',
        'sekolah_tujuan', 'npsn_tujuan', 'kecamatan_tujuan', 'kabupaten_tujuan', 'provinsi_tujuan', 'antar_kabupaten', 'alasan', 'rencana_pindah',
        'nama_pemohon', 'hubungan_pemohon', 'alamat_pemohon', 'wa_pemohon', 'sumber', 'diajukan_oleh', 'diajukan_pada',
        'catatan_perbaikan', 'diverifikasi_oleh', 'diverifikasi_pada',
        'id_surat', 'disetujui_oleh', 'disetujui_pada', 'alasan_tolak',
        'dapodik_keluar', 'nomor_sk_dapodik', 'dapodik_oleh', 'dapodik_pada', 'tanggal_keluar', 'diselesaikan_oleh', 'diselesaikan_pada', 'alasan_batal',
    ];

    protected $casts = [
        'antar_kabupaten' => 'boolean', 'dapodik_keluar' => 'boolean', 'rencana_pindah' => 'date:Y-m-d', 'tanggal_keluar' => 'date:Y-m-d',
        'diajukan_pada' => 'datetime', 'diverifikasi_pada' => 'datetime', 'disetujui_pada' => 'datetime', 'dapodik_pada' => 'datetime', 'diselesaikan_pada' => 'datetime',
    ];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    public function berkas(): HasMany { return $this->hasMany(MutasiBerkas::class, 'id_mutasi'); }
    public function surat(): BelongsTo { return $this->belongsTo(SuratKeluar::class, 'id_surat'); }
    public function pengaju(): BelongsTo { return $this->belongsTo(User::class, 'diajukan_oleh'); }
    public function pemverifikasi(): BelongsTo { return $this->belongsTo(User::class, 'diverifikasi_oleh'); }
    public function penyetuju(): BelongsTo { return $this->belongsTo(User::class, 'disetujui_oleh'); }
}
