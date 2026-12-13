# Bab V Implementasi

## 5.1 Lingkungan dan Teknologi

| Lapisan | Teknologi | Alasan pemilihan |
|---|---|---|
| Antarmuka | Next.js 16, React 18, AdminLTE 4 / Bootstrap 5 dengan lapisan tema Tabler, Bootstrap Icons | Satu basis kode untuk browser, PWA, dan Android; komponen dasbor matang; rendering cepat |
| Visualisasi & dokumen | Chart.js 4, FullCalendar 6, Tabulator, jsPDF + AutoTable, SheetJS, qrcode | Grafik, kalender jadwal, tabel besar, ekspor PDF/Excel, QR dokumen resmi di sisi klien |
| Media | Remotion 4, Revideo 0.11, Piper TTS, MediaPipe | Video belajar dari templat kode, suara bahasa Indonesia lokal, penggantian latar pas foto di perangkat |
| API | Laravel 13 (PHP 8.3), Laravel Sanctum | Ekosistem matang, ORM Eloquent, validasi, antrean, penjadwal, uji fitur terintegrasi |
| Data | PostgreSQL 16, Redis 7 | Integritas relasional, *full-text search* untuk Pustaka Dokumen, cache dan batas laju |
| Infrastruktur | Docker Compose, Cloudflare named tunnel | Lingkungan seragam di satu komputer sekolah; akses publik HTTPS tanpa IP publik |
| Pengujian | PHPUnit (fitur, PostgreSQL), Playwright | Uji aturan bisnis dan hak akses di basis data nyata; uji alur pengguna di browser |
| AI | Gemini, Claude, Qwen, DeepSeek, OpenKey/OpenRouter, Azure Speech, ElevenLabs | Banyak pilihan penyedia agar sekolah tidak terkunci satu vendor dan tetap berjalan saat satu gagal |

## 5.2 Struktur Kode

```
school-platform/
├── apps/
│   ├── web/                 Next.js: app/dashboard/** (halaman per menu), components/**, public/sw.js
│   └── android/             Pembuat APK Trusted Web Activity
├── services/
│   ├── core-api/            Laravel: app/Http/Controllers/Api, app/Services, app/Models,
│   │                        database/migrations, routes/api.php, tests/Feature,
│   │                        resources/dokumen-teknis (dokumen ini)
│   ├── video-render/        Worker Remotion + Revideo
│   └── ai-engine/           Django (cadangan untuk layanan AI berikutnya)
├── infra/                   docker-compose.yml, terbitkan.sh, backup/, gladi-tutup-semester.sh
├── tests/web/               Tes Playwright end-to-end
└── docs/                    Panduan pengembang API Render
```

Pola yang dipakai konsisten di backend: **rute** dikelompokkan per peran di `routes/api.php`; **controller** memvalidasi masukan dan memeriksa kepemilikan data; **service** memegang perhitungan yang dipakai lintas fitur; **model** Eloquent memakai *trait* audit sehingga setiap perubahan tercatat otomatis.

## 5.3 Implementasi Mekanisme Inti

### 5.3.1 Perhitungan STNKM

Saat nilai disimpan dengan metode otomatis, poin tiap dimensi dihitung di server:

> poin<sub>d</sub> = nilai × bobot<sub>d</sub>(jenis penilaian) × bobot<sub>d</sub>(materi), untuk d ∈ {S, T, N, K, M}

Bobot jenis penilaian diatur di master MBK, sedangkan bobot materi diatur per TP (dapat diusulkan AI di Asisten Materi). Guru dapat beralih ke metode manual untuk mengisi S–M sendiri; nilai manual tidak ditimpa saat perhitungan ulang. Pada jurnal, narasi dikirim ke penyedia AI dengan instruksi keluaran JSON `{"S":…, "T":…, "N":…, "K":…, "M":…}` berskala −5..+5; narasi diperlakukan sebagai data sehingga instruksi di dalamnya diabaikan. Bila semua penyedia gagal, kamus perilaku lokal (misalnya *jujur* → K +4, *gotong royong* → K +3,5 dan M +1) dipakai sebagai cadangan.

### 5.3.2 Riwayat rombel dan kunci semester

Rapor, portal, laporan STNKM, dan lembar nilai semester lama membaca anggota rombel dari `siswa_rombel` dan wali dari `wali_kelas_periode`, sedangkan semester aktif membaca data terkini. Periode yang `terkunci` menolak penulisan nilai, presensi, jurnal, catatan wali, P5, pembinaan, diagnostik, dan kenaikan; hanya admin yang tetap dapat memperbaiki atau membuka kunci. Wizard Tutup Semester menyalin status rombel, pengampu, dan pola jadwal ke semester berikutnya dan, pada pergantian tahun ajaran, menerapkan keputusan kenaikan. Gladi dapat dijalankan pada salinan data asli (`semester:gladi`, basis data berakhiran `_gladi`) tanpa menyentuh data utama.

