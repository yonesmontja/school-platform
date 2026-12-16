// Ekspor laporan Keselarasan PBPM ↔ Kurikulum Nasional (UR-44): PDF berkop resmi & XLSX.
// Satu baris per IKTP aktif: mapel, materi/TP, elemen CP, tema & minggu PBPM yang mencapainya, ketuntasan.
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { nipAktif } from "@/app/lib/nip";

const JUDUL = "Keselarasan PBPM dan Kurikulum Nasional";
const persen = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
export const teksTema = (tema) => tema.map((t) => `${t.judul}${t.minggu.length ? ` (minggu ${t.minggu.join(", ")})` : ""}`).join("; ");
const sub = (d) => [d.kelas?.nama_kelas, d.fase ? `Fase ${d.fase}` : null, `Semester ${d.periode?.semester || "-"} ${d.periode?.tahun_ajaran || ""}`.trim()].filter(Boolean).join("  ·  ");
const berkas = (d, ext) => `Keselarasan_PBPM_${d.kelas?.nama_kelas || "kelas"}_${d.periode?.tahun_ajaran || ""}_${d.periode?.semester || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");

/** Baris tabel: [Mapel, Materi/TP, No, IKTP, Elemen CP, Tema PBPM (minggu), Tuntas]. */
export function barisLaporan(d) {
  return d.mapel.flatMap((m) => m.iktp.map((i) => ({
    sel: [m.nama_mapel, i.nama_materi, i.nomor ?? "–", i.deskripsi, i.elemen || "–", i.tema.length ? teksTema(i.tema) : "Belum tertaut tema", i.dinilai ? `${i.tuntas}/${i.dinilai}` : "–"],
    tertaut: i.tema.length > 0,
  })));
}
const ringkasTeks = (d) => {
  const r = d.ringkasan;
  return `Ringkasan: ${r.jumlah_tema} peta tema; ${r.tertaut_tema} dari ${r.jumlah_iktp} IKTP aktif (${r.persen_tertaut ?? 0}%) dicapai lewat tema PBPM; `
    + `${r.elemen_tersentuh} dari ${r.elemen_cp} elemen CP fase ini tersentuh tema. Inti kurikulum Sekolah Anak Papua adalah PBPM; tabel ini memetakan capaian tema `
    + `ke kerangka kurikulum nasional (CP → TP → IKTP) untuk pelaporan. Tuntas = siswa dengan nilai IKTP ≥ KKM dari yang sudah dinilai.`;
};

export async function eksporKeselarasanPdf(d) {
  const [{ default: jsPDF }, { default: autoTable }, pdf, sek] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi"), muatSekolah(null)]);
  const { kopPdf, teksPdf, gayaTabelResmi, ttdPdf, selesaikanPdf, ATAS_ISI, BAWAH_ISI } = pdf;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul: JUDUL, sub: sub(d) });
  const baris = barisLaporan(d);
  autoTable(doc, {
    ...gayaTabelResmi,
    startY: ATAS_ISI,
    head: [["Mapel", "Materi / TP", "No", "IKTP", "Elemen CP", "Tema PBPM (minggu)", "Tuntas"].map(teksPdf)],
    body: baris.map((b) => b.sel.map((v) => teksPdf(String(v)))),
    styles: { ...gayaTabelResmi.styles, fontSize: 7.6, cellPadding: 1.3, valign: "middle", overflow: "linebreak" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: 8, halign: "center" },
    columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 36 }, 2: { cellWidth: 8, halign: "center" }, 3: { cellWidth: "auto" }, 4: { cellWidth: 32 }, 5: { cellWidth: 52 }, 6: { cellWidth: 15, halign: "center" } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    didParseCell: (h) => {
      if (h.section !== "body" || h.column.index !== 5) return;
      h.cell.styles.fillColor = baris[h.row.index].tertaut ? [220, 252, 231] : [254, 243, 199];
    },
  });
  let y = doc.lastAutoTable.finalY + 5;
  const ph = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  const ket = doc.splitTextToSize(teksPdf(ringkasTeks(d)), doc.internal.pageSize.getWidth() - 28);
  if (y + ket.length * 3.4 > ph - BAWAH_ISI - 4) { doc.addPage(); y = ATAS_ISI; }
  doc.text(ket, 14, y);
  y += ket.length * 3.4 + 4;
  const kelas = d.kelas?.nama_kelas || "";
  ttdPdf(doc, sek, y, { tanggal: new Date(), kanan: { jabatan: `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, nama: d.wali?.nama_guru, nip: nipAktif(sek) ? d.wali?.nip_nik : null } });
  selesaikanPdf(doc, sek, { judul: JUDUL, sub: sub(d) });
  doc.save(berkas(d, "pdf"));
}

