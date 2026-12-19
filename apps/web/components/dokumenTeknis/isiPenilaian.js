// Isi naratif "Panduan Penilaian STNKM" (tab Dokumen Teknis → Excel). Angka parameter TIDAK ditulis di sini:
// semuanya diambil dari server saat diunduh (GET /dokumen-teknis/penilaian), jadi dokumen selalu sesuai aplikasi.
// Bila aturan penilaian di kode berubah (NilaiRapor, NilaiController, JurnalController, RemedialService, raporDokumen),
// perbarui teks di berkas ini dan tambahkan baris di RIWAYAT.

export const JUDUL = "Panduan Teknis Penilaian STNKM sampai Nilai Rapor";

export const RIWAYAT = [
  ["19 Desember 2026", "Istilah PBPM diperjelas: kurikulum sekolah berbasis aset (manusia–budaya–alam) + STES (Sains, Teknologi, Entrepreneurship, Sosial)."],
  ["18 Desember 2026", "Versi pertama: alur, parameter, rumus, jurnal ±, SOP per peran, simulasi, data telusur satu rombel, fitur pendukung, lembar perbandingan dengan SIS."],
];

export const DIMENSI = [
  { key: "S", nama: "Skill", arti: "Keterampilan teknis: melakukan, membuat, mempraktikkan." },
  { key: "T", nama: "Teori", arti: "Pemahaman konsep dan pengetahuan akademis." },
  { key: "N", nama: "Nalar", arti: "Penalaran, analisis, pemecahan masalah." },
  { key: "K", nama: "Karakter", arti: "Sikap, etika, disiplin, tanggung jawab." },
  { key: "M", nama: "Minat", arti: "Antusiasme, rasa ingin tahu, eksplorasi." },
];

// [Tahap, Siapa, Menu, Yang terjadi di sistem, Pengaruh ke angka rapor]
export const ALUR = [
  ["Kurikulum", "Admin, guru", "Perencanaan Ajar → CP, High Level, Materi", "Capaian Pembelajaran dipecah menjadi Elemen (High Level) dan Materi; setiap Materi memuat Tujuan Pembelajaran (TP).", "Tidak langsung (kerangka)"],
  ["Indikator (IKTP)", "Guru, kepsek, admin", "Materi → Indikator / IKTP & Ketuntasan", "Setiap TP diberi indikator ketercapaian (IKTP). Indikator yang pernah dinilai tidak dihapus, hanya dinonaktifkan.", "Tidak langsung (dasar deskripsi capaian)"],
  ["Aktivitas penilaian", "Admin", "Data Sekolah → Aktivitas", "Jenis penilaian (mis. Latihan, Ulangan) beserta jenis asesmen: DIAGNOSTIK, FORMATIF, SUMATIF, dan matriks bobot S-T-N-K-M.", "Ya: diagnostik tidak direkap; matriks memengaruhi poin STNKM"],
  ["Input nilai", "Guru pengampu", "Kegiatan Harian → Input Nilai / Import Excel", "Nilai 0–100 per siswa per tanggal (atau per IKTP). Sistem menyimpan nilai dan poin S, T, N, K, M.", "Ya: bahan utama nilai rapor"],
  ["Tindak lanjut / remedial", "Guru pengampu", "Input Nilai → Tindak Lanjut, tipe Remedial", "Siswa di bawah KKM diberi rencana tindak lanjut; nilai remedial menggantikan nilai asal dalam rekap.", "Ya: nilai remedial dipakai, dibatasi KKM (kebijakan sekolah)"],
  ["Jurnal anekdotal", "Guru, wali kelas", "Kegiatan Harian → Jurnal", "Narasi kejadian dianalisis AI/heuristik menjadi skor −5…+5 per dimensi; dipilih mode Intervensi (BONUS) atau Terpisah (PISAH).", "Hanya jurnal BONUS pada mode rapor Hibrida/Absolut"],
  ["Poin karakter", "Guru", "Kegiatan Harian → Poin Karakter", "Apresiasi / perlu pembinaan dari katalog butir perilaku. Bisa dijadikan catatan anekdotal (selalu mode PISAH).", "Tidak"],
  ["Presensi", "Wali kelas, guru", "Presensi harian / per mapel", "Hadir, sakit, izin, alpa. Memicu pembinaan kehadiran dan peringatan dini.", "Tidak (tercetak di rapor sebagai jumlah hari)"],
  ["Kokurikuler & ekstrakurikuler", "Wali kelas, pembina", "Proyek / Ekstrakurikuler", "Predikat dimensi profil lulusan (BB/MB/BSH/SB) dan predikat ekskul.", "Tidak (bagian rapor tersendiri, bukan angka)"],
  ["Pengaturan rapor semester", "Kepala sekolah / admin", "Rapor → Pengaturan rapor resmi", "Menetapkan tanggal rapor, mode kalkulasi (Konvensional/Hibrida/Absolut + bobot), tampilan kokurikuler, nomor SK.", "Ya: menentukan rumus nilai akhir"],
  ["Catatan wali & terbit", "Wali kelas", "Rapor → Catatan Wali, Terbitkan rapor kelas", "Rapor dihitung, diberi kode QR keaslian dan tanda tangan elektronik wali; isinya diarsipkan.", "Angka dibekukan di arsip"],
  ["Pengesahan", "Kepala sekolah", "Rapor → Sahkan (PIN TTE)", "Rapor disahkan dengan tanda tangan elektronik ber-PIN; status verifikasi QR menjadi sah.", "Tidak mengubah angka"],
  ["Penerimaan orang tua", "Orang tua", "Portal → Rapor", "Orang tua menyatakan sudah menerima & membaca, boleh memberi tanggapan.", "Tidak"],
  ["Penguncian semester", "Admin", "Semester → Kunci", "Setelah akhir bulan terakhir semester / dikunci, pengaturan tetap selamanya; rapor tampil dari arsip; koreksi hanya lewat versi pengganti beralasan.", "Angka resmi permanen"],
  ["Kenaikan kelas (Genap)", "Wali kelas, kepala sekolah", "Laporan → Kenaikan Kelas", "Usulan otomatis dari rata-rata nilai rapor setahun per mapel dan kehadiran; keputusan wali disahkan kepala sekolah.", "Memakai nilai rapor"],
];

