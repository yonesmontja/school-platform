// Cetak label QR salinan buku (A4, 3 × 8 label ± 63 × 34 mm, cocok untuk kertas label siap tempel atau dipotong)
// dan laporan perpustakaan bulanan (PDF bertanda tangan) serta Excel.
import QRCode from "qrcode";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { esc, judulHtml, kopHtml, muatSekolah, siapkanJendela, tanggalPanjang, ttdHtml, tulisJendela } from "@/app/lib/dokumenResmi";

const GAYA_LABEL = `@page { size: A4; margin: 8mm 6mm; } body { margin: 0; font-family: Arial, sans-serif; }
  .lembar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm; }
  .label { height: 33mm; border: 0.3mm dashed #94a3b8; border-radius: 2mm; padding: 2mm; box-sizing: border-box; display: flex; gap: 2mm; align-items: center; break-inside: avoid; overflow: hidden; }
  .label svg { width: 26mm; height: 26mm; flex: none; }
  .label .teks { min-width: 0; font-size: 7pt; line-height: 1.25; }
  .label .kode { font: bold 10.5pt monospace; letter-spacing: .3px; }
  .label .judul { font-weight: bold; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin: .6mm 0; }
  .label .kecil { color: #475569; font-size: 6.2pt; }`;

/** saring: { id_buku: [..] } atau { id: [..] } (id salinan). */
export async function cetakLabel(saring) {
  const w = siapkanJendela();
  try {
    const q = new URLSearchParams();
    (saring.id_buku || []).forEach((x) => q.append("id_buku[]", x));
    (saring.id || []).forEach((x) => q.append("id[]", x));
    const [r, sek] = await Promise.all([minta("GET", `/perpustakaan/label?${q}`), muatSekolah(null)]);
    if (!r.data.length) { w?.close(); Swal.fire("Tidak ada label", "Belum ada salinan yang bisa dicetak labelnya.", "info"); return; }
    const label = await Promise.all(r.data.map(async (x) => {
      const qr = await QRCode.toString(x.kode, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
      return `<div class="label" data-label-buku>${qr}<div class="teks"><div class="kode">${esc(x.kode)}</div>
        <div class="judul">${esc(x.judul)}</div>${x.penulis ? `<div class="kecil">${esc(x.penulis)}</div>` : ""}
        <div class="kecil">${x.rak ? `Rak ${esc(x.rak)} · ` : ""}Perpustakaan ${esc(sek?.nama_sekolah || "")}</div></div></div>`;
    }));
    if (!tulisJendela(w, `Label buku (${r.data.length})`, GAYA_LABEL, `<div class="lembar">${label.join("")}</div>`)) {
      Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini, lalu coba lagi.", "info");
    }
  } catch (e) { w?.close(); Swal.fire("Belum bisa mencetak", e.message, "warning"); }
}

const namaBulan = (b) => new Date(`${b}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
const tgl = (t) => (t ? new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");
const TINDAK = { MENUNGGU: "Menunggu penggantian", DIGANTI: "Diganti", DIMAAFKAN: "Dimaafkan" };

export async function eksporLaporanPdf(d) {
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "LAPORAN_PERPUSTAKAAN", idDokumen: d.bulan, judul: `Laporan Perpustakaan ${namaBulan(d.bulan)}`, isi: d }, siapkanJendela);
  if (!w) return;
  const s = d.sirkulasi;
  const tabel = (kepala, baris, kosong) => `<table class="data"><thead><tr>${kepala.map((k) => `<th>${k}</th>`).join("")}</tr></thead>
    <tbody>${baris.length ? baris.join("") : `<tr><td colspan="${kepala.length}">${kosong}</td></tr>`}</tbody></table>`;
  const isi = `${kopHtml(sek)}${judulHtml("LAPORAN PERPUSTAKAAN", namaBulan(d.bulan))}
    <h3>A. Koleksi</h3>
    ${tabel(["Kategori", "Judul", "Salinan tersedia"], d.koleksi.per_kategori.map((k) => `<tr><td>${esc(k.nama)}</td><td class="angka">${k.judul}</td><td class="angka">${k.eksemplar}</td></tr>`), "Belum ada buku.")}
    <p class="kecil">Kondisi salinan: ${Object.entries(d.koleksi.per_kondisi || {}).map(([k, n]) => `${esc(k.toLowerCase())} ${n}`).join(", ") || "-"}.</p>
    <h3>B. Sirkulasi</h3>
    <p>Peminjaman bulan ini: <b>${s.pinjam}</b> (siswa ${s.siswa}, guru/staf ${s.guru}, pinjam kelas ${s.kelas}); ${s.peminjam_siswa} siswa berbeda meminjam.
      Dikembalikan: <b>${s.kembali}</b>, ${s.kembali_terlambat} di antaranya lewat tanggal kembali.</p>
    ${tabel(["Kelas", "Pinjaman siswa", "Siswa peminjam", "Pinjam kelas"], d.per_kelas.map((k) => `<tr><td>${esc(k.kelas)}</td><td class="angka">${k.siswa}</td><td class="angka">${k.peminjam}</td><td class="angka">${k.kelas_pinjam}</td></tr>`), "Belum ada peminjaman.")}
    <h3>C. Buku paling sering dipinjam</h3>
    ${tabel(["No", "Judul", "Penulis", "Kali"], d.terlaris.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.judul)}</td><td>${esc(b.penulis || "")}</td><td class="angka">${b.kali}</td></tr>`), "Belum ada.")}
    <h3>D. Belum kembali (lewat tanggal) per ${tanggalPanjang()}</h3>
    ${tabel(["Kode", "Judul", "Peminjam", "Kelas", "Jatuh tempo", "Terlambat"], d.terlambat.map((p) => `<tr><td>${esc(p.kode)}</td><td>${esc(p.judul)}</td><td>${esc(p.peminjam)}</td><td>${esc(p.kelas || "")}</td><td>${tgl(p.jatuh_tempo)}</td><td class="angka">${p.terlambat} hari</td></tr>`), "Tidak ada yang terlambat.")}
    <h3>E. Buku hilang</h3>
    ${tabel(["Kode", "Judul", "Peminjam", "Dicatat", "Tindak lanjut"], d.hilang.map((p) => `<tr><td>${esc(p.kode)}</td><td>${esc(p.judul)}</td><td>${esc(p.peminjam)}</td><td>${tgl(p.tgl_kembali)}</td><td>${esc(TINDAK[p.tindak_lanjut] || "")}</td></tr>`), "Tidak ada.")}
    ${ttdHtml(sek, { kanan: { jabatan: "Petugas Perpustakaan" } })}`;
  const gaya = `@page { size: A4; margin: 14mm; } h3 { font-size: 11pt; margin: 12px 0 4px; } p { font-size: 10pt; margin: 4px 0; } .kecil { font-size: 9pt; color: #475569; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-top: 4px; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; vertical-align: top; }
    table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, `Laporan Perpustakaan ${namaBulan(d.bulan)}`, gaya, isi)) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporLaporanXlsx(d) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(45, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  const s = d.sirkulasi;
  lembar("Ringkasan", ["Uraian", "Jumlah"], [["Bulan", namaBulan(d.bulan)], ["Judul di katalog", d.koleksi.judul], ["Peminjaman", s.pinjam], ["- siswa", s.siswa], ["- guru/staf", s.guru],
    ["- pinjam kelas", s.kelas], ["Siswa berbeda meminjam", s.peminjam_siswa], ["Dikembalikan", s.kembali], ["Dikembalikan terlambat", s.kembali_terlambat]]);
  lembar("Koleksi", ["Kategori", "Judul", "Salinan tersedia"], d.koleksi.per_kategori.map((k) => [k.nama, k.judul, k.eksemplar]));
  lembar("Per kelas", ["Kelas", "Pinjaman siswa", "Siswa peminjam", "Pinjam kelas"], d.per_kelas.map((k) => [k.kelas, k.siswa, k.peminjam, k.kelas_pinjam]));
  lembar("Terlaris", ["Judul", "Penulis", "Kali dipinjam"], d.terlaris.map((b) => [b.judul, b.penulis || "", b.kali]));
  lembar("Terlambat", ["Kode", "Judul", "Peminjam", "Kelas", "Tanggal pinjam", "Jatuh tempo", "Terlambat (hari)"], d.terlambat.map((p) => [p.kode, p.judul, p.peminjam, p.kelas || "", p.tgl_pinjam, p.jatuh_tempo, p.terlambat]));
  lembar("Hilang", ["Kode", "Judul", "Peminjam", "Dicatat", "Tindak lanjut", "Catatan"], d.hilang.map((p) => [p.kode, p.judul, p.peminjam, p.tgl_kembali || "", TINDAK[p.tindak_lanjut] || "", p.catatan || ""]));
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Laporan_Perpustakaan_${d.bulan}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/** Templat impor katalog (Excel) dan pembacanya. */
export const KOLOM_IMPOR = ["judul", "penulis", "penerbit", "tahun", "isbn", "kategori", "jenjang", "lokasi_rak", "jumlah"];

export async function unduhTemplatImpor() {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Katalog");
  ws.addRow(["Judul", "Penulis", "Penerbit", "Tahun", "ISBN", "Kategori", "Jenjang", "Lokasi rak", "Jumlah salinan"]).font = { bold: true };
  ws.addRow(["Si Kancil dan Buaya", "Tim Penulis", "Balai Pustaka", 2020, "", "Cerita", "1-2", "A1", 2]);
  ws.columns.forEach((c) => { c.width = 18; });
  const k = wb.addWorksheet("Petunjuk");
  [["Kategori diisi salah satu: Cerita, Pengetahuan, Pelajaran, Referensi, Majalah (boleh kosong = Cerita)."],
    ["Jenjang: 1-2, 3-4, 5-6, atau GURU (boleh kosong)."], ["Jumlah salinan: banyaknya buku fisik; tiap salinan mendapat kode label sendiri."],
    ["Baris contoh boleh dihapus atau diganti."]].forEach((r) => k.addRow(r));
  k.getColumn(1).width = 90;
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = "Templat_Katalog_Perpustakaan.xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function bacaImpor(berkas) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await berkas.arrayBuffer());
  const ws = wb.worksheets[0];
  const baris = [];
  ws.eachRow((row, i) => {
    if (i === 1) return;
    const sel = (n) => { const v = row.getCell(n).value; return v && typeof v === "object" ? (v.text ?? v.result ?? "") : (v ?? ""); };
    const x = Object.fromEntries(KOLOM_IMPOR.map((k, j) => [k, String(sel(j + 1)).trim()]));
    if (!x.judul && !x.penulis) return;
    const kat = x.kategori.toLowerCase();
    x.kategori = kat.startsWith("cerita") || kat === "fiksi" ? "CERITA" : kat.startsWith("penget") ? "PENGETAHUAN" : kat.startsWith("pelajaran") || kat.startsWith("buku pel") ? "PELAJARAN"
      : kat.startsWith("ref") ? "REFERENSI" : kat.startsWith("majalah") || kat.startsWith("komik") ? "MAJALAH" : x.kategori;
    x.tahun = x.tahun ? Number(x.tahun) || x.tahun : "";
    x.jumlah = x.jumlah === "" ? 1 : Number(x.jumlah);
    baris.push(x);
  });
  return baris;
}
