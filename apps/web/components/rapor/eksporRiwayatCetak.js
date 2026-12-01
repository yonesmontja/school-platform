// Ekspor Riwayat Cetak Rapor (template resmi SAP): PDF mendatar berkop (ringkasan per siswa + rincian cetak, tanda tangan
// kepala sekolah ber-PIN atau ruang kosong) dan XLSX berformat (lembar Ringkasan & Rincian Cetak, kop, siap cetak).
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const tgl = (v) => (v ? new Date(v).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const tglPendek = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "");
const JENIS = { lengkap: "Rapor lengkap", akademik: "Akademik saja", p5: "Kokurikuler" };
const PERAN = { admin: "Admin", kepsek: "Kepala Sekolah", guru: "Guru", siswa: "Siswa", ortu: "Orang tua" };

export const labelPencetak = (r) => `${r.nama_user || "-"}${r.peran ? ` (${PERAN[r.peran] || r.peran})` : ""}${r.sumber === "PORTAL" ? " · portal" : ""}`;
export const labelVersi = (r) => (r.resmi ? `Versi ${r.versi}${r.kode_verifikasi ? ` · ${r.kode_verifikasi}` : ""}${r.status_terbit === "DIGANTI" ? " (diganti)" : ""}` : "Rapor sementara");

const judulPeriode = (h) => `${h.periode?.tahun_ajaran || ""} Semester ${h.periode?.semester || ""}`.trim();
const namaBerkas = (h, ext) => `Riwayat_Cetak_Rapor_${h.periode?.tahun_ajaran || ""}_${h.periode?.semester || ""}${h.labelKelas ? `_${h.labelKelas}` : ""}.${ext}`.replace(/[^\w.\-]+/g, "_");
const subJudul = (h) => [h.labelKelas || "Semua kelas", judulPeriode(h), h.labelSiswa, h.labelTanggal].filter(Boolean).join("  ·  ");
const CATATAN = "Tercatat setiap kali rapor dibuka untuk dicetak / disimpan PDF dari Pusat Rapor atau portal; peramban tidak memberi tahu apakah dokumen benar-benar dicetak.";

function susun(h) {
  const ringkas = h.ringkasan.map((s, i) => [i + 1, s.nama_siswa, s.nama_kelas, s.jumlah, s.jumlah_resmi, s.jumlah_portal, s.jumlah ? tgl(s.terakhir) : "-", s.jumlah ? `${s.terakhir_oleh || "-"}` : "-"]);
  const rinci = h.daftar.map((r, i) => [
    i + 1, tgl(r.dicetak_pada), r.nama_siswa, r.nama_kelas, JENIS[r.jenis_dokumen] || r.jenis_dokumen, labelVersi(r),
    r.resmi ? `${tglPendek(r.diterbitkan_pada)}${r.nama_wali ? ` · ${r.nama_wali}` : ""}` : "-",
    r.resmi ? (r.disahkan_pada ? `${tglPendek(r.disahkan_pada)}${r.nama_kepsek ? ` · ${r.nama_kepsek}` : ""}` : "Belum disahkan") : "-",
    labelPencetak(r),
  ]);
  return {
    ringkas, rinci,
    kepalaRingkas: ["No", "Nama Peserta Didik", "Kelas", "Jumlah cetak", "Rapor resmi", "Dari portal", "Terakhir dicetak", "Oleh"],
    kepalaRinci: ["No", "Waktu cetak", "Nama Peserta Didik", "Kelas", "Dokumen", "Versi rapor", "Diterbitkan", "Disahkan", "Dicetak oleh"],
  };
}