// [Kode, Besaran, Rumus (notasi), Padanan Excel, Catatan]
export const RUMUS = [
  ["R1", "Nilai materi ber-IKTP (otomatis)", "nilai = rata-rata(nilai IKTP yang diisi)", "=AVERAGE(IKTP1:IKTPn)", "Disimpan 2 desimal. IKTP kosong tidak dihitung."],
  ["R2", "Poin STNKM otomatis", "poin_d = nilai × matriks_aktivitas_d × matriks_materi_d   (d = S,T,N,K,M)", "=Nilai*MatAktivitas*MatMateri", "Bila kedua matriks bernilai 1 (kondisi sekolah saat ini), poin_d = nilai. Poin dihitung SAAT nilai disimpan: bila matriks diubah kemudian, poin lama tidak dihitung ulang (kolom \"Cek poin otomatis\" di sheet 7 menandainya). Hanya berpengaruh pada mode Absolut."],
  ["R3", "STNKM manual tanpa IKTP", "poin_d diketik guru (0–100); nilai diketik guru", "(nilai apa adanya)", "Metode MANUAL (Import Excel \"Apa Adanya\" atau sakelar STNKM manual)."],
  ["R4", "STNKM manual per IKTP", "nilai_IKTP = rata-rata(aspek yang diisi); nilai = rata-rata(nilai_IKTP); poin_d materi = rata-rata(poin_d dari IKTP yang menilai d), 0 bila tidak ada", "=AVERAGE(aspek terisi)", "Aspek kosong = tidak dinilai pada IKTP itu (minimal 1 aspek)."],
  ["R5", "Nilai yang ikut rekap", "Semua nilai semester itu, rombel itu, nilai > 0, mapel berlaku bagi siswa, KECUALI asesmen DIAGNOSTIK dan nilai asal yang sudah punya nilai remedial", "kolom \"Ikut rapor\" di sheet Telusur Nilai", "Mapel agama mengikuti agama siswa; IPA/IPS tidak dihitung di kelas 1–3."],
  ["R6", "Batas nilai remedial", "nilai_dipakai = MIN(nilai_remedial, KKM) bila kebijakan = KKM; selain itu nilai_remedial", "=IF(AND(Tipe=\"REMEDIAL\",Batas=\"KKM\"),MIN(Nilai,KKM),Nilai)", "Nilai asli tetap tersimpan; ketuntasan memakai nilai asli."],
  ["R7", "Bonus jurnal per mapel", "bonus = Σ (S+T+N+K+M) semua jurnal BONUS siswa dalam rentang semester ÷ jumlah mapel berlaku siswa", "=SUMIFS(Total,Siswa,x,Mode,\"BONUS\")/JumlahMapel", "Bisa positif atau negatif. Jurnal PISAH tidak dihitung."],
  ["R8", "Mode 1 Konvensional", "akhir = rata-rata(nilai_dipakai)", "=AVERAGEIFS(...)", "Jurnal tidak berpengaruh."],
  ["R9", "Mode 2 Hibrida (STNKM)", "akhir = rata-rata(nilai_dipakai) + bonus", "=AVERAGEIFS(...)+Bonus", "Mode yang dipakai semester ini (lihat sheet Parameter)."],
  ["R10", "Mode 3 Absolut (STNKM)", "akhir = Σ_d [rata-rata(poin_d) × bobot_d] ÷ Σ bobot + bonus", "=SUMPRODUCT(RataPoin,Bobot)/SUM(Bobot)+Bonus", "Rata-rata poin memakai poin tercatat (poin remedial bila ada)."],
  ["R11", "Nilai rapor", "rapor = bulat(min(max(akhir, 0), 100))", "=ROUND(MIN(MAX(Akhir,0),100),0)", "Dibulatkan hanya di akhir (setengah ke atas). Tidak ada nilai di atas 100 atau di bawah 0."],
  ["R12", "Ketuntasan", "Tuntas bila nilai ≥ KKM mapel", "=IF(Nilai>=KKM,\"Tuntas\",\"Belum\")", "KKM per mapel diatur di Data Sekolah → Mata Pelajaran."],
  ["R13", "Tingkat capaian (KKTP)", "Sangat Baik ≥ batas SB; Baik ≥ batas B; Cukup ≥ batas C; selain itu Perlu Bimbingan", "=IFS(N>=SB,\"Sangat Baik\",N>=B,\"Baik\",N>=C,\"Cukup\",TRUE,\"Perlu Bimbingan\")", "Batas diatur di Pengaturan Sekolah (lihat sheet Parameter)."],
  ["R14", "Nilai IKTP untuk deskripsi", "nilai IKTP = nilai remedial terbaru bila ada, selain itu rata-rata nilai reguler IKTP itu", "", "Deskripsi: 2 IKTP terkuat yang ≥ KKM (\"penguasaan …\") dan 2 terendah < KKM (\"perlu bimbingan …\")."],
  ["R15", "Rata-rata kelompok rapor", "rata-rata kelompok = Σ nilai rapor ÷ jumlah mapel bernilai (1 desimal)", "=ROUND(AVERAGE(...),1)", "Dihitung terpisah untuk Mapel Umum dan Muatan Lokal, lalu seluruhnya."],
  ["R16", "Nilai tahunan & kenaikan", "rata-rata tahunan mapel = rata-rata nilai rapor Ganjil & Genap; usulan TIDAK NAIK bila ≥ 3 mapel di bawah KKM", "=AVERAGE(Ganjil,Genap)", "Usulan saja: keputusan akhir oleh wali kelas, disahkan kepala sekolah."],
  ["R17", "Konversi jurnal di Laporan STNKM", "skor 0–100 = (skor jurnal + 5) × 10", "=(Skor+5)*10", "Hanya untuk grafik Laporan STNKM sumber \"Lengkap – Konversi\"; tidak dipakai rapor."],
];

