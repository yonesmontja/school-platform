"""Workbook konsep SAPrapor: RIM, Problem Statement, What We Want, Kurikulum, FBD, URS, ARS, Skema Data, API, RBAC, NFR, Backlog."""
import json, sys, collections
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.drawing.image import Image as XLImage
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo
from data_konsep import ZONA, BLOK, PENDUKUNG

import os
S = os.path.dirname(os.path.abspath(__file__)) + "/"  # tabel.txt & rute.json ditaruh di folder ini (lihat README)
OUT = sys.argv[1]
HIJAU, BIRU, EMAS, GELAP = "1F6F5C", "1F3B73", "9A5B13", "14213D"
tipis = Side(style="thin", color="C9D1DC")
BINGKAI = Border(left=tipis, right=tipis, top=tipis, bottom=tipis)
WRAP = Alignment(wrap_text=True, vertical="top")

wb = Workbook()

def lembar(nama, judul, sub=None, warna=HIJAU):
    ws = wb.create_sheet(nama)
    ws.sheet_view.showGridLines = False
    ws["A1"] = judul
    ws["A1"].font = Font(size=16, bold=True, color=warna)
    if sub:
        ws["A2"] = sub
        ws["A2"].font = Font(size=10, italic=True, color="555555")
    return ws

def tabel(ws, baris0, kepala, data, lebar, nama, warna=HIJAU):
    for j, k in enumerate(kepala, 1):
        c = ws.cell(row=baris0, column=j, value=k)
        c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor=warna)
        c.alignment = Alignment(wrap_text=True, vertical="center"); c.border = BINGKAI
    for i, r in enumerate(data, 1):
        for j, v in enumerate(r, 1):
            c = ws.cell(row=baris0 + i, column=j, value=v)
            c.alignment = WRAP; c.border = BINGKAI
    for j, w in enumerate(lebar, 1):
        ws.column_dimensions[get_column_letter(j)].width = w
    ref = f"A{baris0}:{get_column_letter(len(kepala))}{baris0 + len(data)}"
    t = Table(displayName=nama, ref=ref)
    t.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True)
    ws.add_table(t)
    ws.freeze_panes = ws.cell(row=baris0 + 1, column=1)
    return baris0 + len(data) + 2

