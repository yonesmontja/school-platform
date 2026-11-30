// Ekspor leger nilai rapor: PDF (kop resmi, tabel mendatar, keterangan singkatan, tanda tangan kepala sekolah & wali kelas)
// dan XLSX berformat (kop, warna judul kolom, garis, nilai di bawah KKM merah, baris statistik, siap cetak mendatar).
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { MODE_KALKULASI } from "@/components/rapor/raporDokumen";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { nipAktif } from "@/app/lib/nip";
import { barisTanpaNisn } from "@/app/lib/nisn";

const AKSEN = [30, 58, 138];
const MERAH = [185, 28, 28];
const HEX_AKSEN = "FF1E3A8A";
const HEX_AKSEN_MUDA = "FFE8EEF9";
const HEX_GARIS = "FF94A3B8";
const HEX_MERAH = "FFB91C1C";

export const UKURAN_KERTAS = { a4: { label: "A4", mm: [297, 210], excel: 9 }, f4: { label: "F4 / Folio", mm: [330, 215], excel: 14 } };

const namaBerkas = (lg, ext) => `Leger_${lg.kelas.nama_kelas || "kelas"}_${lg.periode.tahun_ajaran || ""}_${lg.periode.semester || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");
const labelMode = (m) => MODE_KALKULASI.find((x) => x.value === m)?.label.replace(/^\d+\.\s*/, "") || m;
const subJudul = (lg) => [
  lg.kelas.nama_kelas, `Semester ${lg.periode.semester || "-"} ${lg.periode.tahun_ajaran || ""}`.trim(),
  `Wali kelas: ${lg.wali?.nama_guru || "-"}`, `Kalkulasi: ${labelMode(lg.modeKalkulasi)}`,
].filter(Boolean).join("  ·  ");
const tanggalPanjang = (d = new Date()) => new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

/** Judul & isi kolom tabel (dipakai PDF dan XLSX agar urutannya sama). */
function susunTabel(lg, { peringkat }) {
  const kepala = ["No", "NISN", "Nama Peserta Didik", "L/P", ...lg.kolom.map((k) => k.singkat), "Jumlah", "Rata-rata", "< KKM", "S", "I", "A", ...(peringkat ? ["Peringkat"] : [])];
  const isi = lg.baris.map((b, i) => [
    i + 1, b.nisn, b.nama, b.jk,
    ...lg.kolom.map((k) => b.nilai[k.kunci]?.nilai ?? null),
    b.jumlah, b.rata, b.bawahKkm, b.presensi.sakit, b.presensi.izin, b.presensi.alpa, ...(peringkat ? [b.peringkat ?? null] : []),
  ]);
  const ekor = peringkat ? 1 : 0;
  const statistik = [
    ["Rata-rata kelas", (s) => s.rata, lg.rataKelas],
    ["Nilai tertinggi", (s) => s.maks, null],
    ["Nilai terendah", (s) => s.min, null],
    ["Jumlah tuntas KKM", (s) => (s.dinilai ? `${s.tuntas}/${s.dinilai}` : null), null],
  ].map(([label, f, rata]) => [label, ...lg.kolom.map((k) => f(lg.statistik[k.kunci])), null, rata, null, null, null, null, ...Array(ekor).fill(null)]);
  return { kepala, isi, statistik, awalNilai: 4, jumlahMapel: lg.kolom.length };
}

/** Nilai sel ini di bawah KKM? (indeks kolom tabel → kolom mapel) */
const bawahKkm = (lg, b, idxMapel) => {
  const v = b.nilai[lg.kolom[idxMapel]?.kunci];
  return v && v.nilai !== null && v.nilai < v.kkm;
};

// ============================== PDF ==============================
export async function eksporLegerPdf(lg, { peringkat = false, kertas = "a4" } = {}) {
  lg = { ...lg, baris: await barisTanpaNisn(lg.baris) }; // NISN kosong bila sakelar NISN mati
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const kelasTtd = lg.kelas?.nama_kelas || "";
  const sek = await tandatanganiEkspor(await muatSekolah({ ...lg.sekolah }), {
    jenis: "LEGER", idDokumen: `${lg.kelas?.id_kelas || ""}|${lg.periode?.id_periode || ""}`, judul: `Leger Nilai Rapor ${kelasTtd}`.trim(), isi: { ...lg, sekolah: undefined },
    kanan: { jabatan: `Wali ${/^kelas/i.test(kelasTtd) ? kelasTtd : `Kelas ${kelasTtd}`}`, nama: lg.wali?.nama_guru },
  });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: UKURAN_KERTAS[kertas]?.mm || UKURAN_KERTAS.a4.mm });
  const judul = "Leger Nilai Rapor";
  const sub = subJudul(lg);
  kopPdf(doc, sek, { judul, sub });

  const t = susunTabel(lg, { peringkat });
  const fmt = (v) => (v === null || v === undefined ? "-" : typeof v === "number" ? String(v).replace(".", ",") : teksPdf(v));
  const lebarHalaman = doc.internal.pageSize.getWidth();
  const banyakKolom = t.kepala.length;
  const ukuranHuruf = banyakKolom > 22 ? 6.2 : banyakKolom > 16 ? 7 : 8;
  autoTable(doc, {
    ...gayaTabelResmi,
    startY: ATAS_ISI,
    head: [t.kepala.map(teksPdf)],
    body: t.isi.map((r) => r.map(fmt)),
    foot: t.statistik.map((r) => [{ content: teksPdf(r[0]), colSpan: 4, styles: { halign: "right" } }, ...r.slice(1).map((v) => (v === null ? "" : fmt(v)))]),
    showFoot: "lastPage",
    styles: { ...gayaTabelResmi.styles, fontSize: ukuranHuruf, cellPadding: 1.3, halign: "center", valign: "middle", overflow: "linebreak" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: ukuranHuruf, valign: "middle" },
    footStyles: { fillColor: [232, 238, 249], textColor: [17, 24, 39], fontStyle: "bold", fontSize: ukuranHuruf },
    columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 17 }, 2: { halign: "left", cellWidth: Math.min(48, Math.max(32, lebarHalaman * 0.14)) }, 3: { cellWidth: 7 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    didParseCell: (h) => {
      if (h.section !== "body") return;
      const j = h.column.index - t.awalNilai;
      if (j >= 0 && j < t.jumlahMapel && bawahKkm(lg, lg.baris[h.row.index], j)) { h.cell.styles.textColor = MERAH; h.cell.styles.fontStyle = "bold"; }
      if (h.column.index === t.awalNilai + t.jumlahMapel + 2 && Number(h.cell.raw) > 0) h.cell.styles.textColor = MERAH; // kolom < KKM
    },
  });

  // Keterangan singkatan & KKM, lalu tanda tangan (pindah halaman bila tidak muat)
  let y = doc.lastAutoTable.finalY + 5;
  const ph = doc.internal.pageSize.getHeight();
  const ket = lg.kolom.map((k) => `${k.singkat} = ${k.keterangan} (KKM ${k.kkm})`).join(";  ");
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  const baris = doc.splitTextToSize(teksPdf(`Keterangan: ${ket}. Angka merah tebal = di bawah KKM. S/I/A = sakit, izin, alpa (hari). Nilai akhir mengikuti kalkulasi rapor (${labelMode(lg.modeKalkulasi)}).`), lebarHalaman - 28);
  if (y + baris.length * 3.4 > ph - BAWAH_ISI - 4) { doc.addPage(); y = ATAS_ISI; }
  doc.text(baris, 14, y);
  y += baris.length * 3.4 + 4;
  const kelas = lg.kelas.nama_kelas || "";
  ttdPdf(doc, sek, y, { tanggal: lg.tanggal ? new Date(`${lg.tanggal}T00:00:00`) : new Date(), kanan: { jabatan: `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, nama: lg.wali?.nama_guru, nip: nipAktif(sek) ? lg.wali?.nip_nik : null } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(namaBerkas(lg, "pdf"));
}