export const JURNAL_PENJELASAN = [
  ["Mengapa ada nilai negatif dan positif?", "Jurnal anekdotal mencatat perilaku nyata siswa, baik yang patut diapresiasi maupun yang perlu dibina. Skala −5 sampai +5 per dimensi membuat keduanya tercatat secara seimbang dalam satu ukuran: positif = perilaku yang menguatkan dimensi itu, negatif = perilaku yang melemahkannya, 0 = tidak ada indikasi. Tanpa sisi negatif, profil STNKM hanya bisa naik dan tidak mencerminkan kebutuhan pembinaan."],
  ["Siapa yang memberi skor?", "Guru menulis narasi kejadian apa adanya (minimal 10 karakter). Skor diusulkan oleh mesin analisis: AI (Claude/Gemini/dll.) dengan aturan tetap (rentang −5…+5, positif untuk perilaku baik, negatif untuk pelanggaran, 0 bila tidak ada indikasi), atau Heuristik lokal berbasis kamus kata (sheet ini, bagian bawah). Guru dapat menyunting skor sebelum menyimpan; server menolak skor di luar −5…+5."],
  ["Mode Terpisah (PISAH)", "Bawaan. Skor hanya menjadi data profil STNKM (Laporan STNKM, peringatan dini) dan narasinya menjadi bahan catatan karakter wali kelas. Tidak mengubah angka rapor."],
  ["Mode Intervensi (BONUS)", "Jumlah kelima skor jurnal dijumlahkan sepanjang semester, dibagi rata ke semua mapel berlaku siswa, lalu ditambahkan ke nilai akhir setiap mapel (hanya pada mode rapor Hibrida dan Absolut). Contoh: total BONUS +6 dengan 6 mapel → +1 di setiap mapel; total −12 → −2 di setiap mapel."],
  ["Batas & pengaman", "Skor per dimensi dibatasi −5…+5; hasil akhir rapor dibatasi 0…100 lalu dibulatkan. Jurnal sensitif tetap dihitung skornya, tetapi narasinya tidak tampil di portal orang tua; portal hanya menampilkan catatan positif."],
  ["Kondisi di sekolah saat ini", "Lihat tabel statistik di bawah: bila semua jurnal semester ini bermode PISAH, maka jurnal belum mengubah angka rapor siapa pun; nilai rapor sepenuhnya berasal dari nilai akademik."],
];

