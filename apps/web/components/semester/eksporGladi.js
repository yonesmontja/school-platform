// Berita Acara Gladi Tutup Semester (dokumen resmi SAP): PDF berkop dengan pembuka, potret data sebelum/sesudah, temuan &
// tindak lanjut, lampiran semua pemeriksaan, kesimpulan, dan tanda tangan kepala sekolah (TTE ber-PIN + cap) & pelaksana;
// XLSX berformat (Ringkasan & Pemeriksaan).
import QRCode from "qrcode";
import { NAMA_SISTEM, muatSekolah } from "@/app/lib/dokumenResmi";
import { lengkapiTte } from "@/components/tte/gambarTte";

const HEX_AKSEN = "FF1E3A8A";
const HEX_GARIS = "FF94A3B8";
export const LABEL_STATUS = { LULUS: "Lulus", TEMUAN: "Ada temuan", GALAT: "Galat", ANTRE: "Menunggu", BERJALAN: "Berjalan" };
const tglPanjang = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "-");
const jam = (v) => (v ? new Date(v).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "");
const namaBerkas = (g, ext) => `Berita_Acara_Gladi_Tutup_Semester_${g.label_asal || ""}_${g.kode}.${ext}`.replace(/[^\w.\-]+/g, "_");

export function kesimpulanGladi(g) {
  if (g.status === "LULUS") return `Seluruh pemeriksaan wajib lulus${g.jumlah_perhatian ? `, dengan ${g.jumlah_perhatian} catatan perhatian` : ""}. Tutup Semester aman dijalankan pada data asli${g.jumlah_perhatian ? " setelah catatan perhatian ditinjau" : ""}.`;
  if (g.status === "TEMUAN") return `Terdapat ${g.jumlah_gagal} pemeriksaan yang gagal${g.jumlah_perhatian ? ` dan ${g.jumlah_perhatian} catatan perhatian` : ""}. Tutup Semester pada data asli sebaiknya ditunda sampai temuan dibenahi dan gladi diulang.`;
  return "Gladi tidak selesai karena galat sistem; ulangi gladi atau hubungi pengelola aplikasi.";
}

const barisPotret = (g) => {
  const a = g.potret?.sebelum || {}, b = g.potret?.sesudah || {};
  return [
    ["Semester", a.semester || g.label_asal || "-", b.semester || g.label_tujuan || "-"],
    ["Rentang semester baru", "-", b.rentang ? `${b.rentang[0]} s.d. ${b.rentang[1]}${b.tanggal_perkiraan ? " (perkiraan)" : ""}` : "-"],
    ["Rombel aktif", String((a.kelas || []).length || "-"), String(b.kelas ?? "-")],
    ["Siswa", String(a.siswa ?? "-"), String(b.siswa ?? "-")],
    ["Pembagian mengajar (kelas × mapel)", String(a.pengampu ?? "-"), String(b.pengampu ?? "-")],
    ["Sesi jadwal", String(a.sesi_jadwal ?? "-"), b.sesi_jadwal != null ? `${b.sesi_jadwal}${b.sesi_awal ? ` (${b.sesi_awal} s.d. ${b.sesi_akhir})` : ""}` : "-"],
    ["Nilai semester lama", String(a.nilai ?? "-"), "tetap utuh & terkunci"],
    ["Rapor resmi terbit / disahkan", a.rapor_terbit != null ? `${a.rapor_terbit} / ${a.rapor_disahkan}` : "-", "-"],
    ["Catatan wali tersimpan", String(a.catatan_wali ?? "-"), "-"],
  ];
};
export const teksRincian = (r) => {
  if (!r) return "";
  const bagian = [];
  if (r.keterangan) bagian.push(r.keterangan);
  if (r.halaman_galat) bagian.push(...r.halaman_galat);
  if (r.bentrok) bagian.push(...r.bentrok.map((x) => `${x.kelas} ${x.mulai}: ${x.mapel.join(" + ")}`), r.jumlah > r.bentrok.length ? `… ${r.jumlah} bentrok` : "");
  if (r.bagian_berubah) bagian.push(`Berubah: ${r.bagian_berubah.join(", ")}`);
  if (r.pesan) bagian.push(r.pesan);
  if (!bagian.length) { const sisa = Object.entries(r).filter(([k, v]) => k !== "jenis" && v != null); if (sisa.length) bagian.push(sisa.map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("; ")); }
  return bagian.filter(Boolean).join("; ");
};