Sejak fase 34, gladi dijalankan dari menu Gladi Tutup Semester. Permintaan diantrekan lalu dikerjakan di latar belakang oleh `semester:gladi-antrean`. `SalinanGladi` membuat basis data salinan dari skema migrasi dan menyalin seluruh baris dalam satu *snapshot* baca-saja (kolom GENERATED dilewati, urutan ID disetel), tanpa memerlukan `pg_dump`. Perintah gladi dijalankan di salinan sebagai proses terpisah dan menulis hasil terstruktur (bagian, status, rincian, tautan); hasil itu disimpan ke basis data utama, lalu salinan dihapus. Pemeriksaan membedakan kekeliruan yang wajar, misalnya mapel agama paralel pada jam yang sama atau arsip rapor final yang baru muncul setelah semester dikunci. Hasilnya menjadi Berita Acara Gladi resmi yang disahkan kepala sekolah dengan PIN.

### 5.3.3 Notifikasi yang dihitung dari data

Pusat notifikasi tidak menyimpan daftar tugas. Setiap kali dibuka, `NotifikasiService` menghitung kondisi per peran: nilai di bawah KKM tanpa rencana tindak lanjut, remedial lewat tanggal, sesi hari ini, presensi belum diisi, pengajuan menunggu persetujuan, pesan orang tua, siswa berisiko tinggi, dan lain-lain. Yang disimpan hanya status *dibaca* per pengguna beserta kunci isinya, sehingga notifikasi yang isinya berubah muncul lagi sebagai baru, dan notifikasi hilang sendiri setelah pekerjaannya selesai. "Hari ini" mengikuti zona waktu sekolah (WIT).

### 5.3.4 Jejak audit

Setiap model memakai pendengar peristiwa yang mencatat tambah/ubah/hapus beserta nilai sebelum dan sesudah ke `log_perubahan`, dikaitkan dengan entri `log_aktivitas` yang memuat pengguna, peran, rute, status HTTP, durasi, dan IP asli di balik proxy tepercaya. *Middleware* mencatat permintaan yang ditolak, dan peramban mengirim peristiwa keluaran (unduh, cetak, salin, buka WhatsApp). Kata sandi, token, kunci API, tanda tangan, dan isi base64 disensor. Log bersifat hanya-tambah; entri lebih tua dari 12 bulan dipindah tiap malam ke arsip terkompresi yang ikut dicadangkan.

### 5.3.5 Offline-first

`antrean.js` menyimpan kiriman di IndexedDB per akun, `siapOffline.js` menyiapkan halaman dan data kelas sekali sehari, dan service worker (hanya di build produksi) melayani salinan terakhir saat jaringan gagal. Kiriman nilai membawa waktu lembar dibuka; server membalas 409 bila data sudah berubah, dan antarmuka menampilkan dua versi untuk dipilih. Salinan data di perangkat dihapus saat pengguna keluar.

### 5.3.6 Integrasi AI

Semua pemanggilan AI melewati service di server (misalnya `SoalAIService`, `PerangkatAjarAIService`, `JurnalAIService`, `AnalitikLintasSemester`). Kunci API dibaca dari pengaturan sekolah yang terenkripsi. Prompt dibangun dari data agregat (sebaran gaya belajar, rata-rata nilai TP, jumlah siswa remedial), contoh soal yang sudah teruji, dan potongan Pustaka Dokumen yang relevan. Keluaran divalidasi struktur JSON-nya; SVG dan HTML dibersihkan dengan daftar putih sebelum disimpan. Layar dikunci sementara selama permintaan AI berjalan agar tidak terkirim dua kali, dan rute AI memiliki batas laju tersendiri.

Penilaian karya (fase 35) memakai dua permintaan AI. `rubrikKarya` menyusun rubrik dari konteks tugas (mapel, fase, TP, daftar IKTP, jenis karya), lalu hasilnya dirapikan di server (`RubrikStnkm::rapikan`): dimensi yang sah saja, empat level lengkap, kode unik, dan `id_indikator` hanya bila memang milik materi itu. `nilaiKarya` menerima foto karya tanpa identitas siswa beserta rubrik, lalu mengembalikan level per kriteria, alasan berdasarkan bukti yang terlihat, transkrip, dan umpan balik. Level di luar 1–4 dibatasi dan kode kriteria asing diabaikan. Nilai baru dihitung saat guru menyetujui: jumlah level / (4 × banyak kriteria) × 100, dan poin S-T-N-K-M = rata-rata level kriteria berdimensi itu × 25. Nilai dikirim ke Input Nilai lewat aturan simpan yang sama (metode STNKM manual).

LJK bulatan (fase 35 Tahap B) dibaca sepenuhnya di peramban tanpa AI dan tanpa pustaka visi komputer. Tata letak A4 disusun dari butir paket (`susunTata`): pilihan ganda dan pilihan ganda kompleks satu baris, benar/salah satu baris per pernyataan, dalam tiga kolom, ditambah dua baris nomor urut siswa (puluhan dan satuan). Lembar yang sama digambar ke PDF untuk dicetak (jsPDF) dan ke kanvas untuk uji otomatis. Pembacaan setiap bingkai kamera: gambar diubah menjadi skala abu-abu, diambangkan secara adaptif (metode Bradley, agar bayangan dan cahaya tak rata tidak mengganggu), dicari komponen terhubung untuk menemukan empat penanda sudut, lalu dihitung homografi dari koordinat lembar (mm) ke piksel. Kotak orientasi kecil di dekat sudut kiri atas menentukan apakah lembar terbalik; bila ya, pasangan sudut ditukar. Kegelapan setiap bulatan diukur di dalam 0,7 jari-jarinya: bulatan dianggap terisi bila ≥ 0,45, dan pada pilihan ganda biasa jawaban hanya diterima bila bulatan tergelap unggul jelas dari berikutnya, selain itu ditandai jawaban ganda. Hasil yang sama pada dua bingkai berturut-turut dianggap stabil, lalu jawaban siswa dengan nomor urut itu disimpan lewat endpoint koreksi yang sama sehingga skor dihitung server seperti koreksi manual.

