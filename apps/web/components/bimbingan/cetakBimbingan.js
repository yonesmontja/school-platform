// Surat panggilan orang tua (bimbingan) dan rekap BK semester: PDF bertanda tangan dan Excel.
// Latar kasus dan catatan sesi tidak pernah dicetak di surat; rekap hanya angka dan daftar kasus.
import Swal from "sweetalert2";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { esc, judulHtml, kopHtml, muatSekolah, siapkanJendela, tanggalPanjang, ttdHtml, tulisJendela } from "@/app/lib/dokumenResmi";

const hariTanggal = (t) => (t ? new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "-");

export async function cetakSuratPanggilan(k, p) {
  const judul = `Surat Panggilan Orang Tua ${k.nama_siswa}`;
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "SURAT_PANGGILAN_BK", idDokumen: `${k.id}:${p.id}`, judul,
    isi: { siswa: k.nama_siswa, kelas: k.nama_kelas, tanggal_temu: p.tanggal_temu, jam: p.jam_temu, tempat: p.tempat, keperluan: p.keperluan } }, siapkanJendela);
  if (!w) return;
  const o = k.orang_tua || {};
  const kepada = [o.ayah && `Bapak ${o.ayah}`, o.ibu && `Ibu ${o.ibu}`].filter(Boolean).join(" / ") || (o.wali ? `Bapak/Ibu ${o.wali}` : "Bapak/Ibu Orang Tua/Wali");
  const isi = `${kopHtml(sek)}${judulHtml("SURAT PANGGILAN ORANG TUA/WALI", p.nomor ? `Nomor: ${esc(p.nomor)}` : "")}
    <p>Kepada Yth.<br><b>${esc(kepada)}</b><br>Orang tua/wali dari <b>${esc(k.nama_siswa)}</b>, kelas ${esc(k.nama_kelas || "")}<br>di tempat</p>
    <p>Dengan hormat,</p>
    <p>Dalam rangka mendampingi perkembangan ananda di sekolah, kami mengharapkan kehadiran Bapak/Ibu pada:</p>
    <table class="rinci"><tr><td>Hari, tanggal</td><td>:</td><td>${esc(hariTanggal(p.tanggal_temu))}</td></tr>
      <tr><td>Pukul</td><td>:</td><td>${esc(p.jam_temu)} WIT</td></tr><tr><td>Tempat</td><td>:</td><td>${esc(p.tempat)}</td></tr>
      <tr><td>Keperluan</td><td>:</td><td>${esc(p.keperluan || "")}</td></tr></table>
    <p>Bila Bapak/Ibu berhalangan hadir pada waktu tersebut, mohon menghubungi wali kelas atau guru BK untuk mengatur waktu lain. Atas perhatian dan kerja samanya kami ucapkan terima kasih.</p>`;
  const gaya = `@page { size: A4; margin: 18mm; } p { font-size: 11pt; margin: 8px 0; line-height: 1.5; }
    table.rinci { margin: 6px 0 6px 24px; font-size: 11pt; } table.rinci td { padding: 2px 6px; vertical-align: top; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { tanggal: p.tanggal_surat ? new Date(`${p.tanggal_surat}T00:00:00`) : new Date(), kanan: { jabatan: "Wali Kelas / Guru BK", nama: k.konselor } }))) {
    Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
  }
}

const tabel = (kepala, baris, kosong) => `<table class="data"><thead><tr>${kepala.map((k) => `<th>${k}</th>`).join("")}</tr></thead>
  <tbody>${baris.length ? baris.join("") : `<tr><td colspan="${kepala.length}">${kosong}</td></tr>`}</tbody></table>`;

export async function eksporRekapBkPdf(d, namaPeriode) {
  const judul = `Rekap Bimbingan dan Konseling ${namaPeriode || d.id_periode}`;
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "REKAP_BK", idDokumen: d.id_periode, judul, isi: { per_status: d.per_status, per_kategori: d.per_kategori, jumlah: d.jumlah } }, siapkanJendela);
  if (!w) return;
  const daftar = (a) => a.map((x) => `<tr><td>${esc(x.nama)}</td><td class="angka">${x.jumlah}</td></tr>`);
  const isi = `${kopHtml(sek)}${judulHtml("REKAP BIMBINGAN DAN KONSELING", esc(namaPeriode || d.id_periode))}
    <p>Jumlah kasus: <b>${d.jumlah}</b>; sesi bimbingan: <b>${d.jumlah_sesi}</b>. Per ${esc(tanggalPanjang())}.</p>
    <div class="dua"><div><h3>Status</h3>${tabel(["Status", "Kasus"], daftar(d.per_status), "-")}</div><div><h3>Kategori</h3>${tabel(["Kategori", "Kasus"], daftar(d.per_kategori), "-")}</div></div>
    <div class="dua"><div><h3>Jenis sesi</h3>${tabel(["Jenis", "Sesi"], daftar(d.sesi), "-")}</div><div><h3>Panggilan orang tua</h3>${tabel(["Status", "Jumlah"], daftar(d.panggilan), "-")}</div></div>
    <h3>Per kelas</h3>${tabel(["Kelas", "Kasus", "Selesai"], d.per_kelas.map((k) => `<tr><td>${esc(k.kelas)}</td><td class="angka">${k.jumlah}</td><td class="angka">${k.selesai}</td></tr>`), "Belum ada kasus.")}
    <p class="kecil">Isi kasus dan catatan konseling bersifat rahasia dan tidak dicantumkan dalam rekap ini.</p>`;
  const gaya = `@page { size: A4; margin: 14mm; } h3 { font-size: 11pt; margin: 10px 0 4px; } p { font-size: 10pt; margin: 6px 0; } .kecil { font-size: 9pt; color: #475569; }
    .dua { display: flex; gap: 16px; } .dua > div { flex: 1; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9.5pt; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; } table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { kanan: { jabatan: "Guru BK" } }))) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporRekapBkXlsx(d, namaPeriode, label) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(45, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  lembar("Ringkasan", ["Uraian", "Jumlah"], [["Semester", namaPeriode || d.id_periode], ["Kasus", d.jumlah], ["Sesi", d.jumlah_sesi],
    ...d.per_status.map((x) => [`Status: ${x.nama}`, x.jumlah]), ...d.per_kategori.map((x) => [`Kategori: ${x.nama}`, x.jumlah]),
    ...d.sesi.map((x) => [`Sesi: ${x.nama}`, x.jumlah]), ...d.panggilan.map((x) => [`Panggilan: ${x.nama}`, x.jumlah])]);
  lembar("Per kelas", ["Kelas", "Kasus", "Selesai"], d.per_kelas.map((k) => [k.kelas, k.jumlah, k.selesai]));
  lembar("Kasus", ["Siswa", "Kelas", "Judul", "Kategori", "Sumber", "Status", "Konselor", "Dibuka", "Selesai", "Sesi"],
    d.kasus.map((k) => [k.nama_siswa, k.nama_kelas || "", k.judul, label.kategori[k.kategori] || k.kategori, label.sumber[k.sumber] || k.sumber, label.status[k.status] || k.status,
      k.konselor || "", k.tanggal_buka || "", k.tanggal_selesai || "", k.jumlah_sesi]));
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Rekap_BK_${d.id_periode}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
