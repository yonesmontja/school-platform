<?php

namespace App\Support;

use App\Models\AdmPengaturan;

/** Konstanta & pengaturan Mutasi Siswa (roadmap baris 41). */
class Mutasi
{
    public const KODE = 'MUTASI';

    public const STATUS = [
        'DIAJUKAN' => 'Menunggu pemeriksaan', 'PERLU_PERBAIKAN' => 'Perlu perbaikan', 'DIVERIFIKASI' => 'Menunggu persetujuan kepala sekolah',
        'DISETUJUI' => 'Disetujui, menunggu Dapodik', 'SELESAI' => 'Selesai', 'DITOLAK' => 'Ditolak', 'DIBATALKAN' => 'Dibatalkan',
    ];

    /** Status yang masih berjalan: satu siswa hanya boleh punya satu pengajuan berjalan. */
    public const BERJALAN = ['DIAJUKAN', 'PERLU_PERBAIKAN', 'DIVERIFIKASI', 'DISETUJUI'];

    /** Orang tua masih boleh mengubah data & berkas pada status ini. */
    public const BOLEH_UBAH = ['DIAJUKAN', 'PERLU_PERBAIKAN'];

    public const BERKAS = [
        'PERMOHONAN' => 'Surat permohonan pindah sekolah (orang tua)',
        'PERNYATAAN' => 'Surat pernyataan orang tua (bermaterai)',
        'KESEDIAAN_TUJUAN' => 'Surat keterangan bersedia menerima dari sekolah tujuan',
        'REKOMENDASI_DINAS' => 'Surat rekomendasi Dinas Pendidikan',
        'SK_DAPODIK' => 'Surat Keterangan Mutasi dari Dapodik',
        'LAINNYA' => 'Berkas lainnya',
    ];

    /** Berkas yang diunggah orang tua dari portal (SK Dapodik diunggah operator). */
    public const BERKAS_ORTU = ['PERMOHONAN', 'PERNYATAAN', 'KESEDIAAN_TUJUAN', 'REKOMENDASI_DINAS', 'LAINNYA'];

    public const HUBUNGAN = ['AYAH' => 'Ayah', 'IBU' => 'Ibu', 'WALI' => 'Wali'];

    /** Lama portal orang tua tetap terbuka (baca saja) setelah siswa pindah. */
    public const HARI_PORTAL = 30;

    public static function pengaturan(): array
    {
        return array_merge([
            'kode_klasifikasi' => '421.2',
            // Rekomendasi Dinas Pendidikan wajib untuk mutasi keluar ke kabupaten/kota lain (bawaan: tidak)
            'rekomendasi_keluar_antar_kab' => false,
            // Mutasi masuk dari kabupaten/kota lain (Tahap B)
            'rekomendasi_masuk_antar_kab' => true,
        ], (array) AdmPengaturan::ambil('mutasi', []));
    }

    /**
     * Berkas wajib sebelum diverifikasi. Sesuai dasar Surat Persetujuan Mutasi: permohonan orang tua, ditambah surat
     * kesediaan menerima dari sekolah tujuan ATAU surat pernyataan orang tua; rekomendasi dinas bila diatur wajib.
     * @return array<int, string|array<int,string>> kode berkas; array = salah satu cukup
     */
    public static function berkasWajib(bool $antarKabupaten): array
    {
        $wajib = ['PERMOHONAN', ['KESEDIAAN_TUJUAN', 'PERNYATAAN']];
        if ($antarKabupaten && self::pengaturan()['rekomendasi_keluar_antar_kab']) $wajib[] = 'REKOMENDASI_DINAS';
        return $wajib;
    }
}