// ============================== XLSX ==============================
const garis = (warna = HEX_GARIS) => ({ top: { style: "thin", color: { argb: warna } }, left: { style: "thin", color: { argb: warna } }, bottom: { style: "thin", color: { argb: warna } }, right: { style: "thin", color: { argb: warna } } });

export async function eksporLegerXlsx(lg, { peringkat = false, kertas = "a4" } = {}) {
  lg = { ...lg, baris: await barisTanpaNisn(lg.baris) }; // NISN kosong bila sakelar NISN mati
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah({ ...lg.sekolah })]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const ws = wb.addWorksheet("Leger", {
    views: [{ state: "frozen", xSplit: 4, ySplit: 7, showGridLines: false }],
    pageSetup: {
      paperSize: UKURAN_KERTAS[kertas]?.excel || 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 }, horizontalCentered: true, printTitlesRow: "7:7",
    },
    headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · Leger Nilai Rapor&R&8Halaman &P dari &N` },
  });

  const t = susunTabel(lg, { peringkat });
  const nKol = t.kepala.length;
  const kolomTerakhir = ws.getColumn(nKol).letter;

  // Kop: logo (bila ada), nama sekolah, alamat, judul, keterangan kelas
  const kop = (baris, teks, gaya) => {
    ws.mergeCells(`A${baris}:${kolomTerakhir}${baris}`);
    const c = ws.getCell(`A${baris}`);
    c.value = teks;
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    Object.assign(c, gaya);
  };
  kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: HEX_AKSEN } } });
  kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
  kop(4, "LEGER NILAI RAPOR", { font: { name: "Times New Roman", size: 13, bold: true } });
  kop(5, subJudul(lg), { font: { size: 9, color: { argb: "FF5B6475" } } });
  ws.getRow(1).height = 24;
  ws.getRow(3).height = 6;
  // Garis ganda bawah kop
  for (let c = 1; c <= nKol; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: HEX_AKSEN } } };
  if (sek?.logoDataUrl && /^data:image\/(png|jpe?g)/i.test(sek.logoDataUrl)) {
    try {
      const id = wb.addImage({ base64: sek.logoDataUrl, extension: /jpe?g/i.test(sek.logoDataUrl.slice(11, 16)) ? "jpeg" : "png" });
      const r = sek.logoRasio || 1;
      ws.addImage(id, { tl: { col: 0.15, row: 0.1 }, ext: { width: r >= 1 ? 46 : 46 * r, height: r >= 1 ? 46 / r : 46 } });
    } catch { /* logo rusak: lewati */ }
  }

  // Judul kolom (baris 7)
  const kepala = ws.getRow(7);
  kepala.values = t.kepala;
  kepala.height = 30;
  kepala.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = garis(HEX_AKSEN);
  });
  lg.kolom.forEach((k, j) => { ws.getCell(7, t.awalNilai + j + 1).note = `${k.keterangan} · KKM ${k.kkm}`; });

  // Isi
  t.isi.forEach((r, i) => {
    const row = ws.getRow(8 + i);
    row.values = r;
    const b = lg.baris[i];
    row.eachCell({ includeEmpty: true }, (c, col) => {
      if (col > nKol) return;
      c.border = garis();
      c.alignment = { horizontal: col === 3 ? "left" : "center", vertical: "middle" };
      c.font = { size: 10 };
      if (i % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F8FC" } };
      const j = col - 1 - t.awalNilai;
      if (j >= 0 && j < t.jumlahMapel && bawahKkm(lg, b, j)) c.font = { size: 10, bold: true, color: { argb: HEX_MERAH } };
      if (col - 1 === t.awalNilai + t.jumlahMapel + 1) c.numFmt = "0.0"; // rata-rata
      if (col - 1 === t.awalNilai + t.jumlahMapel + 2 && Number(c.value) > 0) c.font = { size: 10, bold: true, color: { argb: HEX_MERAH } };
    });
    ws.getCell(8 + i, 2).numFmt = "@"; // NISN sebagai teks (nol di depan tidak hilang)
  });

  // Statistik per mapel
  const awalStat = 8 + t.isi.length;
  t.statistik.forEach((r, i) => {
    const n = awalStat + i;
    ws.mergeCells(n, 1, n, 4);
    const row = ws.getRow(n);
    r.slice(1).forEach((v, j) => { row.getCell(5 + j).value = v; });
    row.getCell(1).value = r[0];
    row.eachCell({ includeEmpty: true }, (c, col) => {
      if (col > nKol) return;
      c.font = { bold: true, size: 10 };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN_MUDA } };
      c.border = garis();
      c.alignment = { horizontal: col <= 4 ? "right" : "center", vertical: "middle" };
      if (i === 0 && col > 4) c.numFmt = "0.0";
    });
  });

  // Lebar kolom
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 13;
  ws.getColumn(3).width = Math.min(38, Math.max(22, ...lg.baris.map((b) => b.nama.length + 2)));
  ws.getColumn(4).width = 5;
  for (let c = 5; c <= nKol; c++) ws.getColumn(c).width = c <= 4 + t.jumlahMapel ? Math.max(7, String(t.kepala[c - 1]).length + 2) : 9;
  ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + t.isi.length, column: nKol } };

  // Keterangan singkatan & KKM
  let y = awalStat + t.statistik.length + 2;
  ws.getCell(y, 1).value = "Keterangan";
  ws.getCell(y, 1).font = { bold: true, size: 10, color: { argb: HEX_AKSEN } };
  y += 1;
  [["Singkatan", "Mata pelajaran", "KKM"], ...lg.kolom.map((k) => [k.singkat, k.keterangan, k.kkm])].forEach((r, i) => {
    ws.mergeCells(y, 3, y, Math.min(nKol, 3 + Math.max(4, Math.floor(nKol / 3))));
    ws.getCell(y, 2).value = r[0];
    ws.getCell(y, 3).value = r[1];
    const kKkm = Math.min(nKol, 4 + Math.max(4, Math.floor(nKol / 3)));
    ws.getCell(y, kKkm).value = r[2];
    [2, 3, kKkm].forEach((c) => {
      const cell = ws.getCell(y, c);
      cell.border = garis();
      cell.font = { size: 9, bold: i === 0 };
      cell.alignment = { horizontal: c === 3 ? "left" : "center", vertical: "middle" };
      if (i === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN_MUDA } };
    });
    y += 1;
  });
  ws.getCell(y + 0, 2).value = `Angka merah tebal = di bawah KKM. S/I/A = sakit, izin, alpa (hari). Nilai akhir mengikuti kalkulasi rapor (${labelMode(lg.modeKalkulasi)}).`;
  ws.getCell(y + 0, 2).font = { italic: true, size: 9, color: { argb: "FF5B6475" } };

  // Tanda tangan: kepala sekolah (kiri) dan wali kelas (kanan)
  y += 3;
  const kolKiri = 3;
  const kolKanan = Math.max(6, nKol - 4);
  const kelas = lg.kelas.nama_kelas || "";
  const blok = (col, baris1, baris2, nama, nip) => {
    [baris1, baris2].forEach((teks, i) => { const c = ws.getCell(y + i, col); c.value = teks; c.alignment = { horizontal: "left" }; c.font = { size: 10 }; });
    const cNama = ws.getCell(y + 6, col);
    cNama.value = nama || "...................................";
    cNama.font = { size: 10, bold: true, underline: !!nama };
    if (nip) { const c = ws.getCell(y + 7, col); c.value = `NIP. ${nip}`; c.font = { size: 10 }; }
  };
  const tampilNip = nipAktif(sek);
  blok(kolKiri, "Mengetahui,", "Kepala Sekolah", sek?.nama_kepsek, tampilNip ? sek?.nip_kepsek : null);
  blok(kolKanan, `${sek?.kota ? `${sek.kota}, ` : ""}${tanggalPanjang(lg.tanggal ? `${lg.tanggal}T00:00:00` : new Date())}`, `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, lg.wali?.nama_guru, tampilNip ? lg.wali?.nip_nik : null);

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = namaBerkas(lg, "xlsx");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
