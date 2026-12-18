// "Panduan Teknis Penilaian STNKM sampai Nilai Rapor" sebagai buku kerja Excel (khusus Admin, tab Dokumen Teknis).
// Teks dari isiPenilaian.js; parameter dan data telusur dari GET /dokumen-teknis/penilaian. Sheet Simulasi dan Telusur
// Rapor memakai RUMUS EXCEL HIDUP (bukan angka mati), jadi pembaca bisa mengubah angka dan melihat dampaknya, serta
// mencocokkan hasil hitung ulang dengan angka rapor dari aplikasi (kolom "Cocok?").
import { ALUR, BANDING_SIS, DIMENSI, FITUR, ISTILAH, JUDUL, JURNAL_PENJELASAN, RIWAYAT, RUMUS, SOP } from "./isiPenilaian";

const AKSEN = "FF1E3A8A";
const GARIS = "FF94A3B8";
const MASUKAN = "FFFEF9C3"; // sel kuning = boleh diubah pembaca
const RUMUS_WARNA = "FFE0F2FE"; // sel biru muda = hasil rumus
const ABU = "FF5B6475";
const D = DIMENSI.map((d) => d.key);

export const NAMA_SHEET = {
  sampul: "Sampul", alur: "1 Alur", parameter: "2 Parameter", rumus: "3 Rumus", jurnal: "4 Jurnal (+-)", sop: "5 SOP",
  simulasi: "6 Simulasi", tNilai: "7 Telusur Nilai", tJurnal: "8 Telusur Jurnal", tRapor: "9 Telusur Rapor",
  fitur: "10 Fitur Pendukung", sis: "11 Banding SIS", istilah: "12 Istilah", riwayat: "Riwayat",
};
const ref = (sheet) => `'${sheet}'`;

const MODE_LABEL = { 1: "1 · Konvensional", 2: "2 · Hibrida (STNKM)", 3: "3 · Absolut (STNKM)" };
const tgl = (iso) => (iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jayapura" }) + " WIT" : "-");
const tglPendek = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "-");

const garis = (w = GARIS) => ({ top: { style: "thin", color: { argb: w } }, left: { style: "thin", color: { argb: w } }, bottom: { style: "thin", color: { argb: w } }, right: { style: "thin", color: { argb: w } } });
const isi = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

function judulSheet(ws, judul, sub, nKol) {
  const akhir = ws.getColumn(Math.max(nKol, 2)).letter;
  ws.mergeCells(`A1:${akhir}1`);
  ws.getCell("A1").value = judul;
  ws.getCell("A1").font = { name: "Calibri", size: 14, bold: true, color: { argb: AKSEN } };
  ws.getRow(1).height = 22;
  if (sub) {
    ws.mergeCells(`A2:${akhir}2`);
    ws.getCell("A2").value = sub;
    ws.getCell("A2").font = { size: 9, italic: true, color: { argb: ABU } };
    ws.getCell("A2").alignment = { wrapText: true, vertical: "top" };
    ws.getRow(2).height = Math.min(60, 14 + Math.floor(sub.length / 150) * 12);
  }
}

function kepala(ws, baris, judul) {
  const r = ws.getRow(baris);
  judul.forEach((t, i) => {
    const c = r.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = isi(AKSEN);
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = garis(AKSEN);
  });
  r.height = 30;
}

function tabel(ws, mulai, baris, { bungkus = true, tengah = [] } = {}) {
  baris.forEach((b, k) => {
    const r = ws.getRow(mulai + k);
    b.forEach((v, i) => {
      const c = r.getCell(i + 1);
      c.value = v;
      c.border = garis();
      c.font = { size: 10 };
      c.alignment = { vertical: "top", wrapText: bungkus, horizontal: tengah.includes(i) ? "center" : "left" };
    });
  });
  return mulai + baris.length;
}

const lebar = (ws, daftar) => daftar.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
const subjudul = (ws, r, teks, nKol = 6) => {
  ws.mergeCells(r, 1, r, nKol);
  const c = ws.getCell(r, 1);
  c.value = teks;
  c.font = { bold: true, size: 11, color: { argb: AKSEN } };
  return r + 1;
};
const catatan = (ws, r, teks, nKol = 6, tinggi = null) => {
  ws.mergeCells(r, 1, r, nKol);
  const c = ws.getCell(r, 1);
  c.value = teks;
  c.font = { size: 9, color: { argb: ABU } };
  c.alignment = { wrapText: true, vertical: "top" };
  ws.getRow(r).height = tinggi || Math.max(15, Math.ceil(teks.length / 120) * 13);
  return r + 1;
};

// ============================== Sheet ==============================

