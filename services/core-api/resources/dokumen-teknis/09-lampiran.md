# Lampiran

## Lampiran A. Daftar Endpoint API

Daftar berikut dibaca langsung dari router aplikasi saat dokumen dibuka, sama dengan halaman Dokumentasi API. Kolom akses menunjukkan peran yang diizinkan berdasarkan middleware.

{{daftar_endpoint}}

## Lampiran B. Daftar Tabel Basis Data

Dihitung langsung dari skema PostgreSQL yang sedang berjalan.

{{daftar_tabel}}

## Lampiran C. Riwayat Fase Pengembangan

| Fase | Nama | Isi utama | Status |
|---|---|---|---|
| 1 | Fondasi | Docker (PostgreSQL 16, Redis 7, Laravel 13, Next.js 16), Cloudflare Tunnel | Selesai (3 Nov 2026) |
| 2 | Akses & keamanan dasar | Login Sanctum, peran, batas percobaan login, HTTPS, IP asli klien | Selesai |
| 3 | Master data & kurikulum | Master data, elemen CP, materi = TP, indikator (IKTP), jenis asesmen | Selesai |
| 4 | Penilaian | Input nilai per indikator, Import Excel, mesin STNKM, pita KKTP, guru penilai tercatat | Selesai |
| 5 | Jurnal, jadwal, presensi | Jurnal anekdotal dengan mode AI + heuristik, kalender jadwal, presensi harian | Selesai |
| 6 | Rapor & kokurikuler | Rapor bertanda tangan, deskripsi dari indikator, catatan wali AI, kokurikuler 8 dimensi, ekspor e-Rapor | Selesai |
| 7 | Remedial & tindak lanjut | Remedial per indikator, batas nilai KKM, kabar WA orang tua, panel efektivitas | Selesai |
| 8 | Analitik | Laporan STNKM, indikator perlu perhatian, tren | Selesai |
| 9 | Tata kelola | Log aktivitas, pusat notifikasi, PWA, backup harian | Selesai |
| 10 | Layanan lanjutan | Portal orang tua, asesmen diagnostik kognitif & nonkognitif | Selesai |
| 11 | Siap produksi | Mode produksi, backup di luar laptop, retensi log, batas laju, pemantau uptime | Selesai |
| 12 | Uji coba & panduan | Uji lapangan 17/21 mandiri, panduan per peran dengan tangkapan layar | Selesai |
| 13 | Keputusan terbuka | Pemilihan guru jurnal, verifikasi BSKAP 058, keputusan ai-engine, kewajiban e-Rapor | Selesai |
| 14 | Tampilan | Lapisan tema Tabler, mode gelap, warna aksen | Selesai |
| 15 | Jangka panjang | Offline, tes web, dokumentasi API; ekspor e-Rapor resmi menunggu; multi-sekolah ditunda | Sebagian |
| 16 | Asesmen & Bank Soal | Bank soal per TP & STNKM, paket soal, koreksi foto, tes online, penilaian uraian AI, analisis butir | Selesai |
| 17 | Perangkat ajar | CP, ATP, modul ajar RPM berbantuan AI, persetujuan kepala sekolah, tautan ke jadwal & jurnal | Selesai |
| 18 | Pemakaian aplikasi | Dasbor adopsi fitur dan hambatan teknis | Selesai |
| 19 | Video belajar & Studio | Video motion graphic, narasi suara, Studio Rakit Video, impor Canva | Selesai |
| 20 | API Render | Scene JSON → MP4 untuk aplikasi luar, peta Natural Earth | Berjalan |
| 21 | Kalender sekolah | Libur nasional dan sekolah menolak tanggal libur | Selesai |
| 22 | Aplikasi Android | Trusted Web Activity, APK unduhan langsung | Selesai |
| 23 | Notebook AI Pustaka | Riset per dokumen dan notebook multi-dokumen dengan kutipan | Selesai |
| 24 | CBT & variasi soal | Sesi ujian, token, pengawas, stimulus AKM, varian soal AI | Selesai |
| 25 | Integrasi tes pihak ketiga | QTI, webhook, LTI 1.3 | Belum mulai |
| 26 | Administrasi sekolah | Operator, SPMB, keuangan, surat & arsip ber-QR, inventaris | Selesai (pembayaran daring belum) |
| 27 | Penyempurnaan dari pemakaian | Prota/Promes, Peta Tema, pembinaan presensi, peta kerja, peringatan dini, Ctrl+K, kartu QR, pesan orang tua, pergantian semester & kenaikan, analitik lintas semester, rapor terverifikasi, e-portofolio, offline tahap 2, pindah lembar nilai, Laporan STNKM bersumber ganda, kirim akses WhatsApp, tanda tangan privat & verifikasi rapor bertingkat, sakelar NIP, leger kelas, STNKM per IKTP, pengaturan rapor semester & arsip rapor final, ringkasan penilaian di Materi, rekap penilaian kelas, halaman IKTP & Ketuntasan | Selesai |
| 28 | Kalender Akademik | Kaldik sumber tunggal, tampilan Tahun/Bulan dengan seret-ubah dan simulasi dampak, penetapan bernomor SK, ekspor PDF/XLSX/PNG, portal & notifikasi, salin ke tahun berikutnya | Selesai (30 Nov 2026) |
| 29 | Tanda Tangan Digital | Goresan atau blok TTE per orang, PIN 6 angka, pengesahan berkode untuk rapor, kenaikan, surat, Kaldik, dan ekspor laporan; cap sekolah otomatis atau unggahan dengan sakelar | Selesai (1 Des 2026) |
| 30 | Sakelar NISN | NISN belum resmi tidak dicetak di dokumen dan tidak dikirim ke portal sampai admin menyalakannya | Selesai (1 Des 2026) |
| 31 | Kaki halaman rapor | Nomor SK kepala sekolah, kode verifikasi, tanggal terbit/sah, Halaman x dari y di setiap halaman kecuali sampul | Selesai (1 Des 2026) |
| 32 | Muatan lokal di rapor | Kelompok Mata Pelajaran Umum dan Muatan Lokal (Komunitas Sosial, Bahasa Inggris kelas 1–2), jumlah dan rata-rata per kelompok dan seluruhnya | Selesai (1 Des 2026) |
| 33 | Riwayat cetak rapor | Setiap cetak rapor tercatat per siswa; kartu di Pusat Rapor, halaman riwayat dengan saringan, ekspor PDF dan Excel | Selesai (1 Des 2026) |
| 34 | Gladi Tutup Semester di aplikasi | Gladi pada salinan data dari menu admin & kepala sekolah, pemeriksaan tersimpan dengan tindak lanjut, berita acara resmi bertanda tangan | Selesai (1 Des 2026) |
| 35 | Penilaian karya dengan AI | Rubrik STNKM umum & spesifik dari AI, foto karya dari kamera HP, usulan level per kriteria, persetujuan guru, kirim ke Input Nilai & e-portofolio; LJK bulatan dicetak per siswa dan dipindai kamera HP di peramban; kartu jawaban kelas (mirip Plickers) dipindai serentak untuk satu soal | Selesai (Tahap A 1 Des, Tahap B dan C 2 Des 2026) |
| 36 | Ekstrakurikuler | Ekskul wajib & pilihan, pembina guru atau pelatih luar, pertemuan & presensi, predikat + keterangan di rapor bagian C, portal, buku induk, ekspor e-Rapor; Hari Ini pembina, pengingat nilai menjelang rapor, Tutup Semester (periksa & salin anggota), rekap PDF/Excel | Selesai (Tahap A dan B 4 Des 2026) |
| 37 | Tugas & PR online | Tugas per kelas dan mapel dengan lampiran dan tenggat; pengumpulan foto/PDF dan jawaban dari portal siswa atau orang tua, dikumpulkan di kelas, nilai dan komentar atau dikembalikan, kirim ke Input Nilai; kalender beban, usulan nilai AI, rekap PDF/Excel, pengingat, pesan WA orang tua | Selesai (5 Des 2026) |
| 38 | Supervisi akademik | Jadwal supervisi per semester, supervisor kepala sekolah atau guru senior, instrumen telaah modul/observasi/pasca-observasi berskor 1–4, pra-observasi dan refleksi guru, nilai & predikat, foto bukti, lembar PDF bertanda tangan elektronik; tindak lanjut bertenggat, pengingat, usulan kesimpulan AI, rekap sekolah PDF/Excel, riwayat guru lintas semester | Selesai (Tahap A dan B 5 Des 2026) |
| 39 | Pengumuman | Pengumuman sekolah (kepala sekolah, admin, operator ditunjuk), kelas (wali kelas), dan ekskul (pembina) dengan sasaran per tingkat/kelas/ekskul, kategori Darurat berpita merah, sematkan, jadwal tayang, kedaluwarsa ke arsip, lampiran privat, riwayat versi, tanda dibaca dan rekap; Tahap B: konfirmasi Setuju/Tidak, kabar WhatsApp dengan jam tenang, dari agenda Kalender Akademik, tayang di beranda publik, perapi teks AI | Berjalan (Tahap A 5 Des 2026) |
| 40 | Kehadiran guru dan staf | Tahap A: Hadir/Pulang dari HP dengan radius lokasi (hanya jarak disimpan) dan antrean offline, status otomatis menurut jam kerja dan Kalender Akademik, tinjauan di luar radius, catatan izin/sakit/cuti/dinas luar, pantauan harian, rekap bulanan PDF/Excel, submodul Kepegawaian. Tahap B: pengajuan izin berlampiran dengan keputusan kepala sekolah, guru pengganti per sesi dengan usulan guru bebas, sesi pengganti di Hari Ini, rekap izin PDF/Excel | Selesai (Tahap A dan B 13 Des 2026); fitur B Perpustakaan Tahap A: katalog dan label QR, pinjam/kembali lewat pindai, pinjam kelas, laporan (13 Des 2026); Perpustakaan Tahap B literasi: jurnal membaca dari portal, pemeriksaan wali kelas, target per kelas, rekap (13 Des 2026); fitur C Poin karakter Tahap A: katalog butir, catat cepat, tindak lanjut, ambang perlu bimbingan, portal, rekap (13 Des 2026); fitur C Bimbingan Tahap B: kasus, sesi rahasia, panggilan orang tua dengan surat, rekap BK (13 Des 2026); fitur D UKS Tahap A: kunjungan, profil kesehatan dan izin obat dari portal, presensi Sakit, kabar WhatsApp, rekap bulanan (14 Des 2026); UKS Tahap B: pemeriksaan berkala dengan status gizi IMT/U WHO, rekap skrining, stok obat P3K (14 Des 2026) |
| 41 | Mutasi siswa | Tahap A, mutasi keluar: pengajuan orang tua dari portal atau tata usaha, cetak Surat Permohonan dan Surat Pernyataan bermaterai terisi, unggah dan periksa berkas, verifikasi operator, persetujuan kepala sekolah dengan Surat Persetujuan Mutasi bernomor bertanda tangan elektronik dan ber-QR, langkah Dapodik dan unggah Surat Keterangan Mutasi, status siswa Mutasi, portal orang tua baca saja 30 hari. Tahap B, mutasi masuk lewat SPMB jalur Pindahan: berkas permohonan dan surat keterangan pindah (+ rekomendasi dinas antar kabupaten/kota), verifikasi, Surat Persetujuan Mutasi Siswa (menerima) bertanda tangan elektronik oleh kepala sekolah, hasil langsung di Cek Status, Tarik Data PD Mutasi Dapodik lalu menjadi siswa | Selesai (Tahap A 15 Des, Tahap B 15 Des 2026) |

