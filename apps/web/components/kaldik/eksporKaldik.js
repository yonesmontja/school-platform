// Ekspor dokumen resmi Kalender Akademik: PDF (jsPDF), XLSX (ExcelJS), dan PNG (HTML → kanvas), berkop sekolah.
// Isi: kalender 12 bulan (warna tiap tanggal + minggu efektif ke-n/TE seperti Promes), rekap minggu & hari efektif
// per bulan dan semester, daftar agenda, catatan, dan blok penetapan kepala sekolah.
// Versi yang ditetapkan memakai nama, NIP, dan tanda tangan kepala sekolah penetap yang dibekukan saat itu, jadi
// dokumen lama tetap benar setelah kepala sekolah berganti. Salinan kerja (draf) diberi tanda air DRAF tanpa tanda tangan.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { minta } from "@/components/banksoal/api";
import { NAMA_SISTEM, GAYA_RESMI, esc, judulHtml, kopHtml, muatSekolah } from "@/app/lib/dokumenResmi";
import { nipAktif } from "@/app/lib/nip";
import QRCode from "qrcode";
import { htmlRuangTte, lengkapiTte } from "@/components/tte/gambarTte";
import { ATAS_ISI, BAWAH_ISI, gayaTabelResmi, kopPdf, selesaikanPdf, teksPdf } from "@/utils/pdfResmi";
import { UKURAN_KERTAS } from "@/components/rapor/eksporLeger";
import { htmlKePng } from "@/components/jadwal/eksporJadwal";
import { HARI_PENDEK, NAMA_HARI, PENGARUH_LABEL, WARNA_HARI, bulanTahunAjaran, hariBulan, keD, namaBulan, petaKaldik, rekapBulan, selisih, t10 } from "./hariKaldik";

const AKSEN = "#1e3a8a";
const ABU = "#5b6475";
const GARIS = "#cfd6e4";
const MG_EFEKTIF = { bg: "#d1e7dd", fg: "#0f5132" };
const MG_TE = { bg: "#fff3cd", fg: "#664d03" };

