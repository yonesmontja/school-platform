// Rekap Kehadiran Guru & Staf satu bulan: ringkasan per staf dan lembar harian (kode satu huruf), PDF resmi & Excel.
import { muatSekolah } from "@/app/lib/dokumenResmi";
import { SINGKAT, namaBulan } from "@/app/lib/kehadiranStaf";

const aman = (s) => String(s || "").replace(/[^\w.\-]+/g, "_");
const persen = (v) => (v === null || v === undefined ? "-" : `${String(v).replace(".", ",")}%`);

export function susunRekap(r) {
  const kepala = ["No", "Nama", "Jabatan", "Hari kerja", "Hadir", "Terlambat", "Menit terlambat", "Pulang cepat", "Izin", "Sakit", "Cuti", "Dinas luar", "Tanpa ket.", "Kehadiran"];
  const isi = r.staf.map((s, i) => [i + 1, s.nama, s.jabatan, s.hari_kerja, s.hadir, s.jumlah.TERLAMBAT, s.menit_terlambat, s.pulang_cepat,
    s.jumlah.IZIN, s.jumlah.SAKIT, s.jumlah.CUTI, s.jumlah.DINAS_LUAR, s.jumlah.TANPA_KETERANGAN, persen(s.persen_hadir)]);
  const tanggal = r.hari.map((h) => h.tanggal);
  const kepalaHarian = ["No", "Nama", ...tanggal.map((t) => String(Number(t.slice(8))))];
  const harian = r.staf.map((s, i) => [i + 1, s.nama, ...r.hari.map((h) => {
    const x = s.harian[h.tanggal];
    if (!x) return "";
    if (x.kode === "LIBUR") return h.bukan_hari_kerja ? "-" : "";
    return SINGKAT[x.kode] ?? "";
  })]);
  return { kepala, isi, kepalaHarian, harian, libur: r.hari.map((h) => !!h.bukan_hari_kerja) };
}

const KETERANGAN_KODE = "H hadir · T terlambat · I izin · S sakit · C cuti · D dinas luar · A tanpa keterangan · - bukan hari kerja";