function sheetSampul(wb, data) {
  const ws = wb.addWorksheet(NAMA_SHEET.sampul, { views: [{ showGridLines: false }] });
  lebar(ws, [4, 34, 90]);
  ws.mergeCells("B2:C2"); ws.getCell("B2").value = JUDUL; ws.getCell("B2").font = { size: 18, bold: true, color: { argb: AKSEN } };
  ws.mergeCells("B3:C3"); ws.getCell("B3").value = `${data.meta.sekolah} · SAPrapor`; ws.getCell("B3").font = { size: 12, color: { argb: ABU } };
  const t = data.telusur;
  const info = [
    ["Periode yang ditelusuri", `${data.periode?.tahun_ajaran || "-"} ${data.periode?.semester || ""}`],
    ["Rombel yang ditelusuri", t?.kelas || "-"],
    ["Mode kalkulasi rapor semester ini", MODE_LABEL[data.parameter.rapor.mode_kalkulasi] || data.parameter.rapor.mode_kalkulasi],
    ["Dokumen dihasilkan", tgl(data.meta.dihasilkan)],
    ["Aturan penilaian di kode terakhir diubah", tgl(data.meta.rumus_diperbarui)],
    ["Kerahasiaan", "Data dianonimkan: nama siswa menjadi Siswa-01…, nama guru menjadi Guru-01…, narasi jurnal tidak disertakan. Angka nilai dan jurnal asli."],
    ["Cara membaca", "Sel KUNING boleh diubah (Simulasi). Sel BIRU MUDA adalah hasil rumus Excel. Sheet 9 menghitung ulang nilai rapor dari data mentah dan mencocokkannya dengan angka aplikasi (kolom Cocok?)."],
  ];
  info.forEach(([a, b], i) => {
    const r = 5 + i;
    ws.getCell(r, 2).value = a; ws.getCell(r, 2).font = { bold: true, size: 10 };
    ws.getCell(r, 3).value = b; ws.getCell(r, 3).font = { size: 10 }; ws.getCell(r, 3).alignment = { wrapText: true, vertical: "top" };
    ws.getRow(r).height = Math.max(16, Math.ceil(String(b).length / 95) * 14);
  });
  let r = 5 + info.length + 1;
  ws.getCell(r, 2).value = "Daftar isi"; ws.getCell(r, 2).font = { bold: true, size: 12, color: { argb: AKSEN } };
  r++;
  const isiDaftar = [
    [NAMA_SHEET.alur, "Alur besar dari kurikulum sampai rapor, siapa melakukan apa, dan pengaruhnya ke angka rapor."],
    [NAMA_SHEET.parameter, "Parameter yang berlaku saat ini (diambil langsung dari aplikasi): mode, bobot, KKTP, remedial, matriks, KKM."],
    [NAMA_SHEET.rumus, "Semua rumus (R1–R17) dalam notasi dan padanan Excel."],
    [NAMA_SHEET.jurnal, "Mengapa jurnal punya nilai negatif dan positif; BONUS vs PISAH; kamus heuristik; statistik."],
    [NAMA_SHEET.sop, "SOP penilaian per peran: admin, guru, wali kelas, kepala sekolah, orang tua."],
    [NAMA_SHEET.simulasi, "Simulasi satu siswa satu mapel dengan rumus hidup: ubah angka kuning, lihat nilai rapornya."],
    [NAMA_SHEET.tNilai, "Setiap nilai rombel yang ditelusuri: ikut rapor atau tidak, beserta alasannya."],
    [NAMA_SHEET.tJurnal, "Setiap jurnal siswa rombel itu dalam rentang semester (tanpa narasi)."],
    [NAMA_SHEET.tRapor, "Hitung ulang nilai rapor per siswa per mapel dengan rumus Excel, dibandingkan dengan angka aplikasi."],
    [NAMA_SHEET.fitur, "Fitur pendukung dan apakah memengaruhi angka rapor."],
    [NAMA_SHEET.sis, "Lembar perbandingan dengan SIS (kolom SIS diisi pembanding)."],
    [NAMA_SHEET.istilah, "Daftar istilah."],
    [NAMA_SHEET.riwayat, "Riwayat versi dokumen."],
  ];
  isiDaftar.forEach(([s, ket]) => {
    ws.getCell(r, 2).value = { text: s, hyperlink: `#${ref(s)}!A1` };
    ws.getCell(r, 2).font = { size: 10, color: { argb: "FF2563EB" }, underline: true };
    ws.getCell(r, 3).value = ket; ws.getCell(r, 3).font = { size: 10 };
    r++;
  });
}

function sheetAlur(wb) {
  const ws = wb.addWorksheet(NAMA_SHEET.alur, { views: [{ state: "frozen", ySplit: 3 }] });
  judulSheet(ws, "1. Alur penilaian: dari kurikulum sampai rapor", "Urutan kerja di aplikasi. Kolom terakhir menjawab: apakah tahap ini mengubah angka nilai rapor?", 6);
  kepala(ws, 3, ["No", "Tahap", "Siapa", "Menu di aplikasi", "Yang terjadi di sistem", "Pengaruh ke angka rapor"]);
  tabel(ws, 4, ALUR.map((b, i) => [i + 1, ...b]), { tengah: [0] });
  lebar(ws, [5, 24, 20, 32, 70, 30]);
}