Kartu Kelas (fase 35 Tahap C, mirip Plickers) memakai pembaca yang sama tetapi untuk banyak kartu dalam satu bingkai. Tiap kartu berupa kisi 7×7: bingkai hitam setebal satu sel mengelilingi pola data 5×5 (25 bit). Kamus 100 kode disusun secara rakus agar jarak Hamming antar-kode, termasuk keempat putarannya, minimal 6, dengan 9–16 sel hitam per kode; akibatnya hingga 2 sel salah baca masih terkoreksi dan putaran kartu selalu dapat ditentukan. Nomor kartu sama dengan nomor urut siswa di lembar koreksi, sedangkan huruf jawaban (A–D) ditentukan oleh sisi kartu yang dipegang di atas. Pembacaan: peta gelap adaptif, komponen terhubung yang ukuran, rasio, dan kepadatannya cocok dengan bingkai, empat pojok dari titik-titik terjauh, homografi dari kisi 7×7 ke piksel, lalu setiap sel diukur dengan 3×3 sampel. Calon kartu ditolak bila cincin di luar bingkai tidak lebih terang atau sel bingkai tidak cukup gelap. Ke-25 bit dicocokkan ke semua kode dan putaran; jarak ≤ 2 diterima. Guru menampilkan soal besar ke proyektor, kamera HP disapukan ke kelas setiap 250 ms, jawaban terakhir per kartu yang dipakai, dan satu soal disimpan untuk semua siswa dalam satu permintaan ke endpoint koreksi paket. Kartu dicetak dua per halaman A4 dan dipakai ulang untuk semua paket kelas itu; fitur ini berlaku untuk pilihan ganda ≤ 4 pilihan dan benar/salah satu pernyataan.

Layar Proyektor (tambahan 2 Des 2026) memisahkan pemindai dari tampilan: HP guru tetap membaca kartu, sedangkan laptop atau smart TV yang tersambung ke proyektor masuk dengan akun guru yang sama dan menampilkan soal beserta gambarnya. HP mengirim keadaan pemindaian (butir aktif, jawaban per nomor kartu, sakelar benar/salah, jumlah tersimpan) ke `PUT /paket-soal/{id}/kartu-langsung` 150 ms setelah setiap perubahan dan setiap 5 detik sebagai detak; laptop membaca `GET` endpoint yang sama setiap detik. Keadaan hanya disimpan di cache selama 3 jam dengan nomor versi, tidak di basis data, sehingga HP dan laptop cukup sama-sama tersambung internet tanpa perlu satu jaringan. Sebelum sakelar benar/salah dinyalakan, proyektor hanya menandai siapa yang sudah menjawab tanpa hurufnya. Untuk jarak jauh, kamera meminta 4K lalu turun ke 1080p, sel kartu kecil diukur dengan sampel bilinear, dan jawaban dari kamera baru diterima setelah dua bingkai berturut-turut sepakat; uji sintetis menunjukkan pada 1080p kartu terbaca andal sampai kira-kira 5 m.

### 5.3.7 Dokumen resmi dan verifikasi publik

Rapor resmi, surat keluar, dan kartu pelajar memiliki kode verifikasi yang dicetak sebagai QR. Kode kartu pelajar diturunkan dengan HMAC sehingga tidak memerlukan kolom baru; rapor resmi menyimpan cuplikan nilai, arsip isi rapor, dan sidik isi sehingga perubahan setelah terbit terdeteksi. Halaman verifikasi publik hanya menampilkan data yang diperlukan untuk mencocokkan dokumen.

**Tanda tangan elektronik.** `TteService` memeriksa PIN (hash, penguncian 15 menit setelah lima kali salah) sebelum data diubah, lalu mencatat `tte_pengesahan` dengan identitas, berkas goresan, dan cap yang dibekukan (`capSaatIni`: hanya kepala sekolah, mengikuti sakelar dan sumber cap). Berkas goresan dan cap unggahan disimpan privat (`BerkasTtd`) dan hanya dimuat untuk cetakan staf; akun portal menerima ringkasan tanpa alamat berkas (`tanpaBerkas`) sehingga melihat blok berkode. Gambar cap unggahan diolah di peramban: latar terang dihapus menurut ambang yang dipilih, lalu dipotong persegi. Saat mengekspor laporan, penanda tangan yang berhak (kepala sekolah untuk kolom Mengetahui, guru untuk kolom atas namanya) ditawari menandatangani dengan PIN; sidik dihitung dari isi dokumen di peramban (`POST /tte/saya/ekspor`). Tanpa itu ruang tanda tangan dibiarkan kosong; laporan tidak lagi memuat gambar tanda tangan secara otomatis.

