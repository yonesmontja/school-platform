# School Platform

Platform manajemen sekolah berbasis monorepo: data master (siswa, guru, kelas, mata pelajaran, periode, kategori penilaian, MBK, materi), jadwal pembelajaran, input nilai dengan remedial, jurnal anekdotal dengan analisis STNKM berbasis AI, presensi, kegiatan kokurikuler (menu Proyek), cetak rapor, laporan STNKM, pengiriman WhatsApp, pengaturan sekolah, manajemen pengguna berbasis peran, portal siswa/orang tua, administrasi sekolah (SPMB, keuangan, surat & arsip, inventaris, perpustakaan, bimbingan & konseling, kepegawaian), kehadiran guru & staf, poin karakter, beranda publik, serta ekspor laporan ke PDF/Excel.

## Arsitektur

```
school-platform/
├── apps/
│   └── web/            # Frontend — Next.js 16 + React 18 + AdminLTE/Bootstrap 5
├── services/
│   ├── core-api/       # Backend utama — Laravel 13 (PHP 8.3) + Sanctum
│   └── ai-engine/      # Layanan AI — Django 5 + DRF (tahap awal, mati bawaan)
├── infra/
│   └── docker-compose.yml
└── docs/
```

| Layanan     | Teknologi                         | Port  |
|-------------|-----------------------------------|-------|
| `web`       | Next.js, build produksi (situs publik) | 3000  |
| `web-dev`   | Next.js mode dev untuk mengedit (profil `dev`) | 3001 |
| `scheduler` | Tugas terjadwal Laravel (arsip log, token kedaluwarsa) | –  |
| `db-backup` | Backup harian database + file unggahan | –  |
| `core-api`  | Laravel + Sanctum (token auth), berjalan sebagai `www-data` | 8000  |
| `ai-engine` | Django + Django REST Framework    | 8001  |
| `db`        | PostgreSQL 16                     | 5432  |
| `redis`     | Redis 7, hanya profil `ai-engine` (core-api tidak memakainya) | –  |
| `cloudflared` | Cloudflare named tunnel ke `web` (domain publik `web.saprapor.com`; token di `infra/.env`) | –  |

## Fitur