// [Peran, Langkah (urut), Kapan / batas waktu, Kendali sistem]
export const SOP = [
  ["Admin", "1. Isi Data Sekolah: mapel beserta KKM, kelompok (Umum/Muatan Lokal) dan nama di rapor.\n2. Atur Aktivitas penilaian: jenis asesmen (Diagnostik/Formatif/Sumatif) dan matriks S-T-N-K-M.\n3. Atur Pengaturan Sekolah: batas KKTP (Cukup/Baik/Sangat Baik), kebijakan batas nilai remedial (KKM/Asli), skala kokurikuler.\n4. Buka semester (periode) dan rombel; tetapkan pembagian mengajar.\n5. Akhir semester: kunci semester.", "Sebelum semester dimulai; kunci setelah rapor disahkan", "Hanya admin yang mengubah/menghapus Aktivitas; indikator yang sudah dinilai tidak bisa dihapus."],
  ["Guru mata pelajaran", "1. Siapkan Materi (TP) dan IKTP.\n2. Setiap penilaian: Input Nilai → pilih kelas, mapel, periode, aktivitas, materi, tanggal → centang IKTP → isi 0–100 → Simpan. Atau Import Excel.\n3. Siswa < KKM: buat Tindak Lanjut; saat pelaksanaan input nilai tipe Remedial (hanya IKTP yang belum tuntas).\n4. Catat jurnal anekdotal bila ada kejadian; pilih PISAH (bawaan) atau BONUS dengan pertimbangan.\n5. Periksa kelengkapan di kolom Penilaian pada Materi dan tab Penilaian Pusat Rapor.", "Sepanjang semester; nilai harus lengkap sebelum wali menerbitkan rapor", "Guru hanya bisa menilai mapel yang diampu; satu siswa satu nilai reguler per kombinasi penilaian + tanggal; kiriman offline yang bentrok ditahan (409)."],
  ["Wali kelas", "1. Presensi harian.\n2. Pantau Perlu Tindakan dan peringatan dini.\n3. Isi kokurikuler dan catatan wali (boleh dibantu AI).\n4. Periksa pratinjau rapor, leger, dan kelengkapan penilaian.\n5. Terbitkan rapor kelas (QR + TTE wali).\n6. Genap: isi keputusan kenaikan.", "Setelah tanggal rapor ditetapkan kepala sekolah/admin", "Tombol Terbitkan aktif hanya bila pengaturan rapor semester sudah ditetapkan; perubahan setelah terbit ditandai \"berubah\"."],
  ["Kepala sekolah", "1. Tetapkan pengaturan rapor semester: tanggal rapor, mode kalkulasi (+bobot bila Absolut), tampilan kokurikuler, nomor SK.\n2. Pantau kelengkapan dan pemakaian.\n3. Sahkan rapor tiap kelas dengan PIN tanda tangan elektronik.\n4. Genap: sahkan keputusan kenaikan.", "Pengaturan dapat diubah (dengan alasan) sampai akhir bulan terakhir semester", "Rapor bertanda \"berubah\" tidak bisa disahkan sebelum diterbitkan ulang; setiap perubahan pengaturan tercatat di Log Aktivitas."],
  ["Orang tua / siswa", "1. Pantau nilai, jurnal positif, kehadiran lewat portal (rapor berjalan).\n2. Setelah rapor disahkan: buka rapor, tekan Sudah menerima & membaca, beri tanggapan.\n3. Pindai QR rapor untuk memeriksa keaslian.", "Setelah pengesahan", "Portal tidak menampilkan jurnal sensitif maupun catatan negatif."],
];