**Kaki halaman rapor.** Saat dicetak, kaki dipasang di margin kertas dengan aturan `@page` (`counter(page)` dan `counter(pages)`), sehingga lembar luberan halaman Akademik ikut bernomor; sampul memakai *named page* tanpa kaki. Nomor SK kepala sekolah diambil dari pengaturan rapor semester dan dibekukan di `trans_rapor_terbit` saat terbit atau disahkan.

**Muatan lokal di rapor.** Baris mapel rapor dikelompokkan menjadi Mata Pelajaran Umum lalu Muatan Lokal (misalnya Komunitas Sosial, muatan lokal khas sekolah tentang budaya, adat, dan komunitas kampung, serta Bahasa Inggris kelas 1–2 yang belum wajib), masing-masing bernomor sendiri dengan jumlah dan rata-rata nilai per kelompok serta seluruhnya (`kelompokkanMapel`). Pemilihan frasa deskripsi tetap mengikuti urutan nama mapel agar teks rapor yang sudah terbit tidak bergeser.

**Tugas dan PR online.** Tabel `tugas` menyimpan tugas satu rombel dan mapel (materi dan jenis penilaian opsional, petunjuk, lampiran JSON, `tenggat` dalam UTC yang diisi dari jam sekolah `ZONA_SEKOLAH`, cara `FOTO_TEKS` atau `KELAS`, dan tanda ditutup), sedangkan `tugas_kiriman` menyimpan satu kiriman per siswa (jawaban, berkas JSON, `lewat` PORTAL atau KELAS, `terlambat`, status TERKUMPUL, DIKEMBALIKAN, atau DINILAI, nilai, dan komentar). Hak kelola ditentukan `TugasService::bolehKelola`: guru pengampu mapel di rombel itu, wali kelasnya (semua mapel di kelasnya), kepala sekolah, dan admin. Siswa dan orang tua hanya bisa mengirim untuk siswa dalam `siswaTerjangkau`, ke tugas kelas siswa itu pada semester tersebut (`RiwayatRombel::kelasSiswa`), dan selama tugas belum ditutup dan belum dinilai; mengganti kiriman menghapus berkas lama yang tidak dipertahankan. Foto dan PDF diperiksa jenisnya dari isi berkas, disimpan di disk privat, dan dibuka lewat tautan bertanda tangan yang hanya dibagikan kepada akun yang boleh melihat. Pengiriman nilai memanggil `NilaiController::saveBatch` dengan nilai yang sudah dinilai pada tanggal pilihan guru, sehingga aturan Input Nilai (hari Minggu, kunci semester, tindak lanjut) tetap berlaku; model `Tugas` memakai `TerkunciPeriode`. Tahap B menambahkan `GET /tugas/beban` (tugas bertenggat dalam rentang tanggal per kelas, semua mapel, untuk kalender beban dan peringatan di formulir), `GET /tugas/rekap` (siswa × tugas satu kelas per semester, hanya tugas yang boleh dikelola akun itu), `POST /tugas/{id}/siswa/{idSiswa}/ai` yang mengirim berkas kiriman dan jawaban tertulis tanpa nama siswa ke `SoalAIService::nilaiKarya` dengan rubrik STNKM dari Penilaian Karya (rubrik terakhir disimpan di `tugas.id_rubrik`; hasil hanya usulan), serta `POST /tugas/{id}/notifikasi` yang menyusun pesan WhatsApp orang tua (belum mengumpulkan/perlu diperbaiki atau nilai). `TugasService::perhatianGuru` mengisi kartu Hari Ini dan pengingat `tugas-periksa` di Perlu Tindakan, sedangkan `pengingatPortal` memberi pengingat `portal-tugas` (tenggat dua hari lagi atau dikembalikan) dan `portal-tugas-nilai` (dinilai tujuh hari terakhir).

