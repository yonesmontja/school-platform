<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Instrumen supervisi akademik sekolah; butir {kode, kelompok, uraian} dinilai 1–4. */
class SupervisiInstrumen extends Model
{
    protected $table = 'supervisi_instrumen';
    protected $fillable = ['kode', 'nama', 'petunjuk', 'butir', 'urutan', 'diubah_oleh'];
    protected $casts = ['butir' => 'array', 'urutan' => 'integer'];

    public const KODE = ['TELAAH_MODUL', 'OBSERVASI', 'PASCA'];

    /** Skor tiap butir: 1 Kurang, 2 Cukup, 3 Baik, 4 Sangat Baik. */
    public const SKALA = [1 => 'Kurang', 2 => 'Cukup', 3 => 'Baik', 4 => 'Sangat Baik'];

    /** Instrumen bawaan (Perencanaan Pembelajaran Mendalam 2025): berkesadaran, bermakna, menggembirakan. */
    public const BAWAAN = [
        [
            'kode' => 'TELAAH_MODUL', 'nama' => 'Telaah Modul Ajar (RPM)',
            'petunjuk' => 'Telaah modul ajar sebelum observasi. Beri skor 1–4 sesuai keadaan modul.',
            'butir' => [
                ['kode' => 'TM1', 'kelompok' => 'Identifikasi', 'uraian' => 'Kesiapan peserta didik (pengetahuan awal, minat, kebutuhan belajar) dirumuskan dengan jelas'],
                ['kode' => 'TM2', 'kelompok' => 'Identifikasi', 'uraian' => 'Karakteristik materi dan kaitannya dengan kehidupan nyata diuraikan'],
                ['kode' => 'TM3', 'kelompok' => 'Identifikasi', 'uraian' => 'Dimensi profil lulusan yang dituju dipilih sesuai tujuan pembelajaran'],
                ['kode' => 'TM4', 'kelompok' => 'Desain', 'uraian' => 'Tujuan pembelajaran mengacu pada CP dan dapat diukur'],
                ['kode' => 'TM5', 'kelompok' => 'Desain', 'uraian' => 'Praktik pedagogis (model, strategi, metode) sesuai tujuan dan karakteristik peserta didik'],
                ['kode' => 'TM6', 'kelompok' => 'Desain', 'uraian' => 'Lingkungan belajar, kemitraan, dan pemanfaatan digital direncanakan'],
                ['kode' => 'TM7', 'kelompok' => 'Pengalaman belajar', 'uraian' => 'Langkah memahami, mengaplikasi, dan merefleksi tersusun runtut'],
                ['kode' => 'TM8', 'kelompok' => 'Pengalaman belajar', 'uraian' => 'Kegiatan yang berkesadaran, bermakna, dan menggembirakan tampak dalam langkah pembelajaran'],
                ['kode' => 'TM9', 'kelompok' => 'Asesmen', 'uraian' => 'Asesmen awal, proses, dan akhir direncanakan selaras dengan tujuan'],
                ['kode' => 'TM10', 'kelompok' => 'Asesmen', 'uraian' => 'Instrumen atau rubrik asesmen tersedia dan jelas'],
            ],
        ],
        [
            'kode' => 'OBSERVASI', 'nama' => 'Observasi Pelaksanaan Pembelajaran',
            'petunjuk' => 'Amati pembelajaran di kelas dari awal sampai akhir. Beri skor 1–4 dan catat hal penting.',
            'butir' => [
                ['kode' => 'OB1', 'kelompok' => 'Pembukaan', 'uraian' => 'Menyiapkan peserta didik secara fisik dan psikis (salam, doa, presensi)'],
                ['kode' => 'OB2', 'kelompok' => 'Pembukaan', 'uraian' => 'Apersepsi mengaitkan materi dengan pengalaman peserta didik'],
                ['kode' => 'OB3', 'kelompok' => 'Pembukaan', 'uraian' => 'Menyampaikan tujuan dan gambaran kegiatan'],
                ['kode' => 'OB4', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Menguasai materi dan menyampaikannya dengan jelas'],
                ['kode' => 'OB5', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Berkesadaran: peserta didik memahami tujuan dan mengatur cara belajarnya'],
                ['kode' => 'OB6', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Bermakna: materi dikaitkan dengan konteks nyata dan diterapkan'],
                ['kode' => 'OB7', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Menggembirakan: suasana positif dan peserta didik terlibat aktif'],
                ['kode' => 'OB8', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Memanfaatkan media, sumber belajar, dan teknologi secara tepat'],
                ['kode' => 'OB9', 'kelompok' => 'Kegiatan inti', 'uraian' => 'Melayani perbedaan kebutuhan belajar peserta didik'],
                ['kode' => 'OB10', 'kelompok' => 'Pengelolaan kelas', 'uraian' => 'Mengelola waktu sesuai rencana'],
                ['kode' => 'OB11', 'kelompok' => 'Pengelolaan kelas', 'uraian' => 'Membangun interaksi dan disiplin positif'],
                ['kode' => 'OB12', 'kelompok' => 'Asesmen', 'uraian' => 'Melakukan asesmen proses dan memberi umpan balik'],
                ['kode' => 'OB13', 'kelompok' => 'Penutup', 'uraian' => 'Bersama peserta didik menyimpulkan dan merefleksi pembelajaran'],
                ['kode' => 'OB14', 'kelompok' => 'Penutup', 'uraian' => 'Menyampaikan tindak lanjut atau kegiatan berikutnya'],
            ],
        ],
        [
            'kode' => 'PASCA', 'nama' => 'Pasca-Observasi dan Refleksi',
            'petunjuk' => 'Diskusikan hasil observasi bersama guru. Beri skor 1–4 untuk refleksi guru.',
            'butir' => [
                ['kode' => 'PO1', 'kelompok' => 'Refleksi', 'uraian' => 'Menilai ketercapaian tujuan pembelajaran dengan tepat'],
                ['kode' => 'PO2', 'kelompok' => 'Refleksi', 'uraian' => 'Mengenali kekuatan dan kendala pembelajaran yang dilaksanakan'],
                ['kode' => 'PO3', 'kelompok' => 'Tindak lanjut', 'uraian' => 'Mengusulkan perbaikan yang konkret'],
                ['kode' => 'PO4', 'kelompok' => 'Tindak lanjut', 'uraian' => 'Terbuka menerima masukan dan menyusun rencana tindak lanjut'],
            ],
        ],
    ];

    public static function bawaan(string $kode): ?array
    {
        return collect(self::BAWAAN)->firstWhere('kode', $kode);
    }
}