const rgb = (hex) => { const h = String(hex || "#6c757d").replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const argb = (hex) => `FF${String(hex || "#6c757d").replace("#", "").toUpperCase()}`;
const tglResmi = (s) => keD(s).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const tglTabel = (s, opsi) => keD(s).toLocaleDateString("id-ID", { ...opsi, timeZone: "UTC" });

/** "Senin, 13 Juli 2026" atau "13 Juli – 17 Juli 2026" atau "28 Desember 2026 – 2 Januari 2027". */
function rentangLengkap(a, z) {
  if (a === z) return tglTabel(a, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  if (a.slice(0, 4) !== z.slice(0, 4)) return `${tglTabel(a, { day: "numeric", month: "short", year: "numeric" })} – ${tglTabel(z, { day: "numeric", month: "short", year: "numeric" })}`;
  return `${tglTabel(a, { day: "numeric", month: "short" })} – ${tglTabel(z, { day: "numeric", month: "short", year: "numeric" })}`;
}

// ============================== data ==============================

/**
 * Muat isi dokumen dan data sekolah. versi = nomor versi yang ditetapkan, atau null untuk salinan kerja.
 * Mengembalikan objek siap cetak yang dipakai ketiga format.
 */
export async function siapkanEkspor(idKaldik, versi = null) {
  const [d, dasar] = await Promise.all([minta("GET", `/kaldik/${idKaldik}/ekspor${versi ? `?versi=${versi}` : ""}`), muatSekolah()]);
  const resmi = !!d.versi;
  const p = d.versi?.penetap || {};
  // Kepala sekolah penetap dibekukan per versi; draf belum bertanda tangan
  const sek = resmi
    ? await muatSekolah({ ...dasar, nama_kepsek: p.nama || dasar.nama_kepsek, nip_kepsek: p.nip || null, ttd_kepsek_url: p.ttd_url || null, ttdDataUrl: undefined, muatTtd: true })
    : { ...dasar, ttdDataUrl: null };
  // Tanda tangan elektronik ber-PIN kepala sekolah (goresan/blok TTE + stempel) dan QR ke halaman verifikasinya
  const tte = resmi && d.versi.tte && !d.versi.tte.dicabut ? await lengkapiTte(d.versi.tte, dasar) : null;
  if (tte) {
    tte.tautan = `${window.location.origin}/verifikasi/tte/${tte.kode}`;
    tte.qr = await QRCode.toDataURL(tte.tautan, { margin: 0, width: 160, errorCorrectionLevel: "M" }).catch(() => null);
  }

  const k = d.kaldik;
  // Warna agenda: warna sendiri, bila kosong warna kategorinya
  const semua = d.agenda.map((g) => ({ ...g, warna: g.warna || d.kategori?.[g.kategori]?.warna || "#6c757d" }));
  const peta = petaKaldik(k, semua, d.ringkasan);
  const bulan = bulanTahunAjaran(k.tahun_ajaran).map((b) => {
    const hari = hariBulan(b);
    const pekan = [];
    for (let i = 0; i < hari.length; i += 7) {
      const p7 = hari.slice(i, i + 7);
      pekan.push({ w: peta.mingguPada(p7[0]), hari: p7.map((t) => (t.slice(0, 7) === b ? { t, ...peta.keadaan(t) } : null)) });
    }
    return { b, nama: namaBulan(b), rekap: rekapBulan(d.ringkasan, b), pekan };
  });

  const rekap = [];
  for (const s of ["Ganjil", "Genap"]) {
    const r = d.ringkasan[s];
    r.per_bulan.forEach((x, i) => rekap.push({ jenis: "bulan", sel: [i === 0 ? `Semester ${s}` : "", x.bulan, x.minggu, x.efektif, x.minggu - x.efektif, x.hari_efektif] }));
    rekap.push({ jenis: "jumlah", kurang: r.kurang_target, sel: [`Jumlah semester ${s}`, `${rentangLengkap(r.mulai, r.selesai)}`, r.jumlah_minggu, r.minggu_efektif, r.minggu_tidak_efektif, r.hari_efektif] });
  }
  const th = d.ringkasan.tahun;
  rekap.push({ jenis: "total", sel: ["Jumlah satu tahun ajaran", `target ${th.target} minggu efektif`, d.ringkasan.Ganjil.jumlah_minggu + d.ringkasan.Genap.jumlah_minggu, th.minggu_efektif, d.ringkasan.Ganjil.minggu_tidak_efektif + d.ringkasan.Genap.minggu_tidak_efektif, th.hari_efektif] });

  const agenda = semua.map((g, i) => ({
    warna: g.warna,
    sel: [i + 1, rentangLengkap(g.mulai, g.selesai), `${selisih(g.mulai, g.selesai) + 1} hari`, g.nama, d.kategori?.[g.kategori]?.label || g.kategori, PENGARUH_LABEL[g.pengaruh] || g.pengaruh,
      [String(g.keterangan || "").trim().replace(/[.;,]+$/, ""), g.perlu_cek ? "perlu dicek" : ""].filter(Boolean).join("; ")],
  }));

  const hariSekolah = (k.hari_sekolah || [1, 2, 3, 4, 5]).map((h) => NAMA_HARI[h - 1]);
  const catatan = [
    `Hari sekolah: ${hariSekolah.join(", ")}${hariSekolah.length === 5 ? " (Sabtu dan Minggu bukan hari sekolah)" : " (Minggu bukan hari sekolah)"}.`,
    `Minggu efektif: minggu dengan sedikitnya 3 hari sekolah; minggu ditandai tidak efektif (TE) bila agenda tidak efektif menyisakan kurang dari 3 hari KBM. Target ${k.target_minggu} minggu efektif per semester.`,
    "Libur: tanpa kegiatan belajar mengajar. Tidak efektif: hari sekolah tanpa KBM reguler (mis. MPLS, asesmen akhir, class meeting). Kegiatan: hari tetap efektif.",
    k.rujukan ? `Rujukan: ${k.rujukan}.` : null,
    k.catatan || null,
    !resmi && d.agenda.some((g) => g.perlu_cek) ? `${d.agenda.filter((g) => g.perlu_cek).length} agenda masih bertanda perlu dicek (perkiraan).` : null,
    resmi && d.versi.versi > 1 && d.versi.alasan ? `Revisi versi ${d.versi.versi}: ${d.versi.alasan}` : null,
  ].filter(Boolean);

  const judul = "Kalender Akademik";
  const sub = [`Tahun Ajaran ${k.tahun_ajaran}`, resmi ? `Ditetapkan versi ${d.versi.versi}` : "DRAF, belum ditetapkan kepala sekolah", resmi && d.versi.nomor_sk ? `SK ${d.versi.nomor_sk}` : null].filter(Boolean).join(" · ");
  const berkas = `Kalender_Akademik_${k.tahun_ajaran.replace("/", "-")}_${resmi ? `v${d.versi.versi}` : "draf"}`;
  return { d, k, sek: tte ? { ...sek, nama_kepsek: tte.nama, nip_kepsek: tte.nip, tampilkan_nip: tte.nip ? true : sek.tampilkan_nip } : sek, tte, resmi, bulan, rekap, agenda, catatan, judul, sub, berkas, penetapan: resmi ? { tanggal: t10(d.versi.tanggal_penetapan), nomor_sk: d.versi.nomor_sk } : null };
}

const LEGENDA = [...["sekolah", "te", "libur", "pekan", "luar"].map((j) => ({ ...WARNA_HARI[j], kotak: true })),
  { bg: MG_EFEKTIF.bg, fg: MG_EFEKTIF.fg, label: "M1, M2, … minggu efektif ke-n", teks: "M" }, { bg: MG_TE.bg, fg: MG_TE.fg, label: "TE minggu tidak efektif", teks: "TE" },
  { titik: true, label: "Kegiatan (hari tetap efektif)" }];

// ============================== PDF ==============================

function kisiPdf(doc, e, x0, y0, W, H) {
  const gap = 5, kol = 4;
  const mw = (W - gap * (kol - 1)) / kol, mh = (H - gap * 2) / 3;
  e.bulan.forEach((m, i) => {
    const x = x0 + (i % kol) * (mw + gap), y = y0 + Math.floor(i / kol) * (mh + gap);
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...rgb(AKSEN)).text(teksPdf(m.nama), x, y + 3.6);
    if (m.rekap) doc.setFont("helvetica", "normal").setFontSize(6.4).setTextColor(...rgb(ABU)).text(`${m.rekap.efektif} mg efektif · ${m.rekap.hari_efektif} hari`, x + mw, y + 3.6, { align: "right" });
    const cw = mw / 8, atas = y + 5.2, rh = (mh - 5.2 - 3.8) / 6;
    doc.setFillColor(...rgb(AKSEN)).rect(x, atas, mw, 3.8, "F");
    doc.setFont("helvetica", "bold").setFontSize(5.8).setTextColor(255, 255, 255);
    ["Mg", ...HARI_PENDEK].forEach((h, j) => doc.text(h, x + cw * j + cw / 2, atas + 2.7, { align: "center" }));
    doc.setDrawColor(...rgb(GARIS)).setLineWidth(0.15);
    m.pekan.forEach((p, r) => {
      const yy = atas + 3.8 + r * rh;
      const w = p.w;
      const mg = w ? (w.efektif ? { ...MG_EFEKTIF, t: `M${w.ke_efektif}` } : { ...MG_TE, t: "TE" }) : null;
      doc.setFillColor(...rgb(mg?.bg || "#ffffff")).rect(x, yy, cw, rh, "FD");
      if (mg) doc.setFont("helvetica", "bold").setFontSize(5.6).setTextColor(...rgb(mg.fg)).text(mg.t, x + cw / 2, yy + rh / 2 + 1, { align: "center" });
      p.hari.forEach((h, j) => {
        if (!h) return;
        const xx = x + cw * (j + 1);
        const wr = WARNA_HARI[h.jenis];
        doc.setFillColor(...rgb(wr.bg)).rect(xx, yy, cw, rh, "FD");
        doc.setFont("helvetica", h.jenis === "libur" ? "bold" : "normal").setFontSize(6.8).setTextColor(...rgb(wr.fg)).text(String(Number(h.t.slice(8))), xx + cw / 2, yy + rh / 2 + 1.1, { align: "center" });
        if (h.kegiatan.length) doc.setFillColor(...rgb(h.kegiatan[0].warna || "#0dcaf0")).circle(xx + cw - 1.1, yy + 1.1, 0.6, "F");
      });
    });
  });
}

function legendaPdf(doc, x, y, maks) {
  doc.setFont("helvetica", "normal").setFontSize(7).setLineWidth(0.15).setDrawColor(...rgb(GARIS));
  let xx = x;
  for (const l of LEGENDA) {
    const lebar = doc.getTextWidth(teksPdf(l.label)) + (l.titik ? 4 : 6.5);
    if (xx + lebar > x + maks) { xx = x; y += 4.5; }
    if (l.titik) doc.setFillColor(13, 202, 240).circle(xx + 1, y - 1, 0.8, "F");
    else {
      doc.setFillColor(...rgb(l.bg)).rect(xx, y - 2.6, 4.2, 3.2, "FD");
      if (l.teks) doc.setFont("helvetica", "bold").setFontSize(4.5).setTextColor(...rgb(l.fg)).text(l.teks, xx + 2.1, y - 0.3, { align: "center" }).setFont("helvetica", "normal").setFontSize(7);
    }
    doc.setTextColor(...rgb(ABU)).text(teksPdf(l.label), xx + (l.titik ? 3 : 5.5), y);
    xx += lebar + 5;
  }
  return y;
}

/** Judul bagian; pindah halaman bila sisa tempat tidak cukup untuk judul + beberapa baris isi. */
const subJudulPdf = (doc, teks, y, butuh = 24) => {
  if (y + butuh > doc.internal.pageSize.getHeight() - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI + 1; }
  doc.setFont("times", "bold").setFontSize(11).setTextColor(17, 24, 39).text(teksPdf(teks), 14, y);
  return y + 2.5;
};

/** Blok penetapan di kanan: "Ditetapkan di …, pada tanggal …, Kepala Sekolah", tanda tangan, nama, NIP. */
function penetapanPdf(doc, e, y) {
  const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
  if (y + 46 > ph - BAWAH_ISI) { doc.addPage(); y = ATAS_ISI + 2; }
  const x = pw * 0.75, sek = e.sek;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(17, 24, 39);
  doc.text(teksPdf(`Ditetapkan di ${sek?.kota || "........................"}`), x, y, { align: "center" });
  doc.text(teksPdf(`pada tanggal ${e.penetapan ? tglResmi(e.penetapan.tanggal) : "........................"}`), x, y + 5, { align: "center" });
  doc.text("Kepala Sekolah,", x, y + 10, { align: "center" });
  const t = e.tte;
  if (t) {
    if (t.bentuk === "GORESAN" && t.gambar) {
      try { doc.addImage(t.gambar, "PNG", x - 17, y + 12, 34, 17); } catch { /* gambar rusak: lewati */ }
    } else {
      // Blok TTE: kotak berisi QR, "Ditandatangani secara elektronik", tanggal, dan kode
      doc.setDrawColor(30, 58, 138).setLineWidth(0.4).setFillColor(248, 250, 252).roundedRect(x - 28, y + 12, 56, 19, 1.5, 1.5, "FD");
      if (t.qr) { try { doc.addImage(t.qr, "PNG", x - 26.5, y + 13.5, 16, 16); } catch { /* lewati */ } }
      doc.setFont("helvetica", "bold").setFontSize(7).setTextColor(30, 58, 138).text("Ditandatangani secara elektronik", x - 9, y + 18);
      doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(17, 24, 39).text(teksPdf(new Date(t.waktu).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })), x - 9, y + 22.5).text(`Kode ${t.kode}`, x - 9, y + 27);
      doc.setFontSize(10);
    }
    if (t.stempelGambar) { try { doc.addImage(t.stempelGambar, "PNG", x - 34, y + 7, 27, 27); } catch { /* lewati */ } }
  } else if (sek?.ttdDataUrl) { try { doc.addImage(sek.ttdDataUrl, "PNG", x - 17, y + 12, 34, 17); } catch { /* gambar rusak: lewati */ } }
  const nama = teksPdf(sek?.nama_kepsek || "....................................");
  doc.setFont("helvetica", "bold").text(nama, x, y + 35, { align: "center" });
  const l = doc.getTextWidth(nama);
  doc.setDrawColor(17, 24, 39).setLineWidth(0.2).line(x - l / 2, y + 36, x + l / 2, y + 36);
  doc.setFont("helvetica", "normal");
  if (sek?.nip_kepsek && nipAktif(sek)) doc.text(teksPdf(`NIP. ${sek.nip_kepsek}`), x, y + 40, { align: "center" });
  if (!e.resmi) doc.setFontSize(8).setTextColor(...rgb(ABU)).text("Belum ditetapkan: dokumen ini konsep.", x, y + 45, { align: "center" });
  if (t) doc.setFontSize(7).setTextColor(...rgb(ABU)).text(teksPdf(`Ditandatangani secara elektronik · Kode ${t.kode} · ${t.tautan}`), x, y + 45, { align: "center", maxWidth: 90 });
}