**Supervisi akademik.** Tabel `supervisi_instrumen` menyimpan tiga instrumen sekolah (`TELAAH_MODUL`, `OBSERVASI`, `PASCA`) berisi butir `{kode, kelompok, uraian}`; isi bawaannya (Perencanaan Pembelajaran Mendalam: berkesadaran, bermakna, menggembirakan) ada di `SupervisiInstrumen::BAWAAN` dan bisa dipulihkan. Tabel `supervisi` menyimpan satu kegiatan: guru, supervisor (akun kepala sekolah atau guru senior, bukan dirinya sendiri), tanggal dan jam, sesi `trans_jadwal` yang diobservasi (kelas, mapel, jam, dan modul ajar terisi dari sesi itu), salinan butir instrumen yang dibekukan saat dijadwalkan, pra-observasi, skor per butir, catatan, kekuatan, area perbaikan, rekomendasi, foto bukti privat, refleksi, serta `id_tte_supervisor` dan `id_tte_guru`. `SupervisiService` mengatur hak: kepala sekolah menjadwalkan dan mengubah instrumen, supervisor atau kepala sekolah menilai, guru yang disupervisi mengisi pra-observasi dan refleksi, admin dan peninjau hanya melihat; skor, catatan, dan foto disembunyikan dari guru sampai status `SELESAI`. `SupervisiService::hitung` menghitung nilai tiap instrumen (jumlah skor ÷ skor maksimal × 100), nilai akhir sebagai rata-rata instrumen, dan predikat (Amat Baik ≥ 91, Baik ≥ 81, Cukup ≥ 71, Kurang). Selesai mensyaratkan semua butir berskor dan kesimpulan terisi, lalu penilaian terkunci; tanda tangan memakai `TteService` berjenis `SUPERVISI` dengan sidik isi penilaian (ditambah refleksi untuk guru). Kepala sekolah dapat membuka kembali supervisi yang selesai dengan alasan, dan tanda tangan sebelumnya dicabut. Model `Supervisi` memakai `TerkunciPeriode`; lembar PDF disusun di peramban dengan kop resmi dan kode serta QR tanda tangan. Tahap B menambahkan tabel `supervisi_tindak_lanjut` (jenis COACHING, PELATIHAN, OBSERVASI_ULANG, TEMAN_SEJAWAT, LAINNYA; uraian; tenggat; status RENCANA/SELESAI dengan catatan hasil dan akun penanda) yang disusun supervisor atau kepala sekolah setelah supervisi selesai dan ditandai selesai oleh guru, supervisor, atau kepala sekolah. `SupervisiService::perhatian` mengisi kartu Hari Ini dan pengingat `supervisi-*` di Perlu Tindakan (penilaian hari ini/besok/terlewat, pra-observasi tiga hari ke depan, refleksi, tanda tangan, tindak lanjut bertenggat dekat atau terlewat). `POST /supervisi/{id}/ai` mengirim skor butir, catatan, dan pra-observasi tanpa nama guru maupun siswa ke `SoalAIService::catatanSupervisi` dan mengembalikan usulan kekuatan, perbaikan, rekomendasi, serta tindak lanjut (tenggat dari perkiraan minggu, maksimal delapan); hasil tidak disimpan otomatis. `GET /supervisi/rekap` (pimpinan) menyusun cakupan guru, sebaran predikat, rata-rata per instrumen, butir dengan rata-rata skor terendah dari salinan instrumen tiap supervisi, tindak lanjut, dan guru yang belum dijadwalkan; `GET /supervisi/riwayat` menampilkan nilai seorang guru lintas semester beserta selisihnya (guru itu sendiri dan pimpinan).

**Pengumuman.** `PengumumanService` menentukan hak membuat (pengelola dan akun bersubmodul Administrasi `PENGUMUMAN` untuk semua sasaran; wali kelas hanya kelas binaannya; pembina hanya ekskulnya), pencocok penerima per akun (staf: semua/staf, kelas binaan, ekskul binaan; portal: kelas dan tingkat anak pada semester acuan, keanggotaan ekskul), daftar tayang/arsip, dan rekap dibaca (orang tua & siswa per siswa: dibaca bila akun siswa atau salah satu akun orang tuanya sudah membuka). Membuka pengumuman lewat `GET /pengumuman/{id}` mencatat tanda dibaca. Pengumuman belum dibaca masuk Perlu Tindakan (`pengumuman-darurat` merah satu per satu, sisanya digabung `pengumuman-baru`), kartu Hari Ini, lencana tab portal, dan pita Darurat di tata letak dasbor (`GET /pengumuman/belum`). Lampiran disimpan di disk privat dan dibuka lewat tautan bertanda tangan.

Tahap B menambahkan konfirmasi dan Kabari WhatsApp, serta perapi teks AI (Rapikan dengan AI) yang hanya menerima judul dan isi pengumuman, tanpa nama siswa atau orang tua. Tahap B2 menambahkan beranda publik (pengumuman sasaran Semua yang ditandai kepala sekolah, dibaca tanpa login lewat /api/pengumuman-publik hanya dengan judul, tanggal, dan ringkasan) serta asal dari agenda Kaldik (Buat pengumuman dari Kaldik membuka draf yang harus ditinjau dan disimpan dahulu). Kolom `perlu_konfirmasi`, `pertanyaan_konfirmasi`, dan `tenggat_konfirmasi` pada `pengumuman` meminta jawaban orang tua; permintaan itu hanya berlaku bila sasaran menyentuh portal (Semua, Portal, per tingkat, per kelas, atau per ekskul) sehingga pengumuman Guru & staf tidak meminta konfirmasi. Tabel `pengumuman_konfirmasi` menyimpan satu jawaban per siswa (unikes `id_pengumuman` + `id_siswa`): `jawaban` SETUJU/TIDAK, `alasan` (wajib bila tidak setuju), akun penjawab, dan waktu jawaban. `POST /pengumuman/{id}/konfirmasi` memeriksa bahwa akun portal itu memang orang tua/wali atau siswa yang bersangkutan dan termasuk penerima pengumuman; jawaban terakhir yang berlaku, dan jawaban setelah tenggat tetap diterima tetapi ditandai terlambat. `PengumumanService::siswaPenerima`, `perluKonfirmasi`, dan `rekapKonfirmasi` menyusun daftar penerima per siswa, pengumuman yang masih menunggu jawaban, dan rekap (jumlah setuju/tidak/belum, siswa tanpa akun, jawaban terlambat) yang dibuka lewat `GET /pengumuman/{id}/rekap-konfirmasi` dan diekspor ke PDF/Excel di peramban. Pengumuman yang menunggu konfirmasi muncul di Perlu Tindakan lewat notifikasi `pengumuman-konfirmasi` dan menambah lencana tab Pengumuman portal.

