// Versi Word (siap tanda tangan) dokumen konsep SAPrapor, dibangun dari JSON hasil ekspor_json.py.
// Pakai: node buat_docx.js konsep.json ../FBD_SAPrapor_PBPM_v1.png ../SAPrapor_Konsep_URS_ARS_FBD_v1.0.docx
const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  HeadingLevel, PageOrientation, PageBreak, ImageRun, Header, Footer, PageNumber, TableOfContents,
  BorderStyle, VerticalAlign, LevelFormat, TableLayoutType,
} = require("docx");

const [, , JSONP, PNG, OUT] = process.argv;
const D = JSON.parse(fs.readFileSync(JSONP, "utf8"));
const T = (n) => D.tabel[n];
const ID = Object.fromEntries(D.teks.identitas);

const HIJAU = "1F6F5C", BIRU = "1F3B73", EMAS = "9A5B13", GELAP = "14213D", ABU = "C9D1DC";
const FONT = "Calibri";
const P_LEBAR = 9638, L_LEBAR = 14570; // lebar isi (DXA) potret & lanskap A4, margin 2 cm

const garis = { style: BorderStyle.SINGLE, size: 4, color: ABU };
const BINGKAI = { top: garis, bottom: garis, left: garis, right: garis };
const TANPA = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const TANPA_BINGKAI = { top: TANPA, bottom: TANPA, left: TANPA, right: TANPA };

const teks = (t, o = {}) => new TextRun({ text: String(t), font: FONT, ...o });
const par = (isi, o = {}) => new Paragraph({ spacing: { after: 120, line: 276 }, ...o,
  children: (Array.isArray(isi) ? isi : [isi]).map((x) => (typeof x === "string" ? teks(x) : x)) });
const h1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [teks(t)] });
const h2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [teks(t)] });
const butir = (isi) => new Paragraph({ numbering: { reference: "butir", level: 0 }, spacing: { after: 60, line: 276 },
  children: (Array.isArray(isi) ? isi : [isi]).map((x) => (typeof x === "string" ? teks(x) : x)) });
const putus = () => new Paragraph({ children: [new PageBreak()] });

function warnaStatus(s) {
  s = String(s);
  if (/^Usulan/.test(s)) return "DCE6F5";
  if (/^Gap|Belum|Ditunda/.test(s)) return "F6D5D1";
  if (/^Parsial|Menunggu|Berjalan/.test(s)) return "FBE7C6";
  if (/^Tersedia|Siap/.test(s)) return "D7EDE3";
  return null;
}

// Tabel data: lebar kolom relatif → DXA, kepala berulang di tiap halaman.
function tabel(kepala, isi, rel, lebarTotal, warna = HIJAU, { ukuran = 16, kolomStatus = -1, tebal = [0] } = {}) {
  const jum = rel.reduce((a, b) => a + b, 0);
  const lebar = rel.map((r) => Math.floor((r / jum) * lebarTotal));
  lebar[lebar.length - 1] += lebarTotal - lebar.reduce((a, b) => a + b, 0);
  const sel = (v, j, kepalaSel, isiBaris) => {
    const fill = kepalaSel ? warna : j === kolomStatus ? warnaStatus(v) : null;
    return new TableCell({
      width: { size: lebar[j], type: WidthType.DXA }, borders: BINGKAI, verticalAlign: kepalaSel ? VerticalAlign.CENTER : VerticalAlign.TOP,
      margins: { top: 50, bottom: 50, left: 80, right: 80 },
      shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
      children: [new Paragraph({ spacing: { after: 0, line: 240 }, children: [teks(v ?? "", {
        size: ukuran, bold: kepalaSel || (tebal.includes(j) && !!isiBaris), color: kepalaSel ? "FFFFFF" : "1A1A1A" })] })],
    });
  };
  return new Table({
    width: { size: lebarTotal, type: WidthType.DXA }, columnWidths: lebar, layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: kepala.map((k, j) => sel(k, j, true)) }),
      ...isi.map((r) => new TableRow({ cantSplit: true, children: r.map((v, j) => sel(v, j, false, true)) })),
    ],
  });
}
const jarak = () => new Paragraph({ spacing: { after: 120 }, children: [] });
const keterangan = (t) => new Paragraph({ spacing: { before: 60, after: 160 }, children: [teks(t, { size: 16, italics: true, color: "555555" })] });