## Lampiran D. Glosarium

| Istilah | Arti |
|---|---|
| ATP | Alur Tujuan Pembelajaran: urutan TP dalam satu fase/semester |
| Audit trail | Catatan tindakan pengguna dan perubahan data yang tidak dapat diubah |
| CBT | *Computer Based Test*: ujian berbasis komputer/HP dengan sesi, token, dan pengawas |
| Cap sekolah | Stempel pada tanda tangan elektronik kepala sekolah, dibuat dari logo atau diunggah dari cap basah |
| CP | Capaian Pembelajaran per mata pelajaran, fase, dan elemen |
| Diagram use case | Gambar yang menunjukkan siapa (aktor) memakai fungsi apa dari sistem |
| Diagram urutan | Gambar urutan pesan antarbagian sistem dalam satu proses |
| EWMA | *Exponentially Weighted Moving Average*: rata-rata bergerak berbobot eksponensial; di SAPrapor dipakai sebagai bagan kendali yang membandingkan anak dengan kebiasaannya sendiri |
| ERD | *Entity Relationship Diagram*: gambar tabel data dan hubungannya |
| Holt | Pemulusan eksponensial ganda (level + tren) untuk prakiraan 30 hari dengan selang prediksi 95% |
| Fase A/B/C | Pembagian jenjang SD: kelas 1–2, 3–4, 5–6 |
| Filosofi Lembaga | Visi, misi beserta nilainya, rumus *Aset + STES = Abad 21*, dan uraian yayasan penyelenggara; akar pohon Peta Pengetahuan (subbab 2.1.1) |
| Gladi | Uji coba sebuah proses (di SAPrapor: Tutup Semester) pada salinan data, sehingga data asli tidak berubah |
| IKTP | Indikator Ketercapaian Tujuan Pembelajaran |
| KDE | *Kernel Density Estimation*: kurva kepadatan halus dari sebaran nilai |
| Kaldik | Kalender Akademik: tanggal semester, libur, kegiatan, dan minggu efektif satu tahun ajaran |
| KKM | Kriteria Ketuntasan Minimal per mata pelajaran |
| KKTP | Kriteria Ketercapaian Tujuan Pembelajaran; di SAPrapor pita predikat Cukup/Baik/Sangat Baik |
| Muatan lokal | Mata pelajaran khas sekolah atau daerah yang dicetak di bagian tersendiri pada rapor |
| LOESS | Regresi lokal berbobot yang menaksir kurva halus tanpa menetapkan bentuk fungsi |
| Mann-Kendall | Uji nonparametrik untuk tren monoton; status "naik/turun nyata" bila p < 0,05 |
| Middleware | Lapisan pemeriksa di server yang dijalankan sebelum permintaan diproses (login, peran, batas laju) |
| Offline-first | Data disimpan dulu di perangkat lalu disinkronkan saat koneksi tersedia |
| OLS | *Ordinary Least Squares*: regresi kuadrat terkecil, garis lurus atau kuadratik |
| Pendidikan presisi | Pembelajaran yang menyesuaikan tindak lanjut dengan data tiap anak, lalu mengukur ulang hasilnya |
| PIN tanda tangan | Enam angka rahasia milik penanda tangan untuk mengonfirmasi setiap tanda tangan elektronik |
| PWA | *Progressive Web App*: situs yang dapat dipasang seperti aplikasi |
| RPM | Perencanaan Pembelajaran Mendalam, format modul ajar 2025 |
| Sanctum | Mekanisme token login Laravel |
| STNKM | Skill, Teori, Nalar, Karakter, Minat: lima dimensi perkembangan siswa |
| Theil-Sen | Kemiringan tren = median kemiringan semua pasangan titik; tahan terhadap pencilan |
| TP | Tujuan Pembelajaran; di SAPrapor disimpan sebagai Materi |
| LJK | Lembar Jawaban Komputer: lembar berisi bulatan yang dihitamkan siswa lalu dibaca mesin; di SAPrapor dibaca kamera HP |
| Kiriman terlambat | Kiriman tugas yang masuk setelah tenggat; tetap diterima dan ditandai, kecuali guru sudah menutup tugasnya |
| Ekskul wajib | Ekstrakurikuler yang diikuti seluruh siswa tingkat sasaran (misalnya Pramuka); anggotanya dihitung dari rombel, tidak dicentang |
| Kartu Kelas | Kartu jawaban bernomor berpola kotak hitam; siswa memutar kartu agar huruf jawabannya di atas, lalu kamera HP membaca seluruh kelas sekaligus |
| Rubrik STNKM | Rubrik penilaian berkriteria umum (lima dimensi S-T-N-K-M) dan spesifik (dari TP/IKTP), masing-masing 4 level berdeskriptor |
| SK | Surat Keputusan kepala sekolah; nomornya dicetak di kaki halaman rapor dan pada penetapan Kaldik |
| TTE | Tanda tangan elektronik; di SAPrapor tidak tersertifikasi, dikonfirmasi PIN, dan dapat diverifikasi lewat kode |
| TWA | *Trusted Web Activity*: aplikasi Android yang membuka situs web layar penuh |