function tandaAirPdf(doc) {
  const total = doc.internal.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
    doc.saveGraphicsState();
    doc.setGState(new doc.GState({ opacity: 0.08 }));
    doc.setFont("helvetica", "bold").setFontSize(120).setTextColor(220, 53, 69).text("DRAF", pw / 2, ph / 2 + 20, { align: "center", angle: 20 });
    doc.restoreGraphicsState();
  }
}

export async function unduhPdfKaldik(e, { kertas = "a4" } = {}) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: UKURAN_KERTAS[kertas]?.mm || UKURAN_KERTAS.a4.mm });
  const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
  kopPdf(doc, e.sek, { judul: e.judul, sub: e.sub });
  // Halaman 1: kalender 12 bulan + legenda
  kisiPdf(doc, e, 14, ATAS_ISI, pw - 28, ph - ATAS_ISI - BAWAH_ISI - 10);
  legendaPdf(doc, 14, ph - BAWAH_ISI - 3, pw - 28);

  // Halaman 2 dst.: rekap, agenda, catatan, penetapan
  doc.addPage();
  let y = subJudulPdf(doc, "A. Rekap minggu dan hari efektif", ATAS_ISI + 1);
  autoTable(doc, {
    ...gayaTabelResmi, startY: y,
    head: [["Semester", "Bulan / rentang", "Jumlah minggu", "Minggu efektif", "Minggu tidak efektif", "Hari efektif KBM"]],
    body: e.rekap.map((r) => r.sel.map(teksPdf)),
    columnStyles: { 0: { cellWidth: 52, fontStyle: "bold" }, 2: { halign: "center" }, 3: { halign: "center" }, 4: { halign: "center" }, 5: { halign: "center" } },
    didParseCell: (h) => {
      if (h.section !== "body") return;
      const r = e.rekap[h.row.index];
      if (r.jenis !== "bulan") { h.cell.styles.fillColor = r.jenis === "total" ? [214, 224, 245] : [232, 238, 249]; h.cell.styles.fontStyle = "bold"; }
      if (r.jenis === "jumlah" && r.kurang && h.column.index === 3) h.cell.styles.textColor = [176, 42, 55];
    },
  });
  y = subJudulPdf(doc, "B. Agenda kegiatan", (doc.lastAutoTable?.finalY || y) + 8);
  autoTable(doc, {
    ...gayaTabelResmi, startY: y,
    head: [["No", "Tanggal", "Lama", "Agenda", "Kategori", "Pengaruh", "Keterangan"]],
    body: e.agenda.length ? e.agenda.map((a) => a.sel.map(teksPdf)) : [[{ content: "Belum ada agenda.", colSpan: 7, styles: { halign: "center" } }]],
    columnStyles: { 0: { halign: "center", cellWidth: 9 }, 1: { cellWidth: 44 }, 2: { cellWidth: 15, halign: "center" }, 3: { cellWidth: 70 }, 4: { cellWidth: 42, cellPadding: { left: 5, top: 1.8, right: 1.8, bottom: 1.8 } }, 5: { cellWidth: 24 } },
    didDrawCell: (h) => {
      if (h.section !== "body" || h.column.index !== 4 || !e.agenda[h.row.index]) return;
      doc.setFillColor(...rgb(e.agenda[h.row.index].warna)).circle(h.cell.x + 2.6, h.cell.y + 3.4, 1, "F"); // sejajar baris teks pertama
    },
  });
  y = subJudulPdf(doc, "C. Catatan", (doc.lastAutoTable?.finalY || y) + 8) + 3;
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(17, 24, 39);
  for (const c of e.catatan) {
    const baris = doc.splitTextToSize(teksPdf(`- ${c}`), pw - 32);
    if (y + baris.length * 4 > ph - BAWAH_ISI - 2) { doc.addPage(); y = ATAS_ISI + 2; }
    doc.text(baris, 16, y);
    y += baris.length * 4 + 0.8;
  }
  penetapanPdf(doc, e, y + 8);
  selesaikanPdf(doc, e.sek, { judul: e.judul, sub: e.sub });
  if (!e.resmi) tandaAirPdf(doc);
  doc.save(`${e.berkas}.pdf`);
}