// ================= SAMPUL & PENGESAHAN (potret) =================
const sampul = [
  par(teks("SEKOLAH ANAK PAPUA · NABIRE, PAPUA TENGAH", { bold: true, color: HIJAU, size: 20 }), { alignment: AlignmentType.CENTER, spacing: { before: 600, after: 600 } }),
  par(teks("DOKUMEN KONSEP APLIKASI SAPrapor", { bold: true, size: 44, color: GELAP }), { alignment: AlignmentType.CENTER, spacing: { after: 160 } }),
  par(teks("User Requirements Specification (URS), Application Specifications (ARS) & Functional Block Diagram (FBD)", { size: 26, color: BIRU }), { alignment: AlignmentType.CENTER, spacing: { after: 160 } }),
  par(teks("Implementasi Kurikulum PBPM (Pengkajian Budaya Papua dan Modernisasi) di Sekolah Anak Papua — hasil rekayasa balik (reverse engineering) aplikasi yang sudah berjalan", { italics: true, size: 22, color: HIJAU }), { alignment: AlignmentType.CENTER, spacing: { after: 480 } }),
  new Table({
    width: { size: P_LEBAR, type: WidthType.DXA }, columnWidths: [P_LEBAR], rows: [new TableRow({ children: [new TableCell({
      width: { size: P_LEBAR, type: WidthType.DXA }, borders: { top: TANPA, bottom: TANPA, right: TANPA, left: { style: BorderStyle.SINGLE, size: 24, color: HIJAU } },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: "EEF5F2" }, margins: { top: 140, bottom: 140, left: 220, right: 220 },
      children: [par([teks("Tujuan dokumen. ", { bold: true }), teks("Dokumen ini disusun dari sudut pandang pemilik produk (Sekolah Anak Papua) sebagai acuan resmi bagi tim pengembang. Isinya mengunci arah aplikasi: SAPrapor adalah implementasi kurikulum PBPM — alur Realita → Imajinasi → Makna → Produk anak tanpa peringkat — sedangkan kurikulum nasional (KTSP → Kurikulum Merdeka → Pembelajaran Mendalam) diadopsi untuk pelaporan ke dinas pendidikan dan templat pemerintah. Dokumen memuat RIM, problem statement, What We Want, Functional Block Diagram, URS, spesifikasi modul, skema data, hak akses, persyaratan non-fungsional, dan daftar celah.")], { spacing: { after: 0, line: 276 } })],
    })] })],
  }),
  jarak(),
  tabel(["Atribut pengendalian dokumen", "Keterangan"], D.teks.identitas, [30, 70], P_LEBAR, GELAP, { ukuran: 18 }),
];

