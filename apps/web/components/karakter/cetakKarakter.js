// Rekap poin karakter kelas per semester: PDF bertanda tangan (wali kelas) dan Excel. Urut nama, tanpa peringkat.
// Keterangan catatan sensitif tidak dicetak.
import Swal from "sweetalert2";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { esc, judulHtml, kopHtml, muatSekolah, siapkanJendela, ttdHtml, tulisJendela } from "@/app/lib/dokumenResmi";

export async function eksporKarakterPdf(d, namaPeriode) {
  const judul = `Rekap Poin Karakter ${d.nama_kelas} ${namaPeriode || ""}`.trim();
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "REKAP_KARAKTER", idDokumen: `${d.id_kelas}:${d.id_periode}`, judul, isi: { siswa: d.siswa, ringkas: d.ringkas } }, siapkanJendela);
  if (!w) return;
  const r = d.ringkas;
  const baris = d.siswa.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.nama_siswa)}</td><td class="angka">${s.apresiasi}</td><td class="angka">${s.poin_apresiasi}</td>
    <td class="angka">${s.pembinaan}</td><td class="angka">${s.belum_ditindak}</td><td>${s.perlu_bimbingan ? "Ya" : ""}</td></tr>`);
  const kat = d.per_kategori.map((k) => `<tr><td>${esc(k.kategori || "-")}</td><td class="angka">${k.apresiasi}</td><td class="angka">${k.poin_apresiasi}</td><td class="angka">${k.pembinaan}</td></tr>`);
  const isi = `${kopHtml(sek)}${judulHtml("REKAP POIN KARAKTER", `Kelas ${esc(d.nama_kelas)} · ${esc(namaPeriode || d.id_periode)}`)}
    <p>${r.apresiasi} catatan apresiasi (${r.poin_apresiasi} poin) dan ${r.pembinaan} catatan perlu pembinaan, ${r.belum_ditindak} di antaranya belum ditindaklanjuti.
      ${r.perlu_bimbingan} siswa mencapai ambang perlu bimbingan.</p>
    <table class="data"><thead><tr><th>No</th><th>Nama siswa</th><th>Apresiasi</th><th>Poin apresiasi</th><th>Pembinaan</th><th>Belum ditindak</th><th>Perlu bimbingan</th></tr></thead>
    <tbody>${baris.join("") || `<tr><td colspan="7">Belum ada siswa.</td></tr>`}</tbody></table>
    <h3>Per kategori kebiasaan</h3>
    <table class="data"><thead><tr><th>Kategori</th><th>Apresiasi</th><th>Poin apresiasi</th><th>Pembinaan</th></tr></thead>
    <tbody>${kat.join("") || `<tr><td colspan="4">Belum ada catatan.</td></tr>`}</tbody></table>
    <p class="kecil">Poin karakter untuk pembinaan kebiasaan baik, bukan nilai rapor. Diurutkan menurut nama, tanpa peringkat.</p>`;
  const gaya = `@page { size: A4; margin: 14mm; } p { font-size: 10pt; margin: 6px 0; } h3 { font-size: 11pt; margin: 12px 0 4px; } .kecil { font-size: 9pt; color: #475569; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-top: 6px; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; }
    table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { kanan: { jabatan: "Wali Kelas", nama: d.wali?.nama_guru, nip: d.wali?.nip_nik } }))) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporKarakterXlsx(d, catatan, namaPeriode) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(50, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  lembar("Rekap", ["Nama siswa", "Apresiasi", "Poin apresiasi", "Pembinaan", "Poin pembinaan", "Belum ditindaklanjuti", "Perlu bimbingan", "Kalimat untuk Catatan Wali"],
    d.siswa.map((s) => [s.nama_siswa, s.apresiasi, s.poin_apresiasi, s.pembinaan, s.poin_pembinaan, s.belum_ditindak, s.perlu_bimbingan ? "Ya" : "", s.kalimat || ""]));
  lembar("Catatan", ["Tanggal", "Nama siswa", "Jenis", "Perilaku", "Kategori", "Poin", "Keterangan", "Tindak lanjut", "Dicatat oleh"],
    catatan.map((c) => [c.tanggal, c.nama_siswa || "", c.jenis === "APRESIASI" ? "Apresiasi" : "Pembinaan", c.nama_butir, c.kategori || "", c.poin,
      c.sensitif ? "(sensitif)" : c.keterangan || "", c.sensitif ? "" : c.tindak_lanjut || "", c.nama_pencatat || ""]));
  lembar("Keterangan", ["Uraian", "Isi"], [["Kelas", d.nama_kelas], ["Semester", namaPeriode || d.id_periode], ["Catatan", "Untuk pembinaan kebiasaan baik, bukan nilai rapor."]]);
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Rekap_Poin_Karakter_${String(d.nama_kelas || d.id_kelas).replace(/\W+/g, "_")}_${d.id_periode}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
