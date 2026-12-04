// Rekap Tugas & PR (template resmi SAP):
// - per tugas: status pengumpulan, waktu, terlambat, cara, nilai, komentar tiap siswa (PDF berkop + XLSX);
// - per kelas: matriks siswa × tugas satu semester (nilai atau status), jumlah terkumpul dan rata-rata (PDF mendatar + XLSX).
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { STATUS_TUGAS, teksTenggat, teksWaktu } from "@/app/lib/tugas";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const aman = (s) => String(s || "").replace(/[^\w.\-]+/g, "_");
const SINGKAT = { BELUM: "-", TERKUMPUL: "K", DIKEMBALIKAN: "D" };

/** Baris rekap satu tugas. */
export function susunRekapTugas(t) {
  const kepala = ["No", "Nama Peserta Didik", "Status", "Dikumpulkan", "Cara", "Nilai", "Komentar guru"];
  const isi = t.siswa.map((s, i) => {
    const k = s.kiriman;
    return [i + 1, s.nama_siswa, `${STATUS_TUGAS[s.status]?.label || s.status}${k?.terlambat ? " (terlambat)" : ""}`, k ? teksWaktu(k.dikumpul_pada) : "-",
      k ? (k.lewat === "KELAS" ? "Di kelas" : "Portal") : "-", k?.nilai ?? "-", k?.komentar || ""];
  });
  const nilai = t.siswa.map((s) => s.kiriman?.nilai).filter((v) => v !== null && v !== undefined);
  const ringkas = { siswa: t.siswa.length, terkumpul: t.siswa.filter((s) => s.kiriman && s.status !== "DIKEMBALIKAN").length,
    terlambat: t.siswa.filter((s) => s.kiriman?.terlambat).length, dinilai: nilai.length,
    rata: nilai.length ? Math.round((nilai.reduce((a, b) => a + Number(b), 0) / nilai.length) * 10) / 10 : null };
  return { kepala, isi, ringkas };
}

/** Matriks rekap kelas: sel berisi nilai, atau K (terkumpul belum dinilai), D (dikembalikan), - (belum). */
export function susunRekapKelas(r) {
  const kepala = ["No", "Nama Peserta Didik", ...r.tugas.map((t, i) => `T${i + 1}`), "Terkumpul", "Rata-rata"];
  const isi = r.siswa.map((s, i) => {
    const sel = r.tugas.map((t) => { const x = s.sel[t.id]; if (!x) return "-"; return x.nilai !== null && x.nilai !== undefined ? `${x.nilai}${x.terlambat ? "*" : ""}` : `${SINGKAT[x.status] || "-"}${x.terlambat ? "*" : ""}`; });
    const nilai = r.tugas.map((t) => s.sel[t.id]?.nilai).filter((v) => v !== null && v !== undefined);
    const kumpul = r.tugas.filter((t) => s.sel[t.id] && s.sel[t.id].status !== "DIKEMBALIKAN").length;
    return [i + 1, s.nama_siswa, ...sel, `${kumpul}/${r.tugas.length}`, nilai.length ? (Math.round((nilai.reduce((a, b) => a + Number(b), 0) / nilai.length) * 10) / 10) : "-"];
  });
  const daftar = r.tugas.map((t, i) => [`T${i + 1}`, t.judul, t.nama_mapel, teksTenggat(t.tenggat_lokal)]);
  return { kepala, isi, daftar };
}

async function pdfDasar() {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  return { jsPDF, autoTable, ...pdf };
}