// [Fitur, Fungsi, Pengaruh ke angka rapor, Menu]
export const FITUR = [
  ["IKTP & Ketuntasan", "Peta ketuntasan siswa × indikator; dasar deskripsi capaian.", "Tidak langsung (deskripsi)", "Perencanaan Ajar → IKTP & Ketuntasan"],
  ["STNKM manual per IKTP", "Guru mengisi poin S-T-N-K-M sendiri per indikator.", "Ya (poin dan nilai)", "Input Nilai / Import Excel"],
  ["Tindak lanjut & remedial", "Rencana perbaikan untuk siswa < KKM, bukti pelaksanaan, kabar ke orang tua.", "Ya (nilai remedial menggantikan nilai asal, dibatasi KKM)", "Input Nilai → Tindak Lanjut"],
  ["Asesmen diagnostik", "Pemetaan kemampuan awal (kognitif & non-kognitif).", "Tidak (dikeluarkan dari rekap)", "Aktivitas berjenis DIAGNOSTIK"],
  ["Jurnal anekdotal + AI", "Narasi perilaku → skor STNKM −5…+5.", "Hanya mode BONUS", "Kegiatan Harian → Jurnal"],
  ["Poin karakter", "Apresiasi & pembinaan berbasis katalog; pengingat Perlu bimbingan.", "Tidak", "Kegiatan Harian → Poin Karakter"],
  ["Laporan STNKM", "Grafik profil S-T-N-K-M per siswa/kelas dari nilai, jurnal, atau keduanya.", "Tidak (analisis)", "Laporan → Laporan STNKM"],
  ["Peringatan dini", "Deteksi siswa berisiko: nilai di bawah KKM, tren turun, kehadiran, jurnal negatif.", "Tidak (memakai nilai rapor)", "Dashboard / Peringatan Dini"],
  ["Penilaian karya & LJK (gladi)", "Nilai karya dengan rubrik STNKM berbantuan AI; koreksi lembar jawaban.", "Ya (masuk sebagai nilai biasa)", "Penilaian Karya / Gladi"],
  ["CBT sesi ujian", "Ujian berbasis komputer, koreksi otomatis.", "Ya bila hasil dimasukkan sebagai nilai", "Sesi Ujian"],
  ["Pengaturan rapor semester", "Mode kalkulasi, tanggal, kokurikuler, nomor SK per semester.", "Ya (menentukan rumus)", "Rapor → Pengaturan"],
  ["Rapor resmi ber-QR + TTE", "Terbit, sahkan, arsip, verifikasi keaslian.", "Membekukan angka", "Rapor"],
  ["Leger & kelengkapan penilaian", "Rekap nilai rapor satu kelas; cek siswa/mapel yang belum lengkap.", "Tidak (rekap)", "Pusat Rapor"],
  ["Mapel gabungan (PJOK)", "Nilai PJOK diambil dari materi mapel lain yang dicentang.", "Ya (salinan nilai)", "Data Sekolah → Mapel gabungan"],
  ["Kenaikan kelas", "Usulan otomatis dari nilai setahun & kehadiran.", "Memakai nilai rapor", "Laporan → Kenaikan Kelas"],
  ["Log Aktivitas", "Jejak audit setiap perubahan nilai, pengaturan, terbit, sahkan.", "Tidak (audit)", "Pengaturan → Log Aktivitas"],
];