function sheetParameter(wb, data) {
  const p = data.parameter;
  const ws = wb.addWorksheet(NAMA_SHEET.parameter);
  judulSheet(ws, "2. Parameter yang berlaku saat ini", `Diambil langsung dari aplikasi saat dokumen dihasilkan (${tgl(data.meta.dihasilkan)}). Sel bernama di sheet ini dipakai rumus sheet lain: Mode, Bobot, BatasRemedial, KKTP_C, KKTP_B, KKTP_SB.`, 8);
  lebar(ws, [34, 14, 10, 10, 10, 10, 10, 50]);
  let r = subjudul(ws, 4, `Pengaturan rapor semester ${data.periode?.tahun_ajaran || ""} ${data.periode?.semester || ""}`, 8);
  const baris = (label, nilai, ket) => {
    ws.getCell(r, 1).value = label; ws.getCell(r, 1).font = { bold: true, size: 10 };
    const c = ws.getCell(r, 2); c.value = nilai; c.font = { bold: true, size: 11 }; c.alignment = { horizontal: "center" }; c.border = garis();
    ws.mergeCells(r, 3, r, 8); ws.getCell(r, 3).value = ket; ws.getCell(r, 3).font = { size: 9, color: { argb: ABU } }; ws.getCell(r, 3).alignment = { wrapText: true };
    return r++;
  };
  const rMode = baris("Mode kalkulasi", Number(p.rapor.mode_kalkulasi), "1 = Konvensional, 2 = Hibrida (STNKM), 3 = Absolut (STNKM). Ditetapkan kepala sekolah/admin per semester.");
  ws.getCell(rMode, 2).name = "Mode";
  baris("Tanggal rapor", p.rapor.tanggal_rapor ? tglPendek(p.rapor.tanggal_rapor) : "belum ditetapkan", p.rapor.tersimpan ? "Pengaturan sudah ditetapkan." : "Masih draf (ikut semester sebelumnya).");
  baris("Batas ubah pengaturan", p.rapor.batas_ubah ? tglPendek(p.rapor.batas_ubah) : "-", p.rapor.tertutup || "Masih bisa diubah dengan alasan (tercatat di Log Aktivitas).");
  // Bobot S-T-N-K-M dalam satu baris (B..F) agar bisa dipakai SUMPRODUCT
  ws.getCell(r, 1).value = "Bobot dimensi (dipakai mode 3)"; ws.getCell(r, 1).font = { bold: true, size: 10 };
  D.forEach((d, i) => {
    const h = ws.getCell(r, 2 + i); h.value = d; h.font = { bold: true, color: { argb: "FFFFFFFF" } }; h.fill = isi(AKSEN); h.alignment = { horizontal: "center" };
    const c = ws.getCell(r + 1, 2 + i); c.value = Number(p.rapor.bobot[d] ?? 1); c.border = garis(); c.alignment = { horizontal: "center" };
  });
  wb.definedNames.add(`${ref(NAMA_SHEET.parameter)}!$B$${r + 1}:$F$${r + 1}`, "Bobot");
  ws.getCell(r + 1, 1).value = "Bobot"; ws.getCell(r + 1, 1).font = { size: 10 };
  ws.getCell(r + 1, 8).value = "Pada mode 1 dan 2 bobot tidak dipakai (bawaan 1 semua)."; ws.getCell(r + 1, 8).font = { size: 9, color: { argb: ABU } };
  r += 2;
  ws.getCell(baris("Kebijakan nilai remedial", p.batas_nilai_remedial, "KKM = nilai remedial yang direkap paling tinggi setinggi KKM mapel; ASLI = nilai remedial apa adanya."), 2).name = "BatasRemedial";
  ws.getCell(baris("KKTP: batas Cukup", p.kktp.cukup, "Nilai ≥ batas ini = Cukup."), 2).name = "KKTP_C";
  ws.getCell(baris("KKTP: batas Baik", p.kktp.baik, "Nilai ≥ batas ini = Baik."), 2).name = "KKTP_B";
  ws.getCell(baris("KKTP: batas Sangat Baik", p.kktp.sangat_baik, "Nilai ≥ batas ini = Sangat Baik. Di bawah batas Cukup = Perlu Bimbingan."), 2).name = "KKTP_SB";
  baris("Rentang skor jurnal per dimensi", "−5 … +5", "Ditolak server bila di luar rentang.");
  baris("Rentang nilai & poin STNKM", "0 … 100", "Nilai per penilaian, nilai IKTP, dan poin S-T-N-K-M.");

  r = subjudul(ws, r + 1, "Aktivitas penilaian (jenis asesmen & matriks dimensi)", 8);
  kepala(ws, r, ["Aktivitas", "Jenis asesmen", ...D, "Ikut rekap rapor?"]);
  r = tabel(ws, r + 1, p.aktivitas.map((a) => [a.nama, a.jenis_asesmen, ...D.map((d) => a[d]), a.jenis_asesmen === "DIAGNOSTIK" ? "Tidak (pemetaan awal)" : "Ya"]), { tengah: [1, 2, 3, 4, 5, 6] });

  r = subjudul(ws, r + 1, "Matriks dimensi pada Materi (kombinasi yang ada & jumlah materinya)", 8);
  kepala(ws, r, ["Jumlah materi", "", ...D, "Keterangan"]);
  r = tabel(ws, r + 1, p.matriks_materi.map((m) => [m.n, "", ...D.map((d) => m[d]), "Poin otomatis = nilai × matriks aktivitas × matriks materi (R2)."]), { tengah: [0, 2, 3, 4, 5, 6] });

  r = subjudul(ws, r + 1, "Mata pelajaran, kelompok, dan KKM", 8);
  kepala(ws, r, ["Mata pelajaran", "KKM", "Kelompok", "", "", "", "", "Nama di rapor"]);
  tabel(ws, r + 1, p.mapel.map((m) => [m.nama, m.kkm, m.kelompok, "", "", "", "", m.nama_rapor || "(sama)"]), { tengah: [1] });
}

function sheetRumus(wb) {
  const ws = wb.addWorksheet(NAMA_SHEET.rumus, { views: [{ state: "frozen", ySplit: 3 }] });
  judulSheet(ws, "3. Rumus penilaian (R1–R17)", "Urutan hitung: nilai per penilaian (R1–R4) → nilai yang ikut rekap (R5–R6) → nilai akhir per mapel sesuai mode (R7–R11) → ketuntasan & capaian (R12–R14) → rekap rapor & kenaikan (R15–R17).", 6);
  kepala(ws, 3, ["Kode", "Besaran", "Rumus", "Padanan Excel", "Catatan"]);
  tabel(ws, 4, RUMUS.map((b) => [b[0], b[1], b[2], b[3], b[4]]), { tengah: [0] });
  lebar(ws, [7, 30, 60, 40, 50]);
}

