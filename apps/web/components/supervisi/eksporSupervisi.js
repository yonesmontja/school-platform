// Lembar Supervisi Akademik (template resmi SAP): identitas, pra-observasi, skor tiap butir instrumen, rekap nilai &
// predikat, kekuatan/perbaikan/rekomendasi, refleksi guru, dan tanda tangan elektronik guru & supervisor (kode + QR).
import QRCode from "qrcode";
import { muatSekolah } from "@/app/lib/dokumenResmi";
import { SKALA, angka, hitung, teksTanggal } from "@/app/lib/supervisi";
import { ttePdf, teksKodeTte } from "@/components/tte/ekspor";
import { lengkapiTte } from "@/components/tte/gambarTte";

const aman = (s) => String(s || "").replace(/[^\w.\-]+/g, "_");

async function siapkanTte(t, sek) {
  if (!t || t.dicabut) return null;
  const x = await lengkapiTte(t, sek);
  if (!x) return null;
  x.tautan = `${window.location.origin}/verifikasi/tte/${x.kode}`;
  x.qr = await QRCode.toDataURL(x.tautan, { margin: 0, width: 160, errorCorrectionLevel: "M" }).catch(() => null);
  return x;
}

export async function eksporLembarSupervisi(d) {
  const [{ default: jsPDF }, { default: autoTable }, pdf] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi")]);
  const { kopPdf, selesaikanPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const sek = await muatSekolah(null);
  const [tGuru, tSup] = await Promise.all([siapkanTte(d.ttd_guru ? d.tte_guru : null, sek), siapkanTte(d.ttd_supervisor ? d.tte_supervisor : null, sek)]);
  const h = hitung(d.instrumen, d.skor || {});
  const judul = "Lembar Supervisi Akademik";
  const sub = [d.periode ? `${d.periode.tahun_ajaran} ${d.periode.semester}` : "", d.nama_guru].filter(Boolean).join("  ·  ");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const margin = { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 };
  const gaya = { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 8.5, cellPadding: 1.3, valign: "top" }, margin };
  const t = (v) => teksPdf(String(v ?? ""));
  kopPdf(doc, sek, { judul, sub });

  // Identitas
  autoTable(doc, { ...gaya, startY: ATAS_ISI, theme: "plain", styles: { ...gaya.styles, cellPadding: 0.8 }, columnStyles: { 0: { cellWidth: 42, fontStyle: "bold" }, 1: { cellWidth: 4 } },
    body: [
      ["Nama guru", ":", d.nama_guru], ["Mata pelajaran / kelas", ":", [d.nama_mapel, d.nama_kelas].filter(Boolean).join(" / ") || "-"],
      ["Hari, tanggal", ":", `${teksTanggal(d.tanggal)}${d.jam_mulai ? `, pukul ${d.jam_mulai.replace(":", ".")}` : ""}`],
      ["Supervisor", ":", `${d.nama_supervisor || "-"}${d.supervisor_kepsek ? " (Kepala Sekolah)" : ""}`],
      ...(d.modul ? [["Modul ajar", ":", d.modul.judul]] : []),
    ].map((r) => r.map(t)) });
  let y = doc.lastAutoTable.finalY + 3;

  const judulBagian = (teks) => {
    if (y > ph - BAWAH_ISI - 20) { doc.addPage(); y = ATAS_ISI; }
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(t(teks), 14, y + 3);
    y += 5;
  };
  const paragraf = (rows) => {
    autoTable(doc, { ...gaya, startY: y, columnStyles: { 0: { cellWidth: 46, fontStyle: "bold" } }, body: rows.map((r) => r.map(t)) });
    y = doc.lastAutoTable.finalY + 4;
  };

  if (d.pra && Object.values(d.pra).some(Boolean)) {
    judulBagian("A. Pra-observasi");
    paragraf([["Tujuan pembelajaran", d.pra.tujuan || "-"], ["Fokus observasi", d.pra.fokus || "-"], ["Kendala / kebutuhan", d.pra.kendala || "-"]]);
  }

  // Instrumen
  d.instrumen.forEach((ins, idx) => {
    judulBagian(`${String.fromCharCode(66 + idx)}. ${ins.nama}`);
    const body = [];
    let kel = null;
    ins.butir.forEach((b, i) => {
      if (b.kelompok !== kel) { kel = b.kelompok; body.push([{ content: t(kel), colSpan: 3, styles: { fontStyle: "bold", fillColor: [241, 245, 249] } }]); }
      const v = d.skor?.[ins.kode]?.[b.kode];
      body.push([String(i + 1), t(b.uraian), v ? `${v} (${SKALA[v]})` : "-"]);
    });
    const jumlah = ins.butir.reduce((a, b) => a + Number(d.skor?.[ins.kode]?.[b.kode] || 0), 0);
    body.push([{ content: t(`Jumlah skor ${jumlah} dari ${ins.butir.length * 4}  ·  Nilai ${angka(h.per[ins.kode])}`), colSpan: 3, styles: { fontStyle: "bold", halign: "right" } }]);
    if (d.catatan?.[ins.kode]) body.push([{ content: t(`Catatan: ${d.catatan[ins.kode]}`), colSpan: 3, styles: { fontStyle: "italic" } }]);
    autoTable(doc, { ...gaya, startY: y, head: [["No", "Butir", "Skor"].map(t)], columnStyles: { 0: { cellWidth: 9, halign: "center" }, 2: { cellWidth: 30, halign: "center" } }, body });
    y = doc.lastAutoTable.finalY + 4;
  });

  // Rekap
  const huruf = (n) => String.fromCharCode(66 + d.instrumen.length + n);
  judulBagian(`${huruf(0)}. Hasil`);
  autoTable(doc, { ...gaya, startY: y, head: [["Instrumen", "Nilai"].map(t)], columnStyles: { 1: { cellWidth: 30, halign: "center" } },
    body: [...d.instrumen.map((ins) => [t(ins.nama), angka(h.per[ins.kode])]),
      [{ content: "Nilai akhir (rata-rata)", styles: { fontStyle: "bold" } }, { content: angka(h.nilai), styles: { fontStyle: "bold" } }],
      [{ content: "Predikat", styles: { fontStyle: "bold" } }, { content: t(h.predikat || "-"), styles: { fontStyle: "bold" } }]] });
  y = doc.lastAutoTable.finalY + 1.5;
  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(70, 80, 95).text(t("Predikat: Amat Baik 91–100, Baik 81–90, Cukup 71–80, Kurang 70 ke bawah. Skor butir: 1 Kurang, 2 Cukup, 3 Baik, 4 Sangat Baik."), 14, y + 3);
  y += 7;
  judulBagian(`${huruf(1)}. Kesimpulan dan tindak lanjut`);
  paragraf([["Kekuatan", d.kekuatan || "-"], ["Area perbaikan", d.perbaikan || "-"], ["Rekomendasi", d.rekomendasi || "-"]]);
  judulBagian(`${huruf(2)}. Refleksi guru`);
  paragraf([["Refleksi", d.refleksi || "-"]]);
  if (d.tindak_lanjut?.length) {
    judulBagian(`${huruf(3)}. Rencana tindak lanjut`);
    autoTable(doc, { ...gaya, startY: y, head: [["No", "Jenis", "Uraian", "Tenggat", "Hasil"].map(t)],
      columnStyles: { 0: { cellWidth: 9, halign: "center" }, 1: { cellWidth: 28 }, 3: { cellWidth: 24 }, 4: { cellWidth: 52 } },
      body: d.tindak_lanjut.map((x, i) => [String(i + 1), t(x.label_jenis), t(x.uraian), t(new Date(`${x.tenggat}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })),
        t(x.status === "SELESAI" ? `Selesai: ${x.hasil || ""}` : x.terlambat ? "Belum (terlewat)" : "Belum")]) });
    y = doc.lastAutoTable.finalY + 4;
  }

  // Tanda tangan: guru (kiri) & supervisor (kanan); kepala sekolah mengetahui bila supervisor guru senior
  const tinggi = d.supervisor_kepsek ? 44 : 88;
  if (y + tinggi > ph - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI; }
  const kolom = (cx, atas, jabatan, nama, tte) => {
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(17, 24, 39);
    atas.forEach((teks, i) => doc.text(t(teks), cx, y + i * 5, { align: "center" }));
    const y0 = y + (atas.length - 1) * 5;
    doc.text(t(jabatan), cx, y0 + 5, { align: "center" });
    ttePdf(doc, tte, cx, y0 + 7, teksPdf);
    const n = t(tte?.nama || nama || "....................................");
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(17, 24, 39).text(n, cx, y0 + 30, { align: "center" });
    const l = doc.getTextWidth(n);
    doc.setDrawColor(17, 24, 39).setLineWidth(0.2).line(cx - l / 2, y0 + 31, cx + l / 2, y0 + 31);
    doc.setFont("helvetica", "normal");
    if (tte?.nip) doc.text(t(`NIP. ${tte.nip}`), cx, y0 + 35, { align: "center" });
    if (tte) doc.setFontSize(7).setTextColor(71, 85, 105).text(teksKodeTte(tte), cx, y0 + 39, { align: "center" }).setFontSize(10).setTextColor(17, 24, 39);
  };
  const tempat = `${sek?.kota ? `${sek.kota}, ` : ""}${new Date(`${d.tanggal}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;
  kolom(pw * 0.25, [" "], "Guru yang Disupervisi", d.nama_guru, tGuru);
  kolom(pw * 0.75, [tempat], "Supervisor", d.nama_supervisor, tSup);
  y += 44;
  if (!d.supervisor_kepsek) kolom(pw * 0.5, ["Mengetahui,"], "Kepala Sekolah", sek?.nama_kepsek, null);

  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Supervisi_${aman(d.nama_guru)}_${aman(d.tanggal)}.pdf`);
}

// ============================== REKAP SEKOLAH ==============================
/** Baris rekap satu semester: per supervisi, nilai tiap instrumen, nilai akhir, predikat, tanda tangan, tindak lanjut. */
export function susunRekapSupervisi(r) {
  const kode = Object.keys(r.instrumen || {});
  const kepala = ["No", "Tanggal", "Guru", "Mapel / Kelas", "Supervisor", ...kode.map((k) => r.instrumen[k]), "Nilai", "Predikat", "Tanda tangan", "Tindak lanjut"];
  const isi = r.data.map((x, i) => [i + 1, x.tanggal, x.nama_guru, [x.nama_mapel, x.nama_kelas].filter(Boolean).join(" / ") || "-", x.nama_supervisor || "-",
    ...kode.map((k) => (x.per_instrumen?.[k] ?? "-")), x.nilai ?? "-", x.predikat || (x.status === "SELESAI" ? "-" : "Belum selesai"),
    x.status !== "SELESAI" ? "-" : x.ttd_guru && x.ttd_supervisor ? "Lengkap" : x.ttd_guru || x.ttd_supervisor ? "Sebagian" : "Belum",
    x.tl_jumlah ? `${x.tl_selesai}/${x.tl_jumlah}${x.tl_terlambat ? ` (${x.tl_terlambat} terlewat)` : ""}` : "-"]);
  const lemah = (r.butir_lemah || []).map((b, i) => [i + 1, b.instrumen, b.uraian, b.rata, b.n]);
  return { kepala, isi, lemah };
}

export async function eksporRekapPdf(r) {
  const [{ default: jsPDF }, { default: autoTable }, pdf, { tandatanganiEkspor }] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("@/utils/pdfResmi"), import("@/components/tte/ekspor")]);
  const { kopPdf, selesaikanPdf, ttdPdf, teksPdf, gayaTabelResmi, ATAS_ISI, BAWAH_ISI } = pdf;
  const { kepala, isi, lemah } = susunRekapSupervisi(r);
  const judul = "Rekap Supervisi Akademik";
  const sub = r.periode ? `${r.periode.tahun_ajaran} ${r.periode.semester}` : "";
  const sek = await tandatanganiEkspor(await muatSekolah(null), { jenis: "SUPERVISI_REKAP", idDokumen: r.periode?.id_periode || "", judul: `${judul} ${sub}`, isi: [isi] });
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const t = (v) => teksPdf(String(v ?? ""));
  const margin = { ...gayaTabelResmi.margin, top: ATAS_ISI, bottom: BAWAH_ISI + 4 };
  kopPdf(doc, sek, { judul, sub });
  const g = r.ringkas;
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(17, 24, 39);
  doc.text(t(`Guru terjadwal ${g.terjadwal} dari ${g.jumlah_guru}  ·  supervisi selesai ${g.selesai} dari ${g.supervisi}  ·  rata-rata nilai ${angka(g.rata)}  ·  `
    + Object.entries(g.predikat).map(([k, v]) => `${k} ${v}`).join(", ") + `  ·  tindak lanjut selesai ${g.tl_selesai} dari ${g.tl_jumlah}${g.tl_terlambat ? ` (${g.tl_terlambat} terlewat)` : ""}`), 14, ATAS_ISI);
  autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 7.5, cellPadding: 1, valign: "middle" }, margin, startY: ATAS_ISI + 3,
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 20 } },
    head: [kepala.map(t)], body: isi.length ? isi.map((x) => x.map((v) => t(typeof v === "number" ? angka(v) : v))) : [[{ content: "Belum ada supervisi.", colSpan: kepala.length }]] });
  let y = doc.lastAutoTable.finalY + 5;
  if (lemah.length) {
    autoTable(doc, { ...gayaTabelResmi, styles: { ...gayaTabelResmi.styles, fontSize: 7.5, cellPadding: 1 }, margin, startY: y,
      columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 50 }, 3: { cellWidth: 20, halign: "center" }, 4: { cellWidth: 20, halign: "center" } },
      head: [["No", "Instrumen", "Butir dengan rata-rata skor terendah (prioritas pengembangan)", "Rata skor", "Jumlah"].map(t)], body: lemah.map((x) => x.map((v) => t(typeof v === "number" ? angka(v) : v))) });
    y = doc.lastAutoTable.finalY + 4;
  }
  if (r.belum?.length) {
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(70, 80, 95);
    const teks = doc.splitTextToSize(t(`Guru belum dijadwalkan: ${r.belum.map((x) => x.nama_guru).join(", ")}.`), doc.internal.pageSize.getWidth() - 28);
    doc.text(teks, 14, y + 2);
    y += teks.length * 4 + 2;
  }
  ttdPdf(doc, sek, y + 4, { tanggal: new Date() });
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`Rekap_Supervisi_${aman(sub)}.pdf`);
}

