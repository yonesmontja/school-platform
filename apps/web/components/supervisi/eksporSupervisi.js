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