// ============================== PDF ==============================
export async function eksporRiwayatCetakPdf(h) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const t = susun(h);
  const judul = "Riwayat Cetak Rapor";
  const sek = await tandatanganiEkspor(await muatSekolah(null), {
    jenis: "RIWAYAT_CETAK_RAPOR", idDokumen: `${h.periode?.id_periode || ""}|${h.labelKelas || "semua"}`, judul: `${judul} ${subJudul(h)}`, isi: { r: t.ringkas, d: t.rinci },
  });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const sub = subJudul(h);
  kopPdf(doc, sek, { judul, sub });
  const gaya = { ...gayaTabelResmi.styles, fontSize: 7.6, cellPadding: 1.2, valign: "middle", overflow: "linebreak" };

  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(17, 24, 39).text(teksPdf(`A. Ringkasan per siswa (${h.total.siswa_dicetak} dari ${h.total.siswa} siswa pernah dicetak, ${h.total.cetak} kali cetak)`), 14, ATAS_ISI);
  autoTable(doc, {
    ...gayaTabelResmi, startY: ATAS_ISI + 2,
    head: [t.kepalaRingkas.map(teksPdf)], body: t.ringkas.map((r) => r.map((v) => teksPdf(String(v ?? "")))),
    styles: gaya, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 7.6, halign: "center" },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 2: { halign: "center" }, 3: { halign: "center" }, 4: { halign: "center" }, 5: { halign: "center" } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  let y = doc.lastAutoTable.finalY + 7;
  const ph = doc.internal.pageSize.getHeight();
  if (y > ph - BAWAH_ISI - 30) { doc.addPage(); y = ATAS_ISI; }
  doc.setFont("helvetica", "bold").setFontSize(9.5).setTextColor(17, 24, 39).text(teksPdf("B. Rincian cetak"), 14, y);
  autoTable(doc, {
    ...gayaTabelResmi, startY: y + 2,
    head: [t.kepalaRinci.map(teksPdf)],
    body: t.rinci.length ? t.rinci.map((r) => r.map((v) => teksPdf(String(v ?? "")))) : [[{ content: "Belum ada catatan cetak pada saringan ini.", colSpan: 9, styles: { halign: "center" } }]],
    styles: gaya, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 7.6, halign: "center" },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 30 }, 3: { halign: "center" } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  y = doc.lastAutoTable.finalY + 5;
  const lebar = doc.internal.pageSize.getWidth();
  const ket = doc.splitTextToSize(teksPdf(`Keterangan: ${CATATAN}`), lebar - 28);
  if (y + ket.length * 3.4 + 45 > ph - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI; }
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95).text(ket, 14, y);
  y += ket.length * 3.4 + 4;
  ttdPdf(doc, sek, y, { tanggal: new Date() });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(namaBerkas(h, "pdf"));
}

// ============================== XLSX ==============================
const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporRiwayatCetakXlsx(h) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const t = susun(h);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const lembar = (nama, kepala, isi, lebar, judulLembar) => {
    const ws = wb.addWorksheet(nama, {
      views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: "7:7",
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } },
      headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · Riwayat Cetak Rapor&R&8Halaman &P dari &N` },
    });
    const n = kepala.length;
    const akhir = ws.getColumn(n).letter;
    const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; Object.assign(c, gaya); };
    kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: HEX_AKSEN } } });
    kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
    kop(4, judulLembar, { font: { name: "Times New Roman", size: 13, bold: true } });
    kop(5, subJudul(h), { font: { size: 9, color: { argb: "FF5B6475" } } });
    for (let c = 1; c <= n; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: HEX_AKSEN } } };
    const kp = ws.getRow(7);
    kp.values = kepala;
    kp.height = 22;
    kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
    isi.forEach((r, i) => {
      const row = ws.getRow(8 + i);
      row.values = r;
      row.eachCell({ includeEmpty: true }, (c, col) => {
        if (col > n) return;
        c.border = garis(); c.font = { size: 10 }; c.alignment = { vertical: "middle", horizontal: col === 1 ? "center" : "left", wrapText: true };
        if (i % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      });
    });
    const ak = 8 + isi.length + 1;
    ws.mergeCells(ak, 1, ak, n);
    ws.getCell(ak, 1).value = `Keterangan: ${CATATAN}`;
    ws.getCell(ak, 1).font = { size: 9, color: { argb: "FF5B6475" } };
    ws.getCell(ak, 1).alignment = { wrapText: true };
    ws.getRow(ak).height = 28;
    lebar.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  };
  lembar("Ringkasan", t.kepalaRingkas, t.ringkas, [5, 32, 12, 12, 12, 12, 22, 24], "RIWAYAT CETAK RAPOR · RINGKASAN PER SISWA");
  lembar("Rincian Cetak", t.kepalaRinci, t.rinci, [5, 22, 30, 12, 16, 26, 26, 26, 30], "RIWAYAT CETAK RAPOR · RINCIAN CETAK");
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = namaBerkas(h, "xlsx");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