// ============================== PNG ==============================

const GAYA_PNG = `
  .lembar { width: 1600px; padding: 36px 44px 40px; background: #fff; color: #111827; font-family: 'Segoe UI', Helvetica, Arial, sans-serif; font-size: 14px; position: relative; overflow: hidden; box-sizing: border-box; }
  .kisi { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px 22px; margin-top: 6px; }
  .bln-judul { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; }
  .bln-judul b { color: ${AKSEN}; font-size: 15px; }
  .bln-judul span { color: ${ABU}; font-size: 11.5px; }
  table.bln { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.bln th { background: ${AKSEN}; color: #fff; font-size: 11px; padding: 3px 0; font-weight: 700; }
  table.bln td { border: 1px solid ${GARIS}; text-align: center; height: 30px; font-size: 13px; position: relative; }
  table.bln td.kosong { border: none; }
  table.bln td.mg { font-size: 10.5px; font-weight: 700; }
  table.bln td .titik { position: absolute; top: 3px; right: 3px; width: 6px; height: 6px; border-radius: 50%; }
  .legenda { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 16px 0 6px; font-size: 12px; color: ${ABU}; align-items: center; }
  .legenda i { display: inline-block; width: 18px; height: 14px; border: 1px solid ${GARIS}; vertical-align: middle; margin-right: 5px; font: 700 8px/14px Arial; text-align: center; font-style: normal; }
  .legenda i.t { width: 8px; height: 8px; border-radius: 50%; border: none; background: #0dcaf0; }
  h3 { font: 700 16px Georgia, 'Times New Roman', serif; margin: 22px 0 8px; }
  table.dt { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.dt td { overflow-wrap: anywhere; }
  table.dt th { background: ${AKSEN}; color: #fff; padding: 7px 8px; font-size: 13px; border: 1px solid ${AKSEN}; }
  table.dt td { border: 1px solid ${GARIS}; padding: 6px 8px; font-size: 13px; vertical-align: top; }
  table.dt tr.jumlah td { background: #e8eef9; font-weight: 700; }
  table.dt tr.total td { background: #d6e0f5; font-weight: 700; }
  table.dt td.c { text-align: center; }
  .warna { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; }
  ul.cat { margin: 0; padding-left: 20px; font-size: 13px; }
  .penetapan { width: 360px; margin: 26px 0 0 auto; text-align: center; font-size: 14px; }
  .penetapan .ruang { height: 70px; display: flex; align-items: center; justify-content: center; }
  .penetapan .ruang img { max-height: 66px; max-width: 170px; }
  .penetapan .nama { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
  .air { position: absolute; left: 0; right: 0; top: 38%; text-align: center; font: 700 260px Arial; color: rgba(220,53,69,.07); transform: rotate(-20deg); pointer-events: none; }
`;

