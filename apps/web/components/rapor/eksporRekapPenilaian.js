// Ekspor rekap kelengkapan penilaian kelas: PDF (kop resmi, judul kolom dua tingkat mapel → jenis, tanda tangan wali kelas)
// dan XLSX berformat (kop, judul dua baris bergabung, sel kurang lengkap berwarna, siap cetak mendatar).
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { nipAktif } from "@/app/lib/nip";
import { barisTanpaNisn } from "@/app/lib/nisn";
import { UKURAN_KERTAS } from "@/components/rapor/eksporLeger";
import { teksSel, tingkatSel } from "@/components/rapor/rekapPenilaian";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const WARNA = { sebagian: { rgb: [254, 243, 199], hex: "FFFEF3C7" }, kosong: { rgb: [254, 226, 226], hex: "FFFEE2E2" } };

const namaBerkas = (rk, ext) => `Rekap_Penilaian_${rk.kelas.nama_kelas || "kelas"}_${rk.periode.tahun_ajaran || ""}_${rk.periode.semester || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");
const subJudul = (rk, tampil) => [
  rk.kelas.nama_kelas, `Semester ${rk.periode.semester || "-"} ${rk.periode.tahun_ajaran || ""}`.trim(),
  `Wali kelas: ${rk.wali?.nama_guru || "-"}`, tampil === "rata" ? "Isi: rata-rata nilai" : "Isi: lembar dinilai / lembar diadakan",
].filter(Boolean).join("  ·  ");
const ketBawah = (rk, tampil) => `Keterangan: ${rk.grup.map((g) => `${g.singkat} = ${g.nama}`).join("; ")}. ${tampil === "rata"
  ? "Angka = rata-rata nilai siswa pada jenis penilaian itu; · = belum dinilai."
  : "n/m = siswa punya nilai di n dari m lembar penilaian yang diadakan di kelas; kuning = sebagian, merah = belum sama sekali."} – = tidak berlaku bagi siswa (mis. mapel agama lain). Nilai reguler, tanpa remedial.`;

function susun(rk, tampil) {
  const isi = rk.baris.map((b, i) => [i + 1, b.nisn, b.nama, b.jk, ...rk.kolom.map((k) => teksSel(b.sel[k.kunci], tampil)), b.total ? `${b.punya}/${b.total}` : "–", b.persen === null ? "–" : `${b.persen}%`]);
  const kaki = ["Siswa lengkap", ...rk.kolom.map((k) => { const s = rk.statistik[k.kunci]; return s.wajib ? `${s.lengkap}/${s.wajib}` : "–"; }), `${rk.lengkapKelas}/${rk.baris.length}`, ""];
  return { isi, kaki, awal: 4 };
}

// ============================== PDF ==============================
export async function eksporRekapPdf(rk, { tampil = "lengkap", kertas = "a4" } = {}) {
  rk = { ...rk, baris: await barisTanpaNisn(rk.baris) }; // NISN kosong bila sakelar NISN mati
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const kelasTtd = rk.kelas?.nama_kelas || "";
  const sek = await tandatanganiEkspor(await muatSekolah({ ...rk.sekolah }), {
    jenis: "REKAP_PENILAIAN", idDokumen: `${rk.kelas?.id_kelas || ""}|${rk.periode?.id_periode || ""}`, judul: `Rekap Kelengkapan Penilaian ${kelasTtd}`.trim(), isi: { ...rk, sekolah: undefined },
    kanan: { jabatan: `Wali ${/^kelas/i.test(kelasTtd) ? kelasTtd : `Kelas ${kelasTtd}`}`, nama: rk.wali?.nama_guru },
  });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: UKURAN_KERTAS[kertas]?.mm || UKURAN_KERTAS.a4.mm });
  const judul = "Rekap Kelengkapan Penilaian";
  const sub = subJudul(rk, tampil);
  kopPdf(doc, sek, { judul, sub });

  const t = susun(rk, tampil);
  const banyak = t.awal + rk.kolom.length + 2;
  const huruf = banyak > 30 ? 5.4 : banyak > 22 ? 6.2 : banyak > 16 ? 7 : 8;
  const kepala1 = [
    ...["No", "NISN", "Nama Peserta Didik", "L/P"].map((c) => ({ content: teksPdf(c), rowSpan: 2 })),
    ...rk.grup.map((g) => ({ content: teksPdf(g.singkat), colSpan: g.kolom.length })),
    { content: "Total", rowSpan: 2 }, { content: "%", rowSpan: 2 },
  ];
  const kepala2 = rk.kolom.map((k) => teksPdf(k.jenis));
  const lebar = doc.internal.pageSize.getWidth();
  autoTable(doc, {
    ...gayaTabelResmi,
    startY: ATAS_ISI,
    head: [kepala1, kepala2],
    body: t.isi.map((r) => r.map((v) => teksPdf(String(v ?? "")))),
    foot: [[{ content: teksPdf(t.kaki[0]), colSpan: 4, styles: { halign: "right" } }, ...t.kaki.slice(1).map((v) => teksPdf(v))]],
    showFoot: "lastPage",
    styles: { ...gayaTabelResmi.styles, fontSize: huruf, cellPadding: 1.1, halign: "center", valign: "middle", overflow: "linebreak" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: huruf, valign: "middle", halign: "center" },
    footStyles: { fillColor: [232, 238, 249], textColor: [17, 24, 39], fontStyle: "bold", fontSize: huruf },
    columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 15 }, 2: { halign: "left", cellWidth: Math.min(44, Math.max(30, lebar * 0.13)) }, 3: { cellWidth: 7 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    didParseCell: (h) => {
      if (h.section !== "body") return;
      const k = rk.kolom[h.column.index - t.awal];
      const tk = k && tingkatSel(rk.baris[h.row.index].sel[k.kunci]);
      if (WARNA[tk]) h.cell.styles.fillColor = WARNA[tk].rgb;
    },
  });

  let y = doc.lastAutoTable.finalY + 5;
  const ph = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  const baris = doc.splitTextToSize(teksPdf(ketBawah(rk, tampil)), lebar - 28);
  if (y + baris.length * 3.4 > ph - BAWAH_ISI - 4) { doc.addPage(); y = ATAS_ISI; }
  doc.text(baris, 14, y);
  y += baris.length * 3.4 + 4;
  const kelas = rk.kelas.nama_kelas || "";
  ttdPdf(doc, sek, y, { tanggal: new Date(), kanan: { jabatan: `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, nama: rk.wali?.nama_guru, nip: nipAktif(sek) ? rk.wali?.nip_nik : null } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(namaBerkas(rk, "pdf"));
}

