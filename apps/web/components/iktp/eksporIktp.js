// Ekspor halaman IKTP & Ketuntasan: Daftar IKTP (per materi, statistik ketuntasan) dan Peta ketuntasan (siswa × IKTP),
// masing-masing PDF berkop resmi sekolah dengan tanda tangan wali kelas, dan XLSX berformat siap cetak.
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { nipAktif } from "@/app/lib/nip";
import { UKURAN_KERTAS } from "@/components/rapor/eksporLeger";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const WARNA = { tuntas: { rgb: [220, 252, 231], hex: "FFDCFCE7" }, belum: { rgb: [254, 226, 226], hex: "FFFEE2E2" } };

const angka = (v) => (v === null || v === undefined ? "" : String(Math.round(v * 10) / 10).replace(".", ","));
const persen = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const subJudul = (p) => [p.kelas?.nama_kelas, `Semester ${p.periode?.semester || "-"} ${p.periode?.tahun_ajaran || ""}`.trim(), p.namaMapel || "Semua mapel", `Wali kelas: ${p.wali?.nama_guru || "-"}`].filter(Boolean).join("  ·  ");
const namaBerkas = (p, jenis, ext) => `${jenis}_${p.kelas?.nama_kelas || "kelas"}_${p.periode?.tahun_ajaran || ""}_${p.periode?.semester || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");

/** Baris tabel Daftar IKTP: [Mapel, Materi, No, Deskripsi, Status, Dinilai, Rata-rata, Tuntas, % Tuntas]. */
export function barisDaftar(p) {
  const n = p.siswa.length;
  return p.materi.flatMap((m) => m.indikator.map((i) => ({
    sel: [m.nama_mapel || "-", m.nama_materi, i.nomor ?? "–", i.deskripsi, i.aktif ? "Aktif" : "Nonaktif", `${i.dinilai}/${n}`, angka(i.rata), i.dinilai ? `${i.tuntas}/${i.dinilai}` : "–", persen(i.tuntas, i.dinilai)],
    tuntasPenuh: i.dinilai > 0 && i.tuntas === i.dinilai, lemah: i.dinilai > 0 && i.tuntas / i.dinilai < 0.5,
  })));
}

/** Kolom & baris Peta ketuntasan. kolom: [{ m, i }] (IKTP yang tampil). */
export function susunPeta(p, kolom) {
  const isi = p.siswa.map((s, k) => {
    const nilai = kolom.map(({ i }) => p.nilai?.[i.id_indikator]?.[s.id_siswa] ?? null);
    const dinilai = nilai.filter((v) => v !== null);
    const tuntas = kolom.filter(({ m }, j) => nilai[j] !== null && nilai[j] >= m.kkm).length;
    return { s, no: k + 1, nilai, dinilai: dinilai.length, tuntas };
  });
  const kaki = kolom.map(({ m, i }) => {
    const v = p.siswa.map((s) => p.nilai?.[i.id_indikator]?.[s.id_siswa]).filter((x) => x !== undefined && x !== null);
    return { dinilai: v.length, tuntas: v.filter((x) => x >= m.kkm).length, rata: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  });
  return { isi, kaki };
}

const kodeKolom = ({ m, i }) => `${m.singkat}-${i.nomor ?? "x"}`;

// ============================== PDF ==============================
async function siapPdf(p, kertas, orientasi) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const kelas = p.kelas?.nama_kelas || "";
  const sek = await tandatanganiEkspor(await muatSekolah({ ...p.sekolah }), {
    jenis: "IKTP", idDokumen: `${p.kelas?.id_kelas || ""}|${p.periode?.id_periode || ""}`, judul: `IKTP & Ketuntasan ${kelas}`.trim(), isi: { ...p, sekolah: undefined },
    kanan: { jabatan: `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, nama: p.wali?.nama_guru },
  });
  const doc = new jsPDF({ orientation: orientasi, unit: "mm", format: UKURAN_KERTAS[kertas]?.mm || UKURAN_KERTAS.a4.mm });
  return { doc, autoTable, sek, ...pdf };
}