function sheetJurnal(wb, data) {
  const p = data.parameter;
  const ws = wb.addWorksheet(NAMA_SHEET.jurnal);
  judulSheet(ws, "4. Jurnal anekdotal: nilai negatif dan positif", "Jawaban atas pertanyaan: mengapa jurnal punya nilai negatif dan positif, kapan memengaruhi rapor, dan bagaimana skornya ditentukan.", 8);
  lebar(ws, [34, 10, 10, 10, 10, 10, 10, 60]);
  let r = 4;
  JURNAL_PENJELASAN.forEach(([q, a]) => {
    ws.getCell(r, 1).value = q; ws.getCell(r, 1).font = { bold: true, size: 10 }; ws.getCell(r, 1).alignment = { wrapText: true, vertical: "top" };
    ws.mergeCells(r, 2, r, 8); ws.getCell(r, 2).value = a; ws.getCell(r, 2).font = { size: 10 }; ws.getCell(r, 2).alignment = { wrapText: true, vertical: "top" };
    ws.getRow(r).height = Math.max(18, Math.ceil(a.length / 110) * 14);
    r++;
  });

  r = subjudul(ws, r + 1, `Statistik jurnal semester ${data.periode?.tahun_ajaran || ""} ${data.periode?.semester || ""} (seluruh sekolah)`, 8);
  kepala(ws, r, ["Mode dampak", "Jumlah", "Total > 0", "Total < 0", "Total = 0", "", "", "Pengaruh ke rapor"]);
  r = tabel(ws, r + 1, [
    ["BONUS (Intervensi)", p.jurnal.BONUS.n, p.jurnal.BONUS.positif, p.jurnal.BONUS.negatif, p.jurnal.BONUS.nol, "", "", "Menambah/mengurangi nilai akhir (mode Hibrida & Absolut)."],
    ["PISAH (Terpisah)", p.jurnal.PISAH.n, p.jurnal.PISAH.positif, p.jurnal.PISAH.negatif, p.jurnal.PISAH.nol, "", "", "Tidak mengubah angka rapor; menjadi profil STNKM dan bahan catatan wali."],
  ], { tengah: [1, 2, 3, 4] });

  r = subjudul(ws, r + 1, "Contoh perhitungan bonus (mode Hibrida)", 8);
  kepala(ws, r, ["Jurnal", ...D, "Total", "Keterangan"]);
  const c0 = r + 1;
  const contoh = [
    ["Jurnal 1 · BONUS", 0, 0, 1, 3, 2, "Membantu teman (apresiasi)"],
    ["Jurnal 2 · BONUS", 0, 0, 0, -4, -1, "Membolos (pembinaan)"],
    ["Jurnal 3 · PISAH", 0, 0, 0, 4, 0, "Jujur: tidak ikut dihitung karena PISAH"],
  ];
  contoh.forEach((b, k) => {
    const rr = c0 + k;
    ws.getCell(rr, 1).value = b[0];
    D.forEach((_, i) => { const c = ws.getCell(rr, 2 + i); c.value = b[1 + i]; c.fill = isi(MASUKAN); c.alignment = { horizontal: "center" }; c.border = garis(); });
    ws.getCell(rr, 7).value = { formula: `SUM(B${rr}:F${rr})` }; ws.getCell(rr, 7).fill = isi(RUMUS_WARNA); ws.getCell(rr, 7).alignment = { horizontal: "center" };
    ws.getCell(rr, 8).value = b[6];
  });
  r = c0 + contoh.length;
  const label = (rr, t) => { ws.mergeCells(rr, 1, rr, 6); ws.getCell(rr, 1).value = t; ws.getCell(rr, 1).font = { bold: true, size: 10 }; ws.getCell(rr, 1).alignment = { horizontal: "right" }; };
  label(r, "Total jurnal BONUS (hanya jurnal 1 dan 2)"); ws.getCell(r, 7).value = { formula: `G${c0}+G${c0 + 1}` }; ws.getCell(r, 7).fill = isi(RUMUS_WARNA);
  label(r + 1, "Jumlah mapel berlaku siswa"); ws.getCell(r + 1, 7).value = 6; ws.getCell(r + 1, 7).fill = isi(MASUKAN);
  label(r + 2, "Bonus per mapel = total ÷ jumlah mapel (R7)"); ws.getCell(r + 2, 7).value = { formula: `G${r}/G${r + 1}` }; ws.getCell(r + 2, 7).numFmt = "0.00"; ws.getCell(r + 2, 7).fill = isi(RUMUS_WARNA);
  label(r + 3, "Rata-rata nilai Matematika siswa itu"); ws.getCell(r + 3, 7).value = 78; ws.getCell(r + 3, 7).fill = isi(MASUKAN);
  label(r + 4, "Nilai rapor Matematika = bulat(rata-rata + bonus) (R9, R11)"); ws.getCell(r + 4, 7).value = { formula: `ROUND(MIN(MAX(G${r + 3}+G${r + 2},0),100),0)` }; ws.getCell(r + 4, 7).fill = isi(RUMUS_WARNA); ws.getCell(r + 4, 7).font = { bold: true };
  for (let k = 0; k <= 4; k++) { ws.getCell(r + k, 7).border = garis(); ws.getCell(r + k, 7).alignment = { horizontal: "center" }; }
  r += 6;

  const kamus = p.kamus_heuristik || { kata: {}, negasi: [] };
  r = subjudul(ws, r, "Kamus mesin Heuristik (dipakai bila tidak memakai AI atau AI gagal)", 8);
  r = catatan(ws, r, `Setiap kata/frasa yang muncul di narasi menambahkan skornya; jumlah akhir per dimensi dibatasi −5…+5. Kata negasi (${kamus.negasi.join(", ")}) di depan kata positif membalik tandanya (mis. "tidak jujur" → negatif); negasi di depan kata negatif diabaikan (mis. "tidak membolos" bukan prestasi).`, 8, 30);
  kepala(ws, r, ["Kata / frasa", ...D, "Total", "Arah"]);
  r = tabel(ws, r + 1, Object.entries(kamus.kata).map(([k, w]) => {
    const tot = D.reduce((s, d) => s + Number(w[d] || 0), 0);
    return [k, ...D.map((d) => Number(w[d] || 0)), Math.round(tot * 100) / 100, tot >= 0 ? "Positif (apresiasi)" : "Negatif (pembinaan)"];
  }), { tengah: [1, 2, 3, 4, 5, 6] });
  catatan(ws, r + 1, "Mesin AI menerima aturan yang sama: rentang −5…+5, perilaku positif → nilai positif, pelanggaran → nilai negatif, tanpa indikasi → 0; isi narasi diperlakukan sebagai data, bukan perintah. Guru tetap bisa menyunting skor sebelum menyimpan.", 8, 30);
}