// ============================== PDF ==============================
export async function eksporGladiPdf(g) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, ttdPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  // Huruf PDF bawaan tidak punya tanda panah "→"
  const teksPdf = (v) => pdf.teksPdf(String(v ?? "").replace(/\s*→\s*/g, " > "));
  let sek = await muatSekolah(null);
  if (g.tte && !g.tte.dicabut) {
    const t = await lengkapiTte(g.tte, sek);
    if (t) {
      t.tautan = `${window.location.origin}/verifikasi/tte/${t.kode}`;
      t.qr = await QRCode.toDataURL(t.tautan, { margin: 0, width: 160 }).catch(() => null);
      sek = { ...sek, tteKepsek: t };
    }
  }
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const judul = "Berita Acara Gladi Tutup Semester";
  const sub = `Nomor ${g.kode} · ${g.label_asal || ""} ke ${g.label_tujuan || "semester berikutnya"}`;
  kopPdf(doc, sek, { judul, sub });
  const lebar = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  let y = ATAS_ISI;
  const paragraf = (teks, ukuran = 9.5) => {
    doc.setFont("helvetica", "normal").setFontSize(ukuran).setTextColor(17, 24, 39);
    const b = doc.splitTextToSize(teksPdf(teks), lebar - 28);
    if (y + b.length * 4.6 > ph - BAWAH_ISI - 6) { doc.addPage(); y = ATAS_ISI; }
    doc.text(b, 14, y); y += b.length * 4.6 + 2;
  };
  const subjudul = (t) => {
    if (y > ph - BAWAH_ISI - 25) { doc.addPage(); y = ATAS_ISI; }
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(teksPdf(t), 14, y); y += 2;
  };
  const opsi = g.opsi || {};
  paragraf(`Pada hari ${tglPanjang(g.mulai_pada || g.created_at)}, pukul ${jam(g.mulai_pada || g.created_at)} sampai ${jam(g.selesai_pada)} WIT, telah dilaksanakan gladi Tutup Semester ${g.label_asal || ""} ke ${g.label_tujuan || "semester berikutnya"} oleh ${g.nama_user || "-"} melalui aplikasi ${NAMA_SISTEM}. Gladi dijalankan pada salinan data sekolah (${g.sumber?.tabel ?? "-"} tabel, ${g.sumber?.baris ?? "-"} baris) yang dibuat dan dihapus otomatis, sehingga data asli tidak berubah. Opsi: salin pola jadwal ${opsi.salin_jadwal === false ? "tidak" : "ya"}${opsi.tanggal_mulai ? `, tanggal mulai ${opsi.tanggal_mulai}` : ""}${opsi.tanggal_selesai ? `, tanggal selesai ${opsi.tanggal_selesai}` : ""}.`);
  paragraf(`Hasil: ${LABEL_STATUS[g.status] || g.status} — ${g.jumlah_ok} pemeriksaan lulus, ${g.jumlah_gagal} gagal, ${g.jumlah_perhatian} perhatian (durasi ${g.durasi_detik ?? "-"} detik).`);

  subjudul("A. Potret data sebelum dan sesudah Tutup Semester (di salinan)");
  autoTable(doc, {
    ...gayaTabelResmi, startY: y + 1,
    head: [["Unsur", "Sebelum", "Sesudah"].map(teksPdf)], body: barisPotret(g).map((r) => r.map((v) => teksPdf(String(v)))),
    styles: { ...gayaTabelResmi.styles, fontSize: 8.5, cellPadding: 1.4 }, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 8.5 },
    columnStyles: { 0: { cellWidth: 62, fontStyle: "bold" } }, margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  y = doc.lastAutoTable.finalY + 6;

  const temuan = (g.item || []).filter((i) => i.status === "GAGAL" || i.status === "PERHATIAN");
  subjudul(`B. Temuan dan tindak lanjut (${temuan.length})`);
  autoTable(doc, {
    ...gayaTabelResmi, startY: y + 1,
    head: [["No", "Status", "Temuan", "Rincian", "Tindak lanjut"].map(teksPdf)],
    body: temuan.length ? temuan.map((i, n) => [n + 1, i.status === "GAGAL" ? "Gagal" : "Perhatian", `${i.pesan}\n(${i.bagian})`, teksRincian(i.rincian),
      i.tindak_lanjut === "SELESAI" ? `Sudah dibenahi${i.catatan_tindak_lanjut ? `: ${i.catatan_tindak_lanjut}` : ""}${i.ditindaklanjuti_oleh ? ` (${i.ditindaklanjuti_oleh})` : ""}` : `Belum${i.catatan_tindak_lanjut ? `: ${i.catatan_tindak_lanjut}` : ""}`].map((v) => teksPdf(String(v))))
      : [[{ content: teksPdf("Tidak ada temuan."), colSpan: 5, styles: { halign: "center" } }]],
    styles: { ...gayaTabelResmi.styles, fontSize: 8, cellPadding: 1.3, valign: "top" }, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 8 },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 18 }, 2: { cellWidth: 58 }, 4: { cellWidth: 38 } },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  y = doc.lastAutoTable.finalY + 6;

  subjudul("C. Kesimpulan");
  y += 3;
  paragraf(kesimpulanGladi(g), 10);
  y += 2;
  ttdPdf(doc, sek, y, { tanggal: g.selesai_pada || new Date(), kanan: { jabatan: "Pelaksana Gladi", nama: g.nama_user } });

  // Lampiran: semua pemeriksaan
  doc.addPage();
  y = ATAS_ISI;
  subjudul(`Lampiran. Seluruh pemeriksaan (${(g.item || []).length})`);
  autoTable(doc, {
    ...gayaTabelResmi, startY: y + 1,
    head: [["No", "Bagian", "Status", "Pemeriksaan", "Rincian"].map(teksPdf)],
    body: (g.item || []).map((i) => [i.urutan, i.bagian, i.status, i.pesan, teksRincian(i.rincian)].map((v) => teksPdf(String(v ?? "")))),
    styles: { ...gayaTabelResmi.styles, fontSize: 7.4, cellPadding: 1.1, valign: "top" }, headStyles: { ...gayaTabelResmi.headStyles, fontSize: 7.6 },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 36 }, 2: { cellWidth: 18 }, 3: { cellWidth: 68 } },
    didParseCell: (h) => {
      if (h.section !== "body" || h.column.index !== 2) return;
      const w = { GAGAL: [254, 226, 226], PERHATIAN: [254, 243, 199], OK: [220, 252, 231] }[h.cell.raw];
      if (w) h.cell.styles.fillColor = w;
    },
    margin: { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 },
  });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(namaBerkas(g, "pdf"));
}

