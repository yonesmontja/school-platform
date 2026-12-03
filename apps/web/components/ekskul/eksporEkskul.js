// Rekap Ekstrakurikuler (template resmi SAP): PDF mendatar berkop berisi presensi tiap pertemuan (H/S/I/A per tanggal,
// jumlah & persen hadir) dan nilai rapor (predikat + keterangan), tanda tangan pembina (PIN atau kosong) & kepala sekolah;
// XLSX berlembar Presensi, Nilai, dan Kegiatan.
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { PREDIKAT, persenHadir, teksJadwal, teksTingkat } from "@/app/lib/ekskul";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const tglPendek = (ymd) => { const [, m, d] = String(ymd).split("-"); return `${d}/${m}`; };
const tglPanjang = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const namaBerkas = (d, ext) => `Ekskul_${d.ekskul.nama}_${d.periode?.tahun_ajaran || ""}_${d.periode?.semester || ""}.${ext}`.replace(/[^\w.\-]+/g, "_");
const sub = (d) => [`${d.periode?.tahun_ajaran || ""} ${d.periode?.semester || ""}`.trim(), d.ekskul.jenis === "WAJIB" ? "Wajib" : "Pilihan",
  teksTingkat(d.ekskul.tingkat), teksJadwal(d.ekskul), d.ekskul.nama_pembina ? `Pembina: ${d.ekskul.nama_pembina}` : null].filter(Boolean).join("  ·  ");

/** Baris tabel presensi & nilai (pertemuan urut tanggal naik). */
export function susunRekap(d) {
  const pertemuan = [...d.pertemuan].sort((a, b) => (a.tanggal < b.tanggal ? -1 : 1));
  const status = Object.fromEntries(pertemuan.map((p) => [p.id, Object.fromEntries(p.presensi.map((x) => [x.id_siswa, x.status]))]));
  const kepalaHadir = ["No", "Nama Peserta Didik", "Kelas", ...pertemuan.map((p) => tglPendek(p.tanggal)), "H", "S", "I", "A", "% Hadir"];
  const hadir = d.anggota.map((s, i) => {
    const r = d.rekap[s.id_siswa] || { H: 0, S: 0, I: 0, A: 0 };
    const p = persenHadir(r);
    return [i + 1, s.nama_siswa, s.nama_kelas, ...pertemuan.map((t) => status[t.id][s.id_siswa] || "-"), r.H, r.S, r.I, r.A, p === null ? "-" : `${p}%`];
  });
  const kepalaNilai = ["No", "Nama Peserta Didik", "Kelas", "% Hadir", "Predikat", "Keterangan"];
  const nilai = d.anggota.map((s, i) => {
    const n = d.nilai[s.id_siswa];
    const p = persenHadir(d.rekap[s.id_siswa]);
    return [i + 1, s.nama_siswa, s.nama_kelas, p === null ? "-" : `${p}%`, n ? PREDIKAT[n.predikat] : "-", n?.keterangan || "-"];
  });
  const kegiatan = pertemuan.map((p, i) => [i + 1, tglPanjang(p.tanggal), p.kegiatan, p.presensi.filter((x) => x.status === "H").length, p.catatan || ""]);
  return { pertemuan, kepalaHadir, hadir, kepalaNilai, nilai, kegiatan };
}