function sheetSop(wb) {
  const ws = wb.addWorksheet(NAMA_SHEET.sop, { views: [{ state: "frozen", ySplit: 3 }] });
  judulSheet(ws, "5. SOP penilaian per peran", "Langkah baku setiap peran. Kolom Kendali sistem = aturan yang dipaksakan aplikasi (bukan sekadar anjuran).", 4);
  kepala(ws, 3, ["Peran", "Langkah", "Kapan / batas waktu", "Kendali sistem"]);
  tabel(ws, 4, SOP);
  SOP.forEach((b, k) => { ws.getRow(4 + k).height = Math.max(60, b[1].split("\n").length * 28); });
  lebar(ws, [20, 90, 30, 50]);
}

function sheetSimulasi(wb) {
  const ws = wb.addWorksheet(NAMA_SHEET.simulasi);
  judulSheet(ws, "6. Simulasi satu siswa, satu mapel", "Ubah sel KUNING; sel BIRU MUDA dihitung ulang oleh Excel dengan rumus yang sama seperti aplikasi. Contoh awal: satu nilai diganti remedial, satu remedial dibatasi KKM, dua jurnal BONUS dan satu jurnal PISAH.", 12);
  lebar(ws, [26, 13, 10, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 14]);
  const masukan = (c, v) => { c.value = v; c.fill = isi(MASUKAN); c.border = garis(); c.alignment = { horizontal: "center" }; };
  const hasil = (c, f, fmt) => { c.value = { formula: f }; c.fill = isi(RUMUS_WARNA); c.border = garis(); c.alignment = { horizontal: "center" }; if (fmt) c.numFmt = fmt; };

  // Parameter simulasi
  const param = [
    ["Mode kalkulasi (1/2/3)", { formula: "Mode" }],
    ["KKM mapel", 75],
    ["Kebijakan remedial (KKM/ASLI)", { formula: "BatasRemedial" }],
    ["Jumlah mapel berlaku siswa", 6],
  ];
  param.forEach(([l, v], i) => { ws.getCell(4 + i, 1).value = l; ws.getCell(4 + i, 1).font = { bold: true, size: 10 }; masukan(ws.getCell(4 + i, 2), v); });
  ws.getCell(4, 3).value = "← awalnya mengikuti sheet Parameter; boleh diketik ulang"; ws.getCell(4, 3).font = { size: 9, color: { argb: ABU } };
  ws.dataValidations.add("B4", { type: "list", allowBlank: false, formulae: ['"1,2,3"'] });
  ws.dataValidations.add("B6", { type: "list", allowBlank: false, formulae: ['"KKM,ASLI"'] });
  ws.getCell(8, 1).value = "Bobot S-T-N-K-M (mode 3)"; ws.getCell(8, 1).font = { bold: true, size: 10 };
  D.forEach((d, i) => { ws.getCell(8, 2 + i).value = d; ws.getCell(8, 2 + i).font = { bold: true }; ws.getCell(8, 2 + i).alignment = { horizontal: "center" }; masukan(ws.getCell(9, 2 + i), { formula: `INDEX(Bobot,1,${i + 1})` }); });

  // Tabel nilai: A Penilaian, B Tipe, C Nilai, D Ikut?, E-I Faktor S..M (matriks aktivitas × materi), J-N Poin S..M, O Nilai dipakai
  const r0 = 12;
  ws.getCell(r0 - 1, 1).value = "Nilai per penilaian (R2, R5, R6)"; ws.getCell(r0 - 1, 1).font = { bold: true, color: { argb: AKSEN } };
  kepala(ws, r0, ["Penilaian", "Tipe", "Nilai", "Ikut rekap?", ...D.map((d) => `Faktor ${d}`), ...D.map((d) => `Poin ${d}`), "Nilai dipakai"]);
  const contohNilai = [
    ["Latihan 1 (formatif)", "NORMAL", 80, "Ya"],
    ["Latihan 2 (formatif)", "NORMAL", 72, "Ya"],
    ["Ulangan 1 (sumatif)", "NORMAL", 60, "Tidak"],
    ["Remedial Ulangan 1", "REMEDIAL", 88, "Ya"],
    ["Ulangan 2 (sumatif)", "NORMAL", 90, "Ya"],
    ["Diagnostik awal", "NORMAL", 40, "Tidak"],
  ];
  contohNilai.forEach((b, k) => {
    const rr = r0 + 1 + k;
    ws.getCell(rr, 1).value = b[0]; ws.getCell(rr, 1).border = garis();
    masukan(ws.getCell(rr, 2), b[1]); masukan(ws.getCell(rr, 3), b[2]); masukan(ws.getCell(rr, 4), b[3]);
    D.forEach((_, i) => masukan(ws.getCell(rr, 5 + i), 1));
    D.forEach((_, i) => hasil(ws.getCell(rr, 10 + i), `ROUND(C${rr}*${ws.getColumn(5 + i).letter}${rr},2)`));
    hasil(ws.getCell(rr, 15), `IF(AND(B${rr}="REMEDIAL",$B$6="KKM"),MIN(C${rr},$B$5),C${rr})`);
  });
  const rAkhirNilai = r0 + contohNilai.length;
  ws.dataValidations.add(`B${r0 + 1}:B${rAkhirNilai}`, { type: "list", allowBlank: false, formulae: ['"NORMAL,REMEDIAL"'] });
  ws.dataValidations.add(`D${r0 + 1}:D${rAkhirNilai}`, { type: "list", allowBlank: false, formulae: ['"Ya,Tidak"'] });
  ws.getCell(rAkhirNilai + 1, 1).value = "Ulangan 1 bernilai 60 diganti remedialnya (Ikut = Tidak); remedial 88 dibatasi KKM 75. Diagnostik tidak ikut rekap."; ws.getCell(rAkhirNilai + 1, 1).font = { size: 9, color: { argb: ABU } };

  // Tabel jurnal: A Jurnal, B Mode, C..G S..M, H Total
  const j0 = rAkhirNilai + 4;
  ws.getCell(j0 - 1, 1).value = "Jurnal siswa dalam semester (R7)"; ws.getCell(j0 - 1, 1).font = { bold: true, color: { argb: AKSEN } };
  kepala(ws, j0, ["Jurnal", "Mode", ...D, "Total"]);
  const contohJurnal = [["Membantu teman", "BONUS", 0, 0, 1, 3, 2], ["Terlambat", "BONUS", 0, 0, 0, -2, -1], ["Jujur mengembalikan barang", "PISAH", 0, 0, 0, 4, 0]];
  contohJurnal.forEach((b, k) => {
    const rr = j0 + 1 + k;
    ws.getCell(rr, 1).value = b[0]; ws.getCell(rr, 1).border = garis();
    masukan(ws.getCell(rr, 2), b[1]);
    D.forEach((_, i) => masukan(ws.getCell(rr, 3 + i), b[2 + i]));
    hasil(ws.getCell(rr, 8), `SUM(C${rr}:G${rr})`);
  });
  const jAkhir = j0 + contohJurnal.length;
  ws.dataValidations.add(`B${j0 + 1}:B${jAkhir}`, { type: "list", allowBlank: false, formulae: ['"BONUS,PISAH"'] });
  ws.dataValidations.add(`C${j0 + 1}:G${jAkhir}`, { type: "decimal", operator: "between", formulae: [-5, 5], showErrorMessage: true, errorTitle: "Di luar rentang", error: "Skor jurnal per dimensi −5 sampai +5." });

  // Hasil
  const h0 = jAkhir + 3;
  ws.getCell(h0 - 1, 1).value = "Hasil"; ws.getCell(h0 - 1, 1).font = { bold: true, color: { argb: AKSEN } };
  const rIkut = `$D$${r0 + 1}:$D$${rAkhirNilai}`;
  const rDipakai = `$O$${r0 + 1}:$O$${rAkhirNilai}`;
  const baris = [
    ["Jumlah nilai yang ikut rekap", `COUNTIFS(${rIkut},"Ya",${rDipakai},">0")`],
    // SUMIFS ÷ COUNTIFS (bukan AVERAGEIFS) agar terbaca juga di Excel lama, LibreOffice, dan Google Sheets
    ["Rata-rata nilai dipakai", `IF(B${h0}=0,0,SUMIFS(${rDipakai},${rIkut},"Ya",${rDipakai},">0")/B${h0})`, "0.00"],
    ...D.map((d, i) => [`Rata-rata poin ${d}`, `IF(B${h0}=0,0,SUMIFS(${ws.getColumn(10 + i).letter}${r0 + 1}:${ws.getColumn(10 + i).letter}${rAkhirNilai},${rIkut},"Ya",${rDipakai},">0")/B${h0})`, "0.00"]),
    ["Total jurnal BONUS", `SUMIFS($H$${j0 + 1}:$H$${jAkhir},$B$${j0 + 1}:$B$${jAkhir},"BONUS")`, "0.00"],
    ["Bonus per mapel (R7)", `B${h0 + 7}/$B$7`, "0.00"],
    ["Nilai mode 1 · Konvensional (R8)", `ROUND(MIN(MAX(B${h0 + 1},0),100),0)`],
    ["Nilai mode 2 · Hibrida (R9)", `ROUND(MIN(MAX(B${h0 + 1}+B${h0 + 8},0),100),0)`],
    // Ditulis eksplisit (bukan SUMPRODUCT+TRANSPOSE) agar tidak butuh rumus array di Excel lama
    ["Nilai mode 3 · Absolut (R10)", `ROUND(MIN(MAX((${D.map((_, i) => `B${h0 + 2 + i}*${String.fromCharCode(66 + i)}9`).join("+")})/SUM(B9:F9)+B${h0 + 8},0),100),0)`],
    ["NILAI RAPOR (sesuai mode di B4)", `CHOOSE($B$4,B${h0 + 9},B${h0 + 10},B${h0 + 11})`],
    ["Ketuntasan (R12)", `IF(B${h0 + 12}>=$B$5,"Tuntas","Belum tuntas")`],
    ["Tingkat capaian KKTP (R13)", `IF(B${h0 + 12}>=KKTP_SB,"Sangat Baik",IF(B${h0 + 12}>=KKTP_B,"Baik",IF(B${h0 + 12}>=KKTP_C,"Cukup","Perlu Bimbingan")))`],
  ];
  baris.forEach(([l, f, fmt], k) => {
    const rr = h0 + k;
    ws.getCell(rr, 1).value = l; ws.getCell(rr, 1).font = { bold: l.startsWith("NILAI RAPOR"), size: 10 };
    hasil(ws.getCell(rr, 2), f, fmt);
    if (l.startsWith("NILAI RAPOR")) ws.getCell(rr, 2).font = { bold: true, size: 12 };
  });
}