`PengumumanWaService` menyusun pesan WhatsApp per siswa penerima (nama orang tua/wali, judul, kategori, potongan isi tanpa HTML, pertanyaan dan tenggat konfirmasi bila ada, tautan portal) dan menyediakan jam tenang 21.00–06.00 waktu sekolah: `POST /pengumuman/{id}/kabari` dengan `mode=siapkan` mengembalikan pesan beserta tautan `wa.me` untuk disalin atau dibuka satu per satu, sedangkan `mode=kirim` mengirim otomatis lewat `WhatsAppService` (Fonnte) bila aktif. Pengiriman ditolak pada jam tenang kecuali kategori Darurat, dan bisa dilewati dengan `paksa=1`. Setiap pengiriman dicatat pada `pengumuman.riwayat_wa` (waktu, mode OTOMATIS/PAKSA/DARURAT, jumlah, terkirim, dan pengirimnya). Tahap B juga menambahkan kolom `publik` dan `sumber` pada `pengumuman` sebagai landasan tayang di beranda publik dan penautan agenda Kalender Akademik.

**Kehadiran guru dan staf.** `KehadiranStafService` menentukan akun yang wajib presensi (guru, kepala sekolah, operator yang aktif; admin tidak) dan hak: semua akun itu mencatat kehadirannya sendiri; pengelola dan pemegang submodul Administrasi `KEPEGAWAIAN` melihat pantauan dan rekap; kepala sekolah dan petugas Kepegawaian mengoreksi atau mencatat manual; hanya kepala sekolah meninjau presensi di luar radius; admin dan kepala sekolah mengubah aturan. `POST /kehadiran-staf/saya` menerima aksi `MASUK`/`PULANG`, koordinat dan akurasi dari HP, serta jam yang dicatat HP; server menghitung jarak haversine ke titik sekolah, menandai `DALAM` bila jarak ≤ radius + kelonggaran akurasi (maks. 50 m), lalu membuang koordinatnya. Jam dari antrean offline dipakai bila tidak di masa depan dan tidak lebih tua dari 18 jam (lebih dari 2 menit ditandai offline). Presensi `LUAR` atau `TANPA` lokasi diberi `perlu_tinjau`; tinjauan `DITOLAK` menjadikan hari itu tanpa keterangan. `KehadiranStafService::status` menghitung status dari catatan dan jadwal yang dibekukan: keterangan (izin/sakit/cuti/dinas luar) lebih dulu; jam masuk melewati jadwal + toleransi menjadi `TERLAMBAT` beserta menitnya; pulang sebelum jadwal ditandai pulang cepat; tanpa catatan pada hari kerja menjadi `BELUM` sampai jam pulang, lalu `TANPA_KETERANGAN`; Minggu, `HariLibur::namaPada` (termasuk hari bukan hari sekolah menurut Kaldik), dan hari tanpa jam kerja bukan hari kerja. `GET /kehadiran-staf/harian` dan `GET /kehadiran-staf/rekap` menyusun pantauan sehari dan rekap sebulan (hari kerja, jumlah tiap status, menit terlambat, pulang cepat, persentase (hadir + dinas luar) ÷ hari kerja, serta kode harian); `PUT /kehadiran-staf/catat` mencatat jam atau keterangan (keterangan boleh sampai 60 hari ke depan, isian kosong menghapus). `untukHariIni` mengisi kartu Hari Ini, dan `perhatian` menambah pengingat `kehadiran-saya`, `kehadiran-sekolah`, dan `kehadiran-tinjau` ke Perlu Tindakan. Di web, tombol Hadir/Pulang membaca lokasi lewat Geolocation API (header `Permissions-Policy` mengizinkan `geolocation=(self)`) dan memakai antrean offline IndexedDB berjenis `kehadiran`; rekap PDF (kop resmi, lembar harian, tanda tangan `EKSPOR_KEHADIRAN_STAF`) dan Excel disusun di peramban.