export async function eksporKeselarasanXlsx(d) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const aksen = "FF1F6F5C";
  const garis = { style: "thin", color: { argb: "FF94A3B8" } };
  const bingkai = { top: garis, left: garis, bottom: garis, right: garis };
  const kepala = ["Mapel", "Materi / TP", "No", "IKTP", "Elemen CP", "Tema PBPM (minggu)", "Dinilai", "Tuntas", "% Tuntas"];
  const ws = wb.addWorksheet("Keselarasan", {
    views: [{ state: "frozen", ySplit: 6, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "6:6" },
    headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · ${JUDUL}&R&8Halaman &P dari &N` },
  });
  const kop = (r, teks, font) => { ws.mergeCells(r, 1, r, kepala.length); const c = ws.getCell(r, 1); c.value = teks; c.font = font; c.alignment = { horizontal: "center", wrapText: true }; };
  kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { name: "Times New Roman", size: 15, bold: true, color: { argb: aksen } });
  kop(3, JUDUL.toUpperCase(), { name: "Times New Roman", size: 13, bold: true });
  kop(4, sub(d), { size: 9, color: { argb: "FF5B6475" } });
  ws.getRow(6).values = kepala;
  ws.getRow(6).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: aksen } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = bingkai; });
  let n = 7;
  d.mapel.forEach((m) => m.iktp.forEach((i) => {
    ws.getRow(n).values = [m.nama_mapel, i.nama_materi, i.nomor ?? "", i.deskripsi, i.elemen || "", i.tema.length ? teksTema(i.tema) : "Belum tertaut tema", i.dinilai, i.tuntas, i.dinilai ? i.tuntas / i.dinilai : null];
    for (let c = 1; c <= kepala.length; c++) {
      const cell = ws.getCell(n, c);
      cell.border = bingkai; cell.font = { size: 10 };
      cell.alignment = { vertical: "top", wrapText: c <= 6, horizontal: c === 3 || c >= 7 ? "center" : "left" };
    }
    ws.getCell(n, 9).numFmt = "0%";
    ws.getCell(n, 6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: i.tema.length ? "FFDCFCE7" : "FFFEF3C7" } };
    n++;
  }));
  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: Math.max(6, n - 1), column: kepala.length } };
  [20, 28, 6, 60, 24, 40, 9, 9, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.mergeCells(n + 1, 1, n + 1, kepala.length);
  const ket = ws.getCell(n + 1, 1);
  ket.value = ringkasTeks(d); ket.alignment = { wrapText: true, vertical: "top" }; ket.font = { size: 9, color: { argb: "FF5B6475" } };
  ws.getRow(n + 1).height = 42;

  // Lembar kedua: cakupan elemen CP per mapel
  const ws2 = wb.addWorksheet("Elemen CP", { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] });
  ws2.getRow(1).values = ["Mapel", "Elemen CP", "Tersentuh tema PBPM"];
  ws2.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: aksen } }; c.border = bingkai; });
  let k = 2;
  d.mapel.forEach((m) => m.elemen_cp.forEach((e) => {
    ws2.getRow(k).values = [m.nama_mapel, e.elemen, e.tersentuh ? "Ya" : "Belum"];
    ws2.getRow(k).eachCell((c) => { c.border = bingkai; });
    ws2.getCell(k, 3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: e.tersentuh ? "FFDCFCE7" : "FFFEF3C7" } };
    k++;
  }));
  [24, 50, 20].forEach((w, i) => { ws2.getColumn(i + 1).width = w; });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = berkas(d, "xlsx");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export { persen };