// ============================== XLSX ==============================
const garis = (w = HEX_GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });

export async function eksporGladiXlsx(g) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();
  const lembar = (nama, judulLembar, kepala, isi, lebar, warnaKolom = null) => {
    const ws = wb.addWorksheet(nama, {
      views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7", margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } },
      headerFooter: { oddFooter: `&L&8${(sek?.nama_sekolah || "").replace(/&/g, "&&")} · Berita Acara Gladi ${g.kode}&R&8Halaman &P dari &N` },
    });
    const n = kepala.length;
    const akhir = ws.getColumn(n).letter;
    const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; Object.assign(c, gaya); };
    kop(1, String(sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: HEX_AKSEN } } });
    kop(2, [[sek?.alamat_sekolah, sek?.kota].filter(Boolean).join(", "), sek?.npsn ? `NPSN ${sek.npsn}` : ""].filter(Boolean).join("  |  "), { font: { size: 9, color: { argb: "FF5B6475" } } });
    kop(4, judulLembar, { font: { name: "Times New Roman", size: 13, bold: true } });
    kop(5, `Nomor ${g.kode} · ${g.label_asal || ""} → ${g.label_tujuan || ""} · ${LABEL_STATUS[g.status] || g.status}`, { font: { size: 9, color: { argb: "FF5B6475" } } });
    for (let c = 1; c <= n; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: HEX_AKSEN } } };
    const kp = ws.getRow(7);
    kp.values = kepala;
    kp.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEX_AKSEN } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(HEX_AKSEN); });
    isi.forEach((r, i) => {
      const row = ws.getRow(8 + i);
      row.values = r;
      for (let c = 1; c <= n; c++) {
        const cell = row.getCell(c);
        cell.border = garis(); cell.alignment = { vertical: "top", wrapText: true }; cell.font = { size: 10 };
        const w = warnaKolom && c === warnaKolom ? { GAGAL: "FFFEE2E2", PERHATIAN: "FFFEF3C7", OK: "FFDCFCE7" }[r[c - 1]] : null;
        if (w) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: w } };
      }
    });
    lebar.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    return ws;
  };
  const ringkas = [
    ["Kode", g.kode], ["Status", LABEL_STATUS[g.status] || g.status], ["Pelaksana", `${g.nama_user || "-"} (${g.peran || "-"})`],
    ["Mulai", g.mulai_pada ? new Date(g.mulai_pada).toLocaleString("id-ID") : "-"], ["Selesai", g.selesai_pada ? new Date(g.selesai_pada).toLocaleString("id-ID") : "-"],
    ["Durasi (detik)", g.durasi_detik ?? "-"], ["Lulus / gagal / perhatian", `${g.jumlah_ok} / ${g.jumlah_gagal} / ${g.jumlah_perhatian}`],
    ["Salinan data", g.sumber ? `${g.sumber.tabel} tabel, ${g.sumber.baris} baris` : "-"],
    ["Disahkan kepala sekolah", g.tte ? `${g.tte.nama} · kode ${g.tte.kode}${g.tte.dicabut ? " (dicabut)" : ""}` : "Belum"],
    ["Kesimpulan", kesimpulanGladi(g)],
    [], ["Potret", "Sebelum", "Sesudah"], ...barisPotret(g),
  ];
  lembar("Ringkasan", "BERITA ACARA GLADI TUTUP SEMESTER", ["Unsur", "Keterangan", ""], ringkas, [34, 60, 40]);
  lembar("Pemeriksaan", "SELURUH PEMERIKSAAN GLADI", ["No", "Bagian", "Status", "Pemeriksaan", "Rincian", "Tindak lanjut", "Catatan", "Oleh"],
    (g.item || []).map((i) => [i.urutan, i.bagian, i.status, i.pesan, teksRincian(i.rincian), i.tindak_lanjut || "", i.catatan_tindak_lanjut || "", i.ditindaklanjuti_oleh || ""]),
    [6, 28, 12, 52, 50, 14, 30, 18], 3);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = namaBerkas(g, "xlsx");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
