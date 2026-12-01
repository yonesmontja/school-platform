// Rekap Penilaian Karya (template resmi SAP): PDF mendatar berkop (level tiap kriteria per siswa, nilai, poin STNKM, status;
// lampiran rubrik dengan deskriptor), tanda tangan guru (PIN atau kosong) & kepala sekolah; XLSX (Rekap & Rubrik).
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const STATUS = { BELUM: "Belum", USULAN_AI: "Usulan AI", DISETUJUI: "Disetujui" };
const DIM = ["S", "T", "N", "K", "M"];
const namaBerkas = (p, ext) => `Penilaian_Karya_${p.judul}_${p.nama_kelas || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");
const sub = (p) => [p.nama_kelas, p.nama_mapel, p.materi, new Date(p.tanggal).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }), p.rubrik ? `Rubrik: ${p.rubrik.judul}` : null].filter(Boolean).join("  ·  ");

function susun(p) {
  const k = p.rubrik?.kriteria || [];
  const kepala = ["No", "Nama Peserta Didik", ...k.map((x) => x.kode), "Nilai", ...DIM, "Status"];
  const isi = p.siswa.map((s, i) => [i + 1, s.nama_siswa, ...k.map((x) => s.skor?.[x.kode] ?? ""), s.nilai ?? "", ...DIM.map((d) => s.poin?.[d] ?? ""), STATUS[s.status] || s.status]);
  const rubrik = k.map((x) => [x.kode, x.kelompok === "UMUM" ? "Umum" : "Spesifik", x.dimensi, x.nama, ...[0, 1, 2, 3].map((n) => x.level?.[n]?.deskriptor || "")]);
  return { k, kepala, isi, rubrik };
}

export async function eksporKaryaPdf(p) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const t = susun(p);
  const judul = `Rekap Penilaian Karya: ${p.judul}`;
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "PENILAIAN_KARYA", idDokumen: String(p.id), judul, isi: t.isi, kanan: { jabatan: "Guru Mata Pelajaran", nama: p.nama_guru } });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul, sub: sub(p) });
  const huruf = t.kepala.length > 18 ? 7 : 8;
  autoTable(doc, {
    ...gayaTabelResmi, startY: ATAS_ISI,
    head: [t.kepala.map(teksPdf)], body: t.isi.map((r) => r.map((v) => teksPdf(String(v)))),
    styles: { ...gayaTabelResmi.styles, fontSize: huruf, cellPadding: 1.2, halign: "center", valign: "middle" }, headStyles: { ...gayaTabelResmi.headStyles, fontSize: huruf },
    columnStyles: { 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 48 } }, margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  let y = doc.lastAutoTable.finalY + 4;
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  const ket = doc.splitTextToSize(teksPdf("Keterangan: angka di kolom kriteria = level 1 Mulai berkembang, 2 Sedang berkembang, 3 Berkembang sesuai harapan, 4 Sangat berkembang. Nilai = jumlah level / (4 x banyak kriteria) x 100; S-T-N-K-M = rata-rata level kriteria berdimensi itu x 25. Usulan dibuat AI dari foto karya (tanpa nama siswa) dan diperiksa guru."), doc.internal.pageSize.getWidth() - 28);
  doc.text(ket, 14, y);
  y += ket.length * 3.4 + 4;
  ttdPdf(doc, sek, y, { tanggal: new Date(), kanan: { jabatan: "Guru Mata Pelajaran", nama: sek.tteKanan?.nama || p.nama_guru || "" } });
  if (t.rubrik.length) {
    doc.addPage();
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(teksPdf(`Lampiran. Rubrik ${p.rubrik.judul}`), 14, ATAS_ISI);
    autoTable(doc, {
      ...gayaTabelResmi, startY: ATAS_ISI + 3,
      head: [["Kode", "Kelompok", "Dimensi", "Kriteria", "1 Mulai berkembang", "2 Sedang berkembang", "3 Sesuai harapan", "4 Sangat berkembang"].map(teksPdf)],
      body: t.rubrik.map((r) => r.map((v) => teksPdf(String(v)))),
      styles: { ...gayaTabelResmi.styles, fontSize: 7, cellPadding: 1.1, valign: "top" }, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 7.2 },
      columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: 16 }, 2: { cellWidth: 13, halign: "center" }, 3: { cellWidth: 36 } },
      margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    });
  }
  selesaikanPdf(doc, sek, { judul, sub: sub(p) });
  doc.save(namaBerkas(p, "pdf"));
}

const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporKaryaXlsx(p) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const t = susun(p);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  const lembar = (nama, judulLembar, kepala, isi, lebar) => {
    const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7" } });
    const n = kepala.length;
    const akhir = ws.getColumn(n).letter;
    const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", wrapText: true }; Object.assign(c, gaya); };
    kop(1, String(sek?.nama_sekolah || "").toUpperCase(), { font: { name: "Times New Roman", size: 15, bold: true, color: { argb: HEX_AKSEN } } });
    kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
    kop(4, judulLembar, { font: { name: "Times New Roman", size: 13, bold: true } });
    kop(5, sub(p), { font: { size: 9, color: { argb: "FF5B6475" } } });
    const kp = ws.getRow(7);
    kp.values = kepala;
    kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
    isi.forEach((r, i) => {
      const row = ws.getRow(8 + i);
      row.values = r;
      for (let c = 1; c <= n; c++) { const cell = row.getCell(c); cell.border = garis(); cell.alignment = { vertical: "top", wrapText: true, horizontal: c === 2 || c > 4 && nama === "Rubrik" ? "left" : "center" }; }
    });
    lebar.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  };
  lembar("Rekap", `REKAP PENILAIAN KARYA: ${p.judul.toUpperCase()}`, t.kepala, t.isi, [5, 30, ...t.k.map(() => 7), 8, ...DIM.map(() => 7), 12]);
  lembar("Rubrik", `RUBRIK ${String(p.rubrik?.judul || "").toUpperCase()}`, ["Kode", "Kelompok", "Dimensi", "Kriteria", "1 Mulai berkembang", "2 Sedang berkembang", "3 Sesuai harapan", "4 Sangat berkembang"], t.rubrik, [8, 11, 9, 28, 32, 32, 32, 32]);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = namaBerkas(p, "xlsx");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