// [Aspek, SAPrapor] — kolom SIS dan catatan diisi pembanding
export const BANDING_SIS = [
  ["Skala nilai", "0–100 per penilaian; poin STNKM 0–100 per dimensi; jurnal −5…+5"],
  ["Komponen nilai", "Penilaian formatif & sumatif per materi/TP (diagnostik tidak dihitung); jurnal BONUS opsional"],
  ["Pembobotan", "Rata-rata sederhana (Konvensional/Hibrida) atau rata-rata tertimbang dimensi S-T-N-K-M (Absolut); tidak ada bobot PH/PTS/PAS terpisah"],
  ["Satuan penilaian", "Materi (TP) dengan indikator IKTP; nilai materi = rata-rata IKTP"],
  ["KKM / KKTP", "KKM per mapel (tuntas); KKTP sekolah untuk tingkat capaian Cukup/Baik/Sangat Baik"],
  ["Remedial", "Rencana tindak lanjut per siswa; nilai remedial menggantikan nilai asal; dibatasi KKM (kebijakan sekolah)"],
  ["Pengayaan", "Tidak dihitung khusus (dicatat sebagai penilaian biasa bila dinilai)"],
  ["Sikap / karakter", "Dimensi K dalam STNKM + jurnal anekdotal + poin karakter; masuk angka hanya bila jurnal BONUS"],
  ["Deskripsi capaian", "Otomatis dari IKTP terkuat/terlemah; tanpa IKTP dari dimensi STNKM tertinggi/terendah"],
  ["Pembulatan", "Hanya di nilai akhir rapor, bilangan bulat (setengah ke atas); tingkat antara 2 desimal"],
  ["Kokurikuler / P5", "8 dimensi profil lulusan, predikat BB/MB/BSH/SB, deskripsi; tidak berupa angka"],
  ["Ekstrakurikuler", "Predikat SB/B/C/K + keterangan"],
  ["Kehadiran", "Dicetak di rapor; tidak memengaruhi nilai; memicu pembinaan"],
  ["Kenaikan kelas", "Usulan otomatis (≥ 3 mapel di bawah KKM = tidak naik) + keputusan wali + pengesahan kepala sekolah"],
  ["Pengesahan & keaslian", "Tanda tangan elektronik ber-PIN, QR verifikasi, arsip permanen, versi pengganti beralasan"],
  ["Akses orang tua", "Portal: rapor berjalan, rapor resmi, tanda terima & tanggapan"],
  ["Jejak audit", "Log Aktivitas untuk semua perubahan"],
];

export const ISTILAH = [
  ["STNKM", "Lima dimensi capaian: Skill, Teori, Nalar, Karakter, Minat."],
  ["CP", "Capaian Pembelajaran (kurikulum nasional)."],
  ["High Level", "Elemen CP per mapel."],
  ["TP", "Tujuan Pembelajaran; di aplikasi melekat pada Materi."],
  ["IKTP", "Indikator Ketercapaian Tujuan Pembelajaran; satuan penilaian terkecil."],
  ["KKM", "Kriteria Ketuntasan Minimal per mapel; batas tuntas."],
  ["KKTP", "Kriteria Ketercapaian TP; batas tingkat capaian (Cukup/Baik/Sangat Baik)."],
  ["Aktivitas (MBK)", "Jenis penilaian beserta jenis asesmen dan matriks bobot dimensi."],
  ["Matriks", "Pengali per dimensi pada Aktivitas dan Materi (bawaan 1,00)."],
  ["OTOMATIS / MANUAL", "Cara poin STNKM diisi: dihitung dari nilai × matriks, atau diketik guru."],
  ["Reguler / Remedial", "Tipe nilai: penilaian biasa atau perbaikan atas rencana tindak lanjut."],
  ["BONUS / PISAH", "Mode dampak jurnal: Intervensi (mengubah angka rapor) atau Terpisah (catatan saja)."],
  ["Konvensional / Hibrida / Absolut", "Mode kalkulasi rapor 1 / 2 / 3 (lihat Rumus R8–R10)."],
  ["Terbit / Sahkan", "Wali kelas menerbitkan (QR + TTE wali); kepala sekolah mengesahkan (TTE ber-PIN)."],
  ["Arsip rapor", "Salinan isi rapor saat terbit; menjadi sumber resmi setelah semester tetap."],
  ["PBPM", "Pengkajian Budaya Papua dan Modernisasi: kurikulum sekolah berbasis aset (manusia–budaya–alam) + STES (Sains, Teknologi, Entrepreneurship, Sosial). SAPrapor adalah implementasinya; pelaporan nasional mengikuti."],
];