**Ekstrakurikuler di rapor.** Tabel `ekskul` menyimpan kegiatan (WAJIB atau PILIHAN, tingkat sasaran JSON, pembina `id_guru` atau `nama_pembina_luar`, hari dan jam), `ekskul_anggota` hanya untuk ekskul pilihan per semester, `ekskul_pertemuan` dan `ekskul_presensi` untuk kegiatan dan kehadiran H/S/I/A, serta `ekskul_nilai` untuk predikat (SB/B/C/K) dan keterangan. Anggota ekskul wajib tidak disimpan: `EkskulService::anggota` menghitungnya dari rombel tingkat sasaran pada semester itu melalui `RiwayatRombel`, sehingga siswa baru dan rapor semester lama selalu benar. Hak isi ditentukan `bolehIsi`: admin dan kepala sekolah semua siswa, guru pembinanya semua anggota, dan untuk ekskul berpelatih luar wali kelas hanya siswa kelas binaannya; model memakai `TerkunciPeriode` sehingga semester tertutup hanya bisa dibaca. Data rapor (`kumpulkanData`) menyertakan ekskul yang sudah bernilai, lalu dokumen rapor menyisipkan bagian C. Ekstrakurikuler dan menggeser Ketidakhadiran dan Keputusan menjadi D dan E; rapor dari arsip lama yang tidak memuat ekskul tetap memakai huruf lamanya. Sidik rapor terbit memasukkan nilai ekskul hanya bila siswa memilikinya, agar rapor yang terbit sebelum fitur ini tidak dianggap berubah. Draf keterangan disusun di peramban tanpa AI dari predikat, kegiatan pertemuan yang dihadiri, dan persen hadir; usulan predikat dari kehadiran (≥ 90% SB, ≥ 75% B, ≥ 60% C). Notifikasi mengingatkan pembina saat ekskul terjadwal hari itu belum dicatat dan, mulai 14 hari sebelum tanggal rapor semester, bila masih ada anggota tanpa predikat; Tutup Semester mencantumkan ekskul yang belum lengkap dinilai dan menyalin anggota ekskul pilihan dari Ganjil ke Genap.

**Riwayat cetak rapor.** Tombol Cetak PDF di Pusat Rapor dan portal memanggil `POST /rapor/cetak` (atau `/portal/rapor/cetak`). `RaporCetakController` memeriksa hak akses, memastikan rapor resmi yang disebut memang milik siswa dan periode itu, lalu mencatat `trans_rapor_cetak` dan Log Aktivitas. Peramban tidak memberi tahu apakah dokumen benar-benar dicetak, sehingga yang dicatat adalah saat rapor dibuka untuk dicetak. Kartu di Pusat Rapor dan halaman Riwayat Cetak Rapor menampilkan ringkasan per siswa dan rinciannya, dengan ekspor PDF dan Excel resmi.

**Sakelar NIP dan NISN.** Untuk sekolah swasta dan siswa yang belum memiliki NISN resmi, admin dapat mematikan pencetakan NIP dan NISN. NISN yang belum resmi tidak dikirim ke akun portal dari endpoint mana pun (aksesor model `Student`), tidak tampil di verifikasi publik, dan dikosongkan di rapor, buku induk, kartu, surat, kuitansi, serta ekspor; layar internal staf tetap menampilkannya dengan tanda belum resmi.

### 5.3.10 Kalender Akademik sebagai sumber tunggal

`KaldikService` menyusun draf Kalender Akademik per tahun ajaran dari semester dan hari libur yang ada, menghitung minggu dan hari efektif dengan aturan yang sama dengan Promes, dan mensimulasikan dampak setiap perubahan agenda tanpa menyimpan (minggu efektif sebelum dan sesudah, tanggal yang menjadi libur, data nilai atau presensi yang sudah ada). Penetapan oleh kepala sekolah membekukan versi beserta penetap, nomor SK, dan tanda tangan elektroniknya, lalu menyinkronkan tanggal semester, minggu tidak efektif, dan hari libur yang dipakai jadwal, presensi, nilai, jurnal, dan ujian. Versi yang ditetapkan dapat diekspor (PDF, XLSX, PNG), ditampilkan di portal, dan disalin ke tahun ajaran berikutnya.

### 5.3.8 Keamanan akses

| Lapisan | Implementasi |
|---|---|
| Jaringan | Port Docker hanya `127.0.0.1`; akses publik lewat tunnel HTTPS; HTTP dialihkan ke HTTPS; HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, CSP `frame-ancestors` |
| Autentikasi | Token Sanctum berumur 7 hari; akun nonaktif ditolak; sandi bawaan wajib diganti; batas percobaan 5/menit per akun+IP dan 20/15 menit per akun; WA ke admin bila 10 kali gagal |
| Otorisasi | Middleware peran per kelompok rute; pembatasan data per mapel/rombel guru di controller; peninjau ditolak menulis; operator per submodul (`administrasi:KODE`) |
| Batas laju | 300 permintaan/menit per akun; lebih ketat untuk login, ganti sandi, AI, dan unggahan |
| Data | Kunci API terenkripsi; berkas privat lewat tautan bertanda tangan; jurnal sensitif disamarkan; unggahan divalidasi isi (gambar sungguhan, SVG/Lottie dibersihkan) |
| Pengiriman akses | Pesan akses WhatsApp hanya pada jam efektif Senin–Jumat 07:30–12:00 WIT; kata sandi dicocokkan dan tidak pernah disimpan di riwayat maupun log |

### 5.3.9 Alur rilis

Perubahan dikerjakan di jalur kerja (`web-dev`), lalu diterbitkan dengan `infra/terbitkan.sh`. Situs publik hanya diganti bila seluruh tes lulus.