// ============================== XLSX ==============================
const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporRekapXlsx(rk, { tampil = "lengkap", kertas = "a4" } = {}) {
  rk = { ...rk, baris: await barisTanpaNisn(rk.baris) }; // NISN kosong bila sakelar NISN mati
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah({ ...rk.sekolah })]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const ws = wb.addWorksheet("Rekap Penilaian", {
    views: [{ state: "frozen", xSplit: 4, ySplit: 8, showGridLines: false }],
    pageSetup: { paperSize: UKURAN_KERTAS[kertas]?.excel || 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: "7:8",
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · Rekap Kelengkapan Penilaian&R&8Halaman &P dari &N` },
  });
  const t = susun(rk, tampil);
  const nKol = t.awal + rk.kolom.length + 2;
  const akhir = ws.getColumn(nKol).letter;
  const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; Object.assign(c, gaya); };
  kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: HEX_AKSEN } } });
  kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
  kop(4, "REKAP KELENGKAPAN PENILAIAN", { font: { name: "Times New Roman", size: 13, bold: true } });
  kop(5, subJudul(rk, tampil), { font: { size: 9, color: { argb: "FF5B6475" } } });
  for (let c = 1; c <= nKol; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: HEX_AKSEN } } };

  // Judul dua baris: mapel (bergabung) lalu jenis penilaian
  const gayaJudul = (c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); };
  ["No", "NISN", "Nama Peserta Didik", "L/P"].forEach((v, i) => { ws.mergeCells(7, i + 1, 8, i + 1); ws.getCell(7, i + 1).value = v; });
  let col = t.awal + 1;
  rk.grup.forEach((g) => {
    if (g.kolom.length > 1) ws.mergeCells(7, col, 7, col + g.kolom.length - 1);
    ws.getCell(7, col).value = g.singkat;
    ws.getCell(7, col).note = g.nama;
    g.kolom.forEach((k, j) => { ws.getCell(8, col + j).value = k.jenis; });
    col += g.kolom.length;
  });
  ws.mergeCells(7, col, 8, col); ws.getCell(7, col).value = "Total";
  ws.mergeCells(7, col + 1, 8, col + 1); ws.getCell(7, col + 1).value = "%";
  for (let r = 7; r <= 8; r++) for (let c = 1; c <= nKol; c++) gayaJudul(ws.getCell(r, c));
  ws.getRow(8).height = 30;

  t.isi.forEach((r, i) => {
    const n = 9 + i;
    ws.getRow(n).values = r;
    for (let c = 1; c <= nKol; c++) {
      const cell = ws.getCell(n, c);
      cell.border = garis();
      cell.alignment = { horizontal: c === 3 ? "left" : "center", vertical: "middle" };
      cell.font = { size: 10 };
      const k = rk.kolom[c - 1 - t.awal];
      const tk = k && tingkatSel(rk.baris[i].sel[k.kunci]);
      if (WARNA[tk]) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA[tk].hex } };
    }
    ws.getCell(n, 2).numFmt = "@";
  });
  const nk = 9 + t.isi.length;
  ws.mergeCells(nk, 1, nk, 4);
  ws.getCell(nk, 1).value = t.kaki[0];
  t.kaki.slice(1).forEach((v, j) => { ws.getCell(nk, 5 + j).value = v; });
  for (let c = 1; c <= nKol; c++) {
    const cell = ws.getCell(nk, c);
    cell.font = { bold: true, size: 10 }; cell.border = garis();
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF9" } };
    cell.alignment = { horizontal: c <= 4 ? "right" : "center", vertical: "middle" };
  }
  ws.mergeCells(nk + 2, 1, nk + 2, nKol);
  ws.getCell(nk + 2, 1).value = ketBawah(rk, tampil);
  ws.getCell(nk + 2, 1).alignment = { wrapText: true, vertical: "top" };
  ws.getCell(nk + 2, 1).font = { size: 9, color: { argb: "FF5B6475" } };
  ws.getRow(nk + 2).height = 42;

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 13;
  ws.getColumn(3).width = Math.min(38, Math.max(22, ...rk.baris.map((b) => b.nama.length + 2)));
  ws.getColumn(4).width = 5;
  for (let c = 5; c <= nKol; c++) ws.getColumn(c).width = 10;

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = namaBerkas(rk, "xlsx");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
