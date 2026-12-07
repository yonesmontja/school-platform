// Rekap konfirmasi pengumuman (Tahap B): daftar siswa dengan jawaban Setuju/Tidak, alasan, penjawab, dan waktu.
// PDF berkop resmi + XLSX, memakai pola yang sama dengan rekap Tugas & PR.
import { tandatanganiEkspor } from "@/components/tte/ekspor";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { teksWaktu } from "@/app/lib/pengumuman";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
const aman = (s) => String(s || "").replace(/[^\w.\-]+/g, "_");

/** Baris + kepala tabel rekap konfirmasi. */
export function susunRekapKonfirmasi(r) {
  const kepala = ["No", "Nama Peserta Didik", "Kelas", "Jawaban", "Alasan", "Dijawab oleh", "Waktu jawaban"];
  const isi = (r.siswa || []).map((x, i) => [
    i + 1, x.nama_siswa, x.nama_kelas,
    x.jawaban ? `${x.jawaban_label}${x.terlambat ? " (terlambat)" : ""}` : (x.akun === 0 ? "Belum punya akun" : "Belum menjawab"),
    x.alasan || "-", x.nama_penjawab || "-", x.dijawab_pada ? new Date(x.dijawab_pada).toLocaleString("id-ID") : "-",
  ]);
  return { kepala, isi, ringkas: r.ringkas || {} };
}

async function pdfDasar() {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  return { jsPDF, autoTable, ...pdf };
}

export async function eksporKonfirmasiPdf(r) {
  const { jsPDF, autoTable, kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = await pdfDasar();
  const { kepala, isi, ringkas } = susunRekapKonfirmasi(r);
  const judul = `Rekap Konfirmasi: ${r.judul}`;
  const sub = [r.kelas, r.pertanyaan, ringkas.tenggat_lokal ? `Tenggat ${teksWaktu(ringkas.tenggat_lokal)}` : ""].filter(Boolean).join("  ·  ");
  const kanan = { jabatan: "Pembuat", nama: r.nama_pembuat || "" };
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "PENGUMUMAN", idDokumen: String(r.id || r.judul), judul, isi: [isi], kanan });
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  kopPdf(doc, sek, { judul, sub });
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.2, valign: "middle" },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 42 }, 2: { cellWidth: 18 }, 3: { cellWidth: 26 }, 4: { cellWidth: 45 }, 5: { cellWidth: 30 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 }, startY: ATAS_ISI,
    head: [kepala.map(teksPdf)], body: isi.length ? isi.map((x) => x.map((v) => teksPdf(String(v)))) : [[{ content: "Belum ada siswa.", colSpan: kepala.length }]] });
  const y = doc.lastAutoTable.finalY + 5;
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(70, 80, 95);
  doc.text(teksPdf(`Setuju ${ringkas.setuju || 0}, tidak setuju ${ringkas.tidak || 0}, belum menjawab ${ringkas.belum || 0} dari ${ringkas.siswa || 0} siswa.`
    + (ringkas.terlambat ? ` ${ringkas.terlambat} jawaban terlambat.` : '')), 14, y);
  ttdPdf(doc, sek, y + 6, { tanggal: new Date(), kanan: { jabatan: kanan.jabatan, nama: sek.tteKanan?.nama || kanan.nama } });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Konfirmasi_${aman(r.judul)}.pdf`);
}

const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporKonfirmasiXlsx(r) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const { kepala, isi } = susunRekapKonfirmasi(r);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  const ws = wb.addWorksheet("Konfirmasi", { views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7" } });
  const akhir = ws.getColumn(kepala.length).letter;
  const kop = (row, teks, gaya) => { ws.mergeCells(`A${row}:${akhir}${row}`); const c = ws.getCell(`A${row}`); c.value = teks; c.alignment = { horizontal: "center", wrapText: true }; Object.assign(c, gaya); };
  kop(1, String(sek?.nama_sekolah || "").toUpperCase(), { font: { name: "Times New Roman", size: 15, bold: true, color: { argb: HEX_AKSEN } } });
  kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
  kop(4, `REKAP KONFIRMASI: ${String(r.judul || "").toUpperCase()}`, { font: { name: "Times New Roman", size: 13, bold: true } });
  kop(5, [r.kelas, r.pertanyaan].filter(Boolean).join("  ·  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
  const kp = ws.getRow(7);
  kp.values = kepala;
  kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
  isi.forEach((row, i) => {
    const rr = ws.getRow(8 + i);
    rr.values = row;
    for (let c = 1; c <= kepala.length; c++) { const cell = rr.getCell(c); cell.border = garis(); cell.alignment = { vertical: "top", wrapText: true, horizontal: [1, 3, 4, 5, 7].includes(c) ? "left" : "center" }; }
  });
  [5, 30, 12, 22, 40, 26, 20].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = `Konfirmasi_${aman(r.judul)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