export async function eksporRekapXlsx(r) {
  const [{ default: ExcelJS }, sek] = await Promise.all([import("exceljs"), muatSekolah(null)]);
  const { kepala, isi, lemah } = susunRekapSupervisi(r);
  const sub = r.periode ? `${r.periode.tahun_ajaran} ${r.periode.semester}` : "";
  const wb = new ExcelJS.Workbook();
  const garis = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  const lembar = (nama, judul, kp, baris, lebar) => {
    const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 5 }], pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.getCell("A1").value = String(sek?.nama_sekolah || "").toUpperCase();
    ws.getCell("A1").font = { bold: true, size: 14 };
    ws.getCell("A2").value = judul;
    ws.getCell("A2").font = { bold: true, size: 12 };
    ws.getCell("A3").value = sub;
    const h = ws.getRow(5);
    h.values = kp;
    h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis; });
    baris.forEach((b, i) => { const row = ws.getRow(6 + i); row.values = b; row.eachCell((c) => { c.border = garis; c.alignment = { vertical: "top", wrapText: true }; }); });
    kp.forEach((_, i) => { ws.getColumn(i + 1).width = lebar[i] ?? 12; });
  };
  lembar("Rekap", "REKAP SUPERVISI AKADEMIK", kepala, isi, [5, 12, 26, 22, 22]);
  lembar("Butir Terlemah", "BUTIR DENGAN RATA-RATA SKOR TERENDAH", ["No", "Instrumen", "Butir", "Rata skor", "Jumlah"], lemah, [5, 30, 70, 10, 10]);
  if (r.belum?.length) lembar("Belum Disupervisi", "GURU BELUM DIJADWALKAN", ["No", "Nama guru"], r.belum.map((x, i) => [i + 1, x.nama_guru]), [5, 40]);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = `Rekap_Supervisi_${aman(sub)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
