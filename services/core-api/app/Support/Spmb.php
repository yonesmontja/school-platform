<?php

namespace App\Support;

use App\Models\SpmbPendaftar;

/** Daftar baku SPMB (Fase 26 Tahap B; jalur Pindahan = mutasi masuk, roadmap baris 41 Tahap B). */
class Spmb
{
    public const JALUR = [
        'REGULER' => 'Murid baru',
        'PINDAHAN' => 'Pindahan (mutasi masuk)',
    ];

    public const BERKAS = [
        'AKTA' => 'Akta kelahiran',
        'KK' => 'Kartu Keluarga',
        'FOTO' => 'Pas foto',
        'IJAZAH' => 'Ijazah / SKL sekolah asal',
        'RAPOR' => 'Rapor terakhir',
        'KIP' => 'KIP / KKS / PKH',
        'PERMOHONAN_PINDAH' => 'Surat permohonan pindah dari orang tua/wali',
        'SURAT_PINDAH' => 'Surat keterangan pindah dari sekolah asal',
        'REKOMENDASI' => 'Rekomendasi mutasi dari Dinas Pendidikan',
        'LAINNYA' => 'Berkas lain',
    ];

    /** Berkas khusus jalur pindahan (tidak ditawarkan di jalur murid baru). */
    public const BERKAS_PINDAHAN = ['PERMOHONAN_PINDAH', 'SURAT_PINDAH', 'REKOMENDASI'];

    /**
     * Alur murid baru: DIAJUKAN ⇄ PERLU_PERBAIKAN → TERVERIFIKASI → DITERIMA / CADANGAN / TIDAK_DITERIMA
     * → DAFTAR_ULANG (pendaftar mengonfirmasi) → SELESAI (sudah menjadi siswa).
     * Alur pindahan: DIAJUKAN ⇄ PERLU_PERBAIKAN → TERVERIFIKASI (draf surat diajukan ke kepala sekolah)
     * → DITERIMA (surat persetujuan terbit) / TIDAK_DITERIMA → SELESAI (data ditarik di Dapodik, menjadi siswa).
     */
    public const STATUS = [
        'DIAJUKAN' => 'Menunggu verifikasi',
        'PERLU_PERBAIKAN' => 'Perlu perbaikan',
        'TERVERIFIKASI' => 'Terverifikasi',
        'DITERIMA' => 'Diterima',
        'CADANGAN' => 'Cadangan',
        'TIDAK_DITERIMA' => 'Tidak diterima',
        'DAFTAR_ULANG' => 'Sudah daftar ulang',
        'SELESAI' => 'Menjadi siswa',
    ];

    /** Nama status yang berbeda untuk jalur pindahan. */
    public const STATUS_PINDAHAN = [
        'TERVERIFIKASI' => 'Menunggu persetujuan kepala sekolah',
        'DITERIMA' => 'Diterima, menunggu Dapodik',
    ];

    public const HASIL = ['DITERIMA', 'CADANGAN', 'TIDAK_DITERIMA'];

    /** Status yang masih boleh diubah datanya / diunggah berkasnya oleh pendaftar. */
    public const BOLEH_UBAH = ['DIAJUKAN', 'PERLU_PERBAIKAN'];

    /** Berkas: foto/PDF saja, maks. 5 MB (foto sudah diperkecil di browser). */
    public const MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'];
    public const MAKS_BYTE = 5 * 1024 * 1024;

    public static function namaStatus(SpmbPendaftar $p, ?string $status = null): string
    {
        $status ??= $p->status;
        return ($p->pindahan() ? (self::STATUS_PINDAHAN[$status] ?? null) : null) ?? self::STATUS[$status] ?? $status;
    }

    /**
     * Berkas wajib pendaftar: yang dicentang di gelombang, ditambah untuk pindahan surat permohonan orang tua dan surat
     * keterangan pindah sekolah asal (dasar surat persetujuan), serta rekomendasi dinas bila pindah antar kabupaten/kota
     * dan pengaturan Mutasi mewajibkannya.
     */
    public static function wajib(SpmbPendaftar $p): array
    {
        $wajib = $p->gelombang?->berkas_wajib ?? [];
        if ($p->pindahan()) {
            $wajib = [...$wajib, 'PERMOHONAN_PINDAH', 'SURAT_PINDAH'];
            if ($p->antar_kabupaten && (Mutasi::pengaturan()['rekomendasi_masuk_antar_kab'] ?? false)) $wajib[] = 'REKOMENDASI';
        }
        return array_values(array_intersect(array_keys(self::BERKAS), array_unique($wajib)));
    }

    /** Jenis berkas yang ditawarkan kepada pendaftar sesuai jalurnya. */
    public static function jenisBerkas(bool $pindahan): array
    {
        return $pindahan ? self::BERKAS : array_diff_key(self::BERKAS, array_flip(self::BERKAS_PINDAHAN));
    }
}