function akhiriPdf(ctx, p, judul, sub, keterangan, berkas) {
  const { doc, sek, teksPdf, ttdPdf, selesaikanPdf, ATAS_ISI, BAWAH_ISI } = ctx;
  let y = doc.lastAutoTable.finalY + 5;
  const ph = doc.internal.pageSize.getHeight();
  const lebar = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  const baris = doc.splitTextToSize(teksPdf(keterangan), lebar - 28);
  if (y + baris.length * 3.4 > ph - BAWAH_ISI - 4) { doc.addPage(); y = ATAS_ISI; }
  doc.text(baris, 14, y);
  y += baris.length * 3.4 + 4;
  const kelas = p.kelas?.nama_kelas || "";
  ttdPdf(doc, sek, y, { tanggal: new Date(), kanan: { jabatan: `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, nama: p.wali?.nama_guru, nip: nipAktif(sek) ? p.wali?.nip_nik : null } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(berkas);
}

export async function eksporDaftarPdf(p, { kertas = "a4" } = {}) {
  const ctx = await siapPdf(p, kertas, "landscape");
  const { doc, autoTable, kopPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = ctx;
  const judul = "Daftar IKTP dan Ketuntasan";
  const sub = subJudul(p);
  kopPdf(doc, ctx.sek, { judul, sub });
  const baris = barisDaftar(p);
  autoTable(doc, {
    ...gayaTabelResmi,
    startY: ATAS_ISI,
    head: [["Mapel", "Materi", "No", "Deskripsi IKTP", "Status", "Dinilai", "Rata-rata", "Tuntas", "% Tuntas"].map(teksPdf)],
    body: baris.map((b) => b.sel.map((v) => teksPdf(String(v)))),
    styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.4, valign: "middle", overflow: "linebreak" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: 8, halign: "center" },
    columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 40 }, 2: { cellWidth: 9, halign: "center" }, 3: { cellWidth: "auto" }, 4: { cellWidth: 17, halign: "center" }, 5: { cellWidth: 16, halign: "center" }, 6: { cellWidth: 17, halign: "center" }, 7: { cellWidth: 16, halign: "center" }, 8: { cellWidth: 16, halign: "center" } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    didParseCell: (h) => {
      if (h.section !== "body" || h.column.index !== 8) return;
      const b = baris[h.row.index];
      if (b.tuntasPenuh) h.cell.styles.fillColor = WARNA.tuntas.rgb;
      else if (b.lemah) h.cell.styles.fillColor = WARNA.belum.rgb;
    },
  });
  akhiriPdf(ctx, p, judul, sub, `Keterangan: Dinilai = siswa rombel yang punya nilai pada IKTP itu; Tuntas = nilai ≥ KKM mapel. Nilai IKTP siswa = nilai remedial terbaru bila ada, selain itu rata-rata nilai reguler (sama dengan rapor). Hijau = semua tuntas, merah = kurang dari separuh tuntas.`, namaBerkas(p, "Daftar_IKTP", "pdf"));
}

export async function eksporPetaPdf(p, kolom, { kertas = "a4" } = {}) {
  const ctx = await siapPdf(p, kertas, "landscape");
  const { doc, autoTable, kopPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = ctx;
  const judul = "Peta Ketuntasan IKTP";
  const sub = subJudul(p);
  kopPdf(doc, ctx.sek, { judul, sub });
  const t = susunPeta(p, kolom);
  const banyak = 3 + kolom.length + 2;
  const huruf = banyak > 34 ? 5 : banyak > 26 ? 5.8 : banyak > 18 ? 6.6 : 7.6;
  // Judul dua tingkat: materi (bergabung) lalu nomor IKTP
  const grup = [];
  kolom.forEach((c) => { const g = grup[grup.length - 1]; if (g && g.m === c.m) g.n++; else grup.push({ m: c.m, n: 1 }); });
  autoTable(doc, {
    ...gayaTabelResmi,
    startY: ATAS_ISI,
    head: [
      [{ content: "No", rowSpan: 2 }, { content: teksPdf("Nama Peserta Didik"), rowSpan: 2 }, { content: "L/P", rowSpan: 2 },
        ...grup.map((g) => ({ content: teksPdf(`${g.m.singkat} · ${g.m.nama_materi}`), colSpan: g.n })), { content: "Tuntas", rowSpan: 2 }, { content: "%", rowSpan: 2 }],
      kolom.map(kodeKolom).map(teksPdf),
    ],
    body: t.isi.map((r) => [r.no, teksPdf(r.s.nama_siswa), r.s.jenis_kelamin || "", ...r.nilai.map((v) => (v === null ? "·" : angka(v))), `${r.tuntas}/${r.dinilai}`, persen(r.tuntas, r.dinilai)]),
    foot: [
      [{ content: "% tuntas per IKTP", colSpan: 3, styles: { halign: "right" } }, ...t.kaki.map((k) => persen(k.tuntas, k.dinilai)), "", ""],
      [{ content: "Rata-rata", colSpan: 3, styles: { halign: "right" } }, ...t.kaki.map((k) => angka(k.rata)), "", ""],
    ],
    showFoot: "lastPage",
    styles: { ...gayaTabelResmi.styles, fontSize: huruf, cellPadding: 1, halign: "center", valign: "middle", overflow: "linebreak" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: huruf, halign: "center", valign: "middle" },
    footStyles: { fillColor: [232, 238, 249], textColor: [17, 24, 39], fontStyle: "bold", fontSize: huruf },
    columnStyles: { 0: { cellWidth: 7 }, 1: { halign: "left", cellWidth: 40 }, 2: { cellWidth: 7 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
    didParseCell: (h) => {
      if (h.section !== "body") return;
      const j = h.column.index - 3;
      if (j < 0 || j >= kolom.length) return;
      const v = t.isi[h.row.index].nilai[j];
      if (v !== null) h.cell.styles.fillColor = v >= kolom[j].m.kkm ? WARNA.tuntas.rgb : WARNA.belum.rgb;
    },
  });
  const daftar = kolom.map((c) => `${kodeKolom(c)} = ${c.i.deskripsi}`).join("; ");
  akhiriPdf(ctx, p, judul, sub, `Keterangan kode IKTP: ${daftar}. Hijau = tuntas (≥ KKM), merah = belum tuntas, · = belum dinilai. Nilai = remedial terbaru bila ada, selain itu rata-rata nilai reguler.`, namaBerkas(p, "Peta_Ketuntasan_IKTP", "pdf"));
}

// ============================== XLSX ==============================
const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });
const gayaJudul = (c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); };

async function bukuKerja(p, kertas, namaSheet, judul, nKol, barisJudul) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah({ ...p.sekolah })]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const ws = wb.addWorksheet(namaSheet, {
    views: [{ state: "frozen", xSplit: 3, ySplit: barisJudul, showGridLines: false }],
    pageSetup: { paperSize: UKURAN_KERTAS[kertas]?.excel || 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: `7:${barisJudul}`,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · ${judul}&R&8Halaman &P dari &N` },
  });
  const akhir = ws.getColumn(nKol).letter;
  const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; Object.assign(c, gaya); };
  kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: HEX_AKSEN } } });
  kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
  kop(4, judul.toUpperCase(), { font: { name: "Times New Roman", size: 13, bold: true } });
  kop(5, subJudul(p), { font: { size: 9, color: { argb: "FF5B6475" } } });
  for (let c = 1; c <= nKol; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: HEX_AKSEN } } };
  return { wb, ws, sek };
}