function htmlKaldik(e) {
  const kisi = e.bulan.map((m) => `<div><div class="bln-judul"><b>${esc(m.nama)}</b>${m.rekap ? `<span>${m.rekap.efektif} mg efektif · ${m.rekap.hari_efektif} hari</span>` : ""}</div>
    <table class="bln"><tr>${["Mg", ...HARI_PENDEK].map((h) => `<th>${h}</th>`).join("")}</tr>
    ${m.pekan.map((p) => {
      const mg = p.w ? (p.w.efektif ? { ...MG_EFEKTIF, t: `M${p.w.ke_efektif}` } : { ...MG_TE, t: "TE" }) : null;
      return `<tr><td class="mg" style="${mg ? `background:${mg.bg};color:${mg.fg}` : ""}">${mg ? mg.t : ""}</td>${p.hari.map((h) => {
        if (!h) return `<td class="kosong"></td>`;
        const w = WARNA_HARI[h.jenis];
        const judul = h.ag.map((g) => g.nama).join(", ");
        return `<td style="background:${w.bg};color:${w.fg};${h.jenis === "libur" ? "font-weight:700" : ""}"${judul ? ` title="${esc(judul)}"` : ""}>${Number(h.t.slice(8))}${h.kegiatan.length ? `<span class="titik" style="background:${h.kegiatan[0].warna || "#0dcaf0"}"></span>` : ""}</td>`;
      }).join("")}</tr>`;
    }).join("")}</table></div>`).join("");
  const legenda = LEGENDA.map((l) => (l.titik ? `<span><i class="t"></i>${esc(l.label)}</span>` : `<span><i style="background:${l.bg};color:${l.fg}">${l.teks || ""}</i>${esc(l.label)}</span>`)).join("");
  const rekap = `<table class="dt"><colgroup><col style="width:22%"><col style="width:24%"><col><col><col><col></colgroup><tr><th>Semester</th><th>Bulan / rentang</th><th>Jumlah minggu</th><th>Minggu efektif</th><th>Minggu tidak efektif</th><th>Hari efektif KBM</th></tr>
    ${e.rekap.map((r) => `<tr class="${r.jenis}">${r.sel.map((v, i) => `<td class="${i >= 2 ? "c" : ""}"${r.jenis === "jumlah" && r.kurang && i === 3 ? ' style="color:#b02a37"' : ""}>${i === 0 && r.jenis === "bulan" ? `<b>${esc(v)}</b>` : esc(v)}</td>`).join("")}</tr>`).join("")}</table>`;
  const agenda = `<table class="dt"><colgroup><col style="width:46px"><col style="width:200px"><col style="width:80px"><col style="width:330px"><col style="width:250px"><col style="width:120px"><col></colgroup><tr><th>No</th><th>Tanggal</th><th>Lama</th><th>Agenda</th><th>Kategori</th><th>Pengaruh</th><th>Keterangan</th></tr>
    ${e.agenda.length ? e.agenda.map((a) => `<tr>${a.sel.map((v, i) => `<td class="${i === 0 || i === 2 ? "c" : ""}">${i === 4 ? `<span class="warna" style="background:${a.warna}"></span>` : ""}${esc(v)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="7" class="c">Belum ada agenda.</td></tr>`}</table>`;
  const s = e.sek;
  const penetapan = `<div class="penetapan">Ditetapkan di ${esc(s?.kota || "........................")}<br>pada tanggal ${esc(e.penetapan ? tglResmi(e.penetapan.tanggal) : "........................")}<br>Kepala Sekolah,
    ${e.tte ? `<div style="display:flex;justify-content:center">${htmlRuangTte(e.tte, { qrDataUrl: e.tte.qr })}</div>` : `<div class="ruang">${s?.ttdDataUrl ? `<img src="${s.ttdDataUrl}" alt="">` : ""}</div>`}
    <div class="nama">${esc(s?.nama_kepsek || "..............................")}</div>${s?.nip_kepsek && nipAktif(s) ? `<div>NIP. ${esc(s.nip_kepsek)}</div>` : ""}
    ${e.tte ? `<div style="font-size:10px;color:${ABU};margin-top:4px">Ditandatangani secara elektronik · Kode ${esc(e.tte.kode)}<br>${esc(e.tte.tautan)}</div>` : ""}
    ${e.resmi ? "" : `<div style="color:${ABU};font-size:12px;margin-top:4px">Belum ditetapkan: dokumen ini konsep.</div>`}</div>`;
  return `<div class="lembar">${e.resmi ? "" : `<div class="air">DRAF</div>`}${kopHtml(s)}${judulHtml(e.judul, e.sub)}
    <div class="kisi">${kisi}</div><div class="legenda">${legenda}</div>
    <h3>A. Rekap minggu dan hari efektif</h3>${rekap}<h3>B. Agenda kegiatan</h3>${agenda}
    <h3>C. Catatan</h3><ul class="cat">${e.catatan.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>${penetapan}</div>`;
}

export async function unduhPngKaldik(e) {
  // Gaya resmi dibatasi ke .lembar agar tidak menyentuh halaman aplikasi selama gambar diukur
  const gaya = GAYA_RESMI.replace(":root", ".lembar").replace("* { box-sizing", ".lembar * { box-sizing").replace("body {", ".lembar {");
  const url = await htmlKePng(htmlKaldik(e), `${gaya}${GAYA_PNG}`);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.berkas}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ============================== XLSX ==============================

const garis = (w = argb(GARIS)) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });
const isi = (hex) => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } });
const gayaKepala = (c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 }; c.fill = isi(AKSEN); c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = garis(argb(AKSEN)); };

function lembarBaru(wb, e, nama, nKol, { kertas, kolomBeku = 0, barisBeku = 6 } = {}) {
  const ws = wb.addWorksheet(nama, {
    views: [{ state: "frozen", xSplit: kolomBeku, ySplit: barisBeku, showGridLines: false }],
    pageSetup: { paperSize: UKURAN_KERTAS[kertas]?.excel || 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${(e.sek?.nama_sekolah || "").replace(/&/g, "&&")} · ${e.judul} ${e.k.tahun_ajaran}&R&8Halaman &P dari &N` },
  });
  const akhir = ws.getColumn(nKol).letter;
  const kop = (r, teks, gaya) => { ws.mergeCells(`A${r}:${akhir}${r}`); const c = ws.getCell(`A${r}`); c.value = teks; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; Object.assign(c, gaya); };
  kop(1, String(e.sek?.nama_sekolah || "Nama Sekolah").toUpperCase(), { font: { name: "Times New Roman", size: 16, bold: true, color: { argb: argb(AKSEN) } } });
  kop(2, [[e.sek?.alamat_sekolah, e.sek?.kota].filter(Boolean).join(", "), e.sek?.npsn ? `NPSN ${e.sek.npsn}` : ""].filter(Boolean).join("  |  ") || NAMA_SISTEM, { font: { size: 9, color: { argb: argb(ABU) } } });
  kop(4, `${e.judul.toUpperCase()}${nama === "Kalender" ? "" : ` · ${nama.toUpperCase()}`}`, { font: { name: "Times New Roman", size: 13, bold: true } });
  kop(5, e.sub, { font: { size: 9, color: { argb: e.resmi ? argb(ABU) : "FFB02A37" }, bold: !e.resmi } });
  ws.getRow(1).height = 24;
  for (let c = 1; c <= nKol; c++) ws.getCell(2, c).border = { bottom: { style: "double", color: { argb: argb(AKSEN) } } };
  return ws;
}

