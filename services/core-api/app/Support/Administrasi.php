<?php

namespace App\Support;

/**
 * Daftar submodul Administrasi Sekolah (Fase 26). Kode dipakai di kolom operator_sekolah.submodul,
 * middleware `administrasi:KODE`, dan profil akses frontend. `tahap` = tahap roadmap yang membangun submodul itu.
 */
class Administrasi
{
    public const SUBMODUL = [
        'SPMB' => ['nama' => 'SPMB', 'uraian' => 'Pendaftaran murid baru: formulir daring, berkas, verifikasi, pengumuman, daftar ulang', 'tahap' => 'B', 'ikon' => 'bi-person-plus'],
        'KEUANGAN' => ['nama' => 'Keuangan & Pembayaran', 'uraian' => 'Jenis biaya, tagihan per siswa, kuitansi, tunggakan, laporan kas', 'tahap' => 'C', 'ikon' => 'bi-cash-coin'],
        'SURAT' => ['nama' => 'Surat & Arsip', 'uraian' => 'Penomoran otomatis, templat surat, surat masuk/keluar, arsip dan dokumen legal', 'tahap' => 'D', 'ikon' => 'bi-envelope-paper'],
        'INVENTARIS' => ['nama' => 'Inventaris', 'uraian' => 'Aset per ruang, kondisi, peminjaman, stok habis pakai, pengadaan', 'tahap' => 'E', 'ikon' => 'bi-box-seam'],
        'PENGUMUMAN' => ['nama' => 'Pengumuman Sekolah', 'uraian' => 'Membuat pengumuman untuk seluruh sekolah, guru & staf, atau orang tua/siswa per tingkat, kelas, dan ekskul', 'tahap' => '39', 'ikon' => 'bi-megaphone'],
        'PERPUSTAKAAN' => ['nama' => 'Perpustakaan', 'uraian' => 'Katalog buku berlabel QR, pinjam/kembali lewat pindai kartu pelajar, pinjam kelas, keterlambatan tanpa denda, laporan', 'tahap' => '40', 'ikon' => 'bi-book'],
        'BIMBINGAN' => ['nama' => 'Bimbingan & Konseling', 'uraian' => 'Kasus bimbingan per siswa, sesi konseling rahasia, panggilan orang tua bersurat, rekap BK', 'tahap' => '40', 'ikon' => 'bi-life-preserver'],
        'UKS' => ['nama' => 'UKS', 'uraian' => 'Kunjungan UKS harian, profil kesehatan dan izin obat dari orang tua, kabar WhatsApp saat dipulangkan, rekap bulanan', 'tahap' => '40', 'ikon' => 'bi-heart-pulse'],
        'MUTASI' => ['nama' => 'Mutasi Siswa', 'uraian' => 'Pindah sekolah: pengajuan orang tua dari portal, pemeriksaan berkas, Surat Persetujuan Mutasi bertanda tangan, langkah Dapodik', 'tahap' => '41', 'ikon' => 'bi-arrow-left-right'],
        'KEPEGAWAIAN' => ['nama' => 'Kepegawaian', 'uraian' => 'Pantauan kehadiran guru & staf harian, koreksi/catatan manual (izin, sakit, cuti, dinas luar), rekap bulanan', 'tahap' => '40', 'ikon' => 'bi-person-badge'],
    ];

    /** Submodul yang sudah dibangun; yang lain tampil sebagai "belum tersedia". */
    public const TERSEDIA = ['SPMB', 'KEUANGAN', 'SURAT', 'INVENTARIS', 'PENGUMUMAN', 'KEPEGAWAIAN', 'PERPUSTAKAAN', 'BIMBINGAN', 'UKS', 'MUTASI'];

    public static function kode(): array
    {
        return array_keys(self::SUBMODUL);
    }

    /** Buang kode tak dikenal dan duplikat, urutkan sesuai daftar resmi. */
    public static function rapikan(array $kode): array
    {
        return array_values(array_intersect(self::kode(), $kode));
    }
}