export async function eksporRekapPdf(r) {
  const [{ default: jsPDF }, { default: autoTable }, pdf, { tandatanganiEkspor }] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi"), import("@/components/tte/ekspor")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const { kepala, isi, kepalaHarian, harian, libur } = susunRekap(r);
  const judul = "Rekap Kehadiran Guru dan Staf";
  const sub = namaBulan(r.bulan);
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "KEHADIRAN_STAF", idDokumen: r.bulan, judul: `${judul} ${sub}`, isi: [isi, harian] });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const t = (v) => teksPdf(String(v ?? ""));
  const margin = { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 };
  kopPdf(doc, sek, { judul, sub });
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(17, 24, 39);
  const a = r.aturan;
  const jam = Object.entries(a.jam || {}).filter(([, j]) => j).map(([h, j]) => `${["", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"][h]} ${j.masuk}–${j.pulang}`).join(", ");
  doc.text(t(`Hari kerja sampai hari ini: ${r.hari_kerja}  ·  jam kerja ${jam}  ·  toleransi terlambat ${a.toleransi_menit} menit`), 14, ATAS_ISI);
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.1, valign: "middle", halign: "center" }, margin, startY: ATAS_ISI + 3,
    columnStyles: { 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 52 }, 2: { halign: "left", cellWidth: 30 } },
    head: [kepala.map(t)], body: isi.length ? isi.map((x) => x.map(t)) : [[{ content: "Belum ada staf.", colSpan: kepala.length }]] });

  // Lembar harian (halaman baru)
  doc.addPage();
  const n = kepalaHarian.length - 2;
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 6.5, cellPadding: 0.6, halign: "center", valign: "middle" }, margin, startY: ATAS_ISI,
    columnStyles: { 0: { cellWidth: 6 }, 1: { halign: "left", cellWidth: 44 }, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 2, { cellWidth: (doc.internal.pageSize.getWidth() - 28 - 50) / n }])) },
    head: [kepalaHarian.map(t)], body: harian.map((x) => x.map(t)),
    didParseCell: (c) => {
      if (c.column.index < 2) return;
      if (libur[c.column.index - 2]) c.cell.styles.fillColor = [241, 245, 249];
      if (c.section === "body" && c.cell.raw === "A") c.cell.styles.textColor = [185, 28, 28];
    } });
  let y = doc.lastAutoTable.finalY + 4;
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95).text(t(`Keterangan: ${KETERANGAN_KODE}.`), 14, y);
  y += 4;
  if (y + 40 > doc.internal.pageSize.getHeight() - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI; }
  ttdPdf(doc, sek, y + 4, { tanggal: new Date() });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Rekap_Kehadiran_Staf_${aman(r.bulan)}.pdf`);
}

export async function eksporRekapXlsx(r) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const { kepala, isi, kepalaHarian, harian, libur } = susunRekap(r);
  const sub = namaBulan(r.bulan);
  const wb = new ExcelJS.Workbook();
  const garis = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  const lembar = (nama, judul, kp, baris, lebar, abu = []) => {
    const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 5, xSplit: 2 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.getCell("A1").value = String(sek?.nama_sekolah || "").toUpperCase();
    ws.getCell("A1").font = { bold: true, size: 14 };
    ws.getCell("A2").value = judul;
    ws.getCell("A2").font = { bold: true, size: 12 };
    ws.getCell("A3").value = sub;
    const h = ws.getRow(5);
    h.values = kp;
    h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis; });
    baris.forEach((b, i) => {
      const row = ws.getRow(6 + i);
      row.values = b;
      row.eachCell((c, k) => {
        c.border = garis;
        c.alignment = { vertical: "middle", horizontal: k === 2 || (k === 3 && !abu.length) ? "left" : "center", wrapText: true };
        if (abu[k - 3]) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        if (c.value === "A" && abu.length) c.font = { color: { argb: "FFB91C1C" }, bold: true };
      });
    });
    kp.forEach((_, i) => { ws.getColumn(i + 1).width = lebar[i] ?? lebar[lebar.length - 1]; });
    return ws;
  };
  lembar("Rekap", "REKAP KEHADIRAN GURU DAN STAF", kepala, isi, [5, 30, 18, 10, 8, 10, 10, 10, 7, 7, 7, 9, 10, 10]);
  const ws = lembar("Harian", "LEMBAR KEHADIRAN HARIAN", kepalaHarian, harian, [5, 30, 4], libur);
  ws.getCell(`A${7 + harian.length}`).value = `Keterangan: ${KETERANGAN_KODE}.`;
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const el = document.createElement("a");
  el.href = url; el.download = `Rekap_Kehadiran_Staf_${aman(r.bulan)}.xlsx`;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ============================== REKAP IZIN (Tahap B) ==============================
const JENIS_IZIN = { IZIN: "Izin", SAKIT: "Sakit", CUTI: "Cuti", DINAS_LUAR: "Dinas luar" };
const tglId = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

export function susunRekapIzin(r) {
  const kepala = ["No", "Nama", "Jabatan", ...Object.values(JENIS_IZIN), "Jumlah hari", "Pengajuan disetujui", "Ditolak", "Rincian"];
  const isi = r.staf.map((s, i) => [i + 1, s.nama, s.jabatan, ...Object.keys(JENIS_IZIN).map((k) => s.hari[k] || 0), s.jumlah_hari, s.disetujui, s.ditolak,
    s.daftar.map((d) => `${JENIS_IZIN[d.jenis]} ${d.mulai === d.selesai ? tglId(d.mulai) : `${tglId(d.mulai)}–${tglId(d.selesai)}`}${d.status === "DIAJUKAN" ? " (menunggu)" : ""}`).join("; ")]);
  return { kepala, isi };
}

export async function eksporIzinPdf(r) {
  const [{ default: jsPDF }, { default: autoTable }, pdf, { tandatanganiEkspor }] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi"), import("@/components/tte/ekspor")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const { kepala, isi } = susunRekapIzin(r);
  const judul = "Rekap Izin Guru dan Staf";
  const sub = `${tglId(r.mulai)} – ${tglId(r.selesai)}`;
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "IZIN_STAF", idDokumen: `${r.mulai}_${r.selesai}`, judul: `${judul} ${sub}`, isi: [isi] });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const t = (v) => teksPdf(String(v ?? ""));
  kopPdf(doc, sek, { judul, sub });
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.1, valign: "top", halign: "center" }, margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 }, startY: ATAS_ISI,
    columnStyles: { 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 46 }, 2: { halign: "left", cellWidth: 28 }, 10: { halign: "left" } },
    head: [kepala.map(t)], body: isi.length ? isi.map((x) => x.map(t)) : [[{ content: "Belum ada staf.", colSpan: kepala.length }]] });
  let y = doc.lastAutoTable.finalY + 4;
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95).text(t("Jumlah hari = hari kerja berketerangan pada catatan kehadiran (izin disetujui maupun dicatat petugas)."), 14, y);
  y += 4;
  if (y + 40 > doc.internal.pageSize.getHeight() - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI; }
  ttdPdf(doc, sek, y + 4, { tanggal: new Date() });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Rekap_Izin_Staf_${aman(r.mulai)}_${aman(r.selesai)}.pdf`);
}

export async function eksporIzinXlsx(r) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const { kepala, isi } = susunRekapIzin(r);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rekap Izin", { views: [{ state: "frozen", ySplit: 5 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const garis = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  ws.getCell("A1").value = String(sek?.nama_sekolah || "").toUpperCase();
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.getCell("A2").value = "REKAP IZIN GURU DAN STAF";
  ws.getCell("A2").font = { bold: true, size: 12 };
  ws.getCell("A3").value = `${tglId(r.mulai)} – ${tglId(r.selesai)}`;
  const h = ws.getRow(5);
  h.values = kepala;
  h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis; });
  isi.forEach((b, i) => { const row = ws.getRow(6 + i); row.values = b; row.eachCell((c, k) => { c.border = garis; c.alignment = { vertical: "top", wrapText: true, horizontal: [2, 3, 11].includes(k) ? "left" : "center" }; }); });
  [5, 30, 18, 7, 7, 7, 10, 10, 12, 9, 60].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const el = document.createElement("a");
  el.href = url; el.download = `Rekap_Izin_Staf_${aman(r.mulai)}_${aman(r.selesai)}.xlsx`;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