function sheetTelusurNilai(wb, t) {
  const ws = wb.addWorksheet(NAMA_SHEET.tNilai, { views: [{ state: "frozen", xSplit: 2, ySplit: 4 }] });
  judulSheet(ws, `7. Telusur nilai · ${t.kelas}`, "Setiap nilai rombel ini pada semester yang ditelusuri. Kolom M menerapkan kebijakan remedial (R6) dengan rumus. Faktor = matriks aktivitas × matriks materi; kolom X memeriksa poin otomatis = nilai × faktor (R2). Kolom Y/Z: ikut rapor atau tidak beserta alasannya (R5).", 26);
  const judul = ["No", "Siswa", "Tanggal", "Mapel", "KKM", "Materi", "Aktivitas", "Jenis asesmen", "Tipe", "Metode STNKM", "Guru", "Nilai tercatat", "Nilai dipakai", ...D.map((d) => `Poin ${d}`), ...D.map((d) => `Faktor ${d}`), "Cek poin otomatis", "Ikut rapor", "Alasan tidak ikut"];
  kepala(ws, 4, judul);
  t.nilai.forEach((n, k) => {
    const r = 5 + k;
    const row = ws.getRow(r);
    row.values = [k + 1, n.siswa, n.tanggal, n.mapel, n.kkm, n.materi, n.aktivitas, n.jenis_asesmen, n.tipe, n.metode, n.guru, n.nilai,
      { formula: `IF(AND(I${r}="REMEDIAL",BatasRemedial="KKM"),MIN(L${r},E${r}),L${r})`, result: n.nilai_dipakai },
      ...D.map((d) => n.poin[d]), ...D.map((d) => Math.round(n.mat_aktivitas[d] * n.mat_materi[d] * 10000) / 10000),
      { formula: `IF(J${r}<>"OTOMATIS","manual (diketik guru)",IF(AND(${["N", "O", "P", "Q", "R"].map((c, i) => `ABS(ROUND(L${r}*${["S", "T", "U", "V", "W"][i]}${r},2)-${c}${r})<0.02`).join(",")}),"sesuai R2","beda: matriks saat disimpan lain"))` },
      n.ikut_rapor ? "Ya" : "Tidak", n.alasan || ""];
    row.getCell(13).fill = isi(RUMUS_WARNA);
    row.getCell(24).fill = isi(RUMUS_WARNA);
    if (!n.ikut_rapor) [25, 26].forEach((c) => { row.getCell(c).fill = isi("FFFEE2E2"); });
  });
  lebar(ws, [6, 10, 11, 22, 6, 28, 16, 12, 10, 11, 9, 9, 9, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 18, 9, 28]);
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + t.nilai.length, column: judul.length } };
}