export async function eksporEkskulPdf(d) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const t = susunRekap(d);
  const judul = `Rekap Ekstrakurikuler ${d.ekskul.nama}`;
  const kanan = { jabatan: "Pembina Ekstrakurikuler", nama: d.ekskul.nama_pembina || "" };
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "EKSKUL", idDokumen: `${d.ekskul.id}:${d.periode?.id_periode}`, judul, isi: [t.hadir, t.nilai], kanan });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul, sub: sub(d) });
  const banyak = t.pertemuan.length;
  const huruf = banyak > 20 ? 6.2 : banyak > 12 ? 7 : 8;
  const opsi = (kolom) => ({
    ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: huruf, cellPadding: 1.1, halign: "center", valign: "middle" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: huruf }, columnStyles: kolom, margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(teksPdf("A. Presensi tiap pertemuan"), 14, ATAS_ISI);
  autoTable(doc, { ...opsi({ 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 46 }, 2: { cellWidth: 12 } }), startY: ATAS_ISI + 2,
    head: [t.kepalaHadir.map(teksPdf)], body: t.hadir.length ? t.hadir.map((r) => r.map((v) => teksPdf(String(v)))) : [[{ content: "Belum ada anggota.", colSpan: t.kepalaHadir.length }]] });
  let y = doc.lastAutoTable.finalY + 6;
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(teksPdf("B. Nilai rapor (predikat & keterangan)"), 14, y);
  autoTable(doc, { ...opsi({ 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 52 }, 2: { cellWidth: 14 }, 3: { cellWidth: 16 }, 4: { cellWidth: 24 }, 5: { halign: "left" } }), startY: y + 2,
    head: [t.kepalaNilai.map(teksPdf)], body: t.nilai.length ? t.nilai.map((r) => r.map((v) => teksPdf(String(v)))) : [[{ content: "Belum ada anggota.", colSpan: 6 }]] });
  if (t.kegiatan.length) {
    y = doc.lastAutoTable.finalY + 6;
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(teksPdf("C. Kegiatan tiap pertemuan"), 14, y);
    autoTable(doc, { ...opsi({ 0: { cellWidth: 8 }, 1: { cellWidth: 46, halign: "left" }, 2: { halign: "left" }, 3: { cellWidth: 16 }, 4: { halign: "left", cellWidth: 70 } }), startY: y + 2,
      head: [["No", "Tanggal", "Kegiatan", "Hadir", "Catatan"].map(teksPdf)], body: t.kegiatan.map((r) => r.map((v) => teksPdf(String(v)))) });
  }
  y = doc.lastAutoTable.finalY + 4;
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  doc.text(teksPdf("Keterangan: H = hadir, S = sakit, I = izin, A = alpa, - = belum tercatat. Predikat dan keterangan tercetak di rapor bagian Ekstrakurikuler."), 14, y);
  ttdPdf(doc, sek, y + 6, { tanggal: new Date(), kanan: { jabatan: kanan.jabatan, nama: sek.tteKanan?.nama || kanan.nama } });
  selesaikanPdf(doc, sek, { judul, sub: sub(d) });
  doc.save(namaBerkas(d, "pdf"));
}

const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporEkskulXlsx(d) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const t = susunRekap(d);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  const lembar = (nama, judulLembar, kepala, isi, lebar, kiri = [2]) => {
    const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7" } });
    const akhir = ws.getColumn(kepala.length).letter;
    const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", wrapText: true }; Object.assign(c, gaya); };
    kop(1, String(sek?.nama_sekolah || "").toUpperCase(), { font: { name: "Times New Roman", size: 15, bold: true, color: { argb: HEX_AKSEN } } });
    kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
    kop(4, judulLembar, { font: { name: "Times New Roman", size: 13, bold: true } });
    kop(5, sub(d), { font: { size: 9, color: { argb: "FF5B6475" } } });
    const kp = ws.getRow(7);
    kp.values = kepala;
    kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
    isi.forEach((r, i) => {
      const row = ws.getRow(8 + i);
      row.values = r;
      for (let c = 1; c <= kepala.length; c++) { const cell = row.getCell(c); cell.border = garis(); cell.alignment = { vertical: "top", wrapText: true, horizontal: kiri.includes(c) ? "left" : "center" }; }
    });
    kepala.forEach((_, i) => { ws.getColumn(i + 1).width = lebar[i] ?? 6; });
  };
  const nama = d.ekskul.nama.toUpperCase();
  lembar("Presensi", `PRESENSI EKSTRAKURIKULER ${nama}`, t.kepalaHadir, t.hadir, [5, 30, 8, ...t.pertemuan.map(() => 6), 5, 5, 5, 5, 9]);
  lembar("Nilai", `NILAI RAPOR EKSTRAKURIKULER ${nama}`, t.kepalaNilai, t.nilai, [5, 30, 8, 9, 13, 70], [2, 6]);
  lembar("Kegiatan", `KEGIATAN EKSTRAKURIKULER ${nama}`, ["No", "Tanggal", "Kegiatan", "Hadir", "Catatan"], t.kegiatan, [5, 28, 45, 8, 40], [2, 3, 5]);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = namaBerkas(d, "xlsx");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