- **Autentikasi & Peran** — login/logout dengan token Laravel Sanctum (login dibatasi throttle), ganti password di halaman Akun Saya, akun nonaktif ditolak. Sembilan peran: `admin`, `kepsek`, `guru` (staf), `siswa`, `ortu` (portal baca), serta peran **peninjau** hanya-lihat `wakakur` (Wakasek Kurikulum), `wakasis` (Wakasek Kesiswaan), dan `yayasan` (membuka semua menu dan data seperti admin/kepsek, tetapi setiap perubahan ditolak server dengan 403; ganti kata sandi sendiri tetap bisa), serta **`operator`** (staf tata usaha bukan guru: hanya membuka submodul Administrasi yang ditunjuk kepala sekolah, Disposisi Surat, dan Akun). Guru dibatasi ke mapel yang diampu, kelas binaan, dan data miliknya
- **Beranda publik** — halaman `/` Sekolah Anak Papua untuk tamu (identitas sekolah dari `GET /sekolah-publik`, disegarkan tiap 5 menit): memilih peran untuk masuk (guru, kepala sekolah & pengelola, orang tua, siswa), alur belajar Realita → Imajinasi → Makna → Produk anak, dan info SPMB; pengguna yang sudah masuk diteruskan ke halaman awal perannya; menu atas muat di HP kecil (320 px: nama sekolah di menu disembunyikan, tetap di `aria-label`), dan logo dipanggil berversi lewat `versi_logo` dari `GET /sekolah-publik` sehingga di-cache setahun
- **Administrasi Sekolah (Fase 26 Tahap A)** — menu Administrasi Sekolah berisi submodul SPMB, Mutasi Siswa, Keuangan, Surat & Arsip, Inventaris, Perpustakaan, Bimbingan & Konseling, UKS, dan Kepegawaian (ditambah Pengumuman). Kepala sekolah menunjuk **operator** per submodul (`/administrasi/operator`, tabel `operator_sekolah`); akses dicek middleware `administrasi:KODE`. Admin/kepsek/peninjau melihat semua submodul (peninjau hanya baca), guru atau operator hanya submodul yang ditunjuk
- **SPMB (Tahap B)** — pendaftaran siswa baru: formulir publik `/spmb` tanpa login (nomor pendaftaran + kode akses untuk cek status, perbaikan data, unggah berkas, daftar ulang), gelombang pendaftaran berjalur (Murid baru / Pindahan) dan pengumuman, verifikasi berkas, hasil seleksi, hingga pendaftar dijadikan siswa di Master Siswa
- **Keuangan (Tahap C)** — jenis biaya, beasiswa, tagihan per siswa, pembayaran dengan kuitansi cetak dan pembatalan, tunggakan beserta pengingat, buku kas, dan **tujuan bayar** (rekening/kanal pembayaran sekolah); orang tua/siswa melihat tagihan anak di Portal
- **Surat & Arsip (Tahap D)** — templat surat dan penomoran, surat keluar (draf → diajukan → terbit → ditandatangani) dengan kode verifikasi keaslian (dicetak juga sebagai **kode QR** di surat) di halaman publik `/verifikasi/{kode}`, surat masuk dengan **disposisi** ke staf (halaman Disposisi Surat untuk penerima), dan arsip dokumen berberkas
- **Inventaris (Tahap E)** — barang (inventaris, pemeriksaan kondisi, peminjaman/pengembalian), stok habis pakai beserta mutasi, dan pengadaan dengan keputusan dan penyelesaian
- **Kehadiran Guru & Staf (roadmap baris 40, Tahap A)** — halaman `/dashboard/kehadiran-staf` dan kartu di Hari Ini: guru, kepala sekolah, dan operator menekan **Hadir/Pulang** dari HP dengan radius lokasi sekolah (hanya jarak yang disimpan, bukan koordinat; izin lokasi lewat `Permissions-Policy: geolocation=(self)`) dan antrean offline; status otomatis menurut jam kerja per hari dan Kalender Akademik (hadir, terlambat, pulang cepat, tanpa keterangan); presensi di luar radius ditinjau kepala sekolah; petugas submodul **Kepegawaian** mencatat manual izin/sakit/cuti/dinas luar, memantau harian, dan mengunduh rekap bulanan PDF/Excel; pengingat di Perlu Tindakan
- **Izin Staf & Guru Pengganti (Kehadiran Tahap B)** — pengajuan izin/sakit/cuti/dinas luar dengan lampiran privat dan keputusan kepala sekolah (izin kepala sekolah langsung tercatat; petugas Kepegawaian bisa mengajukan atas nama staf), hari kerja otomatis berketerangan, pembatalan; **guru pengganti** per sesi jadwal dengan usulan guru yang bebas (bentrok/izin ditolak) atau tugas mandiri; sesi pengganti tampil di Hari Ini dan guru pengganti dapat mengisi presensi per mapel; rekap izin per staf PDF/Excel
- **Perpustakaan (roadmap baris 40 fitur B, Tahap A)** — halaman `/dashboard/perpustakaan` (submodul Administrasi **Perpustakaan**; wali kelas dan guru melihat pinjaman kelas/miliknya): katalog buku dengan salinan berkode `BK-` dan label QR (24 per A4), impor katalog dari Excel, sampul; pinjam/kembali dengan memindai QR kartu pelajar dan label buku dari kamera HP (`BarcodeDetector`, `jsqr` sebagai cadangan) atau mengetik kode/pemindai USB; peminjaman siswa, guru/staf, dan pinjam kelas (wali kelas penanggung jawab); batas buku, perpanjangan, dan keterlambatan tanpa denda menurut aturan, diingatkan di Perlu Tindakan; buku hilang/rusak dengan tindak lanjut; laporan bulanan PDF bertanda tangan/Excel
- **Literasi (Perpustakaan Tahap B)** — jurnal membaca diisi siswa/orang tua dari tab **Membaca** di Portal (judul dari katalog atau buku yang dipinjam, menit/halaman, tanda selesai, kesan); wali kelas memeriksa satu per satu atau sekaligus dengan tanggapan yang tampil di portal; target buku per kelas per semester dengan bilah kemajuan; tab **Literasi** di Perpustakaan berisi rekap per siswa urut nama tanpa peringkat, ringkasan semua kelas untuk petugas dan kepala sekolah, ekspor PDF bertanda tangan wali kelas dan Excel; tidak masuk nilai rapor
- **Poin Karakter (roadmap baris 40 fitur C, Tahap A)** — halaman `/dashboard/karakter`: katalog butir perilaku apresiasi dan perlu pembinaan beserta poin dan kategori (bawaan 7 Kebiasaan Anak Indonesia Hebat dan Profil Lulusan) yang diatur kepala sekolah/admin; semua guru mencatat cepat satu butir untuk beberapa siswa, opsional sekaligus menjadi jurnal anekdotal (mode PISAH, profil STNKM, bukan nilai rapor); catatan pembinaan sensitif tertutup dari portal; tindak lanjut wali kelas; ambang perlu bimbingan di Perlu Tindakan tanpa sanksi otomatis; rekap kelas urut nama tanpa peringkat dengan kalimat bahan Catatan Wali, PDF bertanda tangan dan Excel; tab **Karakter** di Portal
- **Bimbingan & Konseling (fitur C, Tahap B)** — halaman `/dashboard/bimbingan` (submodul Administrasi **Bimbingan**; petugas BK, wali kelas, pengelola): kasus per siswa dengan kategori, sumber (termasuk rujukan Poin Karakter yang menautkan catatan pembinaan dan mengisi tindak lanjut netral di portal), konselor, dan status dibuka/dipantau/selesai (ringkasan akhir wajib); catatan sesi rahasia; panggilan orang tua dengan surat bertanda tangan dan hasil pertemuan; isi rahasia hanya untuk petugas BK, wali kelas, dan konselor (peninjau melihat ringkasan tanpa isi, portal tanpa akses); Perlu Tindakan untuk pertemuan hari ini/besok dan kasus tanpa sesi 7 hari; rekap angka per semester PDF/Excel
- **UKS (roadmap baris 40 fitur D)** — halaman `/dashboard/uks` (submodul Administrasi **UKS**; semua guru mencatat, petugas UKS dan pengelola melengkapi): kunjungan UKS (keluhan, suhu, pemeriksaan, tindakan P3K, obat, hasil kembali ke kelas/istirahat/dipulangkan/dirujuk) dengan label peringatan alergi dan kondisi; obat tanpa izin obat umum orang tua wajib dikonfirmasi; dipulangkan/dirujuk mencatat presensi harian Sakit dan mengabari orang tua lewat WhatsApp (otomatis bila WA API aktif, tautan wa.me bila tidak, jam tenang 21.00–06.00 WIT); profil kesehatan rahasia diisi orang tua di tab **Kesehatan** Portal dan diperiksa petugas; pemeriksaan berkala per kelas per semester (tinggi, berat, skrining mata/telinga/gigi/kebersihan) dengan status gizi IMT/U menurut tabel WHO 2007 (kategori Permenkes 2/2020); stok obat P3K dengan mutasi masuk/keluar/buang/opname, batas menipis, dan kedaluwarsa yang berkurang otomatis dari kunjungan; Perlu Tindakan (profil menunggu, kunjungan perlu dilengkapi, siswa sering ke UKS, pemeriksaan belum ditindaklanjuti, stok menipis, obat segera kedaluwarsa); rekap bulanan dan rekap skrining PDF bertanda tangan/Excel; tidak masuk nilai rapor
- **Mutasi Siswa (roadmap baris 41, Tahap A: mutasi keluar)** — halaman `/dashboard/administrasi/mutasi` (submodul Administrasi **Mutasi**; operator/TU, admin, kepala sekolah): orang tua mengajukan pindah sekolah dari Portal dan mengunggah berkas (permohonan, pernyataan/kesediaan sekolah tujuan, rekomendasi dinas bila diwajibkan untuk antar kabupaten/kota), operator memeriksa berkas dan memverifikasi, kepala sekolah menyetujui/menolak, langkah Dapodik dicatat dan Surat Keterangan Mutasi dari Dapodik disimpan sebagai berkas wajib sebelum status siswa menjadi **mutasi**; Surat Persetujuan Mutasi terbit lewat Surat & Arsip (nomor otomatis, tanda tangan elektronik, kode verifikasi/QR); cetak permohonan/pernyataan; portal siswa yang sudah pindah menjadi baca-saja (middleware `portal.aktif`) dan tetap terbuka 30 hari untuk mengunduh rapor dan dokumen
- **Mutasi masuk (roadmap baris 41, Tahap B)** — siswa pindahan mendaftar lewat SPMB gelombang jalur **Pindahan**: NISN wajib (Dapodik menarik data dengan NISN), data sekolah asal dan nomor surat keterangan pindah, berkas surat permohonan + surat keterangan pindah (+ rekomendasi dinas bila antar kabupaten/kota, dapat diatur di Pengaturan Mutasi); verifikasi operator menyiapkan Surat Persetujuan Mutasi Siswa (menerima) yang diterbitkan kepala sekolah dengan tanda tangan elektronik dan QR; tanpa pengumuman/daftar ulang, hasil dan nomor surat langsung tampil di Cek Status; Tarik Data PD Mutasi Dapodik dikonfirmasi bersama kelas dan tanggal mulai lalu siswa dibuat; ringkasan di tab **Mutasi masuk** menu Mutasi Siswa
- **Manajemen Pengguna** — admin membuat/mengubah/menghapus akun, membuat akun massal (generate), dan reset password
- **Kirim akses via WhatsApp** — admin menyiapkan pesan akses untuk satu akun (salam hormat, username, kata sandi, alamat https://web.saprapor.com/) hanya pada jam efektif Senin–Jumat 07:30–12:00 WIT (dicek server); nomor WA terisi dari data guru/siswa/orang tua; kata sandi diketik admin dan dicocokkan dengan akun (bila tidak cocok ditolak) atau ditetapkan sebagai kata sandi baru (wajib diganti saat login); pesan disalin atau dibuka di aplikasi WhatsApp, dan setiap pesan tercatat di **Riwayat Kirim Akses** (penerima, nomor, cara kata sandi, disalin/dibuka di WhatsApp, admin pengirim) tanpa menyimpan kata sandi maupun isi pesan, dengan ekspor CSV
- **Portal Siswa & Orang Tua** — siswa dan orang tua melihat data anak miliknya (read-only): ringkasan dengan kotak **Perlu didampingi** (tindak lanjut terjadwal, mapel di bawah KKM, TP belum dikuasai, alpa) dan grafik perkembangan nilai; **Capaian TP** per mapel → materi → indikator dengan tingkat KKTP, tanda tuntas, dan kalimat deskripsi seperti di rapor; **Tindak Lanjut** (remedial: jadwal, jam, ruang, catatan guru, nilai awal → remedial, serta tips mendampingi di rumah per bentuk tindak lanjut); **Jadwal** kelas 7 hari ke depan (sesi remedial siswa lain tidak ditampilkan); kalender kehadiran per bulan; catatan positif (narasi jurnal negatif tidak ditampilkan); dan pratinjau/cetak rapor
- **Jadwal Terhubung Perangkat Ajar** — form sesi jadwal punya panel editor untuk menautkan ATP, modul, CP, indikator, materi, bank soal, dan video per mapel (ada keadaan kosong bila belum ada, menu cepat `/`); status sesi mengikuti jam sekolah otomatis (Menunggu → Berlangsung → Selesai, lewat perintah terjadwal `jadwal:status-otomatis` tiap menit), hanya **Batal** yang manual
- **Prota & Promes** — halaman Prota & Promes (menu Perencanaan Ajar): Gantt dinamis, matriks minggu Promes, kalender minggu efektif per semester (diatur admin/kepsek), rencana dari ATP dan realisasi dari jadwal; ekspor Excel/CSV dan PDF resmi
- **Jurnal Sensitif** — guru bisa menandai entri jurnal sebagai sensitif (saklar di form atau menu baris): narasi dan lampiran hanya terbaca admin, kepsek, guru penulis, dan wali kelas siswa; tidak ikut rapor, portal orang tua, maupun catatan AI wali kelas/P5; skor STNKM tetap dihitung
- **Ringkasan sebelum menilai & presensi** — kartu ringkasan penilaian terakhir (materi, indikator, cakupan, di bawah KKM, tindak lanjut belum terisi) serta penguasaan per materi/indikator di Input Nilai dan Import Excel; Presensi menampilkan presensi terakhir, hari sekolah belum terisi, kehadiran semester, dan siswa yang perlu perhatian. Input Nilai juga bisa mengisi S/T/N/K/M manual (saklar; mati = dihitung otomatis), dan Laporan STNKM punya mode harian serta ekspor Excel lengkap
- **Dokumen Resmi & Logo Sekolah** — kop surat sekolah, tanda tangan kepala sekolah, dan nomor halaman pada setiap dokumen cetak/PDF/Word; admin mengunggah **logo resmi** di Pengaturan Sekolah (PNG/JPG/WEBP, diperkecil di peramban, divalidasi sebagai gambar sungguhan di server) yang dipakai semua kop dan halaman masuk (alamat logo berversi `?v=<nama berkas>` boleh di-cache setahun, tanpa versi 5 menit); ekspor Word modul ajar berformat MHTML dengan logo dan tanda tangan tertanam
- **Jadwal Pembelajaran** — kalender (FullCalendar) dengan geser-jadwal (drag), ubah status, dan master ruangan (kelola oleh admin/kepsek)
- **Master Siswa** — CRUD siswa beserta data referensi (agama, suku, pekerjaan, wilayah, orang tua/wali, sekolah asal)
- **Orang Tua & Wali** — data ayah/ibu atau wali (nama, pekerjaan, nomor WhatsApp, alamat) beserta anak yang terhubung; satu data bisa untuk kakak-adik. Dipakai untuk akun portal orang tua dan nomor kabar WhatsApp. Halaman ini bergaya Tabler (kartu ringkas, tab, formulir dengan pencarian anak, toast, mode gelap) lewat CSS yang dibatasi ke halaman itu ([tabler.css](apps/web/app/dashboard/master-keluarga/tabler.css)); ekspor XLSX/CSV/PDF sama seperti halaman master lain. Admin mengubah, kepsek melihat
- **Master Guru, Kelas, Mata Pelajaran** — CRUD; mata pelajaran memiliki KKM per mapel
- **Referensi Penilaian (selaras kurikulum nasional)** — Semester; High Level = Elemen CP, bisa khusus satu mapel atau semua mapel; Aktivitas dengan jenis asesmen (diagnostik/formatif/sumatif); Materi memuat Tujuan Pembelajaran (TP) dan banyak Indikator Ketercapaian TP (IKTP) yang bisa diurutkan dan dinonaktifkan. Indikator dan aktivitas ditambah admin atau guru (guru hanya mapel yang diampu), kepsek melihat saja; indikator dihapus admin dan hanya bila belum pernah dipakai menilai
- **STNKM per IKTP** — pada materi ber-indikator, STNKM manual diisi per indikator (`trans_nilai_indikator.poin_S…poin_M`): aspek yang tidak dinilai pada suatu IKTP dikosongkan (minimal satu aspek); nilai IKTP = rata-rata aspek yang diisi (tidak diketik), nilai materi = rata-rata nilai IKTP yang dinilai, poin STNKM materi per dimensi = rata-rata dari IKTP yang menilai dimensi itu (0 bila tidak ada) (2 desimal per tingkat, dibulatkan hanya di rapor); metode Dihitung Sistem ikut menyimpan poin per IKTP dari bobot tanpa mengubah poin materi; remedial manual per indikator memakai poin asal untuk IKTP yang tidak diulang; salinan mapel gabungan (PJOK) ikut menyalin poin per IKTP. Input Nilai: klik nomor indikator untuk mengisi S–M indikator itu; nilai lama tanpa IKTP pada lembar per indikator tampil bertanda "tanpa IKTP" (bukan kosong)
- **Input Nilai** — filter per periode/kelas/mapel/materi, simpan nilai secara batch (nilai bertanggal), dilengkapi analitik kelas dan riwayat nilai; mode remedial dengan rencana tindak lanjut per siswa; **penilaian per indikator**: satu sesi memilih satu atau lebih indikator (IKTP) materi, termasuk menambah indikator baru di tempat, lalu nilai 0–100 diisi per indikator dan nilai materi = rata-rata indikator yang terisi (mengalir ke STNKM, KKM, dan remedial seperti biasa); predikat capaian mengikuti **KKTP** sekolah (batas Cukup/Baik/Sangat Baik diatur di Pengaturan Sekolah, bawaan 70/80/90; tuntas tetap KKM mapel); remedial per indikator: hanya indikator di bawah KKM yang diulang, nilai remedial = rata-rata indikator setelah perbaikan; setiap nilai mencatat **guru penilai** (ID Master Guru: guru pemilik akun, atau guru pengampu mapel bila diisi admin/kepsek) dan **akun pengisinya** secara terpisah; **siklus remedial**: kebijakan nilai remedial di rapor diatur di Pengaturan Sekolah (bawaan dibatasi setinggi KKM mapel, atau apa adanya; nilai asli tetap tersimpan dan status tuntas mengikuti nilai sebenarnya), dan orang tua/wali bisa dikabari lewat WhatsApp saat rencana tindak lanjut dibuat maupun saat hasil remedial dicatat (otomatis via Fonnte bila aktif, selain itu tombol chat WA per siswa)
- **Bank Soal & Kisi-kisi (Fase 16 Tahap A)** — soal berlabel TP/indikator, bobot dimensi STNKM (0–1, bawaan dari bobot materi), level kognitif C1–C6, tingkat kesulitan, dan bentuk: pilihan ganda, pilihan ganda kompleks, benar/salah, isian, uraian (dengan rubrik), menjodohkan, mengurutkan. **Kisi-kisi** per TP (bentuk, level, kesulitan, dimensi STNKM yang ditonjolkan, jumlah) dengan sebaran level & STNKM dan unduhan PDF. **AI** (penyedia yang sama dengan jurnal & rapor: Gemini, Claude, Qwen, DeepSeek, OpenKey) membuat draf soal per baris kisi-kisi atau per TP — kunci, pengecoh, rubrik, dan diagram SVG bila diminta (dibersihkan di server dan ditampilkan sebagai gambar) — serta memecah paket soal lama (tempel teks, Word, PDF/foto lewat Gemini/Claude) menjadi draf yang dipasangkan ke TP. AI diberi contoh soal sekolah yang sudah disetujui untuk TP yang sama. Semua soal melalui alur **Draf → Diajukan → Disetujui / Perlu revisi** oleh kepala sekolah (dengan catatan), mengubah soal yang disetujui membuatnya kembali draf (versi naik), dan pengajuan/revisi muncul di Perlu Tindakan. Guru menyusun soal untuk mapel yang diampu dan melihat soalnya sendiri serta soal yang disetujui untuk mapelnya
- **Paket Soal (Fase 16 Tahap B)** — naskah ujian dari soal yang sudah disetujui (bisa diisi otomatis dari kisi-kisi), dengan urutan & skor per butir; butir menyimpan salinan soal sehingga naskah yang sudah dicetak tidak berubah. **Cetak** naskah siswa, lembar jawaban, serta kunci & rubrik (dialog cetak browser / Simpan sebagai PDF). **Koreksi cepat** per siswa: jawaban diketik (A / AC / BSB / teks) dan dinilai otomatis untuk pilihan ganda, PG kompleks (nilai sebagian), benar/salah, dan isian; uraian, menjodohkan, dan mengurutkan diberi skor guru; foto/PDF lembar jawaban dapat diunggah dan **dibaca AI** (Gemini/Claude) sebagai usulan jawaban. **Kirim ke Input Nilai** per materi dan per TP lewat aturan simpan Input Nilai yang sama (STNKM otomatis, deteksi tindak lanjut di bawah KKM; mengirim ulang memperbarui). **Analisis butir**: tingkat kesukaran, daya beda (27% atas/bawah), sebaran pilihan & pengecoh lemah, reliabilitas Cronbach alpha, capaian per TP, profil STNKM kelas & siswa, unduh PDF
- **Video motion graphic oleh guru & suara narasi (Fase 19 Tahap B–C)** — Video Belajar → Buat video motion graphic: 4 templat Remotion bersama (Kartu Gambar & Suku Kata, Berhitung, Urutan & Siklus, Pecahan; sumber `apps/web/components/video/templat`) dengan contoh bertema Papua, isian per adegan + narasi, pratinjau langsung (`@remotion/player`), lalu antrean render di layanan Docker `video-render` (Remotion + Chrome headless + font emoji) yang membuat narasi suara, MP4, dan sampul ke storage; durasi adegan mengikuti panjang narasi; rasio aspek 16:9, 9:16, 1:1, atau 4:3 (tata letak templat menyesuaikan bingkai; rasio video unggahan dideteksi otomatis). Suara: **Piper lokal** (bahasa Indonesia `id_ID-news_tts-medium`, gratis, offline), **ElevenLabs** (suara netral & klon suara guru) dan **Gemini TTS**, keduanya lewat core-api agar API key tetap terenkripsi di Pengaturan; status render, render ulang, dan pengingat render gagal di Perlu Tindakan
- **Video Belajar (Fase 19 Tahap A)** — pustaka video motion graphic/unggahan (MP4/WebM maks. 20MB; durasi & sampul dibaca di browser) dengan persetujuan kepala sekolah; satu video ditautkan ke mana saja: modul ajar per pertemuan, sesi jadwal (juga lewat rencana pertemuan modul), stimulus soal (ikut salinan paket & tes online), dan Portal Siswa/orang tua (hanya video disetujui untuk kelas/fase anak, bisa diunduh untuk ditonton tanpa sinyal); video dibuat dengan Remotion di folder `remotion-video` (Studio `npm run studio` di :3003)
- **Pemakaian Aplikasi (Fase 18)** — dasbor Laporan → Pemakaian Aplikasi untuk admin & kepala sekolah selama masa pakai nyata: adopsi tiap fitur inti oleh guru, matriks guru × fitur (dibuka vs pekerjaan disimpan) beserta hari aktif dan guru yang belum aktif, pengguna aktif per hari per peran, jejak kerja nyata (nilai, jurnal, hari presensi, sesi selesai, modul & soal disetujui, tes online, remedial), hambatan (permintaan gagal, rute paling lambat tanpa rute AI), dan pemakaian portal siswa/orang tua; rentang 7/30/90 hari
- **Dokumentasi API** — halaman Akun & Sistem → Dokumentasi API (admin): seluruh endpoint dibaca langsung dari router (selalu sesuai versi terpasang) dengan metode, jalur, kelompok, peran yang boleh mengakses (dari middleware), batas laju, aksi controller, keterangan (komentar kode → tabel endpoint README lewat `infra/perbarui-dokumentasi-api.py` → nama aksi), dan contoh curl; unduh spesifikasi OpenAPI 3 untuk Postman/Insomnia/Swagger
- **Dokumen Teknis** — halaman Akun & Sistem → Dokumen Teknis (**khusus admin**, peninjau pun ditolak): naskah teknis bergaya tesis, versi 1.3 (abstrak, pendahuluan, landasan konsep PBPM termasuk Filosofi Lembaga sebagai akar kurikulum (subbab 2.1.1) & model STNKM, analisis kebutuhan, perancangan, implementasi (termasuk cara kerja Filosofi Lembaga di subbab 5.3.11), metode pengukuran & analisis data (Bab VI), pengujian, penutup, lampiran dengan glosarium) dengan diagram konteks, use case, arsitektur, deployment, ERD, diagram urutan, aktivitas, dan status. Isinya berkas Markdown di [resources/dokumen-teknis](services/core-api/resources/dokumen-teknis) sehingga ikut berubah setiap repo diperbarui; blok ```` ```diagram ```` berisi JSON digambar menjadi SVG oleh `DiagramTeknis` (jenis `usecase`, `urutan`, `alir`; mengikuti mode gelap), dan penanda `{{statistik}}`, `{{daftar_endpoint}}`, `{{daftar_tabel}}`, `{{daftar_tes}}` diganti data yang dihitung dari router, skema basis data, dan folder tes (disegarkan tiap 10 menit). Daftar isi yang bisa dicari dan sorotan bagian yang sedang dibaca. Tombol **Unduh PDF** mengunduh PDF resmi yang dicetak di server (Chrome headless di layanan `video-render`, alamat lewat `VIDEO_RENDER_PDF_URL`): sampul, lembar informasi dokumen, abstrak, daftar isi dan daftar gambar bernomor halaman romawi, bab dan lampiran bernomor arab dengan kepala halaman; nomor halaman daftar isi dibaca dari hasil cetak
- **Modul ajar di Jadwal & Jurnal (Fase 17 Tahap C)** — sesi jadwal menautkan modul ajar dan pertemuan ke-berapa (jadwal berulang otomatis naik per sesi sampai jumlah pertemuan modul; mengubah rangkaian tidak menyamakan nomor pertemuan); detail sesi menampilkan tujuan dan langkah pertemuan; formulir jurnal menampilkan rencana pembelajaran hari itu untuk kelas terpilih (rujukan saja, AI jurnal tidak berubah) dengan tombol pakai materi; modul menampilkan sesi terjadwal per pertemuan dan kemajuan pertemuan yang selesai
- **Modul Ajar RPM (Fase 17 Tahap B)** — modul ajar format Perencanaan Pembelajaran Mendalam dibuat dari ATP yang disetujui (atau dari materi & TP langsung): identifikasi (peserta didik, materi, dimensi profil lulusan), desain pembelajaran, pengalaman belajar per pertemuan (awal, memahami, mengaplikasi, merefleksi, penutup), asesmen awal/proses/akhir dengan tautan paket soal, diferensiasi, dan LKPD; AI menyusun draf dari CP, TP, dan ringkasan data kelas tanpa nama siswa (sebaran gaya belajar & minat dari asesmen diagnostik, rata-rata nilai TP terkait, siswa yang sedang remedial); persetujuan kepala sekolah seperti ATP; cetak PDF dan unduh Word
- **Studio Rakit Video (D1)** — menu Media Belajar → Studio Rakit Video untuk satu pembuat video motion graphic yang ditunjuk admin: naskah JSON per adegan (latar warna/gradien/gambar, elemen teks/emoji/gambar/bentuk berposisi persen bingkai, 12 animasi masuk, gerak berulang, transisi, narasi suara AI + subtitle otomatis, logo/huruf/palet merek sekolah, 4 rasio) disunting di kanvas (geser, ubah ukuran, undo/redo, garis area aman 9:16) dengan pratinjau langsung, lalu dirender oleh layanan video-render sebagai templat `Rakitan`; naskah dibersihkan server (`NaskahVideo`) dan tidak terikat mesin: tiap video menyimpan `mesin` (Remotion/Revideo) dan worker mengambil antrean `?mesin=` miliknya
- **Studio Rakit Video (D2)** — timeline per adegan (geser waktu muncul, animasi & waktu hilang elemen, kepala waktu untuk melihat detik tertentu), musik latar berulang yang mengecil otomatis saat narasi, **tujuan video** (Pembelajaran / Promosi-PPDB / Pengumuman / Acara; hanya Pembelajaran yang tampil di Portal Siswa), penanda **foto siswa & izin orang tua** pada aset (video non-pembelajaran dengan foto siswa tanpa izin ditolak), dan **templat naskah sekolah** berkategori
- **Studio Rakit Video (D3)** — **papan cerita AI**: satu kalimat permintaan + tujuan + jumlah adegan → AI (penyedia yang sama dengan rapor/jurnal/soal) menyusun isi per adegan (narasi, judul, poin, emoji, warna, jenis tata letak), lalu server menyusunnya menjadi elemen dengan 5 tata letak baku yang menyesuaikan bingkai tegak/mendatar (pembuka, emoji besar, daftar poin, fakta/angka, ajakan); video pembelajaran membaca Pustaka Dokumen; **render beberapa rasio sekaligus** dari satu naskah (`rasio_tambahan`)
- **Studio Rakit Video: mesin Revideo** — layanan `video-render` kini melayani dua antrean: Remotion (semua templat) dan **Revideo 0.11 (MIT)** untuk video rakitan Studio. Waktu & animasi dihitung oleh `templat/gerakRakitan.js` yang dipakai kedua mesin (termasuk pegas yang identik dengan `spring()` Remotion); Revideo menggambar video tanpa suara di proses anak (`revideo/anak.mjs`, memakai Chrome headless milik Remotion, telemetri dimatikan), lalu worker mencampur narasi + musik latar (aturan redam/pudar yang sama) dan menempelkannya dengan ffmpeg. Pilihan Revideo di pengaturan Studio aktif otomatis selama layanannya mengambil antrean (`MESIN=REMOTION` mematikannya); render ulang memakai mesin yang dipilih
- **Studio Rakit Video E1: gaya visual elegan** — font video OFL (Nunito, Poppins, Playfair Display; `apps/web/public/fonts/video`, dipasang juga di image render), font per teks, **kartu kaca**, animasi teks **kata demi kata** dan **angka menghitung naik**, **gerak kamera** per adegan, **latar hias bergerak** (gumpalan, bokeh, garis, titik, gelombang) — semuanya dihitung di `gerakRakitan.js` sehingga Remotion dan Revideo identik; **gaya visual siap pakai** (Ceria/Elegan/Formal/Modern) lewat `POST /video-belajar/terapkan-gaya` (`NaskahVideo::terapkanGaya`) dan di papan cerita AI (`gaya`), yang juga mendapat tata letak **kutipan, perbandingan, linimasa**
- **Studio Rakit Video E2: pustaka aset** — **emoji 3D Fluent** (Microsoft, MIT; 1.595 WebP 192 px, warna kulit sawo matang) dan **ikon Tabler** (MIT; 5.233 garis + 1.054 isi) di `apps/web/public/pustaka`, disalin ke image render (`/opt/pustaka`, dilayani worker di `/pustaka/…`) sehingga tidak ada unduhan luar saat menyunting atau merender. Elemen emoji tampil 3D bila ada di peta `templat/emoji3d.js` (`gaya.emoji` = `3d`/`datar`); tipe elemen baru `ikon` (`isi` = `outline/nama` atau `filled/nama`, warna & garis tipis), dirender tajam di Remotion (SVG sebaris) dan Revideo (SVG diwarnai lalu dirasterisasi pada ukuran tampil). Panel **Pustaka aset** di Studio mencari indeks `indeks-emoji.json`/`indeks-ikon.json` dengan kamus kata Indonesia → Inggris. Ilustrasi unDraw dan animasi LottieFiles tidak dikemas karena lisensinya melarang dijadikan koleksi.
- **Studio Rakit Video E4: elemen video** — unggah klip MP4/WebM (maks. 20 MB, ditanya soal siswa seperti foto) atau impor **MP4 dari Canva** (format `mp4`, 1080p tegak/mendatar, satu berkas untuk halaman terpilih), lalu tipe elemen baru `video` (`gaya.bisu`, `ulang`, `volume`, `potong`, `durasi_klip`, `isi_bingkai` penuh/muat). Waktu klip dari `waktuKlip()` di `gerakRakitan.js`: Remotion memakai `OffthreadVideo` + `Loop` + `Freeze active`, Revideo memakai node `Video` dengan sinyal `time` per frame (dekoder web; selisih maks. ±1 frame) dan suara klip dicampur di `render.mjs`. Server berkas lokal worker kini melayani permintaan Range dan aset `render-api/aset`.
- **API Render v1 (aplikasi luar, mis. asisten AI Muse)** — `POST /api/v1/renders` menerima Scene JSON (hook / map / fact / twist / closing, 1080×1920 30 fps), mengubahnya menjadi naskah Rakitan (`AdeganApi`), dan merendernya dengan **Revideo** lewat antrean layanan video-render; status di `GET /api/v1/renders/{id}`, MP4 di disk privat diunduh lewat tautan bertanda tangan 7 hari (dibersihkan setelah 30 hari). Autentikasi kunci API (`api_klien`, SHA-256, dikelola admin di **API Render**). Adegan peta memakai garis pantai **Natural Earth 10m** (ubin 10° di `resources/peta/ne10m`, domain publik) dengan **gerbang verifikasi** tabel `tempat_peta` (295 wilayah laut + 418 kota + titik verifikasi manual), rute dicari **lewat laut** (`RuteLaut`: rasterisasi + Dijkstra + tarik tali), dan proyeksi Mercator bersama di `gerakRakitan.js` agar Remotion & Revideo identik. Narasi: URL https (diunduh dengan pelindung SSRF di `UnduhAset`) atau **Azure Speech** per adegan (kunci & region di Pengaturan, bacaan dipercepat ≤25% agar muat), cadangan Piper. Rakitan kini mendukung `resolusi: "1080p"` dan `narasi_utuh`; kotak teks berlatar/kaca di Revideo kini *border-box* seperti Remotion. Panduan developer: `docs/API-RENDER-V1.md`.
- **Hari libur nasional & sekolah** — tabel `hari_libur` (libur nasional, cuti bersama, libur sekolah; data awal SKB 3 Menteri 2026 dan 2027, yang 2027 ditandai `perlu_cek`), dikelola admin/kepsek di **Referensi → Hari Libur**. Aturan `BukanHariMinggu` kini juga menolak tanggal libur (jadwal, presensi, nilai, jurnal, rencana remedial, jadwal ujian), jadwal berulang melewati tanggal libur (`libur_dilewati` di respons), dan kalender Jadwal mengarsir hari libur beserta namanya.
- **Studio Rakit Video E3: impor Canva & aset unggahan sekolah** — **Canva Connect API** (`CanvaService`, `CanvaController`): OAuth 2.0 + PKCE per pengguna lewat jendela pop-up (`public/canva-selesai.html` mengabari tab Studio via `BroadcastChannel`), token per pengguna terenkripsi di `canva_token` (refresh token sekali pakai diputar), Client ID & Client Secret integrasi sekolah di Pengaturan (secret terenkripsi); daftar desain & ekspor PNG/JPG (maks. 10 halaman) menjadi aset gambar Studio. Integrasi **Public** dalam status draf cukup untuk akun pembuatnya; integrasi Private butuh Canva Enterprise. **Unggah SVG** (`BersihAset::svg`: daftar putih elemen/atribut, skrip/event handler/tautan luar dibuang, ukuran intrinsik 2048 px) dan **animasi Lottie** (`BersihAset::lottie`: struktur dicek, expression dibuang, gambar wajib tertanam) sebagai tipe elemen baru `lottie` (`gaya.ulang`, `gaya.kecepatan`), digambar `lottie-web` versi *light canvas* (tanpa mesin expression) dengan waktu dari `frameLottie` yang sama di Remotion dan Revideo; dependensi halaman render Revideo didaftarkan di `optimizeDeps.include` agar vite tidak memuat ulang halaman saat render.
- **Pustaka Dokumen** — menu Perencanaan Ajar → Pustaka Dokumen: dokumen resmi (PDF berteks, DOCX, TXT) atau tautan pemerintah (CP, kurikulum, regulasi, panduan) per mapel/fase; teksnya dipotong per bagian dan dicari dengan full-text search PostgreSQL, lalu bagian yang relevan otomatis disertakan saat AI menyusun CP, ATP, modul ajar, dan soal (judulnya disebut sebagai *Rujukan pustaka*); admin & kepala sekolah langsung aktif, guru dapat mengunggah bila diizinkan admin dan dipakai AI setelah disetujui kepala sekolah (Perlu Tindakan); versi baru, nonaktifkan, analisis AI, dan uji pencarian
- **Notebook AI Pustaka Dokumen (Fase 23)** — dari menu baris atau panel detail dokumen: tab riset per jenis (ringkasan, per bagian, poin kunci, glosarium, data & tabel, FAQ; hasil terakhir tersimpan, bisa diunduh Markdown) dan **tanya-jawab** yang hanya menjawab dari bagian dokumen itu sendiri dengan kutipan `[B#]` tervalidasi; dokumen panjang dibaca hingga 4 segmen lalu digabung; riwayat tanya per pengguna. Memakai penyedia AI yang sama dengan fitur lain
- **Perangkat Ajar (Fase 17 Tahap A)** — menu Perangkat Ajar: **Capaian Pembelajaran** per mapel, fase (A/B/C dari nama kelas), dan elemen (ketik sendiri atau tempel dokumen CP resmi lalu dipecah AI per elemen tanpa diubah); **ATP** per mapel, kelas, dan periode disusun bersama AI dari CP, materi & TP sekolah, dan capaian siswa per TP (TP lama dipakai ulang, TP/materi baru ditandai usulan), lengkap dengan alokasi JP & minggu, dimensi STNKM, dan dimensi Profil Lulusan; diajukan ke kepala sekolah (Perlu Tindakan, catatan revisi, versi), dan saat disetujui TP/materi usulan masuk ke Referensi Penilaian; cetak ATP A4 lanskap bertanda tangan
- **AI Asesmen (Fase 16 Tahap D)** — memakai penyedia AI yang sama dengan rapor & jurnal (dipilih guru): **gambar soal dari AI** di editor soal (ilustrasi lewat Gemini, OpenKey, atau OpenRouter dengan model gambar yang bisa diganti; diagram SVG lewat semua penyedia; pesan penolakan penyedia ditampilkan apa adanya), **penilaian uraian berbantuan AI** sesuai rubrik dari jawaban tes online, catatan guru, atau foto lembar jawaban (usulan skor + alasan + transkrip, diperiksa guru sebelum disimpan; per siswa atau sekaligus satu kelas), dan **AI belajar dari analisis butir**: p, D, dan saran tiap butir tersimpan saat analisis dibuka atau nilai dikirim, bank soal menandai soal Teruji baik/Perlu ditinjau, dan draf AI diberi contoh soal yang teruji baik, catatan soal bermasalah, serta capaian siswa pada TP itu
- **LJK bulatan & pemindai kamera (mirip ZipGrade/Evalbee)** — di Koreksi paket soal: Cetak LJK membuat PDF A4 (jsPDF, `components/omr/cetakLjk.js`) satu lembar per siswa dengan nama + nomor urut terhitam (plus satu lembar kosong), memuat butir PG, PG kompleks, dan benar/salah (satu baris per pernyataan) dalam tiga kolom. Pindai LJK (`components/omr/PemindaiLjk.jsx`) membaca kamera HP atau foto sepenuhnya di peramban tanpa pustaka tambahan (`components/omr/ljk.js`): ambang adaptif Bradley, komponen terhubung untuk empat penanda sudut, homografi, cek orientasi (lembar terbalik tetap terbaca), lalu kegelapan tiap bulatan; hasil yang sama dua kali berturut-turut langsung disimpan lewat `PUT /paket-soal/{id}/jawaban` sehingga skor terhitung otomatis. Jawaban ganda pada PG biasa ditandai sebagai peringatan.
- **Kartu Kelas (mirip Plickers)** — di Koreksi paket soal: Cetak Kartu (`components/omr/cetakKartu.js`) membuat PDF dua kartu per A4, nomor kartu = nomor urut siswa; kartu berupa bingkai hitam berisi pola 5×5 dari kamus 100 kode (`components/omr/kartu.js`, jarak Hamming ≥ 6 antar-kode dan antar-putaran sehingga 2 sel salah baca terkoreksi), huruf A–D di tiap sisi. Kartu Kelas (`components/omr/KartuKelas.jsx`) menampilkan soal besar untuk proyektor, lalu kamera HP membaca seluruh kelas sekaligus (komponen terhubung → empat pojok bingkai → homografi → 25 bit → kode + putaran = nomor siswa + huruf jawaban), dan jawaban satu soal disimpan untuk semua siswa lewat `PUT /paket-soal/{id}/jawaban`. Untuk PG ≤ 4 pilihan dan benar/salah satu pernyataan. **Layar Proyektor langsung** (`components/omr/LayarProyektor.jsx`): HP guru memindai sementara laptop/smart TV (akun guru yang sama) menampilkan soal, siapa yang sudah menjawab, dan benar/salah bila diaktifkan; keadaan pindaian dikirim lewat `PUT /paket-soal/{id}/kartu-langsung` dan dibaca layar proyektor tiap detik (disimpan sementara di cache 3 jam, bukan basis data; jawaban baru tersimpan saat guru menekan Simpan). Izin kamera untuk situs sendiri dibuka lewat header `Permissions-Policy: camera=(self)`, dan pesan galat kamera menjelaskan izin Chrome di aplikasi Android (tombol *Coba lagi* kamera di Pindai LJK).
- **Penilaian Karya dengan AI & rubrik STNKM** — Asesmen → Penilaian Karya (`/dashboard/penilaian-karya`, guru pengampu, kepala sekolah, admin). Rubrik `rubrik_stnkm` berisi kriteria UMUM (lima dimensi S-T-N-K-M) dan SPESIFIK (dari TP/IKTP, terpetakan ke satu dimensi, boleh tertaut IKTP), 4 level berdeskriptor; dibuat AI (`SoalAIService::rubrikKarya`) lalu disunting, dan bisa dipakai ulang. Foto karya diambil dari kamera HP (`capture=environment`, diperkecil 1600 px di peramban) atau diunggah, disimpan privat (`karya/...`, maks. 4 per siswa); AI (Gemini/Claude, `nilaiKarya`) mengusulkan level per kriteria + alasan, transkrip, dan umpan balik tanpa nama siswa; guru memeriksa & menyetujui. Nilai = jumlah level / (4 × kriteria) × 100, poin STNKM = rata-rata level per dimensi × 25 (`RubrikStnkm::hitung`); dikirim ke Input Nilai lewat `saveBatch` metode MANUAL dan karya bisa disalin ke e-portofolio (`KARYA`, disetujui). Rekap PDF/XLSX resmi beserta lampiran rubrik.
- **Tes Online (Fase 16 Tahap C)** — paket soal dibuka sebagai tes di HP siswa (akun siswa → menu Tes Online): jadwal buka-tutup, waktu mengerjakan yang dihitung server sejak mulai, token kelas, acak urutan soal & pilihan per siswa (kolom kanan menjodohkan, langkah mengurutkan, dan bank kata selalu diacak), simpan otomatis dengan coba ulang saat sinyal putus, penanda ragu-ragu, kumpul otomatis saat waktu habis, dan pencatatan keluar dari halaman tes. Soal interaktif: menjodohkan (ketuk-pasangkan), mengurutkan, **membaca nyaring** (siswa merekam suara di HP, rekaman diputar guru saat koreksi dan dinilai dengan rubrik; di kertas dinilai langsung), dan bentuk baru **melengkapi gambar** (gambar bernomor + jawaban per bagian, bank kata opsional; juga untuk draf AI, cetak, dan koreksi kertas) — semuanya dinilai otomatis, uraian oleh guru. Guru memantau status, jumlah terjawab, sisa waktu, dan keluar halaman per siswa, dapat mengakhiri sesi atau mengizinkan mengulang; jawaban online masuk ke koreksi, kirim nilai, dan analisis butir yang sama dengan koreksi kertas
- **Sesi Ujian CBT (Tahap A)** — menu Asesmen → Sesi Ujian (CBT): satu paket soal dipakai untuk beberapa kelas sekaligus dalam satu sesi (jadwal, token sesi, mode ujian), pengawas memantau peserta langsung (status, jumlah terjawab, log kejadian per siswa), dapat mengizinkan mengulang atau mengakhiri sesi seorang siswa, dan mencetak kartu peserta; hak akses dicek di controller
- **Stimulus AKM & Level Kompetensi (CBT Tahap B)** — satu stimulus bersama (bacaan/tabel) dipakai beberapa soal di Bank Soal dan paket (`StimulusAkm`), serta laporan **level kompetensi** pada analisis paket
- **Pas foto siswa** — editor foto (potong, filter, latar di peramban, atau AI) di Master Siswa; foto tampil di biodata rapor dan Portal lewat tautan bertanda tangan. Wali kelas membuka Master Siswa untuk kelas binaannya dan melihat **dashboard pribadi siswa** (data portal) bersama admin dan kepsek
- **Notebook riset multi-dokumen** — Pustaka Dokumen: notebook pribadi per akun yang menggabungkan beberapa dokumen, tanya-jawab lintas dokumen, dan catatan yang bisa dijadikan bahan ATP, modul ajar, atau Peta Tema (*Jadikan…*)
- **Aplikasi Android (TWA)** — halaman publik `/android` untuk mengunduh APK langsung (`apps/web/public/unduh`, dibuat dengan `apps/android/buat-apk.sh`)
- **Tren STNKM (lima metode)** — tab Tren di Laporan STNKM: guru memilih metode analisis tren per siswa dan kelas — Theil-Sen + Mann-Kendall (bawaan, tahan pencilan), regresi OLS garis lurus atau kuadratik (selang kepercayaan 95%, bentuk naik lalu turun/turun lalu naik, ≥ 8 hari), LOESS (kurva halus), EWMA (bagan kendali terhadap kebiasaan awal siswa sendiri, tanggal sinyal pertama), dan Holt (prakiraan 30 hari, selang prediksi 95%, ≥ 8 hari); mesin statistik murni di `app/Support/StatistikTren.php`. Tombol Analisis AI membaca angka metode terpilih (nama Siswa-NN) dan hasilnya bisa disimpan sebagai catatan. Di bawahnya Profil kelas: bacaan cepat tindak lanjut, sebaran nilai (histogram + kurva kepadatan kernel + kurva normal, kemencengan, keruncingan, Jarque-Bera), profil per suku (hanya ≥ 5 siswa, dengan aset alam & budaya dari Atlas Papua), dan penguasaan STES × Aset per siswa. Peringatan Dini selalu memakai Theil-Sen + Mann-Kendall. Dasar ilmiah tiap metode ada di Dokumen Teknis Bab VI
- **Atlas Papua** — menu `/dashboard/atlas-papua` (kurikulum PBPM: *Mencintai & Memiliki Daerahnya*): peta bertingkat 6 provinsi Tanah Papua → kabupaten Papua Tengah → 14 distrik Nabire (BPS 2020; batas kabupaten dari geoBoundaries di `apps/web/public/atlas/papua-kabupaten.json`). Kepala sekolah (dan admin) mengisi suku, bahasa, potensi alam, dan budaya tiap wilayah serta menautkannya ke materi bertanda Aset dan Peta Tema; guru hanya membaca. Sebaran siswa hanya berupa jumlah per suku dan ditulis < 5 bila kurang dari lima siswa. Aset alam dan budaya atlas ikut tampil di profil per suku pada tab Tren Laporan STNKM
- **STES × Aset (PBPM)** — materi dan cabang mapel Peta Tema diberi penanda STES (Sains, Teknologi, Entrepreneurship, Sosial) dan aset (Manusia, Budaya, Alam); materi yang penandanya kosong ikut cabang temanya, dan AI menyarankan penanda saat Susun dengan AI. Menu `/dashboard/stes-aset` menampilkan heatmap 4 × 3 per kelas & semester: cakupan (jumlah materi dan IKTP) dan capaian (rata-rata poin STNKM 0–100) tiap sel, klik sel untuk daftar materinya, tanpa peringkat siswa. Tab Filosofi Lembaga diubah kepala sekolah/admin dan dapat ditampilkan di beranda publik lewat sakelar (bawaan mati)
- **Filosofi Lembaga** — tab `/dashboard/stes-aset?tab=filosofi` (admin juga lewat tautan di Pengaturan): kepala sekolah/admin mengisi nama lembaga, visi (wajib, ≤ 200 karakter), rumus, sampai 8 misi beserta nilainya, dan uraian singkat (≤ 1.200 karakter); tombol Kembalikan ke bawaan memulihkan teks bawaan. Sakelar beranda (bawaan mati) menampilkannya di beranda publik. Filosofi menjadi akar pohon Peta Pengetahuan; guru hanya dapat membacanya
- **Peta Pengetahuan** — menu Kurikulum → `/dashboard/peta-pengetahuan` (hanya baca; guru: kelas diampu & binaan): pohon SVG filosofi → tema → cabang mapel → materi → IKTP per kelas & semester, berwarna ketuntasan kelas (hijau ≥ 75%, kuning ≥ 50%, merah, abu bila belum dinilai) dari nilai IKTP efektif yang sama dengan rapor. Klik simpul menyorot jalurnya dan membuka panel rincian dengan tautan ke Materi, Peta Tema, dan IKTP; saringan rendah/belum dinilai dan tampilan Daftar
- **Peringatan Dini** — menu Laporan → Peringatan Dini (pengelola & wali kelas): skor risiko per siswa dari alpa 30 hari dan tren kehadiran, mapel di bawah KKM, nilai menurun, tes online terlewat, catatan karakter negatif di jurnal (isi narasi tidak ditampilkan), dan pembinaan berjalan → Risiko tinggi / sedang / Perlu perhatian / Aman, beserta alasan dan tautan ke halaman terkait. Tindak lanjut dicatat (`trans_peringatan_tindak`) dan berlaku sampai muncul alasan jenis baru; siswa berisiko tinggi yang belum ditangani muncul di Perlu Tindakan, dan kartunya tampil di dashboard pribadi siswa
- **Mode HP "Hari Ini"** — halaman `/dashboard/hari-ini` untuk guru dan pengelola: sesi mengajar hari ini (presensi, jurnal, nilai sekali ketuk), presensi cepat kelas binaan (semua Hadir, ketuk S/I/A untuk yang tidak hadir) yang masuk antrean HP saat offline, dan Perlu Tindakan teratas; pintasan di beranda versi HP
- **Pencarian global (Ctrl+K)** — palet pencarian lewat Ctrl+K, tombol `/`, atau ikon di bilah atas: menu serta siswa, guru, kelas, materi, soal, modul ajar, dokumen pustaka, dan surat, disaring sesuai hak akses akun
- **Kartu pelajar & kartu peserta ujian** — kartu ukuran KTP (85,6 × 54 mm, 10 per A4) dengan pas foto dan QR, dicetak dari Master Siswa (admin, kepsek, wali kelas) dan Sesi Ujian. QR kartu pelajar membuka halaman verifikasi publik `/verifikasi/siswa/{kode}` (kode HMAC, tanpa kolom baru); QR kartu ujian membuka halaman masuk dengan NISN sudah terisi
- **Pesan orang tua & rapor berjalan** — utas pesan per siswa antara wali kelas (juga admin/kepsek) dan orang tua: menu Pesan Orang Tua untuk staf dan tab Pesan di Portal, tanda belum dibaca, pesan baru di Perlu Tindakan; isi pesan tidak masuk log. **Rapor berjalan** pekanan di Portal dan dashboard pribadi (kehadiran per hari, nilai baru dengan tanda tuntas, tindak lanjut, catatan baik); staf mendapat tombol **Kirim lewat WhatsApp** dengan teks siap kirim
- **Riwayat rombel per semester** — rombel tiap siswa (`siswa_rombel`) dan wali kelas tiap rombel (`wali_kelas_periode`) dicatat per semester; rapor, portal, laporan STNKM, dan lembar nilai semester lama membaca riwayat ini (semester aktif membaca data sekarang), sehingga tetap utuh setelah siswa naik kelas atau wali berganti. Kelas punya **tingkat** (otomatis dari nama, mis. 2A → 2); siswa punya **status** aktif/lulus/mutasi/keluar (yang tidak aktif dilepas dari rombel, riwayatnya tetap)
- **Tutup Semester & kunci semester** — wizard admin (`/dashboard/tutup-semester`): periksa kelengkapan (catatan wali, mapel tanpa nilai, remedial, sesi jadwal, keputusan kenaikan), pilih semester berikutnya, salin status rombel, pembagian mengajar, dan pola jadwal mingguan (Ganjil → Genap, melewati hari libur), lalu kunci semester lama. Semester terkunci hanya bisa dibaca (nilai, presensi, jurnal, catatan wali, P5, pembinaan, diagnostik, kenaikan); admin tetap bisa memperbaiki dan membuka kunci di menu Semester. Gladi: `sh infra/gladi-tutup-semester.sh` ([gladi-tutup-semester.sh](infra/gladi-tutup-semester.sh)) menjalankan wizard lewat `php artisan semester:gladi` pada salinan data asli (database `school_platform_gladi`, ditolak bila nama database tidak berakhiran `_gladi`), memeriksa hasilnya, lalu menghapus salinan (`--simpan` untuk menyimpannya); database utama tidak disentuh
- **Gladi Tutup Semester dari aplikasi** — menu Akun & Sistem → Gladi Tutup Semester (`/dashboard/gladi-semester`, admin & kepala sekolah). Gladi diantrekan (`POST /gladi-semester`) dan dijalankan di latar belakang oleh `semester:gladi-antrean` (langsung, plus scheduler tiap menit): `SalinanGladi` membuat `<db>_gladi` dari skema migrasi dan menyalin semua baris dalam satu snapshot baca-saja (kolom GENERATED dilewati, urutan ID disetel), lalu `semester:gladi --keluaran` dijalankan di salinan dan setiap pemeriksaan (bagian, status OK/GAGAL/PERHATIAN/INFO, rincian terstruktur, tautan) disimpan di `gladi_semester_item`; salinan dihapus. `gladi_semester` menyimpan opsi, pelaksana, waktu, potret angka sebelum/sesudah, sumber salinan, dan pengesahan. Temuan bisa ditandai sudah dibenahi dengan catatan; kepala sekolah mengesahkan berita acara dengan PIN (`GLADI_SEMESTER`). Dokumen resmi: Berita Acara Gladi (PDF berkop, potret, temuan & tindak lanjut, kesimpulan, tanda tangan kepala sekolah & pelaksana, lampiran semua pemeriksaan) dan Excel. Wizard Tutup Semester memperingatkan bila belum ada gladi lulus dalam 7 hari. Mapel agama paralel pada jam yang sama tidak dianggap bentrok jadwal.
- **Pembagian Mengajar** — guru pengampu per rombel × mapel per semester (`pengampu_mapel`); sel kosong memakai guru bawaan di Mata Pelajaran. Guru hanya bisa menilai mapel di rombel yang diampunya. Saat semester ditutup, pengampu dibekukan sehingga ATP, modul ajar, paket soal, dan kisi-kisi semester lama tetap menampilkan guru saat itu
- **Kenaikan kelas** — usulan otomatis dari data setahun (3 mapel atau lebih di bawah KKM → tidak naik; tingkat tertinggi → lulus), keputusan wali kelas, pengesahan kepala sekolah, dan bagian **D. Keputusan** di rapor Genap. Tutup Semester ke tahun ajaran baru menerapkan keputusan: naik ke tingkat berikutnya (langsung bila rombelnya satu, selain itu menunggu **Pemetaan Rombel** dengan tombol bagi rata L/P), tinggal kelas, atau lulus menjadi alumni; pengingat di Perlu Tindakan
- **Pantauan Kenaikan** — menu Laporan → Pantauan Kenaikan (pengelola & wali kelas): aturan usulan kenaikan dihitung terus sepanjang tahun ajaran dari nilai yang sudah masuk, dengan tingkat risiko (Tinggi, Waspada, Pantau, Aman), perkiraan nilai target yang dibutuhkan, dan catatan tindak lanjut wali kelas. Orang tua/siswa melihat ringkasannya di Portal, peringatan dini semester Genap ikut memakainya, dan notifikasi dikirim ke pihak terkait
- **Rekam jejak (buku induk)** — halaman `/dashboard/rekam-jejak?siswa=` berisi biodata dan satu kartu per semester (rombel & wali saat itu, rata-rata per mapel, kehadiran, jurnal, pembinaan, P5, catatan wali, keputusan kenaikan), rincian nilai harian dan jurnal per semester (narasi sensitif disembunyikan), tautan ke rapor, dan cetak buku induk sebagai dokumen A4 tersendiri (kop, lembar identitas A–E dengan pas foto dan ruang tanda tangan kepala sekolah, lajur hasil belajar mapel × semester beserta kehadiran dan keputusan kenaikan, catatan tiap semester, grafik lintasan, lampiran karya unggulan); dibuka dari Master Siswa dan portal
- **E-portofolio siswa** — halaman `/dashboard/portofolio` (wali kelas, kepsek, admin) dan tab Portofolio di Portal: foto/video karya (foto maks. 10MB, video maks. 45MB), projek P5, prestasi, dan kegiatan per semester. Wali kelas/pengelola bisa mengunggah satu berkas untuk beberapa siswa sekaligus (karya kelompok) dan langsung disetujui; unggahan siswa/orang tua dari portal menunggu tinjauan wali kelas (setujui/tolak). Berkas disimpan privat dan ditampilkan lewat tautan bertanda tangan; karya unggulan ikut tercetak di buku induk dan jumlah karya muncul di kartu semester Rekam jejak
- **Tugas & PR online** — Asesmen → Tugas & PR (`/dashboard/tugas`, guru pengampu mapel, wali kelas, kepsek, admin). Tugas dibuat per kelas + mapel dengan petunjuk, lampiran privat (maks. 5 berkas JPG/PNG/WebP/PDF, 10MB per berkas), dan tenggat. Siswa/orang tua mengumpulkan foto/PDF + jawaban teks dari Portal; kiriman setelah tenggat ditandai terlambat. Guru dapat mengumpulkan atas nama siswa di kelas, memberi nilai + komentar atau mengembalikan kiriman untuk diperbaiki, lalu mengirim nilai ke Input Nilai. Tahap B menambahkan kalender beban tugas per kelas dengan peringatan tenggat bertumpuk di formulir, rekap per tugas dan per kelas (PDF/Excel), usulan nilai AI dari foto kiriman dengan rubrik STNKM tanpa nama siswa (provider dan API key diatur di halaman Pengaturan, tersimpan terenkripsi), pesan WA ke orang tua (belum mengumpulkan/nilai), serta pengingat di Hari Ini, Perlu Tindakan guru, dan Portal
- **Supervisi akademik** — halaman `/dashboard/supervisi` (admin, kepsek, guru; menu Perencanaan). Kepala sekolah menjadwalkan supervisi per semester dengan supervisor kepala sekolah atau guru senior (sesi jadwal + modul ajar yang diobservasi); instrumen bawaan telaah modul RPM, observasi, dan pasca-observasi berskor 1–4 dapat diubah. Guru mengisi pra-observasi dan refleksi; hasil tersembunyi dari guru sampai supervisi selesai, nilai & predikat dihitung otomatis, foto bukti disimpan privat, penandatanganan memakai PIN guru & supervisor (buka kembali mencabut TTE), dan lembar hasil tersedia sebagai PDF. Tahap B: tindak lanjut bertenggat (coaching, pelatihan, observasi ulang) dengan catatan hasil, pengingat di Hari Ini & Perlu Tindakan untuk supervisor dan guru, usulan kesimpulan + tindak lanjut dari AI tanpa nama, rekap sekolah per semester (sebaran predikat dan butir terlemah, PDF/Excel), dan riwayat nilai guru lintas semester
- **Pengumuman (Tahap A–B2)** — halaman `/dashboard/pengumuman` (menu atas semua staf & operator; orang tua/siswa membaca di tab portal). Pengumuman **sekolah** dibuat kepala sekolah/admin/operator yang ditunjuk dengan sasaran Semua, Guru & Staf, atau Orang Tua & Siswa per tingkat/kelas/ekskul; pengumuman **kelas** oleh wali kelas dan **ekskul** oleh pembina. Isi kaya + lampiran privat (tautan bertanda tangan), kategori termasuk **Darurat** (pita merah), sematkan, jadwal tayang, kedaluwarsa ke arsip, dan riwayat versi; tampil juga di Hari Ini dan Perlu Tindakan, dengan tanda dibaca per akun dan rekap yang belum membaca. **Konfirmasi orang tua** (Setuju/Tidak dengan pertanyaan dan tenggat, alasan wajib bila tidak setuju) memiliki rekap per siswa dengan saringan dan ekspor PDF/Excel, serta **Kabari WhatsApp** per siswa (jam tenang 21.00–06.00 WIT kecuali Darurat). Tombol **Rapikan dengan AI** hanya mengirim judul dan isi (tanpa data siswa) ke penyedia AI yang dipilih di Pengaturan. **Beranda publik**: pengumuman sasaran Semua yang ditandai kepala sekolah tampil di `/` lewat `GET /pengumuman-publik` tanpa login (hanya judul, tanggal, ringkasan; diambil dari peramban sehingga pengumuman baru langsung tampil walau beranda statis disegarkan tiap 5 menit); agenda Kaldik punya tombol *Buat pengumuman* yang membuka draf untuk ditinjau dulu
- **Ekstrakurikuler** — halaman `/dashboard/ekskul` (semua staf melihat; pengisian oleh pembina guru, atau wali kelas untuk ekskul berpelatih luar). Ekskul *wajib* beranggotakan seluruh siswa tingkat sasaran (dihitung otomatis), ekskul *pilihan* menyimpan anggota per semester. Mencakup pertemuan + presensi H/S/I/A, predikat + keterangan yang tampil di rapor bagian C, tab di Portal, buku induk, dan ekspor e-Rapor. Kartu *Hari Ini* untuk pembina, daftar *Perlu Tindakan* (pertemuan & nilai menjelang rapor), pilihan salin anggota saat Tutup Semester (juga diperiksa di gladi), serta rekap PDF/Excel
- **Analitik Lintas Semester** — halaman `/dashboard/analitik` (pengelola & guru, guru dibatasi mapel yang diampu): TP yang lemah di beberapa angkatan, kesenjangan antarkelas, siswa dengan nilai menurun, dan saran pembelajaran ulang dari AI (provider dan API key diatur di halaman Pengaturan, tersimpan terenkripsi); rekam jejak siswa juga menampilkan grafik lintasan nilai
- **Pengaturan rapor per semester & arsip rapor final** — tanggal rapor, kalkulasi akademik (+ bobot STNKM), dan tampilan kokurikuler (termasuk "tidak dipakai") ditetapkan kepala sekolah/admin per semester (`pengaturan_rapor`); wali kelas dan peran lain hanya mengikuti. Perubahan wajib beralasan dan tercatat; pengaturan tertutup setelah semester dikunci atau lewat akhir bulan terakhir semester; semester baru memakai draf dari semester sebelumnya. Rapor resmi wajib memakai pengaturan semester; perubahan pengaturan menandai rapor terbit berubah dan rapor berubah tidak bisa disahkan sebelum diterbitkan ulang. Setiap rapor terbit menyimpan arsip isinya (`trans_rapor_terbit.arsip`); semester yang sudah tetap ditampilkan dari arsip di Pusat Rapor, Leger, dan Portal. Rekam jejak/buku induk, usulan & pantauan kenaikan, dan peringatan dini memakai nilai rapor yang sama (`NilaiRapor`, padanan server `hitungRapor`)
- **Rapor digital terverifikasi** — wali kelas menerbitkan rapor resmi satu kelas (cuplikan nilai + kode QR), kepala sekolah mengesahkan dengan tanda tangan elektronik, orang tua menyatakan sudah menerima di Portal setelah rapor disahkan (kepala sekolah/admin dapat membatalkan tanda terima dengan alasan), dan siapa pun bisa memeriksa keaslian rapor dari QR di halaman publik `/verifikasi/rapor/{kode}`: kop digital sekolah, status bertingkat (hijau "sah dan berlaku" hanya setelah kepala sekolah mengesahkan; menunggu pengesahan, diganti, atau nilai berubah), daftar pengesahan elektronik dengan jam WIT, waktu pemeriksaan, dan nilai yang baru tampil setelah dua huruf awal nama siswa diketik. Rapor di Portal (profil siswa) memakai tanda "Disahkan secara elektronik" bertanggal dan berkode, bukan gambar tanda tangan kepala sekolah
- **Berkas siswa privat & header aman** — rekaman ujian, lembar jawaban, lampiran catatan, dan lampiran jurnal (`storage/app/private`: `rekaman`, `lembar`, `lampiran`, `jurnal`) tidak lagi dilayani dari `/storage` publik: respons JSON memuat tautan bertanda tangan `/berkas-privat/{path}` (middleware `TautanBerkasPrivat` mengubah tautan itu kembali ke bentuk kanonik saat disimpan, `App\Support\TautanPrivat`). Berkas lama dipindahkan dengan `php artisan berkas:privatkan` (`--uji` hanya menghitung). Semua respons API membawa header `X-Content-Type-Options: nosniff` (`HeaderAman`), dan pembersih SVG menilai nama lokal + namespace elemen
- **Tanda tangan tidak publik** — gambar tanda tangan kepala sekolah dan guru disimpan di disk privat (`storage/app/private/signatures`, nama acak, hanya PNG/JPG asli) dan hanya dimuat untuk akun staf yang masuk; akun siswa/orang tua tidak menerima alamatnya. Berkas lama di disk publik dipindahkan dengan `php artisan ttd:amankan` (salinan yang tidak bisa dihapus karena izin berkas host dikosongkan)
- **Tanda Tangan Digital** — menu `/dashboard/tanda-tangan` untuk kepala sekolah dan guru: tanda tangan dibuat sendiri tanpa unggah gambar, bentuk **Goresan** (papan gores di layar: jari/pena/tetikus, garis dihaluskan dan menipis saat cepat, tinta hitam/biru, PNG transparan dipangkas) atau **Blok TTE** ("Ditandatangani secara elektronik" + nama, tanggal, kode, QR); goresan disimpan privat lewat `BerkasTtd` dan dicerminkan ke `school_settings.ttd_kepsek_url` / `teachers.ttd_guru_url` sehingga semua dokumen lama ikut (gambar unggahan lama menjadi goresan awal; formulir Pengaturan/Master Guru tidak lagi mengirim alamat berkas). **PIN tanda tangan 6 angka** (hash, dikonfirmasi kata sandi login, angka sama/berurutan ditolak, terkunci 15 menit setelah 5 kali salah, direset admin/kepsek; PIN dan sandi disensor dari Log Aktivitas). **Stempel sekolah** dibuat otomatis di peramban dari logo + nama sekolah (cap bulat bergaris ganda, teks melingkar, logo satu warna, tekstur tinta; warna & teks lingkar bawah di tab Kelola) dan hanya dibubuhkan pada pengesahan kepala sekolah. **Pengesahan ber-PIN (Tahap B)**: wali kelas menerbitkan rapor resmi (`id_tte_wali`), kepala sekolah mengesahkan rapor (`id_tte_kepsek`, berstempel), mengesahkan kenaikan kelas (`trans_kenaikan.id_tte`), menandatangani surat keluar (`surat_keluar.id_tte`), dan menetapkan Kaldik (`kaldik_versi.id_tte`) dengan PIN (`components/tte/denganPin.js`: kolom `pin` selalu dikirim, dialog PIN bila server memintanya; PIN diperiksa sebelum data diubah, PIN kosong tidak dihitung salah); pembatalan mencabut tanda tangannya; akun tanpa PIN dan permintaan tanpa kolom `pin` (tampilan lama) tetap berjalan cara lama. Goresan dibekukan per tanda tangan (`tte_pengesahan.goresan_url`, berkasnya tidak dihapus selama dirujuk) dan dicetak bersama stempel di rapor, surat, dan PDF/PNG/XLSX Kaldik (`components/tte/gambarTte.js`); portal menerima tanda tangan tanpa alamat goresan; verifikasi rapor & surat menautkan ke kodenya. Setiap penandatanganan (`TteService::tandatangani`) dicatat di `tte_pengesahan` (identitas dibekukan, sidik SHA-256, kode 10 karakter) dan bisa dicek publik di `/verifikasi/tte/{kode}` (sah/dicabut). **Laporan & buku induk (Tahap C)**: `ttdHtml` (dokumenResmi) dan `ttdPdf` (pdfResmi) tidak lagi mencetak gambar tanda tangan kepala sekolah otomatis; `components/tte/ekspor.js` (`tandatanganiEkspor`, `jendelaBertanda` untuk jendela cetak) menawari penanda tangannya "Tandatangani dengan PIN" saat mengekspor (kepala sekolah untuk kolom kepala sekolah, berstempel; wali kelas/guru untuk kolom pihak kanan atas namanya) lewat `POST /api/tte/saya/ekspor` (jenis `EKSPOR_*`, sidik SHA-256 isi dokumen dari peramban), selain itu ruang tanda tangan kosong untuk tanda tangan basah; berlaku untuk leger, rekap penilaian, IKTP, Prota/Promes, modul ajar (cetak & Word), ATP, peta tema, kisi-kisi, analisis butir, jadwal (PDF/PNG), pembinaan, kuitansi, laporan kas, KIR, surat akun, data siswa, analitik/EWS, dan buku induk (kepala sekolah). `muatSekolah` memuat gambar tanda tangan lama hanya bila diminta (`muatTtd`: versi Kaldik/surat yang ditandatangani sebelum PIN). Mode peralihan Tahap B dihapus: akun yang sudah membuat PIN selalu dimintai PIN. TTE tidak tersertifikasi (UU ITE, PP 71/2019)
- **Cap sekolah** — tab Kelola & stempel: cap otomatis dari logo atau unggah foto cap basah (latar terang dihapus di peramban dengan penggeser, dipotong persegi 600 px, `olahGambarCap` di `app/lib/stempel.js`), sakelar bubuhkan cap (`school_settings.stempel_aktif`). Cap dibekukan per pengesahan (`tte_pengesahan.stempel_url`, `TteService::capSaatIni`), gambar unggahan privat dan tidak dikirim ke akun portal (`TteService::tanpaBerkas`). Cap tampil bulat utuh di lapisan atas tanda tangan (`mix-blend-mode: multiply`). Perbaikan: `goresan_url` kini benar-benar dibekukan pada pengesahan (sebelumnya tidak tersimpan).
- **Pemantau uptime mandiri** — perintah terjadwal `situs:pantau` tiap 5 menit memeriksa beranda dan `/api/health` lewat alamat publik; bila gagal 2 kali berturut-turut admin dikabari lewat WA (Fonnte) dan dikabari lagi saat pulih
- **Variasi Bank Soal** — dari soal yang sudah ada, AI membuat **varian** (`ModalVarianAI`), soal kembar/duplikat dideteksi (`/bank-soal/kembar`), dan panel **Cakupan** per TP menunjukkan TP yang belum punya soal atau kurang variasi; draf soal juga bisa dibuat dari hasil riset Notebook (`Jadikan soal`)
- **Peta Tema → Jadwal kelas** — kepala sekolah menetapkan Peta Tema (slot, tetapkan, buka kunci) lalu pratinjau dan membuat sesi Jadwal kelas darinya, dengan pengecekan konflik (`/perangkat-ajar/tema/{id}/cek`); komponen `PolaJadwalTema`. Sesi modul ditautkan dihitung penuh per TP, dan Panduan memuat alur perencanaan serta urutan peta kerja
- **Kunci layar saat AI bekerja & ekspor Notebook** — layar dikunci sementara selama permintaan AI berjalan (`KunciAi`); CP bisa diisi dari dokumen Pustaka (`/perangkat-ajar/cp/dari-dokumen`); hasil Notebook dapat diunduh sebagai `.docx` dan `.pdf` asli, dan Peta Kerja menjelaskan apa yang membuat langkah belum lengkap
- **Jurnal Anekdotal** — catatan kejadian siswa yang dianalisis ke dimensi STNKM (nilai S, T, N, K, M); mode analisis: Heuristik (tanpa AI), Gemini, Qwen, Claude, DeepSeek, dan OpenKey. Jika AI gagal, otomatis fallback ke Heuristik. Dilengkapi tabel analitik, pencarian, ekspor Excel, dan edit jurnal. Guru jurnal: akun guru = dirinya sendiri; bila diisi admin/kepsek = guru yang dipilih di form, atau guru pengampu mapel materinya, atau wali kelas (jurnal observasi tanpa materi)
- **Import Excel** — impor massal nilai dan jurnal dari file Excel (template tersedia beserta lembar referensi siswa); template nilai otomatis memuat satu kolom per indikator aktif materi (judul berkode `[IND-…]`); metode Apa Adanya (STNKM manual) pada materi ber-indikator memakai **satu sheet per IKTP** (`IKTP n (IND-…)`, kolom S, T, N, K, M, Rata-rata pemeriksa; selisih Rata-rata > 1 poin diperingatkan), termasuk template remedial per indikator yang belum tuntas; saat memperbarui lembar yang sudah ada, pratinjau memperingatkan siswa bernilai yang tidak ada di file (nilai lama tetap, mis. tanpa IKTP) dan siswa yang remedialnya sudah tercatat (rapor tetap memakai nilai remedial); setelah impor berhasil ada tombol **Pindahkan lembar** bila ternyata salah materi/tanggal
- **Pindahkan lembar nilai** — lembar nilai yang terlanjur tersimpan dengan materi, jenis penilaian, atau tanggal yang salah dipindah utuh ke tujuan yang benar (dari kepala lembar/riwayat Input Nilai atau setelah Import Excel): pratinjau jumlah nilai, remedial, dan rencana yang ikut; poin STNKM dihitung ulang; nilai per indikator dibuang (dengan peringatan) bila materi berganti; bila tujuan sudah berisi nilai, ditampilkan daftar bentrok dan pilihan **timpa dengan nilai dari lembar asal**
- **Presensi** — input kehadiran siswa per tanggal secara batch, dengan keterangan per siswa (mis. "sakit demam") yang tersinkron ke satu catatan Jurnal tanpa STNKM; **presensi per mapel** oleh guru mapel (rapor tetap memakai presensi harian; siswa tanpa data harian otomatis mendapat satu); Sabtu, Minggu, dan hari libur terkunci (server menolak presensi Sabtu); Riwayat punya **Rekap Per Hari** (Senin–Jumat) beserta ekspor
- **Pembinaan Kehadiran** — rencana tindakan untuk siswa di panel *Perlu perhatian* (pilihan bawaan + tindakan buatan guru; status Otomatis/Berlangsung/Selesai/Batal — Otomatis selesai setelah 10 hari presensi berturut-turut tanpa alpa), saran dari AI atau analisis lokal (nama siswa disamarkan), PDF/Excel, tindak lanjut muncul di Perlu Tindakan sampai selesai, dan satu klik mencatatnya ke Jurnal sebagai catatan terpisah
- **Catatan Kaya & Riwayat Versi** — editor teks kaya (format, daftar centang, foto/video termasuk kamera HP, sisipan data terkait; HTML disaring di server lewat `HtmlAman`) untuk catatan pembinaan dan progres; selama pembinaan terbuka catatan bisa diperbarui dan didorong sebagai **versi** (v1, v2, …) beserta pesan, penulis, dan diff kata, lalu terkunci saat selesai/batal. Komponen **Pengisi** menampilkan satu nama bila akun pengisi adalah gurunya, selain itu lencana guru + "diisi <akun>" di nilai, tindak lanjut, jadwal, jurnal, presensi, pembinaan, bank soal, kisi-kisi, paket, ATP, modul, video, dan peta tema
- **Peta Kerja Guru** — kartu *Langkah kerja saya* di Dashboard dan peta lengkap di bagian atas Panduan: progres semester tiap guru dari data nyata dalam tiga tahap (persiapan, rutin, akhir) dengan langkah berikutnya dan rincian per mapel-kelas; admin/kepsek bisa memilih guru untuk dipantau
- **Asisten Materi AI & rombel aktif per semester** — form Materi punya daftar centang TP dari bahan ajar yang ada (ATP, Peta Tema, modul, materi lain, CP) tanpa AI, usulan TP dan IKTP dari AI beserta bobot STNKM yang dicentang guru, serta tombol *Bikin pakai AI* untuk mengisi seluruh form; materi lengkap bertanda bintang. Tabel Materi punya kolom *Penilaian* (ringkasan dari server untuk semua materi sekaligus, `RingkasanPenilaianMateri`): belum/sudah dinilai, tanggal & jenis penilaian terakhir (tautan ke lembarnya di Input Nilai), siswa rombel yang sudah dinilai, IKTP yang sudah dinilai dan siswa yang punya nilai IKTP (kuning bila nilai tanpa IKTP atau belum semua siswa), remedial dan rencana terbuka, serta penanda nama materi kembar (kelas, mapel, semester sama); bisa disaring per status. Di Master Kelas admin menandai rombel aktif/nonaktif per semester (tabel `kelas_periode`, bawaan aktif); rombel nonaktif disembunyikan dari pilihan kelas guru, peta kerja, dan pengingat presensi
- **Peta Tema: rekomendasi pola mingguan AI** — tombol *Rekomendasi AI* mengisi hari kosong pola mingguan (AI atau aturan lokal sederhana), mempertahankan hari yang sudah punya sesi Jadwal dan mengikuti pola kelas dari pekan lain
- **PBPM ↔ kurikulum nasional & Perjalanan Tema PBPM (UR-43/UR-44)** — minggu Peta Tema mencatat TP/IKTP yang dicapai (hanya TP yang tertaut ke cabang spider web) dengan tombol *Bagi TP ke minggu*; **Keselarasan Nasional** per kelas × semester (TP, elemen CP, ketuntasan) dengan ekspor PDF/Excel di tab Peta Tema (`/perangkat-ajar/tema/keselarasan-nasional`); karya dinilai dan portofolio tertaut otomatis ke tema berjalan (`id_peta`, `minggu_ke`; bisa diubah). Rapor memuat halaman **Perjalanan Tema PBPM** (realita, imajinasi, makna, produk anak tanpa peringkat) yang diatur lewat sakelar *Tampilkan PBPM* (`pengaturan_rapor.tampilkan_pbpm`) di Pengaturan Rapor Semester, dan Portal punya tab **Tema PBPM**
- **Suntingan guru pada ATP & modul ajar** — guru melihat semua ATP dan modul ajar untuk mapel yang diampu (draf sampai disetujui) dan boleh mengubah, mengajukan, serta menariknya; menyunting yang sudah disetujui menaikkan **versi (1–3)**, dan setelah versi 3 disetujui guru tidak bisa mengubah lagi (admin tetap bisa; UI menampilkan "Versi N" dan lencana "Terkunci")
- **Proyek (kokurikuler)** — kegiatan kokurikuler pengganti P5 (Permendikdasmen 13/2025): bentuk kegiatan (proyek lintas mapel, 7 Kebiasaan Anak Indonesia Hebat, penguatan intrakurikuler), target **8 Dimensi Profil Lulusan**, catatan proses (dapat dibuat dengan AI), dan ekstraksi predikat dari STNKM. Skala predikat diatur sekolah: 4 tingkat BB/MB/BSH/SB atau 3 tingkat e-Rapor Berkembang/Cakap/Mahir (predikat tetap tersimpan 4 tingkat). Rapor memuat deskripsi capaian dimensi otomatis; tampilan *deskripsi saja* atau *deskripsi + tabel* dipilih saat mencetak
- **Laporan STNKM** — laporan rata-rata STNKM per kelas/siswa dengan grafik tren dan ekspor multi-halaman; saklar **Sumber STNKM**: *Akademik* (bawaan, dari nilai), *Jurnal* (skor jurnal −5..+5), atau *Lengkap* dengan pilihan **dua sumbu** (jurnal di sumbu kanan) atau **konversi 0–100** (skor jurnal (v+5)×10); nilai nol/kosong diabaikan dalam grafik dan rata-rata (aturan sama dipakai grafik progres, radar, KPI STNKM, dan indeks karakter di dasbor: dimensi tidak dinilai tidak dihitung 0); jurnal pada dasbor dan Laporan STNKM dibatasi ke rentang periode (`MasterPeriode::rentangJurnal()`: sejak mulai periode sampai sehari sebelum periode berikutnya, tanpa migrasi). Baris rekap siswa bisa diklik menuju halaman **rincian siswa** (tab *Hari* dan *Entri* lengkap dengan pengisi dan narasi jurnal; narasi sensitif tetap tersembunyi bagi yang tidak berhak) dengan ekspor Excel/CSV/PDF dan tombol kembali yang mempertahankan filter
- **Cetak Rapor** — data rapor, catatan wali kelas (dapat dibuat dengan AI), cetak, dan distribusi; deskripsi capaian mapel yang dinilai per indikator disusun dari indikatornya (penguasaan terbaik, perlu bimbingan di bawah KKM, atau perlu peningkatan)
- **WhatsApp (Fonnte)** — kirim pesan otomatis untuk rapor dan presensi lewat gateway Fonnte
- **Dashboard** — dasbor analitik bergaya SaaS dengan grafik (Chart.js) dan menu sidebar berkelompok yang dapat dilipat, dengan pencarian menu (Ctrl+K) dan mode mini; panel **Indikator Perlu Perhatian**: indikator (IKTP) diurutkan dari ketuntasan terendah, dengan rata-rata, persentase tuntas terhadap KKM, dan daftar siswa belum tuntas (nilai remedial terbaru menggantikan nilai asal); panel **Efektivitas Tindak Lanjut**: per bentuk tindak lanjut (Tes Ulang, Tutor Sebaya, dst.) jumlah yang sudah dilaksanakan, persentase siswa tuntas sesudahnya, rata-rata kenaikan nilai, serta rencana yang menunggu atau lewat tanggal
- **Tema** — gaya tampilan Tabler (bawaan) atau Klasik, mode terang/gelap/otomatis, dan pilihan warna aksen untuk seluruh aplikasi (diatur per browser di Akun Saya). Gaya Tabler adalah lapisan CSS di atas AdminLTE/Bootstrap ([tema-tabler.css](apps/web/app/tema-tabler.css)) yang aktif lewat atribut `data-gaya` pada `<html>`; kertas rapor tidak ikut berubah
- **Log Aktivitas (audit trail)** — mencatat seluruh tindakan pengguna: login/logout/login gagal, setiap tambah/ubah/hapus data beserta nilai **sebelum → sesudah** per record (otomatis dari semua model, termasuk proses sistem/migrasi), percobaan yang ditolak, serta output di browser (unduh Excel/CSV/PDF, cetak, chat WhatsApp, salin teks) dan halaman yang dibuka. Kata sandi, token, API key, dan berkas base64 disensor. Log hanya-tambah (tidak bisa diubah/dihapus); log lebih tua dari 12 bulan (`LOG_AKTIVITAS_SIMPAN_BULAN`) dipindah otomatis tiap malam ke file arsip `storage/app/arsip-log/*.jsonl.gz` yang ikut backup. Halaman bergaya AdminLTE 4: info-box statistik, tren per kategori, peta jam sibuk, pengguna & modul teraktif, linimasa (timeline) atau tabel, filter (rentang waktu, kategori, pengguna, modul, aksi, status, pencarian), drawer detail dengan diff, mode langsung (muat ulang otomatis), dan ekspor CSV. Admin & kepsek melihat semua aktivitas; guru melihat aktivitasnya sendiri (Aktivitas Saya)
- **Asesmen Diagnostik** — pemetaan awal semester untuk pembelajaran berdiferensiasi. **Kognitif**: nilai dari aktivitas berjenis Diagnostik (diisi lewat Input Nilai/Import Excel; tidak masuk rapor, laporan, dasbor, maupun remedial) dikelompokkan otomatis menurut KKTP sekolah — *perlu pendampingan intensif*, *siap dengan penguatan*, *siap/mahir* — lengkap dengan rekomendasi pembelajaran per kelompok, kemampuan terlemah tiap siswa, rata-rata kelas per indikator prasyarat, daftar yang belum mengikuti, dan unduhan Excel pengelompokan. **Non-kognitif**: gaya belajar (visual/auditori/kinestetik), minat/bakat, kesejahteraan sosial-emosional, dukungan belajar di rumah, dan catatan per siswa per semester (diisi wali kelas/pengelola; data pribadi, tidak tampil di rapor/portal), dengan profil gaya belajar kelas beserta tips mengajar dan daftar siswa yang perlu perhatian. Wali kelas diingatkan lewat Perlu Tindakan bila belum lengkap
- **Leger nilai kelas** — tab **Leger kelas** di halaman Rapor: tabel siswa × mapel dengan nilai akhir yang sama persis dengan rapor (mode kalkulasi terpilih), jumlah, rata-rata, banyak mapel di bawah KKM (merah), S/I/A, status rapor resmi, serta rata-rata kelas, tertinggi, terendah, dan jumlah tuntas per mapel; mapel agama digabung satu kolom; peringkat opsional (bawaan tersembunyi). Ekspor **PDF** (A4/F4 mendatar, kop resmi, keterangan singkatan & KKM, tanda tangan kepala sekolah dan wali kelas) dan **Excel** berformat (ExcelJS, dimuat saat ekspor: kop & logo, judul kolom berwarna, garis, kolom nama dibekukan, filter, siap cetak mendatar)
- **Kelengkapan penilaian kelas** — tab **Penilaian** di halaman Rapor (`/rapor/rekap-penilaian`): siswa × mapel → jenis penilaian yang dipakai di kelas; sel n/m = lembar (mapel + jenis + materi + tanggal) yang sudah dinilai dari yang diadakan, kuning sebagian, merah belum, tooltip lembar yang belum dinilai; tampilan rata-rata nilai, saring mapel dan siswa belum lengkap, mapel agama mengikuti agama siswa, remedial hanya sebagai tanda; ekspor PDF (kop, tanda tangan wali) dan XLSX berformat
- **Kalender Akademik (Kaldik)** — `/dashboard/kaldik` (Perencanaan Ajar): satu per tahun ajaran (`kaldik`, `kaldik_agenda`, `kaldik_versi`); draf disusun admin/kepsek dari semester & hari libur yang ada + agenda baku SD (perlu dicek), agenda berpengaruh LIBUR / TIDAK_EFEKTIF / KEGIATAN, hari sekolah (SAP 5 hari), target minggu efektif; rekap minggu & hari efektif per semester/bulan dengan aturan yang sama dengan Promes. Hanya kepala sekolah menetapkan (nomor SK, penetap dibekukan per versi, revisi wajib alasan, Log Aktivitas) setelah pratinjau dampak (tanggal yang berisi nilai/presensi menolak dijadikan libur). Penetapan menyinkronkan `master_periode` (tanggal + minggu tidak efektif), `hari_libur` (`id_kaldik`), dan hari dalam pekan yang bukan hari sekolah (`HariLibur::namaPada` → jadwal, presensi, nilai, jurnal, ujian, Promes); tab Minggu Efektif & menu Hari Libur untuk tahun itu jadi tampilan saja; semester tetap dilewati. Agenda tampil sebagai kalender Tahun (12 bulan berwarna) dan Bulan (batang agenda + minggu efektif ke-n/TE per pekan) atau Daftar; admin/kepsek menyeret batang untuk menggeser, ujungnya untuk mengubah rentang, atau hari kosong untuk agenda baru, dengan pratinjau dampak langsung (`/kaldik/{id}/simulasi`), konfirmasi, dan Urungkan. Ekspor berkop sekolah ke PDF (kalender 12 bulan + M1/TE, rekap, agenda, catatan, blok penetapan), XLSX (Kalender, Rekap Minggu Efektif, Agenda), dan PNG; versi berlaku memakai kepala sekolah penetap yang dibekukan, draf bertanda air DRAF. Portal orang tua/siswa punya tab Kalender (versi berlaku saja; salinan kerja ditolak untuk akun portal); Perlu Tindakan memberi tahu penetapan/revisi dan libur/agenda penting 7 hari ke depan ke semua akun, mengingatkan kepala sekolah atas draf/perubahan yang belum ditetapkan, dan (mulai April) admin/kepsek bila Kaldik tahun depan belum ada; Kaldik bisa disalin ke tahun ajaran berikutnya (`/kaldik/{id}/salin`)
- **IKTP & Ketuntasan** — `/dashboard/iktp` (Perencanaan Ajar): per semester + kelas (+ mapel), semua IKTP per materi dengan statistik dinilai/rata-rata/tuntas dan pratinjau frasa rapor; edit deskripsi oleh admin/kepsek/guru pengampu, tombol *Rapikan nomor* membuang awalan "Indikator N -" (pratinjau dulu), peta ketuntasan siswa × IKTP (nilai efektif = remedial terbaru, selain itu rata-rata reguler, seperti rapor); ekspor PDF/XLSX berkop. Deskripsi yang diubah ditandai `deskripsi_diubah_pada` dan ikut sidik rapor terbit (rapor terbit bertanda berubah); salinan mapel gabungan mengikuti asal; semester tetap hanya admin dengan alasan (Log Aktivitas); rapor juga membuang awalan nomor saat menyusun kalimat
- **Mapel gabungan (PJOK)** — mapel yang materinya diambil dari materi mapel lain yang dicentang kepala sekolah/admin di lembar verifikasi (`/dashboard/mapel-gabungan`; tanda *Usulan* untuk materi olahraga/permainan). Materi yang dicentang disalin menjadi materi mapel gabungan (beserta indikator), dan seluruh nilainya disalin menjadi riwayat nilai mapel gabungan atas nama guru pengampunya, termasuk rencana tindak lanjut dan nilai remedialnya (kolom `id_materi_sumber`, `id_indikator_sumber`, `id_nilai_sumber`, `id_rencana_sumber`). Guru mapel gabungan melihat materi itu di Input Nilai (berlabel "dari <mapel asal>") dan bisa mengoreksi atau menambah penilaian. Salinan nilai mengikuti perubahan nilai asal (`ikut_sumber`) sampai gurunya mengubahnya; penyelarasan berjalan saat lembar disimpan, setelah nilai asal berubah, dan setiap malam (`php artisan mapel-gabungan:selaraskan`, 01.30 WIT). Nilai materi tetap dihitung di mapel asalnya. Centang tidak bisa dilepas bila salinannya sudah berisi nilai milik guru mapel gabungan. Mengubah lembar verifikasi menandai rapor terbit sebagai berubah
- **Sakelar NIP** — Pengaturan Sekolah → *Sekolah memakai NIP* (bawaan mati untuk sekolah swasta): bila mati, label NIP menjadi NIK dan baris NIP tidak dicetak di rapor, surat, buku induk, laporan PDF/Word, maupun halaman verifikasi
- **Sakelar NISN** — Pengaturan Sekolah → *Aktifkan NISN* (bawaan mati, karena NISN yang tersimpan belum resmi): bila mati, NISN dikosongkan di rapor (juga rapor dari arsip), buku induk, kartu pelajar, isian surat, kuitansi, ekspor e-Rapor/leger/rekap/STNKM/presensi/EWS, dan tidak dikirim ke akun portal maupun halaman verifikasi rapor (`Student::getNisnAttribute`, `SchoolSetting::nisnDokumen`, `app/lib/nisn.js`). Layar internal staf tetap menampilkannya dengan tanda *belum resmi*. Menyalakannya didahului ringkasan `GET /settings/nisn` (admin): NISN kosong, bukan 10 angka, dan belum diubah sejak sakelar dibuat (`students.nisn_diubah_pada`). Login siswa/orang tua tetap memakai username lama.
- **Kaki halaman rapor** — setiap halaman rapor kecuali sampul memuat nomor SK kepala sekolah (`pengaturan_rapor.nomor_sk`, dibekukan di `trans_rapor_terbit.nomor_sk` saat terbit atau disahkan), kode verifikasi, tanggal terbit/sah, dan *Halaman x dari y*. Saat dicetak dipasang di margin `@page` (`cssKakiRapor`, `counter(page)`/`counter(pages)`, sampul memakai named page tanpa kaki) sehingga lembar luberan ikut bernomor (Chrome/Edge); di layar tampil sebagai baris `KakiRapor`. Judul sampul tiga baris.
- **Muatan lokal & riwayat cetak rapor** — kelompok mapel kini pilihan tetap *Mata Pelajaran Umum* / *Muatan Lokal* (`Subject::setKelompokAttribute` menormalkan isian lama seperti "Wajib"), plus `subjects.nama_rapor` untuk nama tercetak (mis. *Komunitas Sosial (Komsos)*). Tabel A rapor memisahkan kedua kelompok dengan nomor sendiri serta Jumlah dan Rata-rata nilai per kelompok dan seluruhnya (`kelompokkanMapel`); leger dan ekspor e-Rapor mengurutkan muatan lokal di belakang. Setiap Cetak PDF (Pusat Rapor atau portal) tercatat per siswa di `trans_rapor_cetak` (versi & kode rapor resmi, jenis dokumen, pencetak, sumber) dan Log Aktivitas (`CETAK_RAPOR`); kartu Riwayat Cetak di Pusat Rapor membuka `/dashboard/rapor/riwayat-cetak` (ringkasan per siswa + rincian, ekspor PDF/XLSX resmi). Admin & kepala sekolah semua kelas, wali kelas kelas binaannya.
- **Ekspor e-Rapor** — tombol **e-Rapor** di halaman Rapor mengunduh rekap satu kelas (Excel) untuk disalin ke format nilai aplikasi e-Rapor SD: lembar Petunjuk, satu lembar per mapel (NISN, nama, nilai akhir, ceklis TP — T tercapai/P perlu pendampingan — serta deskripsi capaian kompetensi tercapai & perlu pendampingan, maks. 300 karakter), Kehadiran (S/I/A), Kokurikuler, Catatan Wali, dan Referensi TP. Bukan format impor resmi (format resmi diunduh dari aplikasi e-Rapor tiap sekolah dan berubah tiap versi); kolomnya disusun agar mudah dicocokkan per NISN
- **Pusat Notifikasi (Perlu Tindakan)** — lonceng di topbar (angka merah bila ada yang mendesak) dan halaman Perlu Tindakan. Notifikasi dihitung otomatis dari data sesuai peran dan hilang sendiri setelah pekerjaannya selesai: **guru** — remedial lewat tanggal, remedial hari ini/besok, nilai di bawah KKM tanpa rencana tindak lanjut, sesi mengajar hari ini, sesi lalu yang belum ditandai Selesai/Batal, presensi kelas binaan yang belum diisi, catatan wali kelas yang belum lengkap; **admin & kepsek** — rekap yang sama untuk seluruh sekolah, kelas yang belum presensi hari ini, dan (admin) percobaan login gagal berulang; **siswa & orang tua** — jadwal & hasil remedial anak serta ketidakhadiran tanpa keterangan. Status dibaca disimpan per pengguna; notifikasi yang isinya berubah muncul lagi sebagai baru. Opsional: notifikasi di perangkat (HP/laptop) untuk hal yang mendesak. "Hari ini" mengikuti zona waktu sekolah (`ZONA_SEKOLAH`, bawaan `Asia/Jayapura`)
- **Aplikasi terpasang (PWA)** — EduRapor bisa dipasang ke layar utama HP/laptop (tombol **Pasang aplikasi** di topbar; iPhone lewat Bagikan → Tambah ke Layar Utama), terbuka layar penuh dengan ikon sendiri dan pintasan ke Perlu Tindakan, Input Nilai, Presensi, dan Jurnal. Service worker ([public/sw.js](apps/web/public/sw.js), hanya di build produksi) menyimpan aset aplikasi berhash, dan memakai jaringan dulu untuk halaman & data `/api` dengan salinan terakhir sebagai cadangan, sehingga tampilan selalu terbaru saat online dan halaman yang pernah dibuka tetap terbuka saat offline. Salinan data dihapus saat keluar
- **Mengisi saat offline** — nilai, jurnal, dan presensi yang disimpan tanpa sinyal masuk antrean IndexedDB per akun ([antrean.js](apps/web/app/lib/antrean.js)), terlihat lewat pita offline dan ikon awan di topbar, lalu terkirim otomatis saat tersambung (jurnal dianalisis STNKM saat terkirim). Kiriman yang ditolak server ditandai merah agar bisa diperiksa atau dibuang. Saat aplikasi dibuka dengan sinyal, [siapOffline.js](apps/web/app/lib/siapOffline.js) menyiapkan halaman Input Nilai, Jurnal, Presensi beserta data kelas pengguna di HP (sekali sehari per login), jadi halaman itu bisa dipakai offline walau belum pernah dibuka. Tahap 2: presensi per mapel dan unggahan portofolio (foto/video) ikut masuk antrean; nilai yang sudah diubah akun lain sejak lembar dibuka tidak ditimpa diam-diam — server menolak (409) dan pengguna memilih **Timpa** atau **Buang** di antrean; kartu **Siapkan sekarang** ([SiapOffline.jsx](apps/web/components/SiapOffline.jsx)) menyiapkan HP secara manual dan menampilkan kesiapan offline
- **Kembali dari WhatsApp** — bila HP menutup halaman saat WhatsApp terbuka, panel WhatsApp di Cetak Rapor, Presensi, dan Jurnal muncul lagi beserta pilihan terakhir ([pulihHalaman.js](apps/web/app/lib/pulihHalaman.js), sessionStorage per tab); hilang setelah **Selesai & Tutup**
- **Pengaturan Sekolah** — profil sekolah, logo resmi, tanda tangan, serta API key & model untuk provider AI serta konfigurasi WhatsApp (diisi di halaman Pengaturan, tersimpan terenkripsi)
- **Panduan** — menu Panduan (Akun & Sistem) berisi langkah singkat per peran: mulai di sini, guru, wali kelas, admin & kepala sekolah, orang tua & siswa; bisa dicari, tiap bagian menautkan ke halamannya, dan bisa dicetak. Isinya di [isiPanduan.js](apps/web/app/dashboard/panduan/isiPanduan.js); perbarui bila alur halaman berubah
- **Ekspor** — tabel ke PDF (jsPDF) dan Excel (SheetJS)

## Prasyarat

- [Docker](https://www.docker.com/) & Docker Compose, **atau** untuk jalan lokal tanpa Docker:
  - Node.js 20+
  - PHP 8.3 + Composer (ekstensi `pdo_pgsql`)
  - Python 3.11+
  - PostgreSQL 16 dan Redis 7

## Menjalankan dengan Docker

1. Siapkan file environment:

   ```bash
   cp services/core-api/.env.example services/core-api/.env
   touch services/ai-engine/.env
   # Kata sandi database (acak, panjang) dan token tunnel; file ini tidak masuk git
   echo "DB_PASSWORD=<kata-sandi-acak>" >> infra/.env
   ```

2. Ubah koneksi database di `services/core-api/.env` agar memakai PostgreSQL dari compose:

   ```env
   DB_CONNECTION=pgsql
   DB_HOST=db
   DB_PORT=5432
   DB_DATABASE=school_platform
   DB_USERNAME=school_admin
   # DB_PASSWORD diambil dari infra/.env oleh docker compose

   REDIS_HOST=redis
   APP_ENV=production
   APP_DEBUG=false
   ```

3. Jalankan semua layanan:

   ```bash
   cd infra
   docker compose up -d --build
   ```

4. Inisialisasi backend (sekali saja). Dependensi Composer dipasang otomatis saat container start (hanya bila `composer.lock` berubah):

   ```bash
   docker compose exec core-api php artisan key:generate
   docker compose exec core-api php artisan migrate --seed --force
   docker compose exec core-api php artisan storage:link
   ```

5. Buka aplikasi:
   - Web: http://localhost:3000 (build produksi, sama dengan situs publik)
   - API: http://localhost:8000/api (langsung), atau http://localhost:3000/api lewat proxy web
   - AI Engine (opsional, mati bawaan; `docker compose --profile ai-engine up -d ai-engine`): http://localhost:8001/api/health/

## Mengedit dan menerbitkan

Situs publik (`web`) memakai build produksi, sehingga perubahan kode tidak langsung terlihat oleh pengguna.
Alurnya dua jalur:

1. Nyalakan jalur kerja (sekali, lalu biarkan selama mengedit):

   ```bash
   cd infra
   docker compose --profile dev up -d web-dev     # http://localhost:3001, perubahan langsung terlihat
   ```

2. Edit kode dan cek hasilnya di http://localhost:3001. API dan database yang dipakai sama dengan situs publik.
3. Bila sudah benar, terbitkan ke situs publik (tes backend, build web, muat ulang API & scheduler, ±2–3 menit):

   ```bash
   sh infra/terbitkan.sh            # atau: sh infra/terbitkan.sh --cepat (tanpa tes)
   ```

4. Matikan jalur kerja bila tidak dipakai: `docker compose stop web-dev`.

Perubahan kode PHP langsung berlaku di API (opcache memeriksa file tiap 2 detik); perubahan `.env` core-api
perlu `terbitkan.sh` atau restart `core-api`. Karena `APP_ENV=production`, migrasi dijalankan dengan
`php artisan migrate --force` setelah backup. Detail error tidak tampil di layar; bacalah di
`services/core-api/storage/logs/laravel-<tanggal>.log` (disimpan 30 hari).

## Menjalankan secara lokal (tanpa Docker)

### Core API (Laravel)

```bash
cd services/core-api
cp .env.example .env        # sesuaikan DB_* dengan database lokal Anda
composer install
php artisan key:generate
php artisan migrate --seed
php artisan storage:link
php artisan serve --port=8000
```

### Web (Next.js)

```bash
cd apps/web
npm install
npm run dev                 # http://localhost:3000
```

> Browser memanggil API lewat `/api` di domain web; Next.js meneruskan `/api/*` dan `/storage/*` ke core-api
> ([apps/web/next.config.mjs](apps/web/next.config.mjs)). Karena itu aplikasi tetap berjalan lewat tunnel, domain sekolah,
> atau HP guru tanpa membuka port API. Alamat core-api dari sisi server diatur dengan `API_INTERNAL_URL`
> (bawaan `http://localhost:8000`; di Docker `http://core-api:8000`). Isi `NEXT_PUBLIC_API_URL` hanya bila API
> sengaja dipasang di domain lain ([apps/web/app/lib/config.js](apps/web/app/lib/config.js)).

### AI Engine (Django)

```bash
cd services/ai-engine
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
DJANGO_DEBUG=1 python manage.py runserver 8001   # tanpa DJANGO_DEBUG=1 wajib isi DJANGO_SECRET_KEY
```

## Akses publik (Cloudflare Tunnel)

Aplikasi dibuka dari internet lewat Cloudflare named tunnel di **https://web.saprapor.com**, tanpa membuka port
di router. Konektornya adalah layanan `cloudflared` di [infra/docker-compose.yml](infra/docker-compose.yml)
(container `school_cloudflared`, `restart: unless-stopped`).

1. Di dashboard Cloudflare Zero Trust → Networks → Tunnels, buat tunnel lalu salin tokennya (bagian setelah
   `--token` pada perintah `docker run` yang ditampilkan Cloudflare).
2. Simpan token di `infra/.env` (diabaikan git, jangan di-commit):

   ```env
   CLOUDFLARE_TUNNEL_TOKEN=eyJ...
   ```

3. Jalankan `docker compose up -d cloudflared` dari folder `infra`. Jangan jalankan juga perintah `docker run`
   dari Cloudflare, karena akan membuat konektor ganda.
4. Tambahkan **Public Hostname** di tunnel tersebut: domain `web.saprapor.com`, service **HTTP** ke `web:3000`
   (nama layanan di jaringan Docker; `host.docker.internal:3000` juga bisa).
5. Tunnel diarahkan ke `web` (build produksi). Bila suatu saat tunnel diarahkan ke `web-dev`, domainnya harus
   terdaftar di `allowedDevOrigins` ([apps/web/next.config.mjs](apps/web/next.config.mjs)); tanpa itu Next.js
   mode dev memblokir aset JavaScript dan halaman tertahan di "Redirecting...".

Cek koneksi dengan `docker logs school_cloudflared`: harus ada 4 baris `Registered tunnel connection` dan baris
`Updated to new configuration` yang memuat hostname tadi.

## Keamanan akses publik

Aplikasi bisa dibuka dari internet lewat tunnel cloudflared, jadi beberapa pengaman dipasang:

- **Port Docker hanya untuk komputer host.** Database, Redis, core-api, dan AI engine terikat ke `127.0.0.1`.
  Web juga terikat ke `127.0.0.1` secara bawaan; perangkat lain memakai alamat tunnel (HTTPS). Untuk membuka
  web ke jaringan lokal (HTTP tanpa enkripsi), jalankan `WEB_BIND=0.0.0.0 docker compose up -d web`.
- **HTTPS saja.** Akses `http://` lewat Cloudflare dialihkan ke `https://` ([apps/web/proxy.js](apps/web/proxy.js)),
  dan semua respons membawa header HSTS, `X-Frame-Options`, `X-Content-Type-Options`, serta `Referrer-Policy`.
- **IP asli pengguna.** Laravel memercayai `X-Forwarded-For` hanya dari jaringan privat (proxy Next.js dan
  cloudflared), diatur dengan `TRUSTED_PROXIES` di `.env` core-api.
- **Batas percobaan login.** Gagal 5 kali per menit per akun+IP, atau 20 kali per 15 menit per akun dari IP
  mana pun, membuat login akun itu ditahan sementara. Ada juga batas 30 permintaan login per menit per IP.
  Ganti kata sandi dibatasi 10 kali per menit.
- **Peringatan login gagal.** Bila satu akun gagal login 10 kali dalam 15 menit, admin menerima WA otomatis
  (nomor di Pengaturan → Nomor WA Admin; perlu Fonnte aktif), paling banyak sekali per jam per akun.
  Percobaan berulang juga muncul di Pusat Notifikasi admin.
- **Batas laju seluruh API**: 300 permintaan per menit per akun (per IP bila belum login).
- **Token login berlaku 7 hari** (`SANCTUM_EXPIRATION`, dalam menit; `0` = tanpa batas). Token kedaluwarsa
  dibersihkan saat pengguna login.
- **CORS** hanya untuk origin di `CORS_ALLOWED_ORIGINS` (bawaan `http://localhost:3000`). Frontend sendiri
  memakai domain yang sama sehingga tidak bergantung pada CORS.

- **Mode produksi**: `APP_ENV=production`, `APP_DEBUG=false` (error tidak menampilkan detail kode), web memakai
  `next build` + `next start`. Kata sandi database ada di `infra/.env`, bukan di repo.
- **Pemantau uptime**: `GET /api/health` menjawab `{"status":"ok"}` bila API dan database hidup (503 bila
  database tidak terjangkau). Daftarkan `https://web.saprapor.com/api/health` di layanan pemantau seperti
  UptimeRobot (gratis, cek tiap 5 menit) agar ada pemberitahuan saat situs mati. Container `core-api` juga
  memakai endpoint ini sebagai healthcheck Docker.

## Backup data

Service `db-backup` (lihat [infra/backup/backup.sh](infra/backup/backup.sh)) membuat backup harian ke folder
`backups/` di root repo (di luar container, tidak ikut git):

- `backups/harian/db_<tanggal>_<jam>.dump.gpg`: isi database (format `pg_dump -Fc`), diperiksa bisa dibuka dan dibaca sebelum disimpan
- `backups/harian/storage_<tanggal>_<jam>.tar.gz.gpg`: file unggahan (tanda tangan, logo sekolah, lampiran jadwal/jurnal)
- `backups/bulanan/`: salinan pertama tiap bulan

**Enkripsi.** Semua backup dienkripsi GPG (AES-256, isinya diperiksa utuh saat dibuka) dengan kata sandi
`BACKUP_KUNCI` di `infra/.env` (lihat [infra/backup/kunci.sh](infra/backup/kunci.sh)). Tanpa kata sandi itu, backup
tidak dibuat sama sekali, dan backup yang ada tidak bisa dibuka. **Simpan salinan kata sandinya di luar laptop**
(pengelola sandi atau kertas di tempat aman): bila laptop hilang, backup di Google Drive hanya bisa dipulihkan
dengan kata sandi itu. Membuat kata sandi baru: `openssl rand -base64 48`. Bila kata sandi diganti, backup lama tetap
perlu kata sandi lama untuk dibuka. Backup lama tanpa enkripsi dienkripsi dengan `sh /backup/enkripsi-lama.sh`.

Backup dibuat sekali sehari begitu lewat jam 01.00. Bila komputer mati pada jam itu, backup dibuat saat komputer
menyala lagi. Backup harian disimpan 14 hari, bulanan 12 bulan. Semua bisa diatur di `infra/.env`:

| Variabel             | Bawaan          | Arti                                                         |
|----------------------|-----------------|--------------------------------------------------------------|
| `BACKUP_DIR`         | `../backups`    | Folder tujuan; sebaiknya disk lain atau folder Google Drive/OneDrive |
| `BACKUP_HOUR`        | `1`             | Jam paling awal backup harian dibuat                         |
| `BACKUP_KEEP_DAYS`   | `14`            | Lama backup harian disimpan (hari)                           |
| `BACKUP_KEEP_MONTHS` | `12`            | Lama backup bulanan disimpan (bulan)                         |
| `BACKUP_TZ`          | `Asia/Jayapura` | Zona waktu penamaan dan jadwal                               |
| `BACKUP_SALINAN_DIR` | (kosong)        | Salinan kedua opsional, mis. flashdisk (Google Drive cukup lewat cara di bawah) |
| `BACKUP_SALINAN_KEEP`| `7`             | Jumlah backup terakhir yang disimpan di salinan kedua        |
| `BACKUP_KUNCI`       | (wajib)         | Kata sandi enkripsi backup; tanpa ini tidak ada backup yang dibuat |

```bash
cd infra
docker compose logs db-backup                                   # riwayat backup
docker compose exec db-backup sh /backup/backup.sh sekarang     # backup manual saat ini juga
docker compose exec db-backup sh /backup/restore.sh             # daftar backup yang tersedia
docker compose exec db-backup sh /backup/uji-restore.sh         # uji pulihkan backup terbaru ke database sementara
docker compose exec db-backup sh /backup/restore.sh /backups/harian/db_2026-11-02_0100.dump.gpg YA
```

**Salinan di luar laptop (Google Drive).** Folder `backups/` disinkronkan ke Google Drive lewat Google Drive
for Desktop dalam mode *Stream files* (isi Drive tidak diunduh ke laptop): Preferences → **My Computer** →
**Add folder** → pilih folder `backups` → **Sync with Google Drive**. Hasilnya tampil di drive.google.com bagian
**Computers**. Backup yang dihapus karena lewat masa simpan ikut terhapus di Drive (masih ada di Sampah 30 hari).

Restore menimpa seluruh database, jadi kondisi saat itu dibackup dulu secara otomatis, dan pemulihan berjalan
dalam satu transaksi. File unggahan dipulihkan dengan membuka arsipnya langsung ke `services/core-api/storage/app/`
(dari Git Bash di folder `infra/`; hasil yang sudah dibuka sengaja tidak ditulis ke `backups/` yang tersinkron ke Drive):

```bash
docker compose exec -T db-backup sh /backup/buka.sh /backups/harian/storage_<tanggal>.tar.gz.gpg \
  | tar -xzf - -C ../services/core-api/storage/app
```

## Akun default

Setelah `php artisan migrate --seed`, tersedia akun admin (akun peran lain dibuat admin lewat Manajemen Pengguna):

| Email               | Password      |
|---------------------|---------------|
| `admin@sekolah.com` | `password123` |

Seeder bersifat idempoten, jadi `php artisan db:seed` aman dijalankan ulang. **Segera ganti kata sandi ini**
lewat menu Akun setelah login pertama, karena kata sandi bawaan tercantum di repo.

## Endpoint API

Base URL: `/api` di domain web (proxy ke core-api), atau `http://localhost:8000/api` langsung

| Method | Endpoint | Keterangan | Peran | Auth |
|---|---|---|---|---|
| POST | `/login` | Login (throttle 20/menit), mengembalikan token | – | – |
| GET | `/health` | Status API dan database untuk pemantau uptime | – | – |
| GET | `/signature/{filename}` | Gambar tanda tangan untuk dokumen cetak (throttle 120/menit; siswa/ortu ditolak) | staf | ✔ |
| GET | `/sekolah-publik` | Identitas sekolah untuk beranda publik (throttle 60/menit) | – | – |
| GET | `/spmb/info` | SPMB publik: info gelombang yang dibuka | – | – |
| POST | `/spmb/daftar`, `/spmb/status`, `/spmb/berkas`, `/spmb/ajukan-ulang`, `/spmb/daftar-ulang` · PUT `/spmb/data` | SPMB publik: daftar, cek status, perbaiki data, unggah berkas, ajukan ulang, daftar ulang (nomor + kode akses; throttle) | – | – |
| GET | `/pengumuman-publik` | Pengumuman sasaran Semua yang ditandai tampil di beranda publik: hanya judul, tanggal, ringkasan (throttle 60/menit) | – | – |
| GET | `/verifikasi-surat/{kode}` | Verifikasi keaslian surat keluar dari kode tercetak (throttle 30/menit) | – | – |
| GET | `/verifikasi-tte/{kode}` | Verifikasi tanda tangan elektronik dari kode/QR: penanda tangan, jabatan, dokumen, waktu, stempel, status sah/dicabut (throttle 30/menit) | – | – |
| GET | `/verifikasi-rapor/{kode}` | Verifikasi keaslian rapor resmi dari kode QR tercetak; nilai dan keputusan hanya bila `?inisial=` (dua huruf awal nama siswa) cocok (throttle 30/menit) | – | – |
| GET | `/administrasi` | Ringkasan submodul Administrasi untuk akun ini | staf, operator (yang punya submodul) | ✔ |
| GET | `/administrasi/operator`, `/administrasi/kandidat` | Daftar operator submodul / kandidat yang bisa ditunjuk | admin, kepsek | ✔ |
| POST/PUT/DELETE | `/administrasi/operator[/{id}]` | Tunjuk, ubah, cabut operator submodul | kepsek | ✔ |
| GET/POST/PUT/DELETE | `/administrasi/spmb/*` | SPMB: pilihan, gelombang berjalur (+ umumkan), pendaftar (detail, ubah, verifikasi, hasil, selesaikan, kode baru, berkas); jalur pindahan: setujui (surat terbit), tolak-pindahan, surat | admin, kepsek, operator SPMB | ✔ |
| GET/POST/PUT/DELETE | `/administrasi/keuangan/*` | Keuangan: ringkasan, jenis biaya, beasiswa, tagihan, pembayaran + kuitansi, tunggakan, pengingat, kas, tujuan bayar | admin, kepsek, operator KEUANGAN | ✔ |
| GET/POST/PUT/DELETE | `/administrasi/surat/*` | Surat & Arsip: pengaturan, templat, surat keluar (ajukan/terbitkan/tandatangani/batal), surat masuk + disposisi, arsip | admin, kepsek, operator SURAT | ✔ |
| GET/POST/PUT/DELETE | `/administrasi/mutasi/*` | Mutasi Siswa: pilihan, mutasi masuk (ringkasan siswa pindahan), daftar, cari siswa, pengajuan (ubah/hapus), pengaturan, berkas (unggah/periksa/lihat/hapus), perbaikan, verifikasi, setujui/tolak/batal, selesaikan, cetak, surat persetujuan | admin, kepsek, operator MUTASI | ✔ |
| GET/POST/PUT | `/administrasi/inventaris/*` | Inventaris: ringkasan, barang (periksa/hapus), peminjaman, stok + mutasi, pengadaan (putuskan/selesaikan) | admin, kepsek, operator INVENTARIS | ✔ |
| GET/POST | `/disposisi`, `/disposisi/{id}/baca`, `/disposisi/{id}/selesai`, `/disposisi/{id}/berkas` | Disposisi surat untuk penerimanya | admin, kepsek, guru, operator | ✔ |
| GET/POST/PUT/DELETE | `/perpustakaan/*` | Perpustakaan: pilihan, ringkasan, buku (impor Excel, sampul, aktif), eksemplar, label QR, pindai, peminjam, pinjam/kembali/perpanjang/hilang, laporan, aturan, kelas, `saya`; hak petugas/wali/guru dicek di controller | admin, kepsek, guru, operator | ✔ |
| GET/POST/PUT | `/perpustakaan/literasi/*` | Literasi: pilihan, rekap per siswa, jurnal membaca, periksa jurnal, target buku per kelas | admin, kepsek, guru (wali kelas), operator | ✔ |
| GET/POST/PUT/DELETE | `/bimbingan/*` | Bimbingan & Konseling: pilihan, siswa, kasus (CRUD), sesi konseling, panggilan orang tua, rekap; hak dicek di `BimbinganService` | admin, kepsek, guru (wali kelas), operator BIMBINGAN | ✔ |
| GET/POST/PUT/DELETE | `/uks/*` | UKS: pilihan, cari siswa, kunjungan (CRUD, kabari WA, presensi Sakit), profil kesehatan (simpan, periksa, hapus), rincian siswa, rekap bulanan, pemeriksaan berkala (lembar per kelas, hapus), rekap skrining, obat P3K (CRUD, mutasi, riwayat); hak dicek di `UksService` | admin, kepsek, guru, operator UKS | ✔ |
| GET | `/portal/tagihan` | Tagihan anak (portal) | siswa, ortu | ✔ |
| GET/POST | `/perangkat-ajar/tema/high-level` | High Level bersama Peta Tema dan Materi: daftar / tambah | staf | ✔ |
| GET | `/perangkat-ajar/tema/keselarasan-nasional` | Laporan keselarasan PBPM ↔ kurikulum nasional per kelas × semester (`id_periode`, `id_kelas`) | staf | ✔ |
| GET | `/me`, `/user` | Data user yang sedang login | semua peran | ✔ |
| POST | `/akun/password` | Ganti password sendiri | semua peran | ✔ |
| POST | `/logout` | Logout | semua peran | ✔ |
| POST | `/log-aktivitas/event` | Catat tindakan di browser (buka halaman, ekspor, cetak, chat WA, salin) | semua peran | ✔ |
| GET | `/log-aktivitas` | Daftar log (filter `dari`, `sampai`, `kategori`, `aksi`, `modul`, `user_id`, `status`, `q`; paginasi) | staf (guru: miliknya) | ✔ |
| GET | `/log-aktivitas/ringkasan` | Statistik: per kategori, per hari, per jam, pengguna & modul teratas | staf (guru: miliknya) | ✔ |
| GET | `/log-aktivitas/opsi` | Pilihan filter (pengguna, modul, aksi) | staf | ✔ |
| GET | `/log-aktivitas/{id}` | Detail log beserta perubahan data sebelum/sesudah | staf (guru: miliknya) | ✔ |
| GET | `/notifikasi` | Notifikasi Perlu Tindakan sesuai peran (+ jumlah belum dibaca & mendesak) | semua peran | ✔ |
| GET | `/diagnostik/kognitif` | Nilai diagnostik kelas (+ nilai per indikator) untuk pengelompokan | staf | ✔ |
| GET/PUT | `/diagnostik/nonkognitif` | Diagnostik non-kognitif kelas per semester (ubah: wali kelas/pengelola) | staf | ✔ |
| POST | `/notifikasi/baca` | Tandai dibaca (`kunci[]`, atau semua bila kosong) | semua peran | ✔ |
| GET | `/settings` | Ambil pengaturan sekolah | semua peran | ✔ |
| GET | `/portal/anak` | Data anak (portal); juga dipakai sebagai dashboard pribadi siswa oleh admin, kepsek, dan wali kelas | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/rapor` | Rapor anak (portal) + `remedial` (rencana tindak lanjut & hasil) + `jadwal_pekan` (jadwal kelas 7 hari ke depan); dibuka juga untuk dashboard pribadi siswa | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/logo-sekolah` | Logo resmi sekolah (404 bila belum diunggah) | – | – |
| POST | `/settings` | Simpan pengaturan sekolah | admin | ✔ |
| POST/PUT/DELETE | `/students, /teachers, /classes, /subjects, /periodes, /kategori-penilaian` | Tambah/ubah/hapus data master | admin | ✔ |
| PUT/DELETE | `/mbk/{id}` | Ubah/hapus aktivitas | admin | ✔ |
| POST | `/mbk` | Tambah aktivitas (`jenis_asesmen`: DIAGNOSTIK/FORMATIF/SUMATIF) | admin, guru | ✔ |
| POST/PUT | `/materi` | Tambah/ubah materi beserta daftar `indikator` (guru hanya mapel yang diampu) | admin, guru | ✔ |
| GET · POST/PUT | `/indikator` | Daftar (staf) · tambah/ubah (admin, guru) indikator (IKTP) suatu materi | staf | ✔ |
| DELETE | `/indikator/{id}` | Hapus indikator yang belum pernah dipakai menilai | admin | ✔ |
| DELETE | `/materi/{id}` | Hapus materi | admin | ✔ |
| GET/POST/PUT/DELETE | `/users, /users/{id}` | Kelola akun pengguna | admin | ✔ |
| POST | `/users/generate` | Buat akun massal | admin | ✔ |
| POST | `/users/{id}/reset-password` | Reset password pengguna | admin | ✔ |
| GET/POST | `/users/{id}/akses-wa` | Info / siapkan pesan akses WhatsApp (jam efektif 07:30–12:00 WIT, kata sandi dicocokkan atau `tetapkan`; POST throttle 20/menit) | admin | ✔ |
| POST | `/akses-wa/{id}/tindakan` | Catat pesan akses disalin / dibuka di WhatsApp | admin | ✔ |
| GET | `/akses-wa/riwayat` | Riwayat kirim akses (tanpa kata sandi) beserta status jam kirim | admin | ✔ |
| GET | `/students/master-data` | Data referensi untuk form siswa | staf | ✔ |
| GET | `/keluarga` | Orang tua & wali beserta anak, akun portal, daftar pekerjaan dan siswa | admin, kepsek | ✔ |
| POST/PUT/DELETE | `/keluarga/{ortu\|wali}[/{id}]` | Tambah/ubah/hapus data keluarga dan anaknya (`anak`: daftar `id_siswa`); hapus ditolak bila ada akun portal | admin | ✔ |
| GET | `/students, /teachers, /classes, /subjects, /periodes, /kategori-penilaian, /mbk, /materi` | Daftar data master | staf | ✔ |
| GET | `/materi/by-context` | Materi berdasarkan konteks | staf | ✔ |
| POST | `/materi/rujukan-tp` | Daftar TP dari bahan ajar yang ada (tanpa AI) untuk form Materi | admin, guru | ✔ |
| POST | `/materi/asisten-ai` | Asisten Materi AI: usulan TP, IKTP, dan bobot STNKM (throttle 20/menit) | admin, guru | ✔ |
| PUT | `/classes/{id}/aktif-semester` | Tandai rombel aktif/nonaktif untuk semester aktif | admin | ✔ |
| PUT | `/periodes/{id}/kunci` | Kunci/buka kunci semester (semester aktif tidak bisa dikunci) | admin | ✔ |
| GET/POST | `/semester/tutup` | Tutup Semester: periksa kelengkapan / pindah semester, salin, terapkan kenaikan, kunci | admin | ✔ |
| GET/POST | `/gladi-semester` | Riwayat gladi + usulan semester tujuan / antrekan gladi baru (`tanggal_mulai`, `tanggal_selesai`, `salin_jadwal`) | admin, kepsek | ✔ |
| GET | `/gladi-semester/{id}` | Rincian gladi: potret, semua pemeriksaan & tindak lanjut, pengesahan | admin, kepsek | ✔ |
| PATCH | `/gladi-semester/{id}/item/{item}` | Tandai temuan sudah/belum dibenahi beserta catatan | admin, kepsek | ✔ |
| POST | `/gladi-semester/{id}/sahkan` | Kepala sekolah mengesahkan berita acara gladi dengan PIN | kepsek | ✔ |
| GET | `/pengampu` | Pembagian mengajar per semester (`id_periode`) | admin, kepsek | ✔ |
| PUT | `/pengampu` | Simpan pembagian mengajar (sel kosong = guru bawaan mapel) | admin | ✔ |
| GET | `/pengampu/saya` | Mapel & rombel yang diampu guru akun ini | staf | ✔ |
| GET/PUT | `/kenaikan` | Usulan & keputusan kenaikan kelas satu rombel (semester Genap) | admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/kenaikan/sahkan` | Sahkan / batalkan pengesahan keputusan satu rombel | admin, kepsek | ✔ |
| GET | `/pantauan-kenaikan` | Pantauan kenaikan sepanjang tahun: tingkat risiko, perkiraan target, tindak lanjut | admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/pantauan-kenaikan/tindak` | Catat tindak lanjut pantauan kenaikan | admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/analitik/lintas-semester` | Analitik lintas semester: TP lemah antarangkatan, kesenjangan kelas, siswa menurun | admin, kepsek, guru (mapel diampu) | ✔ |
| GET | `/analitik/stes-aset` | Heatmap STES × Aset satu kelas & semester: cakupan materi/IKTP dan capaian poin STNKM per sel (guru: kelas diampu & binaan) | admin, kepsek, guru | ✔ |
| GET | `/analitik/peta-pengetahuan` | Peta Pengetahuan: pohon filosofi → tema → cabang → materi → IKTP dengan ketuntasan berjenjang (guru: kelas diampu & binaan) | admin, kepsek, guru | ✔ |
| GET | `/filosofi` | Filosofi Lembaga dan sakelar tampil di beranda | admin, kepsek, guru | ✔ |
| PUT | `/filosofi` | Ubah Filosofi Lembaga dan sakelar beranda | admin, kepsek | ✔ |
| GET | `/atlas-papua` | Atlas Papua: pohon wilayah provinsi → kabupaten → distrik beserta isi atlas, materi bertanda Aset, dan jumlah siswa per suku (< 5 disamarkan) | admin, kepsek, guru | ✔ |
| GET | `/atlas-papua/pilihan` | Pilihan formulir atlas: suku dari data induk, materi bertanda Aset dan Peta Tema semester aktif | admin, kepsek, guru | ✔ |
| PUT | `/atlas-papua/{kode}` | Simpan isi atlas satu wilayah (suku, bahasa, potensi alam, budaya, tautan materi/tema) | admin, kepsek | ✔ |
| POST | `/analitik/saran-tp` | Saran pembelajaran ulang dari AI untuk TP lemah (throttle 10/menit) | admin, kepsek, guru | ✔ |
| GET/PUT | `/pemetaan-rombel` | Siswa yang menunggu rombel per tingkat / tempatkan ke rombel | admin, kepsek | ✔ |
| GET | `/siswa/{id}/rekam-jejak` | Rekam jejak lintas semester (+ `/nilai`, `/jurnal` per `id_periode`) | admin, kepsek, wali kelas, siswa/ortu sendiri | ✔ |
| GET | `/siswa/{id}/portofolio` | Karya portofolio siswa (siswa/ortu hanya anaknya) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portofolio/kelas` | Karya satu kelas, termasuk yang menunggu tinjauan | admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/portofolio` | Unggah karya foto/video, untuk satu atau beberapa siswa (throttle 40/menit; staf langsung disetujui, siswa/ortu menunggu tinjauan) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| PUT/DELETE | `/portofolio/{id}` | Ubah / hapus karya | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/portofolio/{id}/tinjau` | Setujui/tolak karya unggahan siswa/orang tua | admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/berkas-privat/{path}` | Berkas siswa privat (rekaman ujian, lembar jawaban, lampiran catatan & jurnal) lewat tautan bertanda tangan (throttle 600/menit) | – | – |
| GET | `/portofolio/{id}/berkas` | Berkas karya lewat tautan bertanda tangan (throttle 600/menit) | – | – |
| GET | `/tugas/{id}/lampiran/{n}/berkas` | Lampiran tugas lewat tautan bertanda tangan (throttle 600/menit) | – | – |
| GET | `/tugas-kiriman/{id}/berkas/{n}` | Berkas kiriman tugas lewat tautan bertanda tangan (throttle 600/menit) | – | – |
| GET | `/panduan/kerja` | Peta kerja guru: progres alur kerja semester (admin/kepsek memilih guru) | semua peran | ✔ |
| POST | `/perangkat-ajar/tema/{id}/pola-ai` | Rekomendasi AI untuk hari kosong pola mingguan Peta Tema | staf | ✔ |
| POST | `/perangkat-ajar/tema/{id}/slot` | Atur slot pola jadwal Peta Tema | staf | ✔ |
| POST | `/perangkat-ajar/tema/{id}/tetapkan`, `/buka-kunci` | Tetapkan Peta Tema oleh kepala sekolah / buka kuncinya | kepsek | ✔ |
| GET/POST | `/perangkat-ajar/tema/{id}/jadwal` | Pratinjau / buat sesi Jadwal kelas dari Peta Tema | staf | ✔ |
| GET | `/perangkat-ajar/tema/{id}/cek` | Cek kelengkapan & konflik Peta Tema | staf | ✔ |
| GET | `/perangkat-ajar/cp/dokumen/{id}/bagian` | Bagian dokumen Pustaka untuk mengisi CP | staf | ✔ |
| POST | `/perangkat-ajar/cp/dari-dokumen` | Isi CP dari dokumen Pustaka dengan AI (throttle 10/menit) | staf | ✔ |
| GET | `/dashboard` | Data dasbor analitik | staf | ✔ |
| GET | `/nilai/filters` | Opsi filter input nilai | staf | ✔ |
| GET | `/nilai/materi` | Materi berdasarkan konteks filter | staf | ✔ |
| GET | `/nilai/students` | Daftar siswa beserta nilainya | staf | ✔ |
| GET | `/nilai` | Daftar nilai | staf | ✔ |
| GET | `/nilai/remedial` | Daftar siswa remedial | staf | ✔ |
| GET | `/nilai/ringkasan` | Ringkasan penilaian terakhir & penguasaan per materi/indikator | staf | ✔ |
| POST | `/nilai/batch` | Simpan nilai secara batch (nilai per indikator; `poin_indikator` {IND: {S,T,N,K,M}} untuk STNKM manual per IKTP) | staf | ✔ |
| POST | `/nilai/pindah-lembar` | Pindahkan satu lembar nilai ke materi/jenis/tanggal lain (`pratinjau`, `timpa`; 409 bila bentrok) | staf | ✔ |
| DELETE | `/nilai/{id}` | Hapus nilai | staf | ✔ |
| POST | `/remedial` | Tambah rencana tindak lanjut remedial | staf | ✔ |
| POST | `/remedial/notifikasi` | Susun pesan WA orang tua: rencana tindak lanjut atau hasil remedial | staf | ✔ |
| PUT/DELETE | `/remedial/{id}` | Ubah/hapus rencana remedial | staf | ✔ |
| GET | `/bank-soal` | Daftar soal (filter mapel/status/bentuk/level/cari/milik, per halaman) + jumlah per status | staf | ✔ |
| GET | `/bank-soal/referensi` | Mapel (guru: diampu), kelas, materi + TP, konstanta, penyedia AI | staf | ✔ |
| POST/PUT/DELETE | `/bank-soal`, `/bank-soal/{id}` | Tulis/ubah/hapus soal (isi & kunci divalidasi per bentuk) | staf | ✔ |
| POST | `/bank-soal/ajukan`, `/bank-soal/{id}/tarik` | Ajukan soal ke kepala sekolah / tarik pengajuan | staf | ✔ |
| POST | `/bank-soal/setujui`, `/bank-soal/revisi` | Setujui / kembalikan dengan catatan | kepsek | ✔ |
| POST | `/bank-soal/ai/draf` | Draf soal oleh AI untuk satu baris kisi-kisi atau satu TP (disimpan sebagai draf) | staf | ✔ |
| GET | `/bank-soal/cakupan` | Cakupan soal per TP (jumlah, bentuk, level, varian) | staf | ✔ |
| GET | `/bank-soal/kembar` | Deteksi soal kembar/duplikat | staf | ✔ |
| POST | `/bank-soal/{id}/varian` | Varian soal oleh AI (throttle 20/menit) | staf | ✔ |
| POST | `/bank-soal/ai/dari-riset` | Draf soal dari hasil riset Notebook (throttle 10/menit) | staf | ✔ |
| GET/POST/PUT/DELETE | `/stimulus`, `/stimulus/{id}` | Stimulus AKM bersama: satu bacaan/tabel dipakai beberapa soal (CBT Tahap B) | staf | ✔ |
| POST/DELETE | `/siswa/{id}/foto` | Simpan / hapus pas foto siswa (admin, kepsek, atau wali kelasnya) | staf | ✔ |
| GET | `/siswa/{id}/foto/asli` | Foto asli sebelum disunting | staf | ✔ |
| POST | `/siswa/{id}/foto/ai` | Pas foto dengan latar rapi oleh AI (throttle 10/menit) | staf | ✔ |
| GET | `/siswa/{id}/foto` | Tampilkan pas foto lewat tautan bertanda tangan (throttle 240/menit; dipakai gambar & cetak rapor) | – | – |
| GET | `/peringatan-dini` | Peringatan dini siswa berisiko (`id_kelas`, `id_siswa`): skor, tingkat, alasan, tindak lanjut | admin, kepsek, guru (wali kelas) | ✔ |
| GET/POST | `/peringatan-dini/{id}/riwayat`, `/peringatan-dini/{id}/tindak` | Riwayat / catat tindak lanjut peringatan dini | admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/hari-ini` | Ringkasan hari ini untuk mode HP: sesi, presensi kelas binaan, pengingat | staf | ✔ |
| GET | `/cari` | Pencarian global (`q` min. 2 huruf; throttle 120/menit), hasil sesuai hak akses | staf | ✔ |
| GET | `/kartu-pelajar` | Data kartu pelajar berfoto + kode QR (`id_kelas`, `id_siswa[]`) | admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/verifikasi-siswa/{kode}` | Verifikasi kartu pelajar dari QR (throttle 30/menit) | – | – |
| GET | `/pesan` | Daftar utas pesan per siswa + jumlah belum dibaca | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET/POST | `/pesan/{id}` | Buka utas (menandai dibaca) / kirim pesan (throttle 30/menit) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET/POST/PUT/DELETE | `/portal/mutasi*` | Pindah sekolah: lihat & ajukan, ubah, unggah/hapus/lihat berkas, kirim ulang, batal, cetak permohonan/pernyataan & surat persetujuan | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/pekan` | Rapor berjalan pekanan (`minggu` 0 s.d. −26) + teks ringkas; staf mendapat tautan WhatsApp | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/portal/rapor/terima` | Orang tua/siswa menyatakan sudah menerima rapor terbit | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/pantauan-kenaikan` | Ringkasan pantauan kenaikan anak (portal) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/ekskul` | Ekstrakurikuler anak: keanggotaan, presensi, predikat | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/tugas` | Daftar tugas anak beserta status kiriman | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/portal/tugas/{id}/kirim` | Kumpulkan tugas: foto/PDF + jawaban (throttle 40/menit) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/literasi` · `/portal/literasi/buku` | Jurnal membaca anak dan pencarian judul katalog (throttle 120/menit) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| POST/PUT/DELETE | `/portal/literasi` · `/portal/literasi/{id}` | Simpan (throttle 40/menit) / ubah / hapus entri jurnal membaca | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/karakter` | Ringkasan poin karakter anak (catatan pembinaan sensitif tidak ditampilkan) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/portal/uks` | Profil kesehatan, pemeriksaan berkala, dan kunjungan UKS anak | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| POST | `/portal/uks/profil` | Simpan profil kesehatan anak oleh orang tua (throttle 20/menit) | siswa, ortu, admin, kepsek, guru (wali kelas) | ✔ |
| GET/POST | `/notebook`, `/notebook/catatan` | Notebook riset beberapa dokumen (pribadi per akun): daftar & buat; semua catatan sebagai bahan *Jadikan…* | staf | ✔ |
| GET/PUT/DELETE | `/notebook/{id}` | Detail, ubah, hapus notebook | staf | ✔ |
| POST | `/notebook/{id}/tanya` | Tanya-jawab lintas dokumen notebook (throttle 20/menit) | staf | ✔ |
| POST/PUT/DELETE | `/notebook/{id}/catatan`, `/notebook/{id}/catatan/{idCatatan}` | Simpan / ubah / hapus catatan notebook | staf | ✔ |
| POST | `/bank-soal/impor` | Pecah paket soal lama (teks/Word/PDF/foto) menjadi draf | staf | ✔ |
| POST | `/bank-soal/gambar` | Unggah gambar soal (PNG/JPG/WEBP, maks. 2MB) | staf | ✔ |
| GET | `/video-belajar/studio` | Pengaturan Studio Rakit Video: pembuat video, mesin render, merek sekolah | staf | ✔ |
| PUT | `/video-belajar/studio` | Tunjuk pembuat video & mesin (admin); merek sekolah (admin/pembuat) | admin, pembuat video | ✔ |
| POST | `/video-belajar/aset` | Unggah aset naskah: gambar (PNG/JPG/WebP ≤ 5 MB, penanda foto siswa & izin orang tua) atau musik (MP3/M4A/OGG/WAV ≤ 10 MB) | pembuat video, admin | ✔ |
| GET · PATCH | `/video-belajar/aset` · `/video-belajar/aset/{id}` | Daftar aset Studio; perbarui penanda foto siswa / izin orang tua | pembuat video, admin | ✔ |
| POST | `/video-belajar/papan-cerita` | Papan cerita AI → naskah Studio (adegan, teks, emoji, narasi, tata letak baku) | pembuat video | ✔ |
| POST | `/video-belajar/terapkan-gaya` | Terapkan gaya visual siap pakai (Ceria/Elegan/Formal/Modern) ke naskah Studio: font, latar hias, kamera, animasi teks, kartu kaca, palet | pembuat video | ✔ |
| GET | `/video-belajar/canva` | Status integrasi & sambungan Canva pengguna (pembuat video/admin) |
| POST/DELETE | `/video-belajar/canva/sambung` | Mulai OAuth Canva (mengembalikan URL izin) / putuskan akun Canva |
| GET | `/video-belajar/canva/kembali` | Callback OAuth Canva (tanpa login, dikenali lewat `state` sekali pakai) |
| GET | `/video-belajar/canva/desain` | Daftar/cari desain di akun Canva pengguna |
| POST | `/video-belajar/canva/impor` | Ekspor desain Canva (PNG/JPG, maks. 10 halaman) menjadi aset gambar Studio |
| GET | `/hari-libur` | Daftar hari libur (`?tahun=`, `?dari=&sampai=`) + `pekan` (hari sekolah Kaldik berlaku) + rentang `kaldik`, semua akun |
| POST/PUT/DELETE | `/hari-libur`, `/hari-libur/{id}` | Kelola hari libur (admin/kepsek); 409 bila tanggal di tahun ajaran yang punya Kaldik |
| GET | `/kaldik`, `/kaldik/{id}`, `/kaldik/{id}/versi/{n}` | Kalender Akademik: daftar & referensi kategori, salinan kerja + ringkasan minggu efektif + riwayat, isi versi | semua akun |
| POST/PUT/DELETE | `/kaldik`, `/kaldik/{id}`, `/kaldik/{id}/agenda`, `/kaldik-agenda/{id}` | Susun draf/revisi Kaldik dan agendanya | admin, kepsek |
| GET | `/kaldik/{id}/dampak` | Pratinjau dampak penetapan (libur baru, data di tanggal itu, minggu efektif sebelum→sesudah) | admin, kepsek |
| POST | `/kaldik/{id}/simulasi` | Pratinjau satu perubahan agenda tanpa menyimpan (geser/ubah rentang/tambah/hapus): minggu & hari efektif sebelum→sesudah, minggu yang berubah, tanggal jadi libur/kembali sekolah, data di tanggal itu | admin, kepsek |
| GET | `/kaldik/{id}/ekspor` | Data dokumen resmi Kaldik untuk ekspor PDF/XLSX/PNG: salinan kerja, atau `?versi=n` dengan kepala sekolah penetap yang dibekukan; ringkasan minggu lengkap | semua akun |
| GET | `/kaldik/berlaku` | Kaldik yang berlaku (`?tahun=`, bawaan tahun ajaran aktif) untuk portal & semua akun: isi versi terakhir + agenda mendatang | semua akun |
| GET | `/tte/saya` | Tanda tangan digital akun sendiri: bentuk, goresan, status PIN, identitas cetak, riwayat tanda tangan | kepsek, guru |
| PUT | `/tte/saya` | Ubah bentuk tanda tangan (`GORESAN` / `BLOK`) | kepsek, guru |
| POST | `/tte/saya/goresan` | Simpan goresan baru (data URL PNG dari papan gores; dicerminkan ke tanda tangan dokumen) | kepsek, guru |
| DELETE | `/tte/saya/goresan` | Hapus goresan | kepsek, guru |
| POST | `/tte/saya/pin` | Buat/ganti PIN tanda tangan 6 angka (`pin`, `pin_confirmation`, `sandi` login; throttle 10/menit) | kepsek, guru |
| POST | `/tte/saya/ekspor` | Tandatangani dokumen cetak/ekspor dengan PIN (`jenis`, `id_dokumen`, `judul`, `sidik` SHA-256, `jabatan` untuk guru; kepala sekolah selalu sebagai Kepala Sekolah berstempel; throttle 30/menit) | kepsek, guru |
| POST | `/tte/saya/cek-pin` | Coba PIN (dihitung untuk penguncian 5×/15 menit; throttle 20/menit) | kepsek, guru |
| GET | `/tte/kelola` | Status tanda tangan digital semua kepala sekolah & guru aktif + pengaturan stempel | admin, kepsek |
| POST | `/tte/kelola/{id}/reset-pin` | Reset PIN tanda tangan akun (lupa/terkunci) | admin, kepsek |
| PUT | `/tte/stempel` | Simpan cap sekolah: warna (`#rrggbb`) & teks lingkar bawah cap otomatis, `sumber` (`OTOMATIS`/`UNGGAH`), `gambar` (PNG data URL, latar sudah dihapus di peramban; disimpan privat lewat BerkasTtd), `aktif` (bubuhkan cap), `hapus_gambar` | admin, kepsek |
| POST | `/kaldik/{id}/salin` | Salin ke tahun ajaran berikutnya sebagai draf (tanggal sekolah digeser ke hari yang sama, libur tetap ikut, libur bergerak perlu dicek) | admin, kepsek |
| GET | `/kaldik/{id}/isi-tanggal` | Jumlah nilai, presensi, jurnal, sesi jadwal, sesi ujian per tanggal di rentang tahun ajaran (penanda kalender) | admin, kepsek |
| POST | `/kaldik/{id}/tetapkan` | Tetapkan versi baru (nomor SK, alasan revisi) lalu sinkron ke semester & hari libur | kepsek |
| POST | `/hari-libur/tandai-cek` | Tandai data libur satu tahun sudah dicocokkan dengan SKB resmi |
| GET | `/v1/templates`, `/v1/places` | API Render v1 (kunci API): daftar templat dan tempat peta terverifikasi |
| POST | `/v1/renders` | API Render v1: kirim Scene JSON → `job_id` (202) |
| GET | `/v1/renders/{id}` | API Render v1: status, peringatan, `video_url` bertanda tangan |
| GET | `/render-api`, `/render-api/tempat` | Admin: kunci API, riwayat render, tempat peta |
| POST/PATCH/DELETE | `/render-api/klien`, `/render-api/job/{id}`, `/render-api/tempat` | Admin: buat/nonaktifkan/hapus kunci, hapus job, kelola tempat peta |
| GET · POST · PUT · DELETE | `/video-belajar/templat-studio` | Templat naskah sekolah berkategori | pembuat video | ✔ |
| GET | `/dokumen-rujukan` | Daftar pustaka dokumen beserta izin (unggah, setujui, atur) | staf | ✔ |
| POST | `/dokumen-rujukan` | Unggah dokumen (berkas atau `url_tautan`); guru → DIAJUKAN | admin, kepsek, guru (bila diizinkan) | ✔ |
| POST | `/dokumen-rujukan/{id}/perbarui` · `/setujui` · `/tolak` · `/aktifkan` · `/baca-ulang` · `/analisis` | Versi baru, persetujuan kepala sekolah, nonaktifkan, baca ulang teks, analisis AI | staf (sesuai peran) | ✔ |
| PUT | `/dokumen-rujukan/pengaturan` | Izinkan semua guru mengunggah dokumen | admin | ✔ |
| POST | `/dokumen-rujukan/cari` | Uji bagian dokumen yang dibaca AI untuk suatu topik | staf | ✔ |
| GET/POST/DELETE | `/dokumen-rujukan/{id}/riset`, `/dokumen-rujukan/{id}/riset/{idRiset}` | Notebook AI: daftar hasil riset per jenis / buat riset (throttle 10/menit) / hapus | staf | ✔ |
| POST | `/dokumen-rujukan/{id}/tanya` | Notebook AI: tanya-jawab dengan kutipan bagian dokumen (throttle 20/menit) | staf | ✔ |
| GET | `/perangkat-ajar/referensi` | Pilihan formulir perangkat ajar (mapel diampu, kelas + fase, periode, materi & TP, profil lulusan) | staf | ✔ |
| GET | `/program-ajar/referensi`, `/program-ajar/promes`, `/program-ajar/prota` | Prota & Promes: pilihan formulir, matriks minggu, rencana tahunan | staf | ✔ |
| PUT | `/program-ajar/kalender/{id}` | Simpan minggu efektif/tidak efektif semester | admin, kepsek | ✔ |
| GET/POST/PUT/DELETE | `/perangkat-ajar/cp`, `/perangkat-ajar/cp/{id}` | Capaian Pembelajaran per mapel, fase, elemen | staf | ✔ |
| POST | `/perangkat-ajar/cp/pecah`, `/perangkat-ajar/cp/banyak` | AI memecah teks CP per elemen (pratinjau) / simpan banyak elemen | staf | ✔ |
| GET/POST/PUT/DELETE | `/perangkat-ajar/atp`, `/perangkat-ajar/atp/{id}` | ATP beserta barisnya (TP lama atau usulan) | staf | ✔ |
| POST | `/perangkat-ajar/atp/{id}/ai` | Draf baris ATP dari AI (tidak disimpan) | staf | ✔ |
| POST | `/perangkat-ajar/atp/{id}/ajukan`, `/tarik`, `/setujui`, `/revisi` | Alur persetujuan ATP (setujui/revisi: kepala sekolah) | staf | ✔ |
| GET/POST/PUT/DELETE | `/perangkat-ajar/modul`, `/perangkat-ajar/modul/{id}` | Modul ajar RPM (isi JSON, TP yang dicakup, paket soal asesmen) | staf | ✔ |
| GET/POST | `/video-belajar` | Pustaka video (saring status/mapel/kelas) / unggah multipart (`video`, `poster` data URL) | staf | ✔ |
| GET/POST/DELETE | `/video-belajar/{id}` | Detail & tempat dipakai / ubah (multipart, berkas pengganti opsional) / hapus | staf | ✔ |
| POST | `/video-belajar/{id}/ajukan`, `/setujui`, `/revisi` | Alur persetujuan video (setujui/revisi: kepala sekolah) | staf | ✔ |
| GET/POST/DELETE | `/video-belajar/tautan` | Tautan video ke modul ajar (per pertemuan) atau sesi jadwal | staf | ✔ |
| GET | `/video-belajar/suara` | Pilihan suara narasi & ketersediaannya (API key sudah diisi atau belum) | staf | ✔ |
| POST | `/video-belajar/templat`, `/video-belajar/{id}/render` | Buat video dari templat / ubah isian & render ulang (masuk antrean) | staf | ✔ |
| GET/POST | `/internal/render/berikut`, `/internal/render/suara`, `/internal/render/{id}/selesai`, `/internal/render/{id}/gagal` | Khusus layanan video-render (kunci `RENDER_SECRET`): ambil antrean, suara berbayar, lapor hasil | layanan | kunci |
| GET | `/portal/video` | Video disetujui untuk kelas anak | siswa, ortu | ✔ |
| GET | `/pemakaian` | Dasbor pemakaian: adopsi fitur, per guru, jejak kerja, hambatan, portal (`hari` 7–90) | admin, kepsek | ✔ |
| GET | `/dokumentasi` | Dokumentasi seluruh endpoint API (dibaca dari router) | admin | ✔ |
| GET | `/dokumentasi/openapi.json` | Spesifikasi OpenAPI 3.0 untuk Postman/Insomnia/Swagger | admin | ✔ |
| GET | `/dokumen-teknis` | Dokumen Teknis: bab (HTML + diagram SVG), daftar isi, statistik sistem, sampul (khusus admin, peninjau ditolak) | admin | ✔ |
| GET | `/dokumen-teknis/pdf` | Unduh PDF resmi Dokumen Teknis yang dicetak layanan video-render (khusus admin, dibatasi 6 permintaan/menit) | admin | ✔ |
| GET | `/jadwal/perangkat` | Perangkat ajar yang bisa ditautkan ke sesi (ATP, modul, CP, indikator, materi, bank soal, video) | staf | ✔ |
| GET | `/jadwal/rencana-hari` | Rencana sesi bermodul pada satu tanggal (opsional per kelas; guru: sesinya sendiri) | staf | ✔ |
| GET | `/jadwal/{id}/rencana` | Tujuan & langkah pertemuan modul untuk satu sesi | staf | ✔ |
| GET | `/perangkat-ajar/modul/{id}/paket` | Paket soal mapel/kelas untuk ditautkan sebagai asesmen akhir | staf | ✔ |
| POST | `/perangkat-ajar/modul/{id}/ai` | Draf isi modul dari AI dengan ringkasan data kelas (tidak disimpan) | staf | ✔ |
| POST | `/perangkat-ajar/modul/{id}/ajukan`, `/tarik`, `/setujui`, `/revisi` | Alur persetujuan modul ajar | staf | ✔ |
| POST | `/bank-soal/ai/gambar` | Gambar soal dari AI: ilustrasi (Gemini/OpenKey/OpenRouter, model opsional) atau diagram SVG | staf | ✔ |
| GET/POST/PUT/DELETE | `/kisi-kisi`, `/kisi-kisi/{id}` | Kisi-kisi beserta barisnya (dan soal per baris) | staf | ✔ |
| GET/POST/PUT/DELETE | `/paket-soal`, `/paket-soal/{id}` | Paket soal (naskah ujian) beserta butirnya | staf | ✔ |
| POST/PUT | `/paket-soal/{id}/butir` | Tambah soal disetujui / atur urutan & skor; DELETE `/paket-soal/{id}/butir/{idButir}` | staf | ✔ |
| POST | `/paket-soal/{id}/isi-kisi` | Isi paket dari baris kisi-kisi | staf | ✔ |
| GET/PUT | `/paket-soal/{id}/jawaban` | Lembar koreksi: siswa kelas + jawaban; simpan jawaban & skor guru beberapa siswa | staf | ✔ |
| GET/PUT | `/paket-soal/{id}/kartu-langsung` | Kartu Kelas langsung: HP guru mengirim keadaan pindaian (butir, jawaban per nomor siswa, tampilkan benar/salah), Layar Proyektor membacanya; cache sementara 3 jam | staf | ✔ |
| POST/DELETE | `/paket-soal/{id}/jawaban/{idSiswa}/foto` | Unggah / hapus foto lembar jawaban (maks. 4, 8MB) | staf | ✔ |
| POST | `/paket-soal/{id}/jawaban/{idSiswa}/baca` | AI membaca foto lembar jawaban (usulan, tidak disimpan) | staf | ✔ |
| GET/POST/PUT | `/penilaian-karya/rubrik` · `/rubrik/{id}` | Daftar / simpan rubrik STNKM (kriteria umum & spesifik, 4 level) | staf | ✔ |
| POST | `/penilaian-karya/rubrik/ai` | Draf rubrik dari AI berdasarkan mapel, kelas/fase, materi, TP & IKTP, jenis karya, deskripsi tugas | guru, kepsek, admin | ✔ |
| GET/POST/PUT/DELETE | `/penilaian-karya` · `/{id}` | Daftar, buat, rincian (anggota kelas + status), ubah, hapus penilaian karya | guru pengampu, kepsek, admin | ✔ |
| POST/GET/DELETE | `/penilaian-karya/{id}/siswa/{idSiswa}/foto[/{n}]` | Unggah (maks. 4), lihat, hapus foto karya (privat) | guru pengampu, kepsek, admin | ✔ |
| POST | `/penilaian-karya/{id}/siswa/{idSiswa}/baca` | Usulan AI dari foto: level per kriteria, alasan, transkrip, umpan balik | guru pengampu, kepsek, admin | ✔ |
| PUT | `/penilaian-karya/{id}/siswa/{idSiswa}` | Simpan level & umpan balik; `setujui` menghitung nilai & poin STNKM | guru pengampu, kepsek, admin | ✔ |
| POST | `/penilaian-karya/{id}/kirim` · `/{id}/siswa/{idSiswa}/portofolio` | Kirim nilai disetujui ke Input Nilai (STNKM manual) · simpan karya ke e-portofolio | guru pengampu, kepsek, admin | ✔ |
| GET/POST | `/tugas` | Daftar tugas yang boleh dikelola / buat tugas (kelas + mapel, tenggat, petunjuk) | guru pengampu/wali kelas, kepsek, admin | ✔ |
| GET/PUT/DELETE | `/tugas/{id}` | Rincian dengan kiriman siswa / ubah / hapus tugas | guru pengampu/wali kelas, kepsek, admin | ✔ |
| POST/DELETE | `/tugas/{id}/lampiran` · `/{id}/lampiran/{n}` | Unggah (throttle 60/menit) / hapus lampiran tugas | guru pengampu/wali kelas, kepsek, admin | ✔ |
| POST/DELETE/PUT | `/tugas/{id}/siswa/{idSiswa}/kelas` · `/{id}/siswa/{idSiswa}` | Tandai dikumpulkan di kelas (throttle 120/menit) · hapus kiriman · beri nilai + komentar atau kembalikan | guru pengampu/wali kelas, kepsek, admin | ✔ |
| POST | `/tugas/{id}/kirim` | Kirim nilai tugas ke Input Nilai | guru pengampu/wali kelas, kepsek, admin | ✔ |
| GET | `/tugas/beban` · `/tugas/rekap` | Kalender beban tugas per kelas · rekap per tugas dan per kelas | guru pengampu/wali kelas, kepsek, admin | ✔ |
| POST | `/tugas/{id}/siswa/{idSiswa}/ai` | Usulan nilai AI dari foto kiriman dengan rubrik STNKM (throttle 30/menit) | guru pengampu/wali kelas, kepsek, admin | ✔ |
| POST | `/tugas/{id}/notifikasi` | Pesan WA ke orang tua: belum mengumpulkan / nilai | guru pengampu/wali kelas, kepsek, admin | ✔ |
| GET/POST | `/ekskul` | Daftar ekstrakurikuler / buat ekskul (wajib/pilihan, pembina guru atau pelatih luar) | admin, kepsek, guru | ✔ |
| GET/PUT/DELETE | `/ekskul/{id}` | Rincian (anggota, pertemuan, nilai) / ubah / hapus ekskul | admin, kepsek, guru (hak isi dicek per ekskul) | ✔ |
| PUT | `/ekskul/{id}/anggota` · `/{id}/nilai` | Simpan anggota ekskul pilihan · simpan predikat + keterangan rapor | pembina, wali kelas (pelatih luar), admin | ✔ |
| POST/DELETE | `/ekskul/{id}/pertemuan` · `/ekskul/pertemuan/{idPertemuan}` | Simpan pertemuan + presensi H/S/I/A / hapus pertemuan | pembina, wali kelas (pelatih luar), admin | ✔ |
| GET/POST | `/pengumuman` · `/pengumuman/belum` | Daftar pengumuman sesuai sasaran akun / buat pengumuman (throttle 60/menit) · yang belum dibaca | admin, kepsek, guru, operator, siswa, ortu (hak buat dicek per jenis) | ✔ |
| GET/PUT/DELETE | `/pengumuman/{id}` | Rincian (menandai dibaca) / ubah / hapus pengumuman | sesuai sasaran; ubah/hapus pembuat, admin, kepsek | ✔ |
| PUT | `/pengumuman/{id}/arsip` · `/{id}/sematkan` | Arsipkan · sematkan pengumuman | pembuat, admin, kepsek | ✔ |
| GET | `/pengumuman/{id}/rekap` · `/{id}/rekap-konfirmasi` | Rekap siapa yang belum membaca · rekap konfirmasi Setuju/Tidak per siswa | pembuat, admin, kepsek | ✔ |
| POST | `/pengumuman/{id}/konfirmasi` | Orang tua menjawab Setuju/Tidak (alasan wajib bila tidak setuju; throttle 60/menit) | ortu | ✔ |
| POST | `/pengumuman/{id}/kabari` · `/{id}/ai` | Kabari orang tua lewat WhatsApp per siswa (jam tenang 21.00–06.00 WIT kecuali Darurat; throttle 20/menit) · Rapikan dengan AI, hanya judul dan isi (throttle 20/menit) | pembuat, admin, kepsek | ✔ |
| POST/DELETE | `/pengumuman/{id}/lampiran` · `/pengumuman/{id}/lampiran/{n}` | Unggah / hapus lampiran privat (throttle 60/menit) | pembuat, admin, kepsek | ✔ |
| GET | `/pengumuman/{id}/lampiran/{n}/berkas` | Berkas lampiran lewat tautan bertanda tangan (throttle 600/menit) | pemilik tautan | – |
| GET/POST/PUT/DELETE | `/karakter/*` | Poin Karakter: pilihan, siswa, catat butir (throttle 60/menit), catatan (ubah/hapus), rekap kelas, katalog butir, aturan ambang | admin, kepsek, guru (katalog & aturan: admin, kepsek) | ✔ |
| GET/POST/PUT | `/kehadiran-staf/saya` | Presensi Hadir/Pulang milik sendiri dengan radius lokasi (throttle 30/menit untuk POST) | admin, kepsek, guru, operator | ✔ |
| GET/PUT/POST | `/kehadiran-staf/harian` · `/rekap` · `/catat` · `/{id}/tinjau` · `/aturan` | Pantauan harian, rekap bulanan, koreksi/catatan manual, tinjauan presensi di luar radius, aturan jam kerja & lokasi; hak dicek di `KehadiranStafService` | kepsek, admin, operator KEPEGAWAIAN | ✔ |
| GET/POST | `/kehadiran-staf/izin` · `/izin-rekap` · `/izin/{id}` · `/izin/{id}/putuskan` · `/izin/{id}/batal` · `/izin/{id}/lampiran/{n}` | Pengajuan izin/sakit/cuti/dinas luar (throttle 30/menit), keputusan kepala sekolah, pembatalan, lampiran privat, rekap izin per staf | admin, kepsek, guru, operator | ✔ |
| GET/PUT/DELETE | `/kehadiran-staf/calon-pengganti/{idJadwal}` · `/pengganti` · `/pengganti/{idJadwal}` | Usulan guru pengganti yang bebas, tunjuk / hapus guru pengganti per sesi jadwal | admin, kepsek, operator KEPEGAWAIAN | ✔ |
| GET/POST | `/supervisi` | Daftar jadwal supervisi / buat jadwal (semester, supervisor, sesi + modul ajar) | admin, kepsek, guru (hak dicek per supervisi) | ✔ |
| GET | `/supervisi/sesi` · `/modul` · `/instrumen` | Sesi jadwal & modul ajar yang bisa diobservasi · instrumen penilaian | admin, kepsek, guru | ✔ |
| PUT | `/supervisi/instrumen/{kode}` | Ubah instrumen (telaah modul, observasi, pasca-observasi) | kepsek, admin | ✔ |
| GET/PUT/DELETE | `/supervisi/{id}` | Rincian / ubah / hapus supervisi | kepsek, admin, supervisor, guru terkait | ✔ |
| PUT | `/supervisi/{id}/pra` · `/{id}/penilaian` · `/{id}/refleksi` | Pra-observasi guru · skor penilaian supervisor · refleksi guru | guru, supervisor | ✔ |
| POST | `/supervisi/{id}/tandatangan` · `/{id}/buka` | Tanda tangan PIN (throttle 20/menit) · buka kembali (mencabut TTE) | supervisor, guru, kepsek, admin | ✔ |
| POST/GET/DELETE | `/supervisi/{id}/foto[/{n}]` | Unggah (throttle 60/menit), lihat, hapus foto bukti (privat) | supervisor, kepsek, admin | ✔ |
| POST | `/supervisi/{id}/ai` | Usulan kesimpulan + tindak lanjut dari AI tanpa nama (throttle 20/menit) | supervisor, kepsek, admin | ✔ |
| POST/PUT/DELETE | `/supervisi/{id}/tindak-lanjut` · `/supervisi/tindak-lanjut/{idTl}[/status]` | Tambah / ubah / hapus tindak lanjut bertenggat · ubah status + catatan hasil | supervisor, guru terkait, kepsek, admin | ✔ |
| GET | `/supervisi/rekap` · `/supervisi/riwayat` | Rekap sekolah per semester (sebaran predikat, butir terlemah) · riwayat nilai guru lintas semester | kepsek, admin, guru (riwayat sendiri) | ✔ |
| POST | `/paket-soal/{id}/jawaban/{idSiswa}/nilai-ai` | Usulan skor uraian dari AI sesuai rubrik (jawaban online/foto; tidak disimpan) | staf | ✔ |
| POST | `/paket-soal/{id}/kirim-nilai` | Kirim nilai per materi/TP ke Input Nilai | staf | ✔ |
| GET | `/paket-soal/{id}/analisis` | Analisis butir, capaian per TP, profil STNKM | staf | ✔ |
| PUT | `/paket-soal/{id}/online` | Buka/tutup tes online: jadwal, durasi, acak, token, tampilkan nilai | staf | ✔ |
| GET | `/paket-soal/{id}/pantau` | Pantau tes online per siswa | staf | ✔ |
| POST | `/paket-soal/{id}/jawaban/{idSiswa}/akhiri` | Akhiri sesi tes online seorang siswa | staf | ✔ |
| GET/POST | `/sesi-ujian`, `/sesi-ujian/referensi` | Daftar sesi ujian CBT / referensi (paket, kelas) · buat sesi | staf | ✔ |
| GET/PUT/DELETE | `/sesi-ujian/{id}` | Detail, ubah, hapus sesi ujian | staf | ✔ |
| GET | `/sesi-ujian/{id}/pantau`, `/sesi-ujian/{id}/kartu` | Pantau peserta langsung / kartu peserta | staf | ✔ |
| GET | `/sesi-ujian/{id}/siswa/{idSiswa}/log` | Log kejadian ujian seorang siswa | staf | ✔ |
| POST | `/sesi-ujian/{id}/siswa/{idSiswa}/izinkan`, `/akhiri` | Izinkan mengulang / akhiri sesi siswa | staf | ✔ |
| GET | `/ujian`, `/ujian/{id}` | Tes online kelas siswa; soal (tanpa kunci) & jawaban sesi berjalan | siswa | ✔ |
| POST | `/ujian/{id}/mulai`, `/ujian/{id}/selesai` | Mulai (dengan token) / kumpulkan | siswa | ✔ |
| PUT | `/ujian/{id}/jawaban` | Simpan otomatis jawaban (ditolak setelah waktu habis) | siswa | ✔ |
| POST | `/ujian/{id}/rekaman` | Unggah rekaman membaca nyaring (webm/mp4/ogg/wav, maks. 8MB; menggantikan rekaman lama) | siswa | ✔ |
| GET | `/jurnal` | Daftar jurnal anekdotal | staf | ✔ |
| POST | `/jurnal/analyze` | Analisis narasi (STNKM) dengan AI | staf | ✔ |
| POST | `/jurnal/store` | Simpan jurnal | staf | ✔ |
| POST | `/jurnal/import` | Impor jurnal massal (Excel) | staf | ✔ |
| PUT/DELETE | `/jurnal/{id}` | Ubah/hapus jurnal (guru: milik sendiri) | staf | ✔ |
| PATCH | `/jurnal/{id}/sensitif` | Tandai/lepas tanda jurnal sensitif | staf | ✔ |
| GET | `/jurnal/{id}/riwayat` | Riwayat versi catatan jurnal | staf | ✔ |
| POST | `/lampiran` | Unggah foto/video yang disisipkan di editor catatan | staf | ✔ |
| GET | `/presensi` | Daftar presensi | staf | ✔ |
| POST | `/presensi/batch` | Simpan presensi secara batch | staf | ✔ |
| DELETE | `/presensi/tanggal` | Hapus presensi per tanggal | staf | ✔ |
| GET/POST | `/presensi/mapel` | Presensi per mapel oleh guru mapel (rapor tetap memakai presensi harian) | staf | ✔ |
| GET | `/presensi/pembinaan`, `/presensi/pembinaan/konteks`, `/presensi/pembinaan/{id}` | Daftar, konteks siswa, dan detail pembinaan kehadiran | staf | ✔ |
| POST | `/presensi/pembinaan`, `/presensi/pembinaan/ai`, `/presensi/pembinaan/{id}/progres`, `/presensi/pembinaan/{id}/jurnal` | Buat rencana, saran AI, catat progres (versi catatan), taut ke Jurnal | staf | ✔ |
| PUT/PATCH/DELETE | `/presensi/pembinaan/{id}`, `/presensi/pembinaan/{id}/status` | Ubah, ganti status, hapus pembinaan | staf | ✔ |
| GET | `/p5` | Data kegiatan kokurikuler | staf | ✔ |
| POST | `/p5/proyek` | Tambah kegiatan kokurikuler (`bentuk`: PROYEK/KEBIASAAN/INTRAKURIKULER) | staf | ✔ |
| PUT/DELETE | `/p5/proyek/{id}` | Ubah/hapus kegiatan kokurikuler | staf | ✔ |
| POST | `/p5/catatan` | Simpan catatan proses P5 | staf | ✔ |
| POST | `/p5/catatan/generate` | Buat catatan P5 dengan AI | staf | ✔ |
| POST | `/p5/hitung` | Ekstraksi nilai P5 | staf | ✔ |
| PUT | `/p5/nilai/{id}` | Ubah nilai P5 | staf | ✔ |
| GET | `/iktp/peta` | Halaman IKTP & Ketuntasan: materi + IKTP (statistik, boleh-ubah), siswa rombel, nilai IKTP efektif per siswa | staf | ✔ |
| POST | `/iktp/rapikan` | Pratinjau / terapkan pembuangan awalan "Indikator N -" pada deskripsi IKTP dalam cakupan | admin, guru | ✔ |
| GET | `/rapor/rekap-penilaian` | Rekap kelengkapan penilaian kelas: nilai reguler siswa rombel per mapel, jenis, materi, tanggal + jumlah remedial (wali kelas, kepsek, admin) | staf | ✔ |
| GET | `/rapor/data` | Data rapor siswa (termasuk pengaturan rapor semester; arsip rapor resmi bila pengaturan semester sudah tetap) | staf | ✔ |
| GET | `/rapor/pengaturan` | Pengaturan rapor resmi satu semester (tanggal, kalkulasi, bobot, kokurikuler, nomor SK kepala sekolah; draf dari semester sebelumnya bila belum ditetapkan) | staf | ✔ |
| PUT | `/rapor/pengaturan/{idPeriode}` | Tetapkan/ubah pengaturan rapor semester (perubahan wajib beralasan, kecuali mengisi `nomor_sk` yang masih kosong; `nomor_sk` dibekukan pada rapor saat terbit atau disahkan; tertutup setelah semester dikunci atau lewat akhir bulan terakhir semester) | admin, kepsek | ✔ |
| POST | `/rapor/catatan-wali` | Simpan catatan wali kelas | staf | ✔ |
| POST | `/rapor/catatan-wali/generate` | Buat catatan wali dengan AI | staf | ✔ |
| GET/POST | `/rapor/terbit` | Status penerbitan / terbitkan rapor resmi satu kelas (kode QR + arsip isi rapor; wajib sama dengan pengaturan rapor semester; versi pengganti beralasan di semester terkunci) | admin, kepsek, guru (wali kelas) | ✔ |
| GET | `/rapor/cetak` | Riwayat cetak rapor: ringkasan per siswa + rincian (saring `id_periode`, `id_kelas`, `id_siswa`, `dari`, `sampai`) | admin, kepsek, wali kelas | ✔ |
| GET | `/rapor/cetak/ringkas` | Jumlah, terakhir, dan pencetak terakhir rapor satu siswa (kartu Pusat Rapor) | admin, kepsek, wali kelas | ✔ |
| POST | `/rapor/cetak` · `/portal/rapor/cetak` | Catat rapor dibuka untuk dicetak / disimpan PDF (`id_siswa`, `id_periode`, `id_terbit`, `jenis_dokumen`) | staf · siswa/ortu | ✔ |
| POST | `/rapor/terbit/sahkan` | Pengesahan rapor terbit (tanda tangan elektronik kepala sekolah) | admin, kepsek | ✔ |
| POST | `/rapor/terbit/batal-terima` | Batalkan tanda terima orang tua pada rapor berlaku (alasan wajib; data lama tercatat di log aktivitas) | admin, kepsek | ✔ |
| GET | `/mapel-gabungan` | Daftar mapel beserta jumlah materi sumber (mapel gabungan, mis. PJOK) | staf | ✔ |
| GET/PUT | `/mapel-gabungan/{id}/materi` | Lembar verifikasi: materi mapel lain (tanda usulan) / simpan centang materi sumber, lalu salin materi & nilainya ke mapel gabungan | baca staf; ubah admin, kepsek | ✔ |
| GET | `/mapel-gabungan/{id}/nilai` | Nilai proses mapel gabungan satu rombel & semester (siswa × materi mapel gabungan, dengan mapel asal) | staf | ✔ |
| GET | `/laporan/stnkm` | Data laporan STNKM | staf | ✔ |
| GET | `/laporan/stnkm/siswa` | Rincian STNKM satu siswa: nilai & jurnal beserta pengisi dan narasi (sensitif disamarkan) | staf | ✔ |
| GET | `/laporan/stnkm/tren` | Tren STNKM per siswa dan kelas menurut `metode` (THEIL_SEN, OLS + `derajat` 1/2, LOESS, EWMA, HOLT) | staf | ✔ |
| GET | `/laporan/stnkm/tren/profil` | Profil kelas: sebaran nilai, profil per suku (≥ 5 siswa, aset Atlas), penguasaan STES × Aset | staf | ✔ |
| POST | `/laporan/stnkm/tren/analisis` | Analisis AI atas angka tren metode terpilih (nama Siswa-NN, 10 permintaan/menit) | staf | ✔ |
| GET/POST | `/laporan/stnkm/tren/catatan` | Daftar dan simpan catatan analisis tren | staf | ✔ |
| DELETE | `/laporan/stnkm/tren/catatan/{id}` | Hapus catatan analisis tren | staf | ✔ |
| POST | `/whatsapp` | Kirim WhatsApp (Fonnte) | staf | ✔ |
| GET | `/jadwal, /jadwal/referensi` | Daftar jadwal & data referensi | staf | ✔ |
| POST | `/jadwal` | Tambah jadwal | staf | ✔ |
| PUT/DELETE | `/jadwal/{id}` | Ubah/hapus jadwal | staf | ✔ |
| PATCH | `/jadwal/{id}/geser` | Geser jadwal (tanggal/jam) | staf | ✔ |
| PATCH | `/jadwal/{id}/status` | Ubah status jadwal | staf | ✔ |
| GET | `/ruangan` | Daftar ruangan | staf | ✔ |
| POST/PUT/DELETE | `/ruangan, /ruangan/{id}` | Kelola ruangan | admin, kepsek | ✔ |

Endpoint bertanda ✔ memerlukan header `Authorization: Bearer <token>`. Kolom Peran: *staf* = `admin`, `kepsek`, `guru` (peran `operator` hanya untuk Administrasi & Disposisi); endpoint `/register` sudah dihapus (akun dibuat admin lewat `/users`).

## Halaman Web

| Path                      | Halaman              |
|---------------------------|----------------------|
| `/`                       | Beranda publik (pilih peran untuk masuk, info SPMB) |
| `/spmb`                   | SPMB publik: formulir pendaftaran (murid baru / pindahan), cek status, daftar ulang (tanpa login) |
| `/verifikasi/{kode}`      | Verifikasi keaslian surat keluar (tanpa login) |
| `/verifikasi/siswa/{kode}` | Verifikasi kartu pelajar dari QR (tanpa login) |
| `/verifikasi/rapor/{kode}` | Verifikasi keaslian rapor resmi dari QR (tanpa login) |
| `/android`                | Unduh aplikasi Android (APK) |
| `/login`                  | Login                |
| `/dashboard`              | Dashboard            |
| `/dashboard/hari-ini`     | Hari Ini: mode HP untuk sesi hari ini dan presensi cepat (staf) |
| `/dashboard/peringatan-dini` | Peringatan Dini siswa berisiko dan tindak lanjutnya (pengelola & wali kelas) |
| `/dashboard/atlas-papua` | Atlas Papua: peta wilayah, isi budaya & alam oleh kepala sekolah, jumlah siswa per suku |
| `/dashboard/stes-aset` | STES × Aset: heatmap cakupan & capaian per kelas, tab Filosofi Lembaga |
| `/dashboard/peta-pengetahuan` | Peta Pengetahuan: pohon kurikulum PBPM sampai IKTP berwarna ketuntasan |
| `/dashboard/pesan`        | Pesan Orang Tua: utas per siswa (admin, kepsek, wali kelas) |
| `/dashboard/master-siswa` | Master Siswa (admin & kepsek; wali kelas untuk kelas binaan; pas foto siswa) |
| `/dashboard/master-keluarga` | Orang Tua & Wali (admin & kepsek; tampilan Tabler) |
| `/dashboard/master-guru`  | Master Guru (admin & kepsek)   |
| `/dashboard/master-kelas` | Master Kelas (admin & kepsek; rombel aktif/nonaktif per semester) |
| `/dashboard/master-mapel` | Master Mata Pelajaran (admin & kepsek) |
| `/dashboard/mapel-gabungan` | Mapel gabungan (PJOK): lembar verifikasi materi sumber & nilai proses |
| `/dashboard/master-periode`  | Semester (admin & kepsek): kunci/buka kunci, tautan Tutup Semester |
| `/dashboard/tutup-semester` | Wizard Tutup Semester (admin) |
| `/dashboard/pengampu`     | Pembagian Mengajar per semester (admin & kepsek) |
| `/dashboard/kenaikan`     | Kenaikan Kelas: keputusan & pengesahan (pengelola & wali kelas) |
| `/dashboard/pantauan-kenaikan` | Pantauan Kenaikan sepanjang tahun (pengelola & wali kelas) |
| `/dashboard/analitik`     | Analitik Lintas Semester (pengelola & guru) |
| `/dashboard/pemetaan-rombel` | Pemetaan Rombel siswa yang naik kelas (admin & kepsek) |
| `/dashboard/rekam-jejak`  | Rekam jejak / buku induk siswa (pengelola, wali kelas, siswa/ortu) |
| `/dashboard/portofolio`   | Portofolio Siswa: karya foto/video, tinjauan wali kelas (pengelola & wali kelas) |
| `/dashboard/master-kategori` | High Level (kategori penilaian) |
| `/dashboard/master-mbk`   | Aktivitas (MBK)      |
| `/dashboard/master-materi`| Materi (admin & guru tambah/ubah, guru hanya mapel diampu; kepsek lihat; hapus khusus admin) |
| `/dashboard/administrasi` | Administrasi Sekolah: ringkasan submodul dan operator (kepala sekolah menunjuk) |
| `/dashboard/administrasi/spmb` | SPMB: gelombang (murid baru / pindahan), pendaftar, verifikasi, hasil, persetujuan & Tarik Data Dapodik siswa pindahan |
| `/dashboard/administrasi/keuangan` | Keuangan: biaya, tagihan, pembayaran & kuitansi, tunggakan, kas |
| `/dashboard/administrasi/surat` | Surat & Arsip: templat, surat keluar/masuk, arsip |
| `/dashboard/administrasi/mutasi` | Mutasi Siswa: mutasi keluar (pengajuan, berkas, verifikasi, persetujuan, Dapodik, surat persetujuan), tab mutasi masuk, pengaturan |
| `/dashboard/administrasi/inventaris` | Inventaris: barang, peminjaman, stok, pengadaan |
| `/dashboard/perpustakaan` | Perpustakaan: katalog & label QR, pinjam/kembali dengan pindai, pinjam kelas, laporan, tab Literasi (rekap, target, pemeriksaan jurnal membaca) |
| `/dashboard/bimbingan` | Bimbingan & Konseling: kasus siswa, sesi rahasia, panggilan orang tua, rekap |
| `/dashboard/uks` | UKS: kunjungan, profil kesehatan, pemeriksaan berkala & status gizi, obat P3K, rekap |
| `/dashboard/kehadiran-staf` | Kehadiran Guru & Staf: Hadir/Pulang, pantauan harian, izin & guru pengganti, rekap bulanan, aturan |
| `/dashboard/disposisi`    | Disposisi Surat untuk penerima (staf & operator) |
| `/dashboard/jadwal`       | Jadwal (grup menu "TDU - Jadwal") |
| `/dashboard/nilai`        | Input Nilai (termasuk mode remedial) |
| `/dashboard/video-belajar` | Video Belajar: pustaka, unggah, persetujuan, tempat dipakai |
| `/dashboard/pemakaian` | Pemakaian Aplikasi: adopsi fitur, pemakaian per guru, jejak kerja, hambatan (admin & kepsek) |
| `/dashboard/dokumentasi-api` | Dokumentasi API: daftar endpoint, akses per peran, contoh curl, unduh OpenAPI (admin) |
| `/dashboard/dokumen-teknis` | Dokumen Teknis bergaya tesis dari repo: diagram, daftar isi, data hidup, unduh PDF resmi (khusus admin) |
| `/dashboard/studio-video` | Studio Rakit Video: rakit video motion graphic per adegan (satu pembuat video yang ditunjuk admin) |
| `/dashboard/pustaka-dokumen` | Pustaka Dokumen: dokumen & tautan resmi yang dibaca AI (persetujuan kepala sekolah untuk unggahan guru) |
| `/dashboard/program-ajar` | Prota & Promes: Gantt, matriks minggu Promes, kalender minggu efektif, ekspor Excel/CSV/PDF |
| `/dashboard/perangkat-ajar` | Perangkat Ajar: ATP, modul ajar RPM, dan Capaian Pembelajaran (persetujuan kepala sekolah) |
| `/dashboard/ujian`        | Tes Online siswa: daftar tes dan halaman mengerjakan (`/dashboard/ujian/{id}`) |
| `/dashboard/bank-soal`    | Bank Soal: daftar & persetujuan soal, kisi-kisi, paket soal (cetak, koreksi, kirim nilai, analisis butir), impor paket soal |
| `/dashboard/sesi-ujian`   | Sesi Ujian CBT: sesi untuk beberapa kelas, token, pantau pengawas, kartu peserta |
| `/dashboard/jurnal`       | Jurnal (anekdotal & observasi) |
| `/dashboard/presensi`     | Presensi (harian & per mapel, pembinaan kehadiran, riwayat & rekap per hari) |
| `/dashboard/p5`           | Proyek (kegiatan kokurikuler) |
| `/dashboard/tugas`        | Tugas & PR online: buat tugas, lampiran, kiriman siswa, penilaian, kirim ke Input Nilai |
| `/dashboard/ekskul`       | Ekstrakurikuler: daftar, anggota, pertemuan & presensi, predikat rapor, rekap PDF/Excel |
| `/dashboard/karakter`     | Poin Karakter: catat butir cepat, riwayat, rekap kelas PDF/Excel, katalog butir & aturan (admin, kepsek, guru) |
| `/dashboard/supervisi`    | Supervisi Akademik: jadwal, instrumen, pra-observasi, penilaian, refleksi, tanda tangan PIN, tindak lanjut, rekap & riwayat |
| `/dashboard/import-excel` | Import Excel         |
| `/dashboard/laporan-stnkm`| STNKM (laporan); tab Tren: lima metode analisis + Profil kelas |
| `/dashboard/laporan-stnkm/siswa` | Rincian STNKM siswa (tab Hari & Entri) |
| `/dashboard/kaldik`       | Kalender Akademik (draf, agenda, rekap minggu/hari efektif, penetapan kepala sekolah, riwayat versi) |
| `/dashboard/tanda-tangan` | Tanda Tangan Digital: goresan/blok TTE, PIN tanda tangan, pratinjau berstempel; tab Kelola & stempel (admin, kepsek) |
| `/verifikasi/tte/{kode}`  | Halaman publik cek tanda tangan elektronik (penanda tangan, dokumen, waktu, stempel, sah/dicabut) |
| `/dashboard/iktp`         | IKTP & Ketuntasan (daftar IKTP per materi bisa diedit, rapikan nomor, peta ketuntasan siswa × IKTP, PDF/XLSX) |
| `/dashboard/rapor`        | Rapor (cetak per siswa, leger kelas PDF/XLSX, kelengkapan penilaian per mapel & jenis PDF/XLSX) |
| `/dashboard/akun`         | Akun Saya            |
| `/dashboard/pengguna`     | Manajemen Pengguna (admin) |
| `/dashboard/pengaturan`   | Pengaturan Sekolah (admin) |
| `/dashboard/log-aktivitas` | Log Aktivitas / audit trail (admin & kepsek: semua; guru: Aktivitas Saya) |
| `/dashboard/diagnostik`   | Asesmen Diagnostik (kognitif & non-kognitif) |
| `/dashboard/pengumuman`   | Pengumuman sekolah/kelas/ekskul: buat, konfirmasi orang tua, rekap, Kabari WhatsApp (staf; orang tua/siswa lewat tab portal) |
| `/dashboard/notifikasi`   | Perlu Tindakan / pusat notifikasi (semua peran) |
| `/dashboard/panduan`      | Panduan pengguna per peran, bisa dicari dan dicetak (semua peran) |
| `/dashboard/portal`       | Portal Siswa/Orang Tua |

## Testing

Tes core-api memakai PostgreSQL seperti aplikasi, di database terpisah `school_platform_test` yang dikosongkan
setiap kali tes jalan. Database utama tidak pernah disentuh: tes menolak berjalan bila nama database tidak
berakhiran `_test`.

```bash
cd infra
# Sekali saja: buat database tes
docker compose exec db createdb -U school_admin school_platform_test
# Jalankan semua tes (±1 menit)
docker compose exec core-api php artisan test
# Satu berkas atau satu tes saja
docker compose exec core-api php artisan test --filter RemedialTest
```

| Berkas                                                                 | Yang diuji                                                                                   |
|------------------------------------------------------------------------|----------------------------------------------------------------------------------------------|
| [AksesPeranTest](services/core-api/tests/Feature/AksesPeranTest.php)   | Hak akses per peran: rute admin/kepsek, guru dibatasi mapel diampu, kelas binaan, data miliknya; portal siswa |
| [RemedialTest](services/core-api/tests/Feature/RemedialTest.php)       | Penilaian per tanggal, rencana tindak lanjut & jadwal, nilai remedial (termasuk gaya import), rekap efektif, pembersihan jadwal |
| [SiklusRemedialTest](services/core-api/tests/Feature/SiklusRemedialTest.php) | Batas nilai remedial di rapor sesuai pengaturan, data efektivitas tindak lanjut di dasbor, pesan WA orang tua (rencana & hasil) dan hak aksesnya |
| [LogAktivitasTest](services/core-api/tests/Feature/LogAktivitasTest.php) | Audit trail: login/logout/login gagal, diff sebelum-sesudah, percobaan ditolak, sensor kata sandi, event output, hak lihat, log tidak bisa diubah, aturan guru jurnal |
| [NotifikasiTest](services/core-api/tests/Feature/NotifikasiTest.php) | Notifikasi per peran: nilai belum ditindaklanjuti → remedial terlambat, cakupan mapel guru, tandai dibaca & muncul lagi bila berubah, jadwal & presensi hari ini, login gagal (admin), portal siswa |
| [DiagnostikTest](services/core-api/tests/Feature/DiagnostikTest.php) | Nilai diagnostik tidak masuk rapor/remedial tetapi tersedia untuk pemetaan; non-kognitif hanya diisi wali kelas, validasi isian & anggota kelas |
| [KeluargaTest](services/core-api/tests/Feature/KeluargaTest.php) | Orang tua & wali: anak terhubung/dipindah/dilepas, validasi nama & nomor WA, kepsek hanya lihat, hapus ditolak bila ada akun portal |
| [ProduksiTest](services/core-api/tests/Feature/ProduksiTest.php) | Endpoint health, batas laju API, arsip Log Aktivitas ke file, peringatan WA login gagal sekali per jam, nomor WA admin tersembunyi dari peran lain |
| [PortalTest](services/core-api/tests/Feature/PortalTest.php) | Portal: capaian indikator dengan nama materi, tindak lanjut hanya milik anak, jadwal sepekan tanpa sesi remedial/catatan yang memuat nama siswa lain |
| [LoginTest](services/core-api/tests/Feature/LoginTest.php)             | Login, batas percobaan per akun/IP, IP asli di balik proxy tepercaya, masa berlaku token      |
| [PeringatanDiniTest](services/core-api/tests/Feature/PeringatanDiniTest.php) | Peringatan dini: skor & alasan, akses wali kelas, tindak lanjut berlaku sampai alasan berubah |
| [TrenStnkmTest](services/core-api/tests/Feature/TrenStnkmTest.php) | Tren STNKM: Theil-Sen + Mann-Kendall, lima metode dengan angka acuan buku teks (t, F, OLS, kuadratik, LOESS, EWMA, Holt, sebaran), metode tak dikenal ditolak, profil per suku (≥ 5 siswa, Atlas) dan penguasaan STES × Aset, Analisis AI hanya menerima Siswa-NN, catatan tersimpan |
| [AtlasPapuaTest](services/core-api/tests/Feature/AtlasPapuaTest.php) | Atlas Papua: pohon wilayah (provinsi, kabupaten, distrik Nabire), isi oleh kepala sekolah, jumlah per suku disamarkan bila < 5, guru tidak bisa mengubah |
| [StesAsetTest](services/core-api/tests/Feature/StesAsetTest.php) | STES × Aset: penanda materi dirapikan (kosong = ikut tema), penanda cabang Peta Tema yang sah, heatmap cakupan & capaian dengan warisan penanda tema, AI mengisi penanda kosong, Filosofi Lembaga diubah kepala sekolah dan tampil di beranda bila dinyalakan |
| [PetaPengetahuanTest](services/core-api/tests/Feature/PetaPengetahuanTest.php) | Peta Pengetahuan: pohon dan ketuntasan berjenjang, lingkup guru (kelas diampu & binaan) dan siswa ditolak |
| [HariIniTest](services/core-api/tests/Feature/HariIniTest.php) | Hari Ini: sesi guru hari ini dan presensi kelas binaan |
| [CariTest](services/core-api/tests/Feature/CariTest.php) | Pencarian global disaring sesuai peran |
| [KartuSiswaTest](services/core-api/tests/Feature/KartuSiswaTest.php) | Kartu pelajar: akses wali kelas, verifikasi kode QR publik |
| [PesanOrtuTest](services/core-api/tests/Feature/PesanOrtuTest.php) | Pesan wali kelas ↔ orang tua (akses, dibaca, notifikasi, isi tidak masuk log) dan rapor berjalan pekanan |
| [RiwayatRombelTest](services/core-api/tests/Feature/RiwayatRombelTest.php) | Rapor semester lama tetap utuh setelah naik kelas & wali berganti; status lulus melepas rombel; tingkat kelas |
| [TutupSemesterTest](services/core-api/tests/Feature/TutupSemesterTest.php) | Tutup Semester (salin rombel, pengampu, pola jadwal), kunci semester, pembagian mengajar per rombel, pengampu dibekukan |
| [KenaikanTest](services/core-api/tests/Feature/KenaikanTest.php) | Usulan kenaikan, pengesahan, rapor Genap, penerapan saat tahun ajaran baru, pemetaan rombel |
| [RekamJejakTest](services/core-api/tests/Feature/RekamJejakTest.php) | Rekam jejak lintas semester, rincian nilai & jurnal, akses |
| [PortofolioTest](services/core-api/tests/Feature/PortofolioTest.php) | E-portofolio: unggah, karya kelompok, tinjauan wali kelas, akses siswa/ortu, berkas privat |
| [TugasTest](services/core-api/tests/Feature/TugasTest.php) | Tugas & PR online: akses guru/wali kelas, kiriman portal, terlambat, penilaian, kirim ke Input Nilai, berkas privat |
| [EkskulTest](services/core-api/tests/Feature/EkskulTest.php) | Ekstrakurikuler: anggota wajib/pilihan, pertemuan & presensi, predikat di rapor, hak akses pembina, tutup semester |
| [SupervisiTest](services/core-api/tests/Feature/SupervisiTest.php) | Supervisi akademik: akses supervisor/guru, hasil tersembunyi, nilai & predikat, tanda tangan, tindak lanjut, rekap |
| [NilaiBentrokOfflineTest](services/core-api/tests/Feature/NilaiBentrokOfflineTest.php) | Kiriman nilai offline yang bentrok ditolak 409, timpa dengan `paksa` |
| [GladiTutupSemesterTest](services/core-api/tests/Feature/GladiTutupSemesterTest.php) | Gladi Tutup Semester menolak database yang namanya tidak berakhiran `_gladi` |
| [NilaiPindahLembarTest](services/core-api/tests/Feature/NilaiPindahLembarTest.php) | Pindahkan lembar nilai: pratinjau, poin dihitung ulang, remedial & rencana ikut, bentrok 409 lalu timpa, validasi materi/jenis |
| [KirimAksesTest](services/core-api/tests/Feature/KirimAksesTest.php) | Pesan akses WA: isi pesan & tautan wa.me, jam efektif WIT (tepi 07:30/12:00, Sabtu), sandi salah ditolak / ditetapkan baru, riwayat & log tanpa kata sandi, khusus admin |
| [DokumenTeknisTest](services/core-api/tests/Feature/DokumenTeknisTest.php) | Dokumen Teknis: khusus admin (kepsek, guru, siswa, peninjau ditolak), bab & daftar isi, ≥20 diagram SVG tanpa galat, data hidup (endpoint, tabel, tes, statistik), diagram tidak valid tampil sebagai galat, unduh PDF resmi (hanya admin, galat layanan render dijelaskan) |
| [TandaTanganPrivatTest](services/core-api/tests/Feature/TandaTanganPrivatTest.php) | Tanda tangan privat: unggahan PNG/JPG ke disk privat bernama acak, hanya staf yang masuk bisa memuat (siswa 403, tanpa login 401), alamat tidak dikirim ke portal, ganti/hapus menghapus berkas lama, `ttd:amankan` memindahkan berkas lama tanpa menimpa |
| [BerkasPrivatSiswaTest](services/core-api/tests/Feature/BerkasPrivatSiswaTest.php) | Berkas siswa privat: lampiran jurnal lewat tautan bertanda tangan, middleware menormalkan masukan dan menjaga objek kosong, berkas lama di disk publik tetap tersaji lalu dipindahkan |
| [HeaderAmanTest](services/core-api/tests/Feature/HeaderAmanTest.php) | Header `nosniff` di respons API |
| [SvgBerprefiksTest](services/core-api/tests/Unit/SvgBerprefiksTest.php) | Pembersih SVG: tautan xlink berawalan lain dan elemen/atribut namespace asing dibuang, SVG sah tetap utuh, diagram AI bank soal ikut |
| [LaporanStnkmSiswaTest](services/core-api/tests/Feature/LaporanStnkmSiswaTest.php) | Rincian STNKM siswa: nilai & jurnal dengan pengisi, narasi sensitif disamarkan, siswa luar kelas ditolak |

Data uji (sekolah mini: 2 guru, 2 kelas, 2 mapel, 4 siswa, akun tiap peran) dibuat oleh
[MembuatDataSekolah](services/core-api/tests/Concerns/MembuatDataSekolah.php). Jalankan tes sebelum commit,
terutama setelah mengubah controller, aturan akses, atau migrasi.

### Tes web (end-to-end)

Tes Playwright di [tests/web](tests/web) membuka halaman dari jalur kerja (`localhost:3001`) seperti pengguna
sungguhan, sedangkan semua panggilan `/api` dialihkan ke **API tes** (`core-api-e2e`, port 8090, profile `e2e`).
API tes memakai kode yang sama dengan database terpisah `school_platform_e2e`, yang dikosongkan lalu diisi
sekolah fiktif setiap kali tes jalan oleh `php artisan e2e:siapkan`. Perintah itu menolak berjalan bila nama
database tidak berakhiran `_e2e`, jadi data sekolah tidak tersentuh. Semua akun tes memakai sandi `Uji-E2E-2026`.

```bash
# Sekali saja
docker compose -f infra/docker-compose.yml exec db createdb -U school_admin school_platform_e2e
cd tests/web && npm ci && npx playwright install chromium
# Jalankan (API tes dinyalakan & dihentikan otomatis)
npx playwright test                                   # semua (±10 menit)
npx playwright test --project=desktop tes/alur.spec.js # alur kerja saja (±2 menit)
npx playwright show-report laporan                    # laporan, termasuk trace tes yang gagal
```

| Berkas | Yang diuji |
|---|---|
| [masuk.spec.js](tests/web/tes/masuk.spec.js) | Login lewat formulir: admin ke Dashboard, orang tua ke Portal, sandi salah ditolak, halaman terlindung tanpa login |
| [halaman.spec.js](tests/web/tes/halaman.spec.js) | Semua halaman admin, guru, dan orang tua terbuka tanpa error JavaScript dan tanpa geser ke samping, di desktop & HP; guru tidak bisa membuka halaman admin |
| [offline.spec.js](tests/web/tes/offline.spec.js) | Sinyal putus: jurnal, nilai, dan presensi masuk antrean HP (lencana awan + pita offline), lalu terkirim otomatis saat online; jurnal dianalisis STNKM saat terkirim |
| [alur.spec.js](tests/web/tes/alur.spec.js) | Guru menilai 2 indikator (nilai = rata-rata, tersimpan di API) → presensi + panel WA → jurnal muncul di linimasa → tombol remedial nonaktif untuk asesmen diagnostik → rapor memuat nilai & deskripsi capaian → panel WA rapor/presensi/jurnal pulih setelah dimuat ulang → portal orang tua → ganti gaya Klasik |
| [peringatan-dini.spec.js](tests/web/tes/peringatan-dini.spec.js) | Wali kelas melihat siswa berisiko, mencatat tindak lanjut, dan kartu di dashboard pribadi |
| [hari-ini.spec.js](tests/web/tes/hari-ini.spec.js) | Mode HP Hari Ini: presensi cepat, juga saat offline (antrean) |
| [cari-global.spec.js](tests/web/tes/cari-global.spec.js) | Ctrl+K membuka pencarian dan menuju menu/siswa |
| [kartu.spec.js](tests/web/tes/kartu.spec.js) | Cetak kartu pelajar berfoto + QR, halaman verifikasi publik, QR kartu ujian mengisi halaman masuk |
| [pesan-ortu.spec.js](tests/web/tes/pesan-ortu.spec.js) | Orang tua mengirim pesan, wali kelas membalas, rapor berjalan dengan tombol WA hanya untuk staf |
| [pindahlembar.spec.js](tests/web/tes/pindahlembar.spec.js) | Lembar nilai salah materi dipindah dari Input Nilai, bentrok ditimpa dengan nilai asal |
| [aksesWa.spec.js](tests/web/tes/aksesWa.spec.js) | Admin menyiapkan pesan akses WhatsApp (sandi salah ditolak), menyalin pesan, dan riwayat mencatatnya tanpa kata sandi |
| [dokumenTeknis.spec.js](tests/web/tes/dokumenTeknis.spec.js) | Admin membuka Dokumen Teknis: sampul, statistik, ≥20 diagram, cari di daftar isi lalu lompat ke diagram use case, lampiran endpoint; kepala sekolah tidak melihat menu maupun halamannya |
| [ttdElektronik.spec.js](tests/web/tes/ttdElektronik.spec.js) | Tanda tangan kepala sekolah tidak bisa diunduh tanpa login; cetak rapor admin memuat gambarnya, rapor di Portal siswa memakai tanda "Disahkan secara elektronik"; halaman verifikasi: kop, status sah, pengesahan, nilai setelah dua huruf awal nama |
| [stnkmrincian.spec.js](tests/web/tes/stnkmrincian.spec.js) | Saklar sumber STNKM (Akademik/Jurnal/Lengkap dua sumbu/konversi), baris rekap menuju rincian Hari & Entri yang angkanya sama, ekspor Excel, kembali dengan filter |
| [trenMetode.spec.js](tests/web/tes/trenMetode.spec.js) | Guru berganti metode tren (Theil-Sen, OLS kuadratik, LOESS, Holt, EWMA): kartu, kolom tabel, dan status ikut berubah; Profil kelas tampil; Analisis AI mengirim metode terpilih |
| [atlasPapua.spec.js](tests/web/tes/atlasPapua.spec.js) | Kepala sekolah membuka peta Tanah Papua → Papua Tengah → Nabire dan mengisi atlas; guru membacanya tanpa tombol ubah |
| [stesAset.spec.js](tests/web/tes/stesAset.spec.js) | Guru menandai materi dengan tombol STES & aset, heatmap menghitung cakupan & capaian, klik sel membuka daftar materinya; Filosofi Lembaga diubah kepala sekolah dan sakelar beranda tersimpan |
| [petaPengetahuan.spec.js](tests/web/tes/petaPengetahuan.spec.js) | Pohon Peta Pengetahuan berwarna ketuntasan: klik simpul menyorot jalur dan membuka rincian, tombol Sampai IKTP membuka seluruh pohon, tampilan Daftar |

`infra/terbitkan.sh` menjalankan tes backend dan tes web (login, alur, offline, dan tes per fitur seperti bank soal, administrasi, foto siswa, peringatan dini, Hari Ini, pencarian, kartu, pesan orang tua, pindah lembar, rincian STNKM, kirim akses WA, dokumen teknis) sebelum menerbitkan; `--lengkap` menambah semua halaman.