function sheetTelusurJurnal(wb, t) {
  const ws = wb.addWorksheet(NAMA_SHEET.tJurnal, { views: [{ state: "frozen", ySplit: 4 }] });
  judulSheet(ws, `8. Telusur jurnal · ${t.kelas}`, "Jurnal siswa rombel ini dalam rentang tanggal semester (seluruh mapel). Narasi tidak disertakan demi kerahasiaan. Hanya baris bermode BONUS yang masuk rumus rapor (R7).", 12);
  const judul = ["No", "Siswa", "Tanggal", "Mode", "Guru", ...D, "Total", "Sensitif"];
  kepala(ws, 4, judul);
  t.jurnal.forEach((j, k) => {
    const r = 5 + k;
    ws.getRow(r).values = [k + 1, j.siswa, j.tanggal, j.mode, j.guru, ...D.map((d) => j[d]), { formula: `SUM(F${r}:J${r})`, result: D.reduce((s, d) => s + j[d], 0) }, j.sensitif ? "Ya" : ""];
    ws.getRow(r).getCell(11).fill = isi(RUMUS_WARNA);
    const tot = D.reduce((s, d) => s + j[d], 0);
    if (tot < 0) ws.getRow(r).getCell(11).font = { color: { argb: "FFB91C1C" } };
  });
  lebar(ws, [6, 10, 11, 9, 9, 7, 7, 7, 7, 7, 8, 9]);
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + t.jurnal.length, column: judul.length } };
}