def blok_teks(ws, r, judul, isi, warna=HIJAU, kol=6):
    ws.cell(row=r, column=1, value=judul).font = Font(size=12, bold=True, color=warna)
    r += 1
    for baris in isi:
        c = ws.cell(row=r, column=1, value=baris); c.alignment = WRAP
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=kol)
        ws.row_dimensions[r].height = max(18, 15 * (1 + len(str(baris)) // 120))
        r += 1
    return r + 1

# ============ 0 Sampul ============
ws = wb.active; ws.title = "0_Sampul"; ws.sheet_view.showGridLines = False
ws["A1"] = "DOKUMEN KONSEP APLIKASI SAPrapor"; ws["A1"].font = Font(size=20, bold=True, color=GELAP)
ws["A2"] = "User Requirements (URS), Application Specifications (ARS) & Functional Block Diagram — Implementasi Kurikulum PBPM di Sekolah Anak Papua"
ws["A2"].font = Font(size=12, italic=True, color=HIJAU)
identitas = [
    ("Kode dokumen", "SAP-TECH-URS-ARS-001"),
    ("Versi & status", "1.0 — Konsep awal hasil rekayasa balik (reverse engineering) aplikasi yang sudah berjalan"),
    ("Tanggal", "16 Desember 2026"),
    ("Sekolah", "Sekolah Anak Papua (SAP) — Sekolah Dasar, Nabire, Papua Tengah"),
    ("Kurikulum inti", "PBPM — Pengkajian Budaya Papua dan Modernisasi: Realita → Imajinasi → Makna → Produk anak tanpa peringkat"),
    ("Kurikulum nasional (pelaporan)", "KTSP → Kurikulum Merdeka → Pembelajaran Mendalam (Deep Learning): diadopsi untuk pelaporan ke dinas pendidikan & templat pemerintah (e-Rapor, Dapodik)"),
    ("Aplikasi", "SAPrapor — https://web.saprapor.com (web, PWA, Android TWA)"),
    ("Pemohon (pemilik produk)", "Sekolah Anak Papua — kepala sekolah & pengelola"),
    ("Pelaksana", "Tim Pengembang SAPrapor"),
    ("Sumber data", "Repositori school-platform (Next.js 16 + Laravel 13 + PostgreSQL 16), roadmap baris 1–41, basis data produksi (jumlah baris per tabel per 16 Des 2026)"),
    ("Ukuran sistem saat ini", "160 tabel · 795 rute API · 83 halaman · 9 peran · 41 baris roadmap (39 selesai, 1 berjalan, 1 belum mulai)"),
]
for i, (k, v) in enumerate(identitas, 4):
    ws.cell(row=i, column=1, value=k).font = Font(bold=True)
    c = ws.cell(row=i, column=2, value=v); c.alignment = WRAP
    ws.cell(row=i, column=1).border = BINGKAI; c.border = BINGKAI
ws.column_dimensions["A"].width = 32; ws.column_dimensions["B"].width = 120
r = len(identitas) + 6
ws.cell(row=r, column=1, value="Isi workbook").font = Font(size=12, bold=True, color=HIJAU)
isi = [("1_RIM", "Realita, Imajinasi, Pemaknaan (RIM) — titik berangkat PBPM"), ("2_Problem_WWW", "Problem statement & What We Want"),
       ("3_Kurikulum", "PBPM sebagai inti; kurikulum nasional sebagai kerangka pelaporan"), ("4_FBD", "Functional Block Diagram (gambar) + pemetaan 14 blok, 3 gerbang"),
       ("5_Pendukung", "7 fungsi pendukung lintas proses"), ("6_URS", "User Requirements Specification (UR-01 … )"),
       ("7_ARS_Modul", "Spesifikasi modul aplikasi (halaman, API, tabel)"), ("8_Skema_Data", "160 tabel per domain + jumlah baris tercatat"),
       ("9_API", "Rute API per kelompok"), ("10_RBAC", "Matriks hak akses 9 peran"), ("11_NFR", "Persyaratan non-fungsional"),
       ("12_Backlog_Gap", "Celah & pekerjaan lanjutan, termasuk usulan penguatan PBPM")]
for i, (k, v) in enumerate(isi, r + 1):
    ws.cell(row=i, column=1, value=k).font = Font(color=BIRU, bold=True); ws.cell(row=i, column=2, value=v)

# ============ 1 RIM ============
ws = lembar("1_RIM", "RIM — Realita · Imajinasi · Pemaknaan", "Dokumen konsep ini mengikuti alur PBPM itu sendiri: berangkat dari realita, membayangkan, lalu memaknai.")
rim = [
    ("REALITA", "R-01", "Konteks anak", "Anak Sekolah Anak Papua hidup dalam budaya kampung, suku, kebun, sungai, dan laut; belajar paling bermakna bila berangkat dari pengalaman mereka sendiri.", "Peta Tema PBPM; Diagnostik nonkognitif"),
    ("REALITA", "R-02", "Kurikulum ganda", "Sekolah menjalankan kurikulum sendiri (PBPM) sekaligus wajib melapor ke dinas dengan format kurikulum nasional yang terus berganti: KTSP → Kurikulum Merdeka (CP/TP, P5) → Pembelajaran Mendalam (RPM 2025, BSKAP 058).", "Perangkat Ajar; Rapor; Ekspor e-Rapor"),
    ("REALITA", "R-03", "Infrastruktur", "Sinyal di kelas tidak stabil; perangkat utama guru dan orang tua adalah HP Android; listrik & internet tidak selalu ada.", "Offline queue; PWA; Android TWA"),
    ("REALITA", "R-04", "Data tersebar", "Sebelum aplikasi: nilai di lembar Excel, jurnal di buku catatan, presensi di kertas, rapor di e-Rapor; data diketik berulang dan jejak anak terputus antar-tahun.", "Satu basis data PostgreSQL (160 tabel)"),
    ("REALITA", "R-05", "Beban guru", "Waktu guru tersita untuk dokumen perangkat ajar, soal, laporan, dan administrasi; sedikit waktu untuk mendampingi anak.", "AI asisten; Perlu Tindakan"),
    ("REALITA", "R-06", "Karakter sulit diukur", "Catatan perilaku naratif tidak pernah tersambung dengan capaian akademik; rapor hanya angka.", "Jurnal anekdotal → STNKM"),
    ("REALITA", "R-07", "Administrasi sekolah", "SPMB, mutasi, keuangan, surat, inventaris, perpustakaan, UKS, BK, dan kepegawaian dikerjakan terpisah dan manual.", "Administrasi Sekolah (submodul)"),
    ("REALITA", "R-08", "Data tercatat saat ini", "Per 16 Des 2026: 14 siswa, 3 kelas, 3 guru, 11 akun; 1.701 nilai, 521 nilai indikator, 1.064 presensi, 146 jurnal, 28 sesi jadwal, 96 rapor terbit, 16 rencana remedial, 145 materi/TP, 131 indikator, 29 soal, 7 video belajar, 6.851 log aktivitas.", "8_Skema_Data"),
    ("IMAJINASI", "I-01", "Satu siklus PBPM tercatat", "Setiap tema PBPM dirancang (spider web), dijadwalkan, dijalankan, menghasilkan produk anak, lalu dimaknai — semuanya tercatat di satu aplikasi dan terlihat oleh orang tua.", "Blok 3 → 5 → 8 → 10"),
    ("IMAJINASI", "I-02", "Isi sekali, lapor ke mana saja", "Guru mencatat sekali dalam bahasa PBPM & STNKM; sistem menyusun rapor sekolah, laporan dinas (e-Rapor, Dapodik), dan portal orang tua dari data yang sama.", "Blok 9 → 11 → 12"),
    ("IMAJINASI", "I-03", "Anak dibaca utuh", "Perkembangan setiap anak terlihat dalam lima dimensi STNKM (Skill, Teori, Nalar, Karakter, Minat) dari kelas 1 hingga lulus, tanpa dibandingkan dengan teman.", "Laporan STNKM; Rekam jejak"),
    ("IMAJINASI", "I-04", "Guru didampingi AI", "AI menyiapkan draf (peta tema, ATP, modul, soal, rubrik, catatan wali); guru dan kepala sekolah yang memutuskan.", "Fungsi pendukung I"),
    ("IMAJINASI", "I-05", "Bekerja di mana saja", "Guru dapat mengisi presensi, nilai, jurnal dari HP di kelas tanpa sinyal; data tersinkron saat sinyal kembali tanpa saling menimpa.", "Offline tahap 1–2"),
    ("IMAJINASI", "I-06", "Sekolah tertata", "Seluruh layanan sekolah (SPMB sampai mutasi, keuangan sampai UKS) berjalan dalam satu sistem dengan surat resmi bernomor, bertanda tangan elektronik, dan dapat diverifikasi publik.", "Administrasi; TTE; Verifikasi QR"),
    ("PEMAKNAAN", "M-01", "Budaya Papua & modernisasi", "Teknologi dipakai untuk menguatkan budaya lokal dan membuka wawasan modern, bukan menggantikannya.", "PBPM"),
    ("PEMAKNAAN", "M-02", "Tanpa peringkat", "Produk dan capaian anak dihargai tanpa ranking; portal tidak membandingkan anak.", "Portal; Karakter; Penilaian karya"),
    ("PEMAKNAAN", "M-03", "Manusia memutuskan", "AI hanya asisten; setiap keluaran AI diperiksa guru dan disetujui kepala sekolah; data pribadi anak tidak dikirim ke AI.", "Gerbang G1; kebijakan AI"),
    ("PEMAKNAAN", "M-04", "Data adalah amanah", "Jejak audit, tanda tangan elektronik, verifikasi publik, privasi foto & tanda tangan, cadangan harian: kepercayaan orang tua dan dinas.", "Fungsi pendukung D & K"),
    ("PEMAKNAAN", "M-05", "Kemandirian sekolah", "Sekolah memiliki sistemnya sendiri yang tumbuh dari kebutuhan nyata, bukan menyesuaikan diri pada aplikasi umum.", "Roadmap 41 baris"),
]
tabel(ws, 4, ["Tahap RIM", "ID", "Aspek", "Uraian", "Jejak di aplikasi"], rim, [13, 7, 26, 110, 34], "RIM")

# ============ 2 Problem & WWW ============
ws = lembar("2_Problem_WWW", "Problem Statement & What We Want")
r = blok_teks(ws, 3, "Problem Statement", [
    "Sekolah Anak Papua menjalankan kurikulum PBPM yang berangkat dari realita anak Papua, tetapi wajib melapor ke dinas dengan format kurikulum nasional yang terus berganti (KTSP → Kurikulum Merdeka → Pembelajaran Mendalam).",
    "Tanpa sistem terpadu, guru mencatat dua kali dalam dua bahasa kurikulum, jejak perkembangan anak terputus antar-semester, makna pembelajaran PBPM (realita, imajinasi, makna, produk) tidak tampak di laporan resmi, dan pekerjaan administrasi menyita waktu pendampingan anak — di lingkungan dengan sinyal tidak stabil dan perangkat utama HP.",
    "Pertanyaan kunci (How Might We): Bagaimana satu aplikasi dapat menjadikan PBPM sebagai alur kerja harian guru, sambil secara otomatis memenuhi kewajiban pelaporan kurikulum nasional, tanpa menambah beban guru dan tanpa membandingkan anak?",
], GELAP)
www = [
    ("WWW-01", "PBPM menjadi tulang punggung alur kerja", "Peta tema PBPM per kelas menggerakkan jadwal, perangkat ajar, dan produk anak", "Blok 3, 5, 8", "Tersedia (perlu dipakai: 0 peta tema tercatat)"),
    ("WWW-02", "Satu kali isi, banyak laporan", "Nilai per indikator & jurnal diisi sekali; rapor sekolah, e-Rapor, Dapodik, portal dibangkitkan dari data yang sama", "Blok 9, 11, 12", "Parsial (format e-Rapor resmi menunggu)"),
    ("WWW-03", "Perkembangan anak utuh tanpa peringkat", "STNKM 5 dimensi untuk nilai & perilaku; tidak ada ranking di portal", "Blok 7, 9, 10", "Tersedia"),
    ("WWW-04", "Tindak lanjut tidak pernah terlewat", "Nilai < KKM otomatis menjadi rencana remedial; peringatan dini siswa berisiko", "Gerbang D1", "Tersedia"),
    ("WWW-05", "Keputusan tetap di tangan manusia", "Setiap draf AI melewati guru & kepala sekolah; data pribadi tidak dikirim ke AI", "Gerbang G1, fungsi I", "Tersedia"),
    ("WWW-06", "Bekerja tanpa sinyal", "Presensi, nilai, jurnal, portofolio tetap bisa diisi offline & tersinkron aman", "Fungsi D", "Tersedia"),
    ("WWW-07", "Orang tua menjadi mitra", "Portal & WA: capaian, tindak lanjut, kehadiran, rapor resmi, pesan, pindah sekolah", "Blok 12, fungsi P", "Tersedia"),
    ("WWW-08", "Dokumen resmi tepercaya", "Rapor & surat bertanda tangan elektronik ber-PIN, bernomor, dan dapat diverifikasi lewat QR", "Gerbang D2, fungsi K", "Tersedia"),
    ("WWW-09", "Sekolah tertata dalam satu sistem", "SPMB, mutasi (alur Dapodik), keuangan, surat, inventaris, perpustakaan, UKS, BK, kepegawaian", "Fungsi A", "Tersedia (pembayaran daring belum)"),
    ("WWW-10", "Mutu pembelajaran terus membaik", "Supervisi akademik, analitik lintas semester, pemakaian aplikasi, dan umpan balik orang tua kembali ke perencanaan", "Blok 14 → Blok 3", "Tersedia"),
]
tabel(ws, r + 1, ["ID", "What We Want", "Wujud dalam sistem", "FBD", "Status"], www, [10, 42, 80, 18, 36], "WWW", BIRU)

# ============ 3 Kurikulum ============
ws = lembar("3_Kurikulum", "PBPM sebagai Inti, Kurikulum Nasional sebagai Kerangka Pelaporan",
            "Inti kurikulum Sekolah Anak Papua adalah PBPM. Kurikulum nasional diadopsi untuk pelaporan ke dinas pendidikan dan templat pemerintah.")
kur = [
    ("PBPM (inti SAP)", "Pengkajian Budaya Papua dan Modernisasi", "Realita (pengalaman anak Papua) → Imajinasi (apa yang anak buat) → Makna (nilai yang ditemukan) → Produk anak tanpa peringkat; satu tema lintas mapel per kelas (spider web)",
     "Peta Tema (minggu: judul, realita, imajinasi, makna, produk), kalibrasi per mapel, pola slot → Buat Jadwal, cek keselarasan, AI susun peta tema & jadwal tema", "peta_tema, trans_jadwal, penilaian_karya, trans_portofolio"),
    ("STNKM (model penilaian SAP)", "Skill · Teori · Nalar · Karakter · Minat", "Bahasa bersama nilai akademik & catatan perilaku; dibaca per anak tanpa perbandingan",
     "Bobot STNKM per TP, rubrik STNKM, mesin skor jurnal, laporan STNKM kelas/siswa", "master_materi, rubrik_stnkm, trans_nilai, trans_jurnal"),
    ("KTSP (2006)", "Kurikulum Tingkat Satuan Pendidikan", "Riwayat: KKM per mapel, rapor angka", "KKM per mapel tetap dipakai untuk ketuntasan & remedial", "subjects (kkm)"),
    ("Kurikulum Merdeka (2022)", "CP per fase, TP, ATP, P5, asesmen diagnostik–formatif–sumatif", "Kerangka data pelaporan: CP → ATP → TP → IKTP; KKTP; kokurikuler/P5; rapor deskriptif",
     "Perangkat Ajar (CP, ATP), Master Materi (TP), IKTP, Diagnostik, Kokurikuler/P5, Rapor, Ekspor e-Rapor", "capaian_pembelajaran, atp, master_indikator, trans_nilai_p5"),
    ("Pembelajaran Mendalam (2025)", "Deep Learning: berkesadaran, bermakna, menggembirakan; RPM 2025; BSKAP 058/H/KR/2025", "Format modul ajar RPM; skala Berkembang/Cakap/Mahir; prinsip sejalan dengan PBPM",
     "Modul ajar RPM berbantuan AI, sakelar skala 3/4 tingkat kokurikuler, Prota/Promes", "modul_ajar, pengaturan_rapor"),
    ("Pelaporan pemerintah", "e-Rapor, Dapodik, templat dinas", "Laporan resmi ke dinas dari data yang sama", "Ekspor e-Rapor (menunggu format resmi operator), langkah Dapodik pada mutasi, NISN (sakelar), buku induk", "trans_rapor_terbit, mutasi_siswa, students"),
]
tabel(ws, 4, ["Kerangka", "Nama/isi", "Peran di SAP", "Wujud di SAPrapor", "Tabel utama"], kur, [26, 40, 60, 70, 40], "Kurikulum")

# ============ 4 FBD ============
ws = lembar("4_FBD", "Functional Block Diagram — Alur Pembelajaran PBPM di SAPrapor",
            "3 zona (Realita · Imajinasi · Pemaknaan), 14 blok proses, 3 gerbang keputusan (G1, D1, D2), siklus makna Blok 14 → Blok 3, 7 fungsi pendukung.")
gb = XLImage(S + "../FBD_SAPrapor_PBPM_v1.png"); gb.width, gb.height = 1560, int(1560 * 1735 / 2600)
ws.add_image(gb, "A4")
mulai = 4 + int(gb.height / 20) + 3
zona_nama = {z[0]: f"{z[0]} · {z[1]}" for z in ZONA}
tabel(ws, mulai, ["Blok", "Zona", "Nama proses", "Alat/fitur aplikasi", "Pelaku", "Titik kendali", "Pendukung", "Modul/halaman", "Status"],
      [(b[0], zona_nama[b[1]], *b[2:]) for b in BLOK], [7, 16, 30, 60, 28, 48, 12, 40, 26], "FBD")

# ============ 5 Pendukung ============
ws = lembar("5_Pendukung", "7 Fungsi Pendukung Lintas Proses")
tabel(ws, 4, ["Kode", "Fungsi", "Cakupan", "Blok yang memakai"],
      [(k, n, ket, ", ".join(b[0] for b in BLOK if k in [x.strip() for x in b[6].split(",")])) for k, n, ket, _ in PENDUKUNG], [8, 36, 90, 30], "Pendukung")

# ============ 6 URS ============
ws = lembar("6_URS", "User Requirements Specification (URS)", "Status: Tersedia = berjalan di produksi · Parsial · Gap = belum dibangun · Usulan = perlu keputusan pemilik produk.", BIRU)
U = [
 ("UR-01","3","27","P0","Kepala sekolah, Wakakur","Sebagai kepala sekolah, saya menetapkan Peta Tema PBPM per kelas (spider web: tema, cabang mapel dengan kalibrasi, minggu berisi realita–imajinasi–makna–produk).","Satu tema lintas mapel per kelas; AI dapat menyusun draf; maks. 3 perubahan; tema dapat dijadikan pola sesi Jadwal dengan sinkron dua arah dan cek keselarasan.","Perangkat Ajar → Peta Tema","Tersedia"),
 ("UR-02","3","28","P0","Kepala sekolah, Admin","Sebagai kepala sekolah, saya menetapkan Kalender Akademik sebagai sumber tunggal hari efektif, libur, dan agenda.","Penetapan bernomor SK; seret-ubah dengan simulasi dampak; ekspor PDF/XLSX/PNG; jadwal & presensi menolak hari libur.","Kaldik; Hari Libur","Tersedia"),
 ("UR-03","4","3, 17","P0","Guru, Kepala sekolah","Sebagai guru, saya menurunkan CP menjadi ATP, TP (materi), dan IKTP, lalu menyusun modul ajar format RPM dengan bantuan AI.","Rantai CP→ATP→TP→IKTP tersimpan sebagai data; modul disetujui kepala sekolah sebelum dipakai; tertaut ke jadwal & jurnal.","Perangkat Ajar; Master Materi; IKTP","Tersedia"),
 ("UR-04","4","27","P1","Guru, Kepala sekolah","Sebagai guru, saya menyusun Prota/Promes dari ATP dan jadwal dengan minggu efektif otomatis.","Promes dihitung dari ATP + jadwal + Kaldik; status otomatis.","Program Ajar","Tersedia"),
 ("UR-05","G1","16, 17","P0","Kepala sekolah","Sebagai kepala sekolah, saya menyetujui atau mengembalikan perangkat ajar, soal, dan peta tema.","Antrean di Perlu Tindakan; draf AI tidak terpakai sebelum disetujui.","Perangkat Ajar; Bank Soal","Tersedia"),
 ("UR-06","1","26, 41","P0","Operator/TU, Orang tua","Sebagai operator, saya menerima murid baru dan siswa pindahan lewat SPMB daring (jalur murid baru & pindahan).","Formulir publik tanpa login; verifikasi berkas; murid pindahan diterima lewat Surat Persetujuan Mutasi bertanda tangan elektronik; Tarik Data Dapodik sebelum menjadi siswa.","SPMB; Mutasi Siswa","Tersedia"),
 ("UR-07","1","3, 20 Nov","P0","Admin, Wali kelas","Sebagai admin, saya mengelola data siswa, keluarga, pas foto, dan rombel per semester.","Keluarga tidak ganda; riwayat rombel per semester; NISN hanya tampil bila sakelar menyala.","Master Siswa; Master Keluarga; Pemetaan Rombel","Tersedia"),
 ("UR-08","2","10","P1","Guru, Wali kelas","Sebagai wali kelas, saya mencatat asesmen diagnostik kognitif dan nonkognitif di awal semester.","Diagnostik tidak masuk rapor; siswa dikelompokkan menurut KKTP; ringkasan kelas untuk AI tanpa nama.","Diagnostik","Tersedia"),
 ("UR-09","5","5, 27","P0","Guru","Sebagai guru, saya melihat jadwal hari ini dan mengisi jurnal mengajar per sesi.","Jadwal mingguan dengan pola tema; Hari Ini di HP; sesi tertaut modul/tema.","Jadwal; Hari Ini","Tersedia"),
 ("UR-10","6","5, 27","P0","Guru, Wali kelas","Sebagai guru, saya mengisi presensi harian dan per mapel dari HP, termasuk saat offline.","Status otomatis; Sabtu tutup; pembinaan kehadiran dengan tindak lanjut; orang tua dikabari dengan jam tenang.","Presensi","Tersedia"),
 ("UR-11","7","5","P0","Guru, Wali kelas","Sebagai guru, saya menulis jurnal anekdotal yang diterjemahkan menjadi skor STNKM.","Mode AI atau heuristik; guru memeriksa; terhubung ke laporan STNKM & catatan wali.","Jurnal","Tersedia"),
 ("UR-12","7","40C","P1","Guru, Konselor","Sebagai guru, saya mencatat poin karakter (apresiasi/pembinaan) tanpa peringkat dan merujuk kasus ke BK.","Rekap kelas tanpa peringkat; catatan sesi BK rahasia; panggilan orang tua bersurat.","Karakter; Bimbingan","Tersedia"),
 ("UR-13","8","37","P1","Guru, Siswa, Orang tua","Sebagai guru, saya memberi tugas/PR dengan tenggat dan menerima kiriman dari portal.","Lampiran foto/PDF; nilai & komentar atau dikembalikan; kirim ke Input Nilai.","Tugas","Tersedia"),
 ("UR-14","8","35","P0","Guru","Sebagai guru, saya menilai produk/karya anak dengan rubrik STNKM dari foto HP.","Rubrik umum & spesifik; usulan level AI; persetujuan guru; masuk nilai & e-portofolio.","Penilaian Karya; Portofolio","Tersedia"),
 ("UR-15","8","16, 24","P1","Guru, Siswa","Sebagai guru, saya menyusun bank soal per TP, paket soal, ujian online (CBT), dan LJK.","Sesi ujian bertoken; stimulus AKM; varian soal AI; koreksi foto; analisis butir.","Bank Soal; Ujian; Sesi Ujian","Tersedia"),
 ("UR-16","9","4","P0","Guru","Sebagai guru, saya menginput nilai per indikator (IKTP) atau mengimpor dari Excel.","Mesin STNKM; pita KKTP; guru penilai tercatat; offline dengan deteksi bentrok (Timpa).","Input Nilai; Import Excel","Tersedia"),
 ("UR-17","D1","7","P0","Guru, Wali kelas","Sebagai guru, saya ditegur sistem bila nilai < KKM dan menjalankan remedial per indikator.","Rencana tindak lanjut otomatis; nilai asli tetap; batas nilai remedial sesuai kebijakan; orang tua dikabari.","Remedial; Perlu Tindakan","Tersedia"),
 ("UR-18","D1","27","P1","Wali kelas, Kepala sekolah","Sebagai wali kelas, saya menerima peringatan dini siswa berisiko (nilai, kehadiran, perilaku).","Daftar risiko dengan tindak lanjut tercatat.","Peringatan Dini","Tersedia"),
 ("UR-19","10","8, 27","P1","Guru, Kepala sekolah","Sebagai kepala sekolah, saya membaca laporan STNKM, IKTP & ketuntasan, dan analitik lintas semester.","Per kelas & per siswa; indikator perlu perhatian; ekspor.","Laporan STNKM; IKTP; Analitik; Rekam Jejak","Tersedia"),
 ("UR-20","11","6, 28 Nov","P0","Wali kelas","Sebagai wali kelas, saya menyusun rapor: deskripsi dari indikator, catatan wali (AI), kokurikuler, ekskul, muatan lokal.","Pengaturan rapor per semester terkunci; kelompok Umum & Muatan Lokal; rata-rata per kelompok.","Rapor; Ekskul; P5","Tersedia"),
 ("UR-21","11","34","P1","Admin, Kepala sekolah","Sebagai kepala sekolah, saya menjalankan gladi tutup semester pada salinan data sebelum rapor terbit.","Pemeriksaan tersimpan dengan tindak lanjut; berita acara bertanda tangan.","Gladi Semester; Tutup Semester","Tersedia"),
 ("UR-22","D2","29, 31","P0","Kepala sekolah","Sebagai kepala sekolah, saya mengesahkan rapor dengan tanda tangan elektronik ber-PIN.","Kode verifikasi & QR; kaki halaman bernomor SK; Halaman x dari y; arsip rapor final.","Rapor; Tanda Tangan","Tersedia"),
 ("UR-23","12","10, 27","P0","Orang tua, Siswa","Sebagai orang tua, saya melihat capaian, tindak lanjut, jadwal, kehadiran, rapor resmi, dan menyatakan menerima rapor.","Portal tanpa perbandingan antarsiswa; tanda terima dapat dibatalkan sesudah sah; pesan ke wali kelas.","Portal; Pesan","Tersedia"),
 ("UR-24","12","6, 15","P0","Operator, Wali kelas","Sebagai operator, saya mengekspor data ke e-Rapor dan menyiapkan data Dapodik dari data PBPM yang sama.","Ekspor e-Rapor sesuai format resmi dinas.","Rapor → Ekspor e-Rapor","Parsial (menunggu berkas format dari operator)"),
 ("UR-25","12","27","P1","Siapa pun","Sebagai pihak luar, saya memverifikasi keaslian rapor, surat, kartu siswa, dan TTE lewat QR.","Halaman verifikasi publik; inisial nama untuk privasi.","Verifikasi","Tersedia"),
 ("UR-26","13","20 Nov","P0","Wali kelas, Kepala sekolah","Sebagai kepala sekolah, saya menjalankan pergantian semester dan kenaikan kelas.","Riwayat rombel & wali per semester; pantauan kenaikan; status siswa.","Kenaikan; Pantauan Kenaikan","Tersedia"),
 ("UR-27","13","41","P0","Orang tua, Operator, Kepala sekolah","Sebagai orang tua, saya mengajukan pindah sekolah dan sekolah memprosesnya mengikuti alur Dapodik.","Templat permohonan & pernyataan; Surat Persetujuan Mutasi ber-TTE; SK Dapodik; portal baca saja 30 hari.","Mutasi Siswa; Portal","Tersedia"),
 ("UR-28","13","33","P2","Wali kelas, Admin","Sebagai admin, saya melihat riwayat cetak rapor per siswa.","Saringan, ekspor PDF & Excel.","Riwayat Cetak","Tersedia"),
 ("UR-29","14","38","P1","Kepala sekolah, Guru","Sebagai kepala sekolah, saya menjalankan supervisi akademik terjadwal.","Instrumen berskor 1–4; refleksi guru; lembar PDF bertanda tangan; tindak lanjut.","Supervisi","Tersedia"),
 ("UR-30","14","18","P2","Admin, Kepala sekolah","Sebagai admin, saya memantau pemakaian aplikasi dan hambatan teknis.","Dasbor adopsi fitur per peran.","Pemakaian","Tersedia"),
 ("UR-31","A","26, 40","P1","Operator, Admin","Sebagai operator, saya mengelola keuangan (tagihan, pembayaran, kuitansi, kas), surat & arsip, inventaris.","Kuitansi bernomor; surat ber-QR; inventaris & stok; tujuan bayar GoPay/DANA/bank.","Keuangan; Surat; Inventaris","Tersedia (pembayaran daring belum)"),
 ("UR-32","A","40","P1","Guru, Staf","Sebagai guru, saya mencatat kehadiran dari HP dalam radius sekolah dan mengajukan izin.","Hanya jarak disimpan; status menurut jam kerja & Kaldik; guru pengganti per sesi.","Kehadiran Staf","Tersedia"),
 ("UR-33","A","40","P1","Petugas perpustakaan, Siswa","Sebagai petugas, saya mengelola katalog, peminjaman dengan pindai QR, dan jurnal membaca.","Tanpa denda; target buku per kelas; diperiksa wali kelas.","Perpustakaan","Tersedia"),
 ("UR-34","A","40D","P1","Guru, Petugas UKS, Orang tua","Sebagai petugas UKS, saya mencatat kunjungan, pemeriksaan berkala, dan stok obat.","Profil kesehatan rahasia diisi orang tua; status gizi IMT/U; kabar WA bila dipulangkan.","UKS","Tersedia"),
 ("UR-35","P","39","P1","Kepala sekolah, Wali kelas, Pembina","Sebagai kepala sekolah, saya menerbitkan pengumuman sekolah/kelas/ekskul dengan konfirmasi orang tua.","Kategori darurat; kabar WA dengan jam tenang; rekap konfirmasi.","Pengumuman","Tersedia"),
 ("UR-36","I","16, 17, 23","P0","Guru, Kepala sekolah","Sebagai guru, saya dibantu AI untuk draf perangkat ajar, soal, rubrik, catatan wali, dan riset pustaka.","Penyedia AI dapat dipilih; kunci API terenkripsi; tanpa data pribadi anak; manusia memutuskan.","Notebook AI Pustaka; Perangkat Ajar","Tersedia"),
 ("UR-37","M","19","P2","Guru, Siswa","Sebagai guru, saya membuat video belajar dan membagikannya ke siswa.","Templat video, narasi suara, Studio Rakit Video, impor Canva.","Video Belajar; Studio","Tersedia"),
 ("UR-38","D","9, 11, 15","P0","Semua pengguna","Sebagai pengguna, saya tetap bisa bekerja saat offline dan semua perubahan tercatat.","Antrean offline; log aktivitas & versi; backup harian; pusat notifikasi Perlu Tindakan.","Log Aktivitas; Notifikasi","Tersedia"),
 ("UR-39","K","2, 29, 30","P0","Admin, Kepala sekolah","Sebagai admin, saya mengatur akun 9 peran dan submodul operator.","Login dengan batas percobaan; peninjau hanya membaca; foto & tanda tangan privat.","Pengguna; Administrasi","Tersedia"),
 ("UR-40","D","22","P1","Semua pengguna","Sebagai pengguna HP, saya memasang SAPrapor sebagai aplikasi Android.","APK Trusted Web Activity diunduh langsung; ikon dari logo sekolah.","Android","Tersedia"),
 ("UR-41","N","25","P3","Admin","Sebagai admin, saya mengintegrasikan tes pihak ketiga (QTI, webhook, LTI 1.3).","Vendor dipilih sekolah.","—","Gap (belum mulai; vendor belum diputuskan)"),
 ("UR-42","N","20","P2","Aplikasi luar","Sebagai aplikasi luar, saya merender Scene JSON menjadi MP4 lewat API.","Kunci API; peta Natural Earth; suara Azure.","API Render","Parsial (berjalan)"),
 ("UR-43","3, 11","Usulan","P1","Wali kelas, Kepala sekolah","Sebagai wali kelas, saya ingin rapor/portofolio menampilkan perjalanan tema PBPM anak (realita, imajinasi, makna, produk) di samping format nasional.","Bagian PBPM di rapor sekolah & portal; produk anak per tema tertaut Peta Tema.","Rapor; Portofolio; Peta Tema","Usulan (perlu keputusan)"),
 ("UR-44","3, 12","Usulan","P1","Kepala sekolah, Operator","Sebagai kepala sekolah, saya ingin pemetaan otomatis capaian tema PBPM ke CP/TP nasional untuk laporan dinas.","Setiap minggu tema menandai TP/IKTP nasional yang dicapai; laporan keselarasan PBPM ↔ CP.","Peta Tema; IKTP","Usulan (perlu keputusan)"),
]
tabel(ws, 4, ["ID", "Blok FBD", "Roadmap", "Prio", "Peran", "Kebutuhan pengguna (user story)", "Kriteria penerimaan", "Modul/halaman", "Status"],
      U, [8, 9, 11, 6, 24, 70, 62, 30, 26], "URS", BIRU)

# ============ 7 ARS Modul ============
ws = lembar("7_ARS_Modul", "Application Specifications — Modul Aplikasi", "Halaman Next.js (apps/web/app), API Laravel (services/core-api), tabel PostgreSQL.", BIRU)
M = [
 ("M-01","Akses & Akun","/login, /dashboard/akun, /dashboard/pengguna, /dashboard/tanda-tangan","users, personal_access_tokens, tte_profil, tte_pengesahan","Login (batas percobaan), 9 peran, profil, PIN TTE, kirim akses WA"),
 ("M-02","Dasbor & Perlu Tindakan","/dashboard, /dashboard/hari-ini, /dashboard/notifikasi, /dashboard/panduan","notifikasi_dibaca","Kartu per peran, Perlu Tindakan terhitung, panduan per peran, peta kerja guru, Ctrl+K"),
 ("M-03","Master Data","/dashboard/master-*, /dashboard/pemetaan-rombel, /dashboard/pengampu, /dashboard/mapel-gabungan","students, teachers, classes, subjects, master_*, siswa_rombel, kelas_periode, wali_kelas_periode","Siswa, guru, kelas, mapel, materi/TP, indikator, kategori, MBK, keluarga, periode"),
 ("M-04","Kurikulum PBPM & Perangkat Ajar","/dashboard/perangkat-ajar, /dashboard/program-ajar, /dashboard/kaldik, /dashboard/iktp","peta_tema, capaian_pembelajaran, atp, atp_baris, modul_ajar, kaldik*, master_indikator","Peta Tema PBPM, CP/ATP, modul RPM (AI), Prota/Promes, Kaldik, IKTP & ketuntasan"),
 ("M-05","Pembelajaran Harian","/dashboard/jadwal, /dashboard/presensi, /dashboard/jurnal","trans_jadwal, trans_presensi, trans_presensi_mapel, trans_jurnal, trans_pembinaan_presensi","Jadwal tema, presensi offline, jurnal anekdotal → STNKM, pembinaan kehadiran"),
 ("M-06","Penilaian & Asesmen","/dashboard/nilai, /dashboard/import-excel, /dashboard/diagnostik, /dashboard/bank-soal, /dashboard/ujian, /dashboard/sesi-ujian, /dashboard/penilaian-karya, /dashboard/tugas","trans_nilai, trans_nilai_indikator, bank_soal, paket_soal*, ujian_sesi, penilaian_karya*, tugas*","Nilai per indikator, STNKM, diagnostik, bank soal, CBT, LJK, penilaian karya, tugas/PR"),
 ("M-07","Tindak Lanjut & Analitik","/dashboard/laporan-stnkm, /dashboard/analitik, /dashboard/peringatan-dini, /dashboard/rekam-jejak","trans_rencana_remedial, trans_peringatan_tindak","Remedial per indikator, peringatan dini, laporan STNKM, analitik lintas semester"),
 ("M-08","Rapor & Kenaikan","/dashboard/rapor, /dashboard/rapor/riwayat-cetak, /dashboard/tutup-semester, /dashboard/gladi-semester, /dashboard/kenaikan, /dashboard/pantauan-kenaikan, /dashboard/p5, /dashboard/ekskul, /dashboard/portofolio","trans_rapor_terbit, trans_rapor_cetak, pengaturan_rapor, trans_catatan_wali, trans_kenaikan, ekskul*, trans_portofolio, trans_nilai_p5","Rapor bertanda tangan, catatan wali AI, kokurikuler, ekskul, gladi, kenaikan, e-portofolio, ekspor e-Rapor"),
 ("M-09","Portal Orang Tua & Siswa","/dashboard/portal, /dashboard/pesan, /dashboard/video-belajar","pesan_siswa*, pengumuman_dibaca","Capaian, tindak lanjut, kehadiran, rapor, terima rapor, pesan, kesehatan, pindah sekolah, tugas"),
 ("M-10","Administrasi Sekolah","/dashboard/administrasi/*, /spmb, /dashboard/disposisi","spmb_*, mutasi_*, keu_*, surat_*, arsip_dokumen, inv_*, operator_sekolah, adm_pengaturan","SPMB, Mutasi, Keuangan, Surat & Arsip, Inventaris (submodul operator)"),
 ("M-11","Layanan Siswa & Staf","/dashboard/uks, /dashboard/bimbingan, /dashboard/karakter, /dashboard/perpustakaan, /dashboard/kehadiran-staf, /dashboard/supervisi, /dashboard/pengumuman","uks_*, bk_*, kar_*, pus_*, kehadiran_staf*, supervisi*, pengumuman*","UKS, BK, poin karakter, perpustakaan & literasi, kehadiran staf, supervisi, pengumuman"),
 ("M-12","AI, Media & Pustaka","/dashboard/pustaka-dokumen, /dashboard/studio-video, /dashboard/video-belajar, /dashboard/api-render","dokumen_riset, dokumen_potongan, notebook*, video_*, templat_video, render_api, api_klien","Notebook AI pustaka, video belajar, Studio, API Render untuk aplikasi luar"),
 ("M-13","Tata Kelola & Dokumentasi","/dashboard/log-aktivitas, /dashboard/pemakaian, /dashboard/pengaturan, /dashboard/dokumen-teknis, /dashboard/dokumentasi-api, /verifikasi/*, /android","log_aktivitas, log_perubahan, trans_versi, school_settings, hari_libur","Audit, pemakaian, pengaturan sekolah, Dokumen Teknis, dokumentasi API, verifikasi publik, APK"),
]
tabel(ws, 4, ["Kode", "Modul", "Halaman", "Tabel utama", "Fitur & logika"], M, [8, 28, 70, 70, 70], "ARS", BIRU)

# ============ 8 Skema Data ============
ws = lembar("8_Skema_Data", "Skema Data — 160 Tabel per Domain", "Jumlah baris = data tercatat di basis data produksi pada 16 Des 2026 (dihitung langsung, bukan perkiraan).", EMAS)
DOM = [
 ("Kurikulum PBPM & perangkat", ["peta_tema", "capaian_pembelajaran", "atp", "modul_ajar", "kaldik", "hari_libur", "mapel_sumber_materi", "kisi_kisi", "master_target_p5", "master_proyek"]),
 ("Master data", ["students", "teachers", "classes", "subjects", "master_", "siswa_rombel", "kelas_periode", "wali_kelas_periode", "pengampu_mapel", "school_settings", "tempat_peta"]),
 ("Pembelajaran & penilaian", ["trans_", "bank_", "paket_soal", "ujian_sesi", "penilaian_karya", "tugas", "rubrik_stnkm", "gladi_semester", "pengaturan_rapor", "ekskul"]),
 ("Administrasi sekolah", ["spmb_", "mutasi_", "keu_", "surat_", "arsip_", "inv_", "operator_sekolah", "adm_pengaturan"]),
 ("Layanan siswa & staf", ["uks_", "bk_", "kar_", "pus_", "kehadiran_staf", "supervisi", "pengumuman", "pesan_siswa"]),
 ("AI, media & pustaka", ["dokumen_", "notebook", "video_", "templat_video", "render_api", "api_klien", "canva_token"]),
 ("Keamanan, audit & sistem", ["users", "personal_access_tokens", "password_reset_tokens", "sessions", "tte_", "log_", "notifikasi_dibaca", "cache", "jobs", "job_batches", "failed_jobs", "migrations"]),
]
baris = []
for line in open(S + "tabel.txt", encoding="utf8"):
    if "=" not in line: continue
    t, n = line.strip().rsplit("=", 1)
    dom = next((d for d, pre in DOM if any(t == p or t.startswith(p) for p in pre)), "Lainnya")
    baris.append((dom, t, int(n)))
baris.sort(key=lambda x: ([d for d, _ in DOM] + ["Lainnya"]).index(x[0]))
ringkas = collections.OrderedDict()
for d, t, n in baris:
    a = ringkas.setdefault(d, [0, 0]); a[0] += 1; a[1] += n
r = tabel(ws, 4, ["Domain", "Jumlah tabel", "Total baris"], [(d, a[0], a[1]) for d, a in ringkas.items()] + [("TOTAL", sum(a[0] for a in ringkas.values()), sum(a[1] for a in ringkas.values()))], [36, 14, 14], "Ringkas", EMAS)
tabel(ws, r + 1, ["Domain", "Tabel", "Baris tercatat"], baris, [36, 34, 14], "Tabel", EMAS)
ws.column_dimensions["A"].width = 36; ws.column_dimensions["B"].width = 34

# ============ 9 API ============
ws = lembar("9_API", "Rute API per Kelompok", "Dihitung dari `php artisan route:list --path=api` (795 rute). Hampir semua rute berada di grup auth:sanctum + middleware peran.", EMAS)
rute = json.load(open(S + "rute.json", encoding="utf8"))
hit = collections.Counter()
for x in rute:
    seg = x["uri"].split("/")
    k = seg[1] if len(seg) > 1 else "(akar)"
    if k in ("administrasi", "portal") and len(seg) > 2 and not seg[2].startswith("{"): k = f"{seg[1]}/{seg[2]}"
    hit[k] += 1
tabel(ws, 4, ["Kelompok /api/…", "Jumlah rute"], sorted(hit.items(), key=lambda x: -x[1]), [40, 14], "API", EMAS)

# ============ 10 RBAC ============
ws = lembar("10_RBAC", "Matriks Hak Akses — 9 Peran", None, GELAP)
R = [
 ("admin", "Admin sekolah", "Penuh: pengguna, master data, pengaturan, semua submodul administrasi, audit, Dokumen Teknis"),
 ("kepsek", "Kepala sekolah", "Penuh + keputusan: peta tema, persetujuan perangkat & soal, pengesahan rapor (TTE), menunjuk operator, menyetujui mutasi/surat"),
 ("guru", "Guru (termasuk wali kelas, pembina ekskul, petugas UKS/BK/perpustakaan bila ditugaskan)", "Kelas & mapel yang diampu: jadwal, presensi, jurnal, nilai, remedial, tugas, perangkat ajar; wali kelas: rapor, catatan, kenaikan, portal anak walinya"),
 ("operator", "Operator / tata usaha", "Hanya submodul Administrasi yang dicentang kepala sekolah (SPMB, Mutasi, Keuangan, Surat, Inventaris, …)"),
 ("wakakur", "Wakil kepala bidang kurikulum (peninjau)", "Membaca seluruh data akademik & administrasi tanpa mengubah"),
 ("wakasis", "Wakil kepala bidang kesiswaan (peninjau)", "Membaca seluruh data tanpa mengubah"),
 ("yayasan", "Yayasan (peninjau)", "Membaca seluruh data tanpa mengubah"),
 ("ortu", "Orang tua / wali", "Portal anaknya: capaian, tindak lanjut, kehadiran, rapor, tugas, kesehatan, pesan, pindah sekolah; baca saja 30 hari setelah anak pindah"),
 ("siswa", "Siswa", "Portal diri sendiri: jadwal, tugas, ujian online, video belajar, jurnal membaca"),
]
tabel(ws, 3, ["Kode peran", "Nama", "Cakupan hak akses"], R, [14, 50, 110], "RBAC", GELAP)

# ============ 11 NFR ============
ws = lembar("11_NFR", "Persyaratan Non-Fungsional", None, GELAP)
N = [
 ("NFR-01","Offline-first","Presensi, nilai, jurnal, portofolio, kehadiran staf dapat diisi tanpa sinyal; antrean idempoten; bentrok 409 dengan pilihan Timpa."),
 ("NFR-02","Mobile-first","Nyaman di HP 360 px; PWA & Android TWA; tanpa dialog bawaan browser yang kaku."),
 ("NFR-03","Keamanan","HTTPS lewat Cloudflare Tunnel; Sanctum; batas laju API & login; 9 peran + submodul; foto & tanda tangan di disk privat."),
 ("NFR-04","Akuntabilitas","Log aktivitas & riwayat versi untuk setiap perubahan; TTE ber-PIN; dokumen ber-QR terverifikasi publik."),
 ("NFR-05","Privasi anak & AI","Data pribadi anak tidak dikirim ke penyedia AI; kunci API terenkripsi; NISN hanya tampil bila sakelar menyala."),
 ("NFR-06","Ketersediaan data","Backup harian basis data & berkas; diverifikasi sebelum migrasi; pemantau uptime mandiri."),
 ("NFR-07","Mutu rilis","Tes backend (365) dan tes antarmuka end-to-end (139) wajib lulus sebelum setiap terbit (infra/terbitkan.sh)."),
 ("NFR-08","Zona waktu & kalender","Seluruh tanggal memakai WIT (Asia/Jayapura); hari libur dari Kaldik; jam tenang WA 21.00–06.00."),
 ("NFR-09","Kinerja","Halaman utama dimuat cepat di jaringan 4G Nabire; pratinjau halaman berat dimuat bertahap."),
]
tabel(ws, 3, ["ID", "Aspek", "Persyaratan"], N, [10, 26, 120], "NFR", GELAP)

# ============ 12 Backlog ============
ws = lembar("12_Backlog_Gap", "Celah & Pekerjaan Lanjutan", "Butir USULAN perlu keputusan pemilik produk sebelum dikerjakan.", GELAP)
B = [
 ("GAP-01","Pelaporan dinas","Ekspor e-Rapor format resmi","Menunggu berkas format nilai dari operator","UR-24","Menunggu input"),
 ("GAP-02","PBPM","Peta Tema belum dipakai (0 peta tema tercatat)","Sosialisasi & pengisian peta tema per kelas oleh kepala sekolah","UR-01","Siap dipakai"),
 ("GAP-03","PBPM","Bagian PBPM di rapor/portofolio (realita, imajinasi, makna, produk)","Rancang bersama kepala sekolah","UR-43","Usulan"),
 ("GAP-04","PBPM ↔ nasional","Pemetaan tema PBPM ke CP/TP nasional untuk laporan dinas","Rancang bersama wakakur","UR-44","Usulan"),
 ("GAP-05","Keuangan","Pembayaran daring (payment gateway) & rekening sekolah","Keputusan Midtrans/Xendit","UR-31","Menunggu keputusan"),
 ("GAP-06","Integrasi","Tes pihak ketiga (QTI, webhook, LTI 1.3)","Pilih vendor","UR-41","Belum mulai"),
 ("GAP-07","Operasional","Peringatan WA pemantau uptime","Isi Fonnte & no_wa_admin","NFR-06","Menunggu konfigurasi"),
 ("GAP-08","Media","API Render untuk Muse","Kunci Muse","UR-42","Berjalan"),
 ("GAP-09","Skala","Multi-sekolah","Ditunda (satu sekolah)","—","Ditunda"),
]
tabel(ws, 4, ["ID", "Area", "Celah", "Langkah berikutnya", "Terkait", "Status"], B, [9, 18, 60, 50, 12, 22], "Backlog", GELAP)

wb.save(OUT)
print("ok", OUT)