function penetapanXlsx(ws, e, baris, kol) {
  const s = e.sek;
  const tulis = (r, v, font = { size: 10 }) => { const c = ws.getCell(baris + r, kol); c.value = v; c.font = font; c.alignment = { horizontal: "center" }; };
  tulis(0, `Ditetapkan di ${s?.kota || "........................"}`);
  tulis(1, `pada tanggal ${e.penetapan ? tglResmi(e.penetapan.tanggal) : "........................"}`);
  tulis(2, "Kepala Sekolah,");
  tulis(7, s?.nama_kepsek || "...................................", { size: 10, bold: true, underline: !!s?.nama_kepsek });
  if (s?.nip_kepsek && nipAktif(s)) tulis(8, `NIP. ${s.nip_kepsek}`);
  if (!e.resmi) tulis(9, "Belum ditetapkan: dokumen ini konsep.", { size: 9, italic: true, color: { argb: argb(ABU) } });
  if (e.tte) tulis(9, `Ditandatangani secara elektronik · Kode ${e.tte.kode} · ${e.tte.tautan}`, { size: 8, italic: true, color: { argb: argb(ABU) } });
}

export async function unduhXlsxKaldik(e, { kertas = "a4" } = {}) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = NAMA_SISTEM;
  wb.created = new Date();

  // Lembar 1: kalender 12 bulan (4 × 3 blok; tiap blok kolom Mg + 7 hari, dipisah kolom sempit)
  const nKol = 4 * 8 + 3;
  const ws = lembarBaru(wb, e, "Kalender", nKol, { kertas, barisBeku: 5 });
  for (let c = 1; c <= nKol; c++) ws.getColumn(c).width = c % 9 === 0 ? 1.6 : 4.6;
  e.bulan.forEach((m, i) => {
    const c0 = (i % 4) * 9 + 1, r0 = 7 + Math.floor(i / 4) * 10;
    ws.mergeCells(r0, c0, r0, c0 + 4);
    Object.assign(ws.getCell(r0, c0), { value: m.nama, font: { bold: true, size: 11, color: { argb: argb(AKSEN) } } });
    if (m.rekap) {
      ws.mergeCells(r0, c0 + 5, r0, c0 + 7);
      Object.assign(ws.getCell(r0, c0 + 5), { value: `${m.rekap.efektif} mg · ${m.rekap.hari_efektif} hr`, font: { size: 8, color: { argb: argb(ABU) } }, alignment: { horizontal: "right" } });
    }
    ["Mg", ...HARI_PENDEK].forEach((h, j) => { const c = ws.getCell(r0 + 1, c0 + j); c.value = h; gayaKepala(c); c.font = { ...c.font, size: 8 }; });
    m.pekan.forEach((p, r) => {
      const mg = p.w ? (p.w.efektif ? { ...MG_EFEKTIF, t: `M${p.w.ke_efektif}` } : { ...MG_TE, t: "TE" }) : null;
      const cm = ws.getCell(r0 + 2 + r, c0);
      Object.assign(cm, { value: mg?.t || "", border: garis(), alignment: { horizontal: "center", vertical: "middle" }, font: { size: 8, bold: true, color: { argb: argb(mg?.fg || ABU) } } });
      if (mg) cm.fill = isi(mg.bg);
      if (p.w) cm.note = p.w.efektif ? `Minggu efektif ke-${p.w.ke_efektif} semester ${p.w.semester} · ${p.w.hari_kbm} hari KBM` : `Tidak efektif${p.w.ditandai ? `: ${p.w.ditandai}` : ""} · ${p.w.hari_kbm} hari KBM`;
      p.hari.forEach((h, j) => {
        if (!h) return;
        const w = WARNA_HARI[h.jenis];
        const c = ws.getCell(r0 + 2 + r, c0 + 1 + j);
        const keg = h.kegiatan[0];
        Object.assign(c, { value: Number(h.t.slice(8)), fill: isi(w.bg), border: garis(), alignment: { horizontal: "center", vertical: "middle" },
          font: { size: 9, bold: h.jenis === "libur" || !!keg, underline: !!keg, color: { argb: argb(keg ? (keg.warna || "#0d6efd") : w.fg) } } });
        if (h.ag.length) c.note = h.ag.map((g) => `${g.nama} (${PENGARUH_LABEL[g.pengaruh] || g.pengaruh})`).join("\n");
      });
    });
  });
  // Legenda
  let r = 7 + 3 * 10;
  const lg = [...["sekolah", "te", "libur", "pekan", "luar"].map((j) => [WARNA_HARI[j].bg, "", WARNA_HARI[j].label]), [MG_EFEKTIF.bg, "M", "minggu efektif ke-n"], [MG_TE.bg, "TE", "minggu tidak efektif"], ["#ffffff", "12", "angka bergaris bawah: ada kegiatan (lihat catatan sel)"]];
  lg.forEach(([bg, t, l], i) => {
    const c0 = (i % 4) * 9 + 1, rr = r + Math.floor(i / 4);
    Object.assign(ws.getCell(rr, c0), { value: t, fill: isi(bg), border: garis(), alignment: { horizontal: "center" }, font: { size: 8, bold: true, underline: t === "12" } });
    ws.mergeCells(rr, c0 + 1, rr, c0 + 7);
    Object.assign(ws.getCell(rr, c0 + 1), { value: l, font: { size: 9, color: { argb: argb(ABU) } } });
  });
  penetapanXlsx(ws, e, r + 4, 3 * 9 + 2);

  // Lembar 2: rekap minggu & hari efektif
  const kr = ["Semester", "Bulan / rentang", "Jumlah minggu", "Minggu efektif", "Minggu tidak efektif", "Hari efektif KBM"];
  const wr = lembarBaru(wb, e, "Rekap Minggu Efektif", kr.length, { kertas, barisBeku: 7 });
  wr.getRow(7).values = kr;
  wr.getRow(7).eachCell(gayaKepala);
  e.rekap.forEach((x, i) => {
    const row = wr.getRow(8 + i);
    row.values = x.sel;
    for (let c = 1; c <= kr.length; c++) {
      const cell = row.getCell(c);
      cell.border = garis();
      cell.font = { size: 10, bold: x.jenis !== "bulan" || c === 1, color: x.jenis === "jumlah" && x.kurang && c === 4 ? { argb: "FFB02A37" } : undefined };
      cell.alignment = { horizontal: c >= 3 ? "center" : "left", vertical: "middle" };
      if (x.jenis !== "bulan") cell.fill = isi(x.jenis === "total" ? "#d6e0f5" : "#e8eef9");
    }
  });
  [30, 34, 14, 14, 18, 16].forEach((w, i) => { wr.getColumn(i + 1).width = w; });
  penetapanXlsx(wr, e, 8 + e.rekap.length + 2, 5);

  // Lembar 3: agenda
  const ka = ["No", "Tanggal", "Lama", "Agenda", "Kategori", "Pengaruh", "Keterangan"];
  const wa = lembarBaru(wb, e, "Agenda", ka.length, { kertas, barisBeku: 7 });
  wa.getRow(7).values = ka;
  wa.getRow(7).eachCell(gayaKepala);
  e.agenda.forEach((a, i) => {
    const row = wa.getRow(8 + i);
    row.values = a.sel;
    for (let c = 1; c <= ka.length; c++) {
      const cell = row.getCell(c);
      cell.border = garis();
      cell.font = { size: 10 };
      cell.alignment = { horizontal: c === 1 || c === 3 ? "center" : "left", vertical: "top", wrapText: true };
    }
    row.getCell(5).border = { ...garis(), left: { style: "thick", color: { argb: argb(a.warna) } } };
  });
  [6, 28, 9, 46, 30, 15, 40].forEach((w, i) => { wa.getColumn(i + 1).width = w; });
  if (e.agenda.length) wa.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7 + e.agenda.length, column: ka.length } };
  let rc = 8 + e.agenda.length + 1;
  Object.assign(wa.getCell(rc, 1), { value: "Catatan", font: { bold: true, size: 10 } });
  e.catatan.forEach((c, i) => {
    wa.mergeCells(rc + 1 + i, 1, rc + 1 + i, ka.length);
    Object.assign(wa.getCell(rc + 1 + i, 1), { value: `• ${c}`, font: { size: 9 }, alignment: { wrapText: true, vertical: "top" } });
    wa.getRow(rc + 1 + i).height = Math.max(15, Math.ceil(c.length / 150) * 13);
  });
  penetapanXlsx(wa, e, rc + e.catatan.length + 3, 6);

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.berkas}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