## Lampiran E. Cara Memperbarui Dokumen Ini

Dokumen ini adalah **dokumen hidup**. Isinya berasal dari berkas Markdown di `services/core-api/resources/dokumen-teknis/` di repositori, sehingga setiap kali repositori diperbarui di server, halaman ini ikut berubah.

| Bagian | Sumber | Cara memperbarui |
|---|---|---|
| Teks bab | Berkas `NN-nama.md` (diurutkan menurut nomor) | Sunting Markdown; baris pertama `# Judul Bab` menjadi judul bab |
| Sampul | `meta.json` | Ubah judul, subjudul, penyusun, kota, tahun, versi |
| Diagram | Blok kode berlabel `diagram` berisi JSON (jenis `usecase`, `urutan`, atau `alir`) | Ubah teks atau posisi simpul; diagram digambar ulang otomatis |
| Statistik, endpoint, tabel, tes | Penanda `\{{statistik}}`, `\{{ringkasan_endpoint}}`, `\{{daftar_endpoint}}`, `\{{daftar_tabel}}`, `\{{daftar_tes}}`, `\{{diperbarui}}` | Tidak perlu disunting; dihitung dari sistem yang berjalan (disegarkan tiap 10 menit) |
| Berkas PDF | Tombol **Unduh PDF**: Chrome headless di layanan `video-render` mencetak dokumen A4 (sampul, lembar informasi, abstrak, daftar isi dan daftar gambar bernomor halaman romawi, bab bernomor arab dengan kepala halaman) | Tidak perlu disunting; nomor halaman daftar isi dibaca dari hasil cetak, jadi selalu sesuai isi terbaru |

Contoh blok diagram alir sederhana:

```json
{"jenis":"alir","nomor":"9.1","judul":"Contoh",
 "simpul":[{"id":"a","teks":"Mulai","x":0,"y":0},{"id":"b","teks":"Selesai","x":1,"y":0}],
 "panah":[{"dari":"a","ke":"b","teks":"lanjut"}]}
```