function sheetTelusurRapor(wb, t) {
  const ws = wb.addWorksheet(NAMA_SHEET.tRapor, { views: [{ state: "frozen", xSplit: 2, ySplit: 6 }] });
  judulSheet(ws, `9. Telusur nilai rapor · ${t.kelas}`, "Setiap baris dihitung ulang oleh Excel dari sheet 7 dan 8 dengan rumus R7–R13, lalu dibandingkan dengan angka rapor dari aplikasi (kolom S). Kolom O–Q menunjukkan hasil ketiga mode sekaligus; kolom R memilih sesuai mode semester (sel Mode di sheet Parameter).", 22);
  const N = `${ref(NAMA_SHEET.tNilai)}!`;
  const J = `${ref(NAMA_SHEET.tJurnal)}!`;
  const judul = ["Siswa", "Mapel", "Kelompok", "KKM", "Jumlah nilai", "Rata-rata nilai dipakai", ...D.map((d) => `Rata poin ${d}`), "Total jurnal BONUS siswa", "Jumlah mapel berlaku", "Bonus per mapel",
    "Mode 1 Konvensional", "Mode 2 Hibrida", "Mode 3 Absolut", "NILAI RAPOR (hitung ulang)", "Angka aplikasi", "Cocok?", "Ketuntasan", "Capaian KKTP"];
  kepala(ws, 6, judul);
  const jumlahMapel = Object.fromEntries(t.siswa.map((s) => [s.alias, s.jumlah_mapel]));
  const n = t.rapor.length;
  t.rapor.forEach((b, k) => {
    const r = 7 + k;
    const kriteria = `${N}$B:$B,$A${r},${N}$D:$D,$B${r},${N}$Y:$Y,"Ya"`;
    // Rata-rata = SUMIFS ÷ jumlah nilai (kolom E), setara AVERAGEIFS tetapi terbaca di semua aplikasi lembar kerja
    const rataPoin = ["N", "O", "P", "Q", "R"].map((c) => ({ formula: `IF($E${r}=0,"",SUMIFS(${N}$${c}:$${c},${kriteria})/$E${r})` }));
    const bobot = D.map((_, i) => `${ws.getColumn(7 + i).letter}${r}*INDEX(Bobot,1,${i + 1})`).join("+");
    ws.getRow(r).values = [
      b.siswa, b.mapel, b.kelompok, b.kkm,
      { formula: `COUNTIFS(${kriteria})` },
      { formula: `IF($E${r}=0,"",SUMIFS(${N}$M:$M,${kriteria})/$E${r})` },
      ...rataPoin,
      { formula: `SUMIFS(${J}$K:$K,${J}$B:$B,$A${r},${J}$D:$D,"BONUS")` },
      jumlahMapel[b.siswa] || 0,
      { formula: `IF(M${r}=0,0,L${r}/M${r})` },
      { formula: `IF($E${r}=0,"",ROUND(MIN(MAX(F${r},0),100),0))` },
      { formula: `IF($E${r}=0,"",ROUND(MIN(MAX(F${r}+N${r},0),100),0))` },
      { formula: `IF($E${r}=0,"",ROUND(MIN(MAX((${bobot})/SUM(Bobot)+N${r},0),100),0))` },
      { formula: `IF($E${r}=0,"",CHOOSE(Mode,O${r},P${r},Q${r}))` },
      b.nilai_aplikasi ?? "",
      { formula: `IF(R${r}=S${r},"✓","✗")` },
      { formula: `IF(R${r}="","",IF(R${r}>=D${r},"Tuntas","Belum tuntas"))` },
      { formula: `IF(R${r}="","",IF(R${r}>=KKTP_SB,"Sangat Baik",IF(R${r}>=KKTP_B,"Baik",IF(R${r}>=KKTP_C,"Cukup","Perlu Bimbingan"))))` },
    ];
    for (let c = 5; c <= 18; c++) if (c !== 13) ws.getRow(r).getCell(c).fill = isi(RUMUS_WARNA);
    [6, 7, 8, 9, 10, 11, 14].forEach((c) => { ws.getRow(r).getCell(c).numFmt = "0.00"; });
    ws.getRow(r).getCell(18).font = { bold: true };
    ws.getRow(r).getCell(20).fill = isi(RUMUS_WARNA);
  });
  // Ringkasan kecocokan di atas tabel
  ws.getCell("A4").value = "Baris cocok dengan aplikasi:"; ws.getCell("A4").font = { bold: true };
  ws.mergeCells("A4:B4");
  ws.getCell("C4").value = { formula: `COUNTIF(T7:T${6 + n},"✓")&" dari ${n}"` };
  ws.getCell("C4").font = { bold: true, color: { argb: "FF15803D" } };
  ws.getCell("E4").value = "Mode semester ini:"; ws.getCell("F4").value = { formula: "Mode" }; ws.getCell("F4").font = { bold: true };
  lebar(ws, [10, 24, 18, 6, 8, 11, 8, 8, 8, 8, 8, 10, 9, 9, 10, 9, 9, 12, 10, 8, 12, 14]);
  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6 + n, column: judul.length } };
  ws.addConditionalFormatting({ ref: `T7:T${6 + n}`, rules: [{ type: "containsText", operator: "containsText", text: "✗", style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFECACA" } } }, priority: 1 }] });
}

function sheetSederhana(wb, nama, judul, sub, kepalaKolom, baris, lebarKolom) {
  const ws = wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: 3 }] });
  judulSheet(ws, judul, sub, kepalaKolom.length);
  kepala(ws, 3, kepalaKolom);
  tabel(ws, 4, baris);
  lebar(ws, lebarKolom);
  return ws;
}

/** Susun buku kerja dari data GET /dokumen-teknis/penilaian. Mengembalikan { wb, berkas }. */
export async function susunBukuPenilaian(data) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAPrapor";
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  sheetSampul(wb, data);
  sheetAlur(wb);
  sheetParameter(wb, data);
  sheetRumus(wb);
  sheetJurnal(wb, data);
  sheetSop(wb);
  sheetSimulasi(wb);
  const t = data.telusur || { kelas: "-", siswa: [], nilai: [], jurnal: [], rapor: [] };
  sheetTelusurNilai(wb, t);
  sheetTelusurJurnal(wb, t);
  sheetTelusurRapor(wb, t);
  sheetSederhana(wb, NAMA_SHEET.fitur, "10. Fitur pendukung", "Fitur yang mendukung penilaian dan apakah memengaruhi angka rapor.", ["Fitur", "Fungsi", "Pengaruh ke angka rapor", "Menu"], FITUR, [28, 60, 34, 34]);
  sheetSederhana(wb, NAMA_SHEET.sis, "11. Perbandingan dengan SIS", "Kolom SAPrapor sudah terisi; kolom SIS, Sama/Beda, dan Catatan diisi pembanding.", ["Aspek", "SAPrapor", "SIS", "Sama / Beda", "Catatan"], BANDING_SIS.map((b) => [...b, "", "", ""]), [24, 60, 50, 12, 40]);
  sheetSederhana(wb, NAMA_SHEET.istilah, "12. Daftar istilah", "", ["Istilah", "Arti"], ISTILAH, [30, 100]);
  sheetSederhana(wb, NAMA_SHEET.riwayat, "Riwayat versi dokumen", `Dokumen dihasilkan ${tgl(data.meta.dihasilkan)}; aturan penilaian di kode terakhir diubah ${tgl(data.meta.rumus_diperbarui)}.`, ["Tanggal", "Perubahan"], RIWAYAT, [22, 110]);

  const berkas = `Panduan_Penilaian_STNKM_${t.kelas || "kelas"}_${data.periode?.tahun_ajaran || ""}_${data.periode?.semester || ""}.xlsx`.replace(/[^\w.\-]+/g, "_");
  return { wb, berkas };
}

export async function unduhPanduanPenilaian(data) {
  const { wb, berkas } = await susunBukuPenilaian(data);
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = berkas;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return berkas;
}