export async function eksporTugasPdf(t) {
  const { jsPDF, autoTable, kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = await pdfDasar();
  const { kepala, isi, ringkas } = susunRekapTugas(t);
  const judul = `Rekap Tugas: ${t.judul}`;
  const sub = [t.nama_kelas, t.nama_mapel, t.materi, `Tenggat ${teksTenggat(t.tenggat_lokal)}`].filter(Boolean).join("  ·  ");
  const kanan = { jabatan: "Guru", nama: t.nama_guru || "" };
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "TUGAS", idDokumen: String(t.id), judul, isi: [isi], kanan });
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul, sub });
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.2, valign: "middle" },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 44 }, 2: { cellWidth: 30 }, 3: { cellWidth: 22, halign: "center" }, 4: { cellWidth: 16, halign: "center" }, 5: { cellWidth: 12, halign: "center" } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 }, startY: ATAS_ISI,
    head: [kepala.map(teksPdf)], body: isi.length ? isi.map((r) => r.map((v) => teksPdf(String(v)))) : [[{ content: "Belum ada siswa.", colSpan: kepala.length }]] });
  const y = doc.lastAutoTable.finalY + 5;
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(70, 80, 95);
  doc.text(teksPdf(`Terkumpul ${ringkas.terkumpul} dari ${ringkas.siswa} siswa (${ringkas.terlambat} terlambat) · dinilai ${ringkas.dinilai}${ringkas.rata !== null ? ` · rata-rata ${ringkas.rata}` : ""}.`), 14, y);
  ttdPdf(doc, sek, y + 6, { tanggal: new Date(), kanan: { jabatan: kanan.jabatan, nama: sek.tteKanan?.nama || kanan.nama } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Tugas_${aman(t.judul)}_${aman(t.nama_kelas)}.pdf`);
}

export async function eksporKelasPdf(r) {
  const { jsPDF, autoTable, kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = await pdfDasar();
  const { kepala, isi, daftar } = susunRekapKelas(r);
  const judul = `Rekap Tugas & PR Kelas ${r.kelas?.nama_kelas || ""}`;
  const sub = `${r.periode?.tahun_ajaran || ""} ${r.periode?.semester || ""}`.trim();
  const kanan = { jabatan: "Wali Kelas", nama: r.wali || "" };
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "TUGAS_KELAS", idDokumen: `${r.kelas?.id_kelas}:${r.periode?.id_periode}`, judul, isi: [isi], kanan });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul, sub });
  const huruf = r.tugas.length > 20 ? 6 : r.tugas.length > 12 ? 7 : 8;
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: huruf, cellPadding: 1, halign: "center", valign: "middle" },
    headStyles: { ...gayaTabelResmi.headStyles, fontSize: huruf }, columnStyles: { 0: { cellWidth: 8 }, 1: { halign: "left", cellWidth: 46 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 }, startY: ATAS_ISI,
    head: [kepala.map(teksPdf)], body: isi.length ? isi.map((x) => x.map((v) => teksPdf(String(v)))) : [[{ content: "Belum ada siswa.", colSpan: kepala.length }]] });
  let y = doc.lastAutoTable.finalY + 5;
  if (daftar.length) {
    autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 7.5, cellPadding: 1 }, columnStyles: { 0: { cellWidth: 12, halign: "center" }, 2: { cellWidth: 40 }, 3: { cellWidth: 48 } },
      margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 }, startY: y,
      head: [["Kode", "Tugas", "Mapel", "Tenggat"].map(teksPdf)], body: daftar.map((x) => x.map((v) => teksPdf(String(v)))) });
    y = doc.lastAutoTable.finalY + 4;
  }
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95);
  doc.text(teksPdf("Keterangan: angka = nilai, K = terkumpul belum dinilai, D = dikembalikan untuk diperbaiki, - = belum mengumpulkan, * = terlambat."), 14, y);
  ttdPdf(doc, sek, y + 6, { tanggal: new Date(), kanan: { jabatan: kanan.jabatan, nama: sek.tteKanan?.nama || kanan.nama } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Tugas_Kelas_${aman(r.kelas?.nama_kelas)}_${aman(r.periode?.tahun_ajaran)}_${aman(r.periode?.semester)}.pdf`);
}

const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

async function xlsx(namaBerkas, lembar) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  for (const { nama, judul, sub, kepala, isi, lebar, kiri = [2] } of lembar) {
    const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7" } });
    const akhir = ws.getColumn(kepala.length).letter;
    const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", wrapText: true }; Object.assign(c, gaya); };
    kop(1, String(sek?.nama_sekolah || "").toUpperCase(), { font: { name: "Times New Roman", size: 15, bold: true, color: { argb: HEX_AKSEN } } });
    kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
    kop(4, judul, { font: { name: "Times New Roman", size: 13, bold: true } });
    kop(5, sub, { font: { size: 9, color: { argb: "FF5B6475" } } });
    const kp = ws.getRow(7);
    kp.values = kepala;
    kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
    isi.forEach((r, i) => {
      const row = ws.getRow(8 + i);
      row.values = r;
      for (let c = 1; c <= kepala.length; c++) { const cell = row.getCell(c); cell.border = garis(); cell.alignment = { vertical: "top", wrapText: true, horizontal: kiri.includes(c) ? "left" : "center" }; }
    });
    kepala.forEach((_, i) => { ws.getColumn(i + 1).width = lebar[i] ?? 7; });
  }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = namaBerkas;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function eksporTugasXlsx(t) {
  const { kepala, isi } = susunRekapTugas(t);
  const sub = [t.nama_kelas, t.nama_mapel, t.materi, `Tenggat ${teksTenggat(t.tenggat_lokal)}`].filter(Boolean).join("  ·  ");
  await xlsx(`Tugas_${aman(t.judul)}_${aman(t.nama_kelas)}.xlsx`, [{ nama: "Rekap", judul: `REKAP TUGAS: ${t.judul.toUpperCase()}`, sub, kepala, isi, lebar: [5, 30, 22, 14, 10, 8, 50], kiri: [2, 3, 7] }]);
}

export async function eksporKelasXlsx(r) {
  const { kepala, isi, daftar } = susunRekapKelas(r);
  const sub = `${r.periode?.tahun_ajaran || ""} ${r.periode?.semester || ""}`.trim();
  await xlsx(`Tugas_Kelas_${aman(r.kelas?.nama_kelas)}_${aman(r.periode?.tahun_ajaran)}_${aman(r.periode?.semester)}.xlsx`, [
    { nama: "Rekap", judul: `REKAP TUGAS & PR KELAS ${String(r.kelas?.nama_kelas || "").toUpperCase()}`, sub, kepala, isi, lebar: [5, 30, ...r.tugas.map(() => 7), 10, 10] },
    { nama: "Daftar Tugas", judul: "DAFTAR TUGAS", sub, kepala: ["Kode", "Tugas", "Mapel", "Tenggat"], isi: daftar, lebar: [8, 50, 22, 28], kiri: [2, 3, 4] },
  ]);
}