const kotakTtd = (peran, jabatan) => new TableCell({
  width: { size: P_LEBAR / 2, type: WidthType.DXA }, borders: BINGKAI, margins: { top: 120, bottom: 120, left: 160, right: 160 },
  children: [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [teks(peran, { bold: true, size: 20, color: HIJAU })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [teks(jabatan, { size: 18 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [teks("Nabire, tanggal: ____________________", { size: 18 })] }),
    new Paragraph({ spacing: { before: 1300, after: 0 }, alignment: AlignmentType.CENTER, children: [teks("( ________________________________ )", { size: 20 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [teks("Nama lengkap & tanda tangan", { size: 16, italics: true, color: "666666" })] }),
  ],
});
const pengesahan = [
  putus(),
  par(teks("LEMBAR PENGESAHAN", { bold: true, size: 32, color: GELAP }), { alignment: AlignmentType.CENTER, spacing: { after: 240 } }),
  par(`Dengan ditandatanganinya lembar ini, para pihak menyetujui Dokumen Konsep Aplikasi SAPrapor (${ID["Kode dokumen"]}, versi 1.0) sebagai acuan pengembangan, termasuk ketegasan bahwa inti kurikulum Sekolah Anak Papua adalah PBPM, sedangkan kurikulum nasional diadopsi untuk pelaporan ke dinas pendidikan dan templat pemerintah.`, { alignment: AlignmentType.JUSTIFIED, spacing: { after: 240, line: 300 } }),
  new Table({
    width: { size: P_LEBAR, type: WidthType.DXA }, columnWidths: [P_LEBAR / 2, P_LEBAR / 2],
    rows: [
      new TableRow({ cantSplit: true, children: [kotakTtd("Disusun oleh", "Tim Pengembang SAPrapor"), kotakTtd("Diperiksa oleh", "Wakil Kepala Sekolah Bidang Kurikulum")] }),
      new TableRow({ cantSplit: true, children: [kotakTtd("Disetujui oleh", "Kepala Sekolah Anak Papua (Pemilik Produk)"), kotakTtd("Mengetahui", "Ketua Yayasan")] }),
    ],
  }),
  jarak(),
  par(teks("Riwayat revisi", { bold: true, size: 22, color: HIJAU }), { spacing: { before: 200, after: 80 } }),
  tabel(["Versi", "Tanggal", "Uraian perubahan", "Penyusun"], [
    ["1.0", ID["Tanggal"], "Konsep awal hasil rekayasa balik aplikasi yang berjalan; PBPM ditegaskan sebagai inti kurikulum.", "Tim Pengembang SAPrapor"],
  ], [10, 18, 52, 20], P_LEBAR, GELAP, { ukuran: 18 }),
  putus(),
  par(teks("DAFTAR ISI", { bold: true, size: 28, color: GELAP }), { spacing: { after: 200 } }),
  new TableOfContents("Daftar Isi", { hyperlink: true, headingStyleRange: "1-2" }),
];

// ================= BAB 1–3 (potret) =================
const rim = T("RIM").isi;
const bab1 = [
  putus(),
  h1("BAB 1. PENDAHULUAN"),
  h2("1.1 Latar belakang"),
  par("Sekolah Anak Papua (SAP) di Nabire menjalankan kurikulumnya sendiri, PBPM — Pengkajian Budaya Papua dan Modernisasi. Pembelajaran berangkat dari realita hidup anak Papua (kampung, suku, kebun, sungai, laut), diolah menjadi imajinasi tentang apa yang dapat anak buat, dimaknai bersama, lalu diwujudkan sebagai produk anak yang dihargai tanpa peringkat.", { alignment: AlignmentType.JUSTIFIED }),
  par("Sebagai satuan pendidikan, SAP juga wajib melapor ke dinas pendidikan dalam format kurikulum nasional yang terus berganti: KTSP, Kurikulum Merdeka, hingga kini Pembelajaran Mendalam (Deep Learning). SAPrapor dibangun agar PBPM menjadi alur kerja harian guru, sementara laporan kurikulum nasional dihasilkan dari data yang sama.", { alignment: AlignmentType.JUSTIFIED }),
  h2("1.2 Pernyataan kurikulum"),
  new Table({
    width: { size: P_LEBAR, type: WidthType.DXA }, columnWidths: [P_LEBAR], rows: [new TableRow({ children: [new TableCell({
      width: { size: P_LEBAR, type: WidthType.DXA }, borders: { top: TANPA, bottom: TANPA, right: TANPA, left: { style: BorderStyle.SINGLE, size: 24, color: EMAS } },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: "FBF3E6" }, margins: { top: 140, bottom: 140, left: 220, right: 220 },
      children: [par([teks("SAPrapor adalah implementasi kurikulum PBPM di Sekolah Anak Papua. ", { bold: true }),
        teks("Inti kurikulum SAP adalah PBPM. Kurikulum nasional — KTSP, Kurikulum Merdeka, hingga Pembelajaran Mendalam — diadopsi untuk aspek pelaporan ke dinas pendidikan dan templat pemerintah (e-Rapor, Dapodik). STNKM (Skill, Teori, Nalar, Karakter, Minat) adalah model penilaian SAP yang menjembatani keduanya.")], { spacing: { after: 0, line: 276 }, alignment: AlignmentType.JUSTIFIED })],
    })] })],
  }),
  jarak(),
  h2("1.3 Ruang lingkup & metode"),
  par("Dokumen ini adalah hasil rekayasa balik (reverse engineering) aplikasi SAPrapor yang sudah berjalan di produksi. Sumber datanya:"),
  butir(ID["Sumber data"] + "."),
  butir("Ukuran sistem saat ini: " + ID["Ukuran sistem saat ini"] + "."),
  butir("Jumlah baris data dihitung langsung dari basis data produksi, bukan perkiraan."),
  par("Struktur dokumen mengikuti alur PBPM itu sendiri: berangkat dari realita, membayangkan, lalu memaknai (BAB 2), dirumuskan menjadi masalah dan keinginan (BAB 3), lalu diturunkan menjadi kurikulum, alur fungsi, kebutuhan pengguna, dan spesifikasi aplikasi (BAB 4–11). Versi kerja yang dapat disaring tersedia di workbook Excel pendamping.", { spacing: { before: 120, after: 120 } }),
];
const bab2 = [
  putus(),
  h1("BAB 2. RIM — REALITA · IMAJINASI · PEMAKNAAN"),
  par("Konsep aplikasi disusun dengan langkah PBPM. Kolom “Jejak di aplikasi” menunjukkan di mana setiap butir sudah berwujud.", { alignment: AlignmentType.JUSTIFIED }),
  ...[["REALITA", "2.1 Realita — kondisi nyata sekolah dan anak"], ["IMAJINASI", "2.2 Imajinasi — gambaran yang ingin diwujudkan"], ["PEMAKNAAN", "2.3 Pemaknaan — nilai yang dipegang"]].flatMap(([k, judul]) => [
    h2(judul),
    tabel(["ID", "Aspek", "Uraian", "Jejak di aplikasi"], rim.filter((r) => r[0] === k).map((r) => r.slice(1)), [8, 20, 52, 20], P_LEBAR, k === "REALITA" ? HIJAU : k === "IMAJINASI" ? BIRU : EMAS, { tebal: [0, 1] }),
    jarak(),
  ]),
];
const [ps1, ps2, hmw] = D.teks.problem;
const bab3 = [
  putus(),
  h1("BAB 3. PROBLEM STATEMENT & WHAT WE WANT"),
  h2("3.1 Problem statement"),
  par(ps1, { alignment: AlignmentType.JUSTIFIED }),
  par(ps2, { alignment: AlignmentType.JUSTIFIED }),
  par([teks("Pertanyaan kunci (How Might We): ", { bold: true, color: BIRU }), teks(hmw.replace(/^Pertanyaan kunci \(How Might We\):\s*/, ""), { italics: true })], { alignment: AlignmentType.JUSTIFIED }),
  h2("3.2 What We Want"),
  tabel(T("WWW").kepala, T("WWW").isi, [9, 22, 37, 12, 20], P_LEBAR, BIRU, { kolomStatus: 4, tebal: [0, 1] }),
  keterangan("Warna status: hijau = tersedia, kuning = parsial/menunggu, merah = celah, biru = usulan."),
];

// ================= BAB 4–11 (lanskap) =================
const png = fs.readFileSync(PNG);
const fbdLebar = 760, fbdTinggi = Math.round(760 * 1735 / 2600);
const bab4 = [
  h1("BAB 4. PBPM SEBAGAI INTI, KURIKULUM NASIONAL SEBAGAI KERANGKA PELAPORAN"),
  par("Inti kurikulum Sekolah Anak Papua adalah PBPM. Kurikulum nasional diadopsi untuk pelaporan ke dinas pendidikan dan templat pemerintah. Tabel berikut memetakan setiap kerangka ke wujud dan tabel datanya di SAPrapor.", { alignment: AlignmentType.JUSTIFIED }),
  tabel(T("Kurikulum").kepala, T("Kurikulum").isi, [15, 19, 26, 25, 15], L_LEBAR, HIJAU, { tebal: [0] }),
];
const bab5 = [
  putus(),
  h1("BAB 5. FUNCTIONAL BLOCK DIAGRAM (FBD)"),
  par("Alur pembelajaran PBPM di SAPrapor: 3 zona (Realita · Imajinasi · Pemaknaan), 14 blok proses, 3 gerbang keputusan (G1 persetujuan perangkat & tema, D1 ketuntasan, D2 pengesahan rapor), siklus makna Blok 14 → Blok 3, dan 7 fungsi pendukung lintas proses."),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new ImageRun({ type: "png", data: png, transformation: { width: fbdLebar, height: fbdTinggi },
    altText: { title: "FBD SAPrapor", description: "Functional Block Diagram alur pembelajaran PBPM di SAPrapor", name: "FBD" } })] }),
  keterangan("Gambar 5.1 — Functional Block Diagram alur pembelajaran PBPM di SAPrapor (berkas asli: FBD_SAPrapor_PBPM_v1.png)."),
  putus(),
  h2("5.1 Pemetaan 14 blok dan 3 gerbang ke aplikasi"),
  tabel(T("FBD").kepala, T("FBD").isi, [5, 10, 14, 22, 12, 17, 7, 15, 11], L_LEBAR, HIJAU, { ukuran: 15, kolomStatus: 8, tebal: [0, 2] }),
  jarak(),
  h2("5.2 Tujuh fungsi pendukung lintas proses"),
  tabel(T("Pendukung").kepala, T("Pendukung").isi, [6, 22, 54, 18], L_LEBAR, HIJAU, { tebal: [0, 1] }),
];
const bab6 = [
  putus(),
  h1("BAB 6. USER REQUIREMENTS SPECIFICATION (URS)"),
  par("Kebutuhan pengguna ditulis sebagai user story dengan kriteria penerimaan, tertaut ke blok FBD dan baris roadmap. Prioritas: P0 wajib, P1 penting, P2 berguna, P3 nanti. Status: Tersedia = berjalan di produksi; Parsial; Gap = belum dibangun; Usulan = perlu keputusan pemilik produk."),
  tabel(T("URS").kepala, T("URS").isi, [6, 5, 7, 4, 13, 26, 21, 12, 11], L_LEBAR, BIRU, { ukuran: 15, kolomStatus: 8, tebal: [0] }),
];
const bab7 = [
  putus(),
  h1("BAB 7. APPLICATION SPECIFICATIONS (ARS) — MODUL APLIKASI"),
  par("Halaman Next.js (apps/web/app), API Laravel (services/core-api), dan tabel PostgreSQL utama per modul."),
  tabel(T("ARS").kepala, T("ARS").isi, [6, 14, 27, 27, 26], L_LEBAR, BIRU, { ukuran: 15, tebal: [0, 1] }),
];
// Skema data: ringkas + daftar tabel per domain (dipadatkan)
const perDomain = {};
for (const [dom, t, n] of T("Tabel").isi) (perDomain[dom] ??= []).push(`${t} (${Number(n).toLocaleString("id-ID")})`);
const ringkas = T("Ringkas").isi.map((r) => [r[0], r[1], Number(r[2]).toLocaleString("id-ID")]);
const api = T("API").isi;
const apiTotal = api.reduce((a, r) => a + Number(r[1]), 0);
const kolomApi = 5, per = Math.ceil(api.length / kolomApi);
const apiBaris = Array.from({ length: per }, (_, i) => Array.from({ length: kolomApi }, (_, k) => api[k * per + i] ?? ["", ""]).flat());
const bab8 = [
  putus(),
  h1("BAB 8. SKEMA DATA & KONTRAK API"),
  h2(`8.1 Ringkasan ${ringkas.at(-1)[1]} tabel per domain`),
  par("Jumlah baris adalah data tercatat di basis data produksi pada 16 Desember 2026 (dihitung langsung)."),
  tabel(T("Ringkas").kepala, ringkas, [50, 25, 25], 7200, EMAS, { ukuran: 18, tebal: [0] }),
  jarak(),
  putus(),
  h2("8.2 Daftar tabel per domain (jumlah baris)"),
  tabel(["Domain", "Tabel (jumlah baris tercatat)"], Object.entries(perDomain).map(([d, ts]) => [`${d}\n`.trim(), ts.join(" · ")]), [16, 84], L_LEBAR, EMAS, { ukuran: 15, tebal: [0] }),
  putus(),
  h2(`8.3 Rute API per kelompok (${apiTotal} rute)`),
  par("Dihitung dari php artisan route:list --path=api. Hampir semua rute berada di grup auth:sanctum dengan middleware peran."),
  tabel(Array.from({ length: kolomApi }, () => ["Kelompok /api/…", "Rute"]).flat(), apiBaris, Array.from({ length: kolomApi }, () => [15, 5]).flat(), L_LEBAR, EMAS, { ukuran: 15, tebal: [] }),
];
const bab9 = [
  putus(),
  h1("BAB 9. MATRIKS HAK AKSES (RBAC) — 9 PERAN"),
  tabel(T("RBAC").kepala, T("RBAC").isi, [10, 28, 62], L_LEBAR, GELAP, { ukuran: 17, tebal: [0] }),
  jarak(),
  h1("BAB 10. PERSYARATAN NON-FUNGSIONAL (NFR)"),
  tabel(T("NFR").kepala, T("NFR").isi, [8, 18, 74], L_LEBAR, GELAP, { ukuran: 17, tebal: [0, 1] }),
];
const bab11 = [
  putus(),
  h1("BAB 11. CELAH, PEKERJAAN LANJUTAN & KEPUTUSAN YANG DIMINTA"),
  tabel(T("Backlog").kepala, T("Backlog").isi, [7, 14, 34, 27, 8, 10], L_LEBAR, GELAP, { ukuran: 17, kolomStatus: 5, tebal: [0] }),
  jarak(),
  h2("11.1 Keputusan pemilik produk yang diminta"),
  butir([teks("GAP-02 — Mulai memakai Peta Tema PBPM. ", { bold: true }), teks("Fitur tersedia, tetapi belum ada satu pun peta tema tercatat. Kepala sekolah mengisi peta tema per kelas agar PBPM benar-benar menggerakkan jadwal, perangkat ajar, dan produk anak.")]),
  butir([teks("GAP-03 / UR-43 — Bagian PBPM di rapor & portofolio. ", { bold: true }), teks("Menampilkan perjalanan tema anak (realita, imajinasi, makna, produk) di samping format nasional.")]),
  butir([teks("GAP-04 / UR-44 — Pemetaan PBPM ↔ CP/TP nasional. ", { bold: true }), teks("Setiap minggu tema menandai TP/IKTP nasional yang dicapai, sehingga laporan dinas terbangun dari data PBPM.")]),
  butir([teks("GAP-01 — Format e-Rapor resmi. ", { bold: true }), teks("Menunggu berkas format nilai dari operator.")]),
  h2("11.2 Kelengkapan paket dokumen"),
  butir("SAPrapor_Konsep_URS_ARS_FBD_v1.0.xlsx — workbook kerja 13 sheet (dapat disaring)."),
  butir("SAPrapor_Konsep_URS_ARS_FBD_v1.0.docx dan .pdf — dokumen resmi siap tanda tangan (dokumen ini)."),
  butir("FBD_SAPrapor_PBPM_v1.png — gambar Functional Block Diagram resolusi penuh."),
  butir("Folder sumber/ — generator (Python & Node) agar dokumen dapat dibangun ulang dari data terbaru."),
];

// ================= Dokumen =================
const kepalaHal = (lebar) => new Header({ children: [new Paragraph({
  border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: HIJAU, space: 4 } },
  tabStops: [{ type: "right", position: lebar }],
  children: [teks("SAPrapor · Implementasi Kurikulum PBPM", { size: 16, color: HIJAU, bold: true }), teks(`\t${ID["Kode dokumen"]} · v1.0`, { size: 16, color: "666666" })],
})] });
const kakiHal = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
  teks("Halaman ", { size: 16, color: "666666" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "666666", font: FONT }),
  teks(" dari ", { size: 16, color: "666666" }), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: "666666", font: FONT }),
] })] });
const margin = { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 567, footer: 567 };

const doc = new Document({
  creator: "Tim Pengembang SAPrapor", title: "Dokumen Konsep Aplikasi SAPrapor — URS, ARS & FBD",
  description: "Implementasi Kurikulum PBPM di Sekolah Anak Papua",  styles: {
    default: { document: { run: { font: FONT, size: 21 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 30, bold: true, color: GELAP }, paragraph: { spacing: { before: 240, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: HIJAU }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: "butir", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
  sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin } }, headers: { default: kepalaHal(P_LEBAR) }, footers: { default: kakiHal() },
      children: [...sampul, ...pengesahan, ...bab1, ...bab2, ...bab3] },
    { properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin } },
      headers: { default: kepalaHal(L_LEBAR) }, footers: { default: kakiHal() },
      children: [...bab4, ...bab5, ...bab6, ...bab7, ...bab8, ...bab9, ...bab11] },
  ],
});
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(OUT, b); console.log("ok", OUT, b.length); });