```diagram
{"jenis":"alir","nomor":"5.1","judul":"Alur rilis terbitkan.sh: situs publik hanya diganti bila semua tes lulus",
 "kolom_lebar":170,"baris_tinggi":92,
 "simpul":[
  {"id":"m","bentuk":"mulai","x":0,"y":0.5},
  {"id":"a","teks":"Tes backend","sub":"PHPUnit di DB _test (paralel dengan build)","x":1,"y":0},
  {"id":"b","teks":"Build web produksi","sub":"image baru, belum dipasang","x":1,"y":1},
  {"id":"c","teks":"Siapkan API e2e","sub":"DB _e2e diisi sekolah fiktif","x":2,"y":0.5},
  {"id":"d","teks":"Tes end-to-end","sub":"Playwright pada image baru :3002","x":3,"y":0.5},
  {"id":"q","teks":"Semua lulus?","x":4,"y":0.5,"bentuk":"keputusan","w":110,"h":60},
  {"id":"e","teks":"Ganti situs publik","sub":"muat ulang API & scheduler","x":5,"y":0,"gaya":"aksen"},
  {"id":"f","teks":"Batalkan","sub":"situs lama tetap jalan","x":5,"y":1,"gaya":"lemah"}
 ],
 "panah":[
  {"dari":"m","ke":"a"},{"dari":"m","ke":"b"},{"dari":"a","ke":"c"},{"dari":"b","ke":"c"},
  {"dari":"c","ke":"d"},{"dari":"d","ke":"q"},{"dari":"q","ke":"e","teks":"ya"},{"dari":"q","ke":"f","teks":"tidak"}
 ]}
```

Migrasi basis data dijalankan terpisah dan selalu didahului pencadangan yang dumpnya diperiksa dapat dibaca (`pg_restore -l`); pencadangan dan migrasi tidak pernah dirangkai dalam satu perintah.

## 5.4 Peta Modul

| Kelompok menu | Halaman utama | Komponen backend utama |
|---|---|---|
| Perencanaan Ajar | Perangkat Ajar (CP, ATP, modul), Prota & Promes, Supervisi Akademik, Peta Tema, Pustaka Dokumen, Referensi Penilaian | `PerangkatAjarController`, `ModulAjarController`, `PerangkatAjarAIService`, `SupervisiController`, `SupervisiService`, Pustaka & Notebook |
| Kegiatan Harian | Hari Ini, Jadwal, Input Nilai, Import Excel, Jurnal, Presensi, Kehadiran Staf | `NilaiController`, `JurnalAIService`, `RemedialService`, `JadwalController`, `KehadiranStafController`, `KehadiranStafService` |
| Asesmen | Bank Soal, Paket Soal, Tes Online, Sesi Ujian CBT, Diagnostik, Penilaian Karya (AI), Tugas & PR, Proyek (P5), Ekstrakurikuler, Portofolio | `BankSoalService`, `SoalAIService`, `PaketSoalService`, `UjianService`, `StatistikSoalService`, `PenilaianKaryaController`, `RubrikStnkm`, `EkskulController`, `EkskulService`, `TugasController`, `TugasService` |
| Rapor & Kelas | Rapor (pengaturan semester, leger, rekap penilaian, arsip rapor final, riwayat cetak), Catatan Wali, Proyek (kokurikuler), Kenaikan, Rekam Jejak, IKTP & Ketuntasan, Pesan Orang Tua | `RaporTerbitController`, `RaporCetakController`, `PengaturanRaporService`, `RiwayatRombel`, `IktpService`, kenaikan, pesan |
| Kalender Akademik | Kaldik per tahun ajaran (Tahun, Bulan, Daftar), simulasi dampak, penetapan, ekspor, portal | `KaldikController`, `KaldikService` |
| Laporan | Laporan STNKM, Dasbor, Analitik Lintas Semester, Peringatan Dini, Pantauan Kenaikan, Pemakaian | `LaporanController`, `AnalitikLintasSemester`, `PeringatanDiniService`, `PantauanKenaikan` |
| Media Belajar | Video Belajar, Studio Rakit Video, API Render | `NaskahVideo`, worker `video-render`, `AdeganApi`, `RuteLaut` |
| Administrasi Sekolah | SPMB, Keuangan, Surat & Arsip, Inventaris, Operator | Controller administrasi dengan middleware `administrasi:KODE` |
| Akun & Sistem | Akun Saya, Tanda Tangan Digital, Gladi Tutup Semester, Manajemen Pengguna, Pengaturan (sakelar NIP & NISN), Semester, Tutup Semester, Log Aktivitas, Panduan, Dokumentasi API, Dokumen Teknis | `TteController`, `TteService`, `BerkasTtd`, `GladiSemesterController`, `SalinanGladi`, `KirimAksesController`, `AuditTrail`, `DokumentasiApiController`, `DokumenTeknisController` |
| Pengumuman | Pengumuman (untuk saya, kelola, rekap dibaca), pita Darurat | `PengumumanController`, `PengumumanService` |
| Portal | Portal siswa/orang tua (ringkasan, pengumuman, capaian, tindak lanjut, jadwal, rapor, pesan, portofolio, tagihan, video) | Kontroler portal dengan pembatasan per anak |

## 5.5 Statistik Sistem

Tabel berikut dihitung otomatis setiap kali dokumen ini dibuka, langsung dari kode dan basis data yang sedang berjalan.

{{statistik}}

Ringkasan endpoint API per kelompok (rincian lengkap pada Lampiran A):

{{ringkasan_endpoint}}