function tandaTangan(ws, p, sek, baris, nKol) {
  const kelas = p.kelas?.nama_kelas || "";
  const kolKanan = Math.max(4, nKol - 2);
  const tanggal = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const blok = (col, b1, b2, nama, nip) => {
    [b1, b2].forEach((t, i) => { const c = ws.getCell(baris + i, col); c.value = t; c.font = { size: 10 }; });
    const cn = ws.getCell(baris + 6, col); cn.value = nama || "..................................."; cn.font = { size: 10, bold: true, underline: !!nama };
    if (nip) { const c = ws.getCell(baris + 7, col); c.value = `NIP. ${nip}`; c.font = { size: 10 }; }
  };
  const nipOk = nipAktif(sek);
  blok(2, "Mengetahui,", "Kepala Sekolah", sek?.nama_kepsek, nipOk ? sek?.nip_kepsek : null);
  blok(kolKanan, `${sek?.kota ? `${sek.kota}, ` : ""}${tanggal}`, `Wali ${/^kelas/i.test(kelas) ? kelas : `Kelas ${kelas}`}`, p.wali?.nama_guru, nipOk ? p.wali?.nip_nik : null);
}

async function unduh(wb, berkas) {
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = berkas;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function eksporDaftarXlsx(p, { kertas = "a4" } = {}) {
  const kepala = ["Mapel", "Materi", "No", "Deskripsi IKTP", "Status", "Dinilai", "Rata-rata", "Tuntas", "% Tuntas"];
  const { wb, ws, sek } = await bukuKerja(p, kertas, "Daftar IKTP", "Daftar IKTP dan Ketuntasan", kepala.length, 7);
  ws.getRow(7).values = kepala;
  ws.getRow(7).eachCell((c) => gayaJudul(c));
  const baris = barisDaftar(p);
  baris.forEach((b, k) => {
    const n = 8 + k;
    ws.getRow(n).values = b.sel;
    for (let c = 1; c <= kepala.length; c++) {
      const cell = ws.getCell(n, c);
      cell.border = garis();
      cell.font = { size: 10 };
      cell.alignment = { vertical: "middle", wrapText: c <= 4, horizontal: c <= 2 || c === 4 ? "left" : "center" };
    }
    const pc = ws.getCell(n, 9);
    if (b.tuntasPenuh) pc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA.tuntas.hex } };
    else if (b.lemah) pc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: WARNA.belum.hex } };
  });
  [22, 30, 6, 70, 11, 10, 10, 10, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + baris.length, column: kepala.length } };
  tandaTangan(ws, p, sek, 9 + baris.length + 2, kepala.length);
  await unduh(wb, namaBerkas(p, "Daftar_IKTP", "xlsx"));
}

