// Rekap literasi kelas per semester: PDF bertanda tangan (wali kelas) dan Excel. Diurutkan menurut nama, tanpa peringkat.
import Swal from "sweetalert2";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { esc, judulHtml, kopHtml, muatSekolah, siapkanJendela, ttdHtml, tulisJendela } from "@/app/lib/dokumenResmi";

const ya = (b) => (b === null || b === undefined ? "-" : b ? "Ya" : "Belum");

export async function eksporLiterasiPdf(d, namaPeriode) {
  const judul = `Rekap Literasi ${d.nama_kelas} ${namaPeriode || ""}`.trim();
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "REKAP_LITERASI", idDokumen: `${d.id_kelas}:${d.id_periode}`, judul, isi: d }, siapkanJendela);
  if (!w) return;
  const r = d.ringkas;
  const baris = d.siswa.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.nama_siswa)}</td><td class="angka">${s.catatan}</td><td class="angka">${s.hari_membaca}</td>
    <td class="angka">${s.buku_selesai}</td><td class="angka">${s.menit}</td><td class="angka">${s.halaman}</td>${d.target ? `<td>${ya(s.tercapai)}</td>` : ""}</tr>`);
  const isi = `${kopHtml(sek)}${judulHtml("REKAP JURNAL MEMBACA (LITERASI)", `Kelas ${esc(d.nama_kelas)} · ${esc(namaPeriode || d.id_periode)}`)}
    <p>Target: <b>${d.target ? `${d.target} buku selesai dibaca per siswa` : "belum ditetapkan"}</b>. ${r.aktif_membaca} dari ${r.siswa} siswa mencatat bacaan;
      ${r.buku_selesai} buku selesai dibaca, ${r.menit} menit membaca${d.target ? `; ${r.tercapai} siswa mencapai target` : ""}.</p>
    <table class="data"><thead><tr><th>No</th><th>Nama siswa</th><th>Catatan</th><th>Hari membaca</th><th>Buku selesai</th><th>Menit</th><th>Halaman</th>${d.target ? "<th>Target</th>" : ""}</tr></thead>
    <tbody>${baris.join("") || `<tr><td colspan="8">Belum ada siswa.</td></tr>`}</tbody></table>
    <p class="kecil">Jurnal diisi siswa/orang tua dari portal dan diperiksa wali kelas. Rekap ini untuk pembinaan kebiasaan membaca, bukan nilai rapor.</p>`;
  const gaya = `@page { size: A4; margin: 14mm; } p { font-size: 10pt; margin: 6px 0; } .kecil { font-size: 9pt; color: #475569; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-top: 6px; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; }
    table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { kanan: { jabatan: "Wali Kelas", nama: d.wali?.nama_guru, nip: d.wali?.nip_nik } }))) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporLiterasiXlsx(d, jurnal, namaPeriode) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(50, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  lembar("Rekap", ["Nama siswa", "Catatan", "Hari membaca", "Buku selesai", "Menit", "Halaman", "Belum diperiksa", "Mencapai target"],
    d.siswa.map((s) => [s.nama_siswa, s.catatan, s.hari_membaca, s.buku_selesai, s.menit, s.halaman, s.belum_diperiksa, ya(s.tercapai)]));
  lembar("Jurnal", ["Tanggal", "Nama siswa", "Judul", "Penulis", "Halaman", "Menit", "Selesai", "Kesan", "Dicatat oleh", "Diperiksa", "Tanggapan wali"],
    jurnal.map((j) => [j.tanggal, j.nama_siswa || "", j.judul, j.penulis || "", j.halaman ?? "", j.menit ?? "", j.selesai ? "Ya" : "", j.kesan || "", j.nama_pencatat || "", j.diperiksa ? "Ya" : "Belum", j.tanggapan || ""]));
  lembar("Keterangan", ["Uraian", "Isi"], [["Kelas", d.nama_kelas], ["Semester", namaPeriode || d.id_periode], ["Target buku per siswa", d.target ?? "belum ditetapkan"],
    ["Catatan", "Untuk pembinaan kebiasaan membaca, bukan nilai rapor."]]);
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Rekap_Literasi_${String(d.nama_kelas || d.id_kelas).replace(/\W+/g, "_")}_${d.id_periode}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
