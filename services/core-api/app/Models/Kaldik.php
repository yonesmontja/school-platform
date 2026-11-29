<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Kalender Akademik satu tahun ajaran (salinan kerja). Yang berlaku di sistem adalah versi terakhir yang ditetapkan
 * kepala sekolah (kaldik_versi); perubahan sesudahnya membuat status DIUBAH sampai ditetapkan ulang.
 */
class Kaldik extends Model
{
    protected $table = 'kaldik';
    protected $primaryKey = 'id_kaldik';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id_kaldik', 'tahun_ajaran', 'ganjil_mulai', 'ganjil_selesai', 'genap_mulai', 'genap_selesai', 'hari_sekolah', 'target_minggu', 'rujukan', 'catatan', 'status', 'versi'];
    protected $casts = [
        'ganjil_mulai' => 'date:Y-m-d', 'ganjil_selesai' => 'date:Y-m-d', 'genap_mulai' => 'date:Y-m-d', 'genap_selesai' => 'date:Y-m-d',
        'hari_sekolah' => 'array', 'target_minggu' => 'integer', 'versi' => 'integer',
    ];

    public const PENGARUH = ['LIBUR' => 'Libur (tanpa KBM)', 'TIDAK_EFEKTIF' => 'Tidak efektif (minggu tidak dihitung)', 'KEGIATAN' => 'Kegiatan (hari tetap efektif)'];
    public const SUMBER = ['NASIONAL' => 'Pemerintah pusat (SKB)', 'DAERAH' => 'Pemerintah daerah / Dinas', 'SEKOLAH' => 'Sekolah'];

    /** Kategori agenda: label, pengaruh bawaan, warna (dipakai di kalender & ekspor). */
    public const KATEGORI = [
        'HARI_PERTAMA' => ['Hari pertama sekolah', 'KEGIATAN', '#0d6efd'],
        'MPLS' => ['MPLS / masa pengenalan', 'TIDAK_EFEKTIF', '#6f42c1'],
        'LIBUR_NASIONAL' => ['Libur nasional', 'LIBUR', '#dc3545'],
        'CUTI_BERSAMA' => ['Cuti bersama', 'LIBUR', '#e35d6a'],
        'LIBUR_DAERAH' => ['Libur daerah', 'LIBUR', '#c2185b'],
        'LIBUR_SEMESTER' => ['Libur semester', 'LIBUR', '#fd7e14'],
        'LIBUR_SEKOLAH' => ['Libur sekolah lainnya', 'LIBUR', '#ff922b'],
        'ASESMEN_TENGAH' => ['Asesmen sumatif tengah semester', 'KEGIATAN', '#20c997'],
        'ASESMEN_AKHIR' => ['Asesmen sumatif akhir semester / tahun', 'TIDAK_EFEKTIF', '#198754'],
        'ASESMEN_NASIONAL' => ['Asesmen Nasional (ANBK)', 'KEGIATAN', '#0f5132'],
        'KOKURIKULER' => ['Kokurikuler / P5', 'KEGIATAN', '#0dcaf0'],
        'CLASS_MEETING' => ['Class meeting', 'TIDAK_EFEKTIF', '#ffc107'],
        'PEMBAGIAN_RAPOR' => ['Pembagian rapor', 'TIDAK_EFEKTIF', '#795548'],
        'RAPAT' => ['Rapat / kegiatan guru', 'KEGIATAN', '#6c757d'],
        'PERINGATAN' => ['Peringatan hari besar / HUT', 'KEGIATAN', '#3d8bfd'],
        'LAINNYA' => ['Lainnya', 'KEGIATAN', '#adb5bd'],
    ];

    public function agenda()
    {
        return $this->hasMany(KaldikAgenda::class, 'id_kaldik', 'id_kaldik')->orderBy('mulai')->orderBy('id');
    }

    public function riwayat()
    {
        return $this->hasMany(KaldikVersi::class, 'id_kaldik', 'id_kaldik')->orderByDesc('versi');
    }

    /** Tahun pertama & kedua dari "2026/2027". */
    public function tahun(): array
    {
        preg_match('/(\d{4})\D+(\d{4})/', (string) $this->tahun_ajaran, $m);
        $a = (int) ($m[1] ?? now()->year);
        return [$a, (int) ($m[2] ?? $a + 1)];
    }

    /** Tandai salinan kerja berubah sesudah penetapan. */
    public function tandaiDiubah(): void
    {
        if ($this->status === 'DITETAPKAN') $this->update(['status' => 'DIUBAH']);
    }
}