export async function eksporPetaXlsx(p, kolom, { kertas = "a4" } = {}) {
  const nKol = 3 + kolom.length + 2;
  const { wb, ws, sek } = await bukuKerja(p, kertas, "Peta Ketuntasan", "Peta Ketuntasan IKTP", nKol, 8);
  ["No", "Nama Peserta Didik", "L/P"].forEach((v, i) => { ws.mergeCells(7, i + 1, 8, i + 1); ws.getCell(7, i + 1).value = v; });
  let col = 4;
  const grup = [];
  kolom.forEach((c) => { const g = grup[grup.length - 1]; if (g && g.m === c.m) g.n++; else grup.push({ m: c.m, n: 1 }); });
  grup.forEach((g) => { if (g.n > 1) ws.mergeCells(7, col, 7, col + g.n - 1); ws.getCell(7, col).value = `${g.m.singkat} · ${g.m.nama_materi}`; col += g.n; });
  kolom.forEach((c, j) => { const cell = ws.getCell(8, 4 + j); cell.value = kodeKolom(c); cell.note = c.i.deskripsi; });
  ws.mergeCells(7, col, 8, col); ws.getCell(7, col).value = "Tuntas";
  ws.mergeCells(7, col + 1, 8, col + 1); ws.getCell(7, col + 1).value = "%";
  for (let r = 7; r <= 8; r++) for (let c = 1; c <= nKol; c++) gayaJudul(ws.getCell(r, c));
  ws.getRow(7).height = 36;

  const t = susunPeta(p, kolom);
  t.isi.forEach((r, k) => {
    const n = 9 + k;
    ws.getRow(n).values = [r.no, r.s.nama_siswa, r.s.jenis_kelamin || "", ...r.nilai.map((v) => (v === null ? "·" : v)), `${r.tuntas}/${r.dinilai}`, persen(r.tuntas, r.dinilai)];
    for (let c = 1; c <= nKol; c++) {
      const cell = ws.getCell(n, c);
      cell.border = garis(); cell.font = { size: 10 };
      cell.alignment = { horizontal: c === 2 ? "left" : "center", vertical: "middle" };
      const j = c - 4;
      if (j >= 0 && j < kolom.length && r.nilai[j] !== null) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r.nilai[j] >= kolom[j].m.kkm ? WARNA.tuntas.hex : WARNA.belum.hex } };
    }
  });
  [["% tuntas per IKTP", t.kaki.map((k) => persen(k.tuntas, k.dinilai))], ["Rata-rata", t.kaki.map((k) => (k.rata === null ? "" : Math.round(k.rata * 10) / 10))]].forEach(([label, isi], k) => {
    const n = 9 + t.isi.length + k;
    ws.mergeCells(n, 1, n, 3);
    ws.getCell(n, 1).value = label;
    isi.forEach((v, j) => { ws.getCell(n, 4 + j).value = v; });
    for (let c = 1; c <= nKol; c++) {
      const cell = ws.getCell(n, c);
      cell.font = { bold: true, size: 10 }; cell.border = garis();
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF9" } };
      cell.alignment = { horizontal: c <= 3 ? "right" : "center", vertical: "middle" };
    }
  });
  const nk = 9 + t.isi.length + 3;
  ws.mergeCells(nk, 1, nk, nKol);
  ws.getCell(nk, 1).value = `Keterangan kode IKTP: ${kolom.map((c) => `${kodeKolom(c)} = ${c.i.deskripsi}`).join("; ")}. Hijau = tuntas (≥ KKM), merah = belum tuntas, · = belum dinilai.`;
  ws.getCell(nk, 1).alignment = { wrapText: true, vertical: "top" };
  ws.getCell(nk, 1).font = { size: 9, color: { argb: "FF5B6475" } };
  ws.getRow(nk).height = Math.min(300, 15 + kolom.length * 9);
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = Math.min(38, Math.max(22, ...p.siswa.map((s) => (s.nama_siswa || "").length + 2)));
  ws.getColumn(3).width = 5;
  for (let c = 4; c <= nKol; c++) ws.getColumn(c).width = 9;
  tandaTangan(ws, p, sek, nk + 2, nKol);
  await unduh(wb, namaBerkas(p, "Peta_Ketuntasan_IKTP", "xlsx"));
}
