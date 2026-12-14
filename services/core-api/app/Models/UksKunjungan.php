<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Kunjungan UKS: keluhan, pemeriksaan, tindakan P3K, obat, dan hasil (kembali/istirahat/pulang/rujuk). */
class UksKunjungan extends Model
{
    protected $table = 'uks_kunjungan';

    public const KELUHAN = [
        'PUSING' => 'Pusing/sakit kepala', 'DEMAM' => 'Demam', 'PERUT' => 'Sakit perut', 'MUAL' => 'Mual/muntah', 'LUKA' => 'Luka/cedera',
        'SESAK' => 'Sesak napas/asma', 'GIGI' => 'Sakit gigi', 'MATA' => 'Mata/telinga', 'LAINNYA' => 'Lainnya',
    ];
    public const HASIL = ['KEMBALI' => 'Kembali ke kelas', 'ISTIRAHAT' => 'Istirahat di UKS', 'PULANG' => 'Dipulangkan', 'RUJUK' => 'Dirujuk'];
    /** Hasil yang langsung dikabarkan ke orang tua lewat WhatsApp. */
    public const HASIL_KABARI = ['PULANG', 'RUJUK'];

    protected $fillable = [
        'id_siswa', 'id_kelas', 'id_periode', 'tanggal', 'jam', 'keluhan_kategori', 'keluhan', 'suhu', 'pemeriksaan', 'tindakan', 'obat', 'id_obat', 'jumlah_obat',
        'obat_konfirmasi_ortu', 'hasil', 'rujukan', 'dijemput', 'presensi_sakit', 'wa_status', 'wa_pada', 'dicatat_oleh', 'nama_pencatat',
        'dilengkapi_oleh', 'dilengkapi_pada',
    ];

    protected $casts = [
        'tanggal' => 'date:Y-m-d', 'suhu' => 'float', 'obat_konfirmasi_ortu' => 'boolean', 'presensi_sakit' => 'boolean',
        'wa_pada' => 'datetime', 'dilengkapi_pada' => 'datetime',
    ];

    public function siswa(): BelongsTo { return $this->belongsTo(Student::class, 'id_siswa', 'id_siswa'); }
    public function kelas(): BelongsTo { return $this->belongsTo(Classes::class, 'id_kelas', 'id_kelas'); }
    public function pencatat(): BelongsTo { return $this->belongsTo(User::class, 'dicatat_oleh'); }
}
