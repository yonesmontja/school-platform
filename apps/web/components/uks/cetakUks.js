// Rekap UKS bulanan: PDF bertanda tangan dan Excel. Hanya angka (keluhan, hasil, kelas, per tanggal); tidak memuat
// profil kesehatan atau rincian pemeriksaan siswa.
import Swal from "sweetalert2";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { esc, judulHtml, kopHtml, muatSekolah, siapkanJendela, tanggalPanjang, ttdHtml, tulisJendela } from "@/app/lib/dokumenResmi";

export const namaBulan = (b) => (b ? new Date(`${b}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : "");

const tabel = (kepala, baris, kosong) => `<table class="data"><thead><tr>${kepala.map((k) => `<th>${k}</th>`).join("")}</tr></thead>
  <tbody>${baris.length ? baris.join("") : `<tr><td colspan="${kepala.length}">${kosong}</td></tr>`}</tbody></table>`;

export async function eksporRekapUksPdf(d, namaKelas) {
  const sub = `${namaBulan(d.bulan)}${namaKelas ? ` · ${namaKelas}` : ""}`;
  const judul = `Rekap UKS ${sub}`;
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "REKAP_UKS", idDokumen: `${d.bulan}${namaKelas ? `:${namaKelas}` : ""}`, judul,
    isi: { jumlah: d.jumlah, siswa: d.siswa, per_keluhan: d.per_keluhan, per_hasil: d.per_hasil } }, siapkanJendela);
  if (!w) return;
  const daftar = (a) => a.filter((x) => x.jumlah).map((x) => `<tr><td>${esc(x.nama)}</td><td class="angka">${x.jumlah}</td></tr>`);
  const isi = `${kopHtml(sek)}${judulHtml("REKAP KUNJUNGAN UKS", esc(sub))}
    <p>Kunjungan: <b>${d.jumlah}</b> oleh <b>${d.siswa}</b> siswa; obat diberikan <b>${d.obat}</b> kali; dipulangkan/dirujuk dan dicatat Sakit di presensi <b>${d.presensi_sakit}</b>. Per ${esc(tanggalPanjang())}.</p>
    <div class="dua"><div><h3>Keluhan</h3>${tabel(["Keluhan", "Kunjungan"], daftar(d.per_keluhan), "Tidak ada kunjungan.")}</div>
      <div><h3>Hasil</h3>${tabel(["Hasil", "Kunjungan"], daftar(d.per_hasil), "Tidak ada kunjungan.")}</div></div>
    <h3>Per kelas</h3>${tabel(["Kelas", "Kunjungan", "Dipulangkan/dirujuk"], d.per_kelas.map((k) => `<tr><td>${esc(k.kelas)}</td><td class="angka">${k.jumlah}</td><td class="angka">${k.pulang}</td></tr>`), "Tidak ada kunjungan.")}
    <h3>Per tanggal</h3>${tabel(["Tanggal", "Kunjungan"], Object.entries(d.per_tanggal || {}).map(([t, n]) => `<tr><td>${esc(new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" }))}</td><td class="angka">${n}</td></tr>`), "-")}
    <p class="kecil">Profil kesehatan dan rincian pemeriksaan siswa bersifat rahasia dan tidak dicantumkan dalam rekap ini.</p>`;
  const gaya = `@page { size: A4; margin: 14mm; } h3 { font-size: 11pt; margin: 10px 0 4px; } p { font-size: 10pt; margin: 6px 0; } .kecil { font-size: 9pt; color: #475569; }
    .dua { display: flex; gap: 16px; } .dua > div { flex: 1; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9.5pt; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; } table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { kanan: { jabatan: "Petugas UKS" } }))) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporRekapUksXlsx(d, kunjungan, label, namaKelas) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(45, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  lembar("Ringkasan", ["Uraian", "Jumlah"], [["Bulan", namaBulan(d.bulan)], ...(namaKelas ? [["Kelas", namaKelas]] : []), ["Kunjungan", d.jumlah], ["Siswa", d.siswa],
    ["Obat diberikan", d.obat], ["Presensi Sakit dari UKS", d.presensi_sakit],
    ...d.per_keluhan.map((x) => [`Keluhan: ${x.nama}`, x.jumlah]), ...d.per_hasil.map((x) => [`Hasil: ${x.nama}`, x.jumlah])]);
  lembar("Per kelas", ["Kelas", "Kunjungan", "Dipulangkan/dirujuk"], d.per_kelas.map((k) => [k.kelas, k.jumlah, k.pulang]));
  lembar("Kunjungan", ["Tanggal", "Jam", "Siswa", "Kelas", "Keluhan", "Uraian", "Suhu", "Tindakan", "Obat", "Hasil", "Rujukan", "Pencatat"],
    kunjungan.map((k) => [k.tanggal, k.jam, k.nama_siswa, k.nama_kelas || "", label.keluhan[k.keluhan_kategori] || k.keluhan_kategori, k.keluhan, k.suhu ?? "",
      k.tindakan || "", k.obat || "", label.hasil[k.hasil] || k.hasil, k.rujukan || "", k.nama_pencatat || ""]));
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Rekap_UKS_${d.bulan}${namaKelas ? `_${namaKelas.replace(/\W+/g, "")}` : ""}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// ===== Rekap skrining pemeriksaan berkala (Tahap B) =====
const SKR_NAMA = { mata: "Mata", telinga: "Telinga", gigi: "Gigi", kebersihan: "Kuku & rambut" };

export async function eksporSkriningPdf(d, namaKelas) {
  const sub = `${d.nama_periode}${namaKelas ? ` · ${namaKelas}` : ""}`;
  const judul = `Rekap Skrining Kesehatan ${sub}`;
  const { w, sek } = await jendelaBertanda(muatSekolah(null), { jenis: "SKRINING_UKS", idDokumen: `${d.id_periode}${namaKelas ? `:${namaKelas}` : ""}`, judul,
    isi: { diperiksa: d.diperiksa, siswa: d.siswa, gizi: d.gizi, skrining: d.skrining } }, siapkanJendela);
  if (!w) return;
  const isi = `${kopHtml(sek)}${judulHtml("REKAP SKRINING KESEHATAN SISWA", esc(sub))}
    <p>Diperiksa <b>${d.diperiksa}</b> dari <b>${d.siswa}</b> siswa. Status gizi menurut IMT/U (WHO 2007, kategori Permenkes 2/2020). Per ${esc(tanggalPanjang())}.</p>
    <div class="dua"><div><h3>Status gizi</h3>${tabel(["Status", "Siswa"], d.gizi.map((x) => `<tr><td>${esc(x.nama)}</td><td class="angka">${x.jumlah}</td></tr>`), "-")}</div>
      <div><h3>Skrining</h3>${tabel(["Pemeriksaan", "Perlu perhatian", "Diperiksa"], d.skrining.map((x) => `<tr><td>${esc(x.nama)}</td><td class="angka">${x.perlu}</td><td class="angka">${x.diperiksa}</td></tr>`), "-")}</div></div>
    <h3>Per kelas</h3>${tabel(["Kelas", "Diperiksa", ...d.gizi.map((g) => esc(g.nama)), "Skrining perlu"], d.per_kelas.map((k) => `<tr><td>${esc(k.kelas)}</td><td class="angka">${k.diperiksa}/${k.siswa}</td>${k.gizi.map((g) => `<td class="angka">${g.jumlah || ""}</td>`).join("")}<td class="angka">${k.skrining.reduce((a, x) => a + x.perlu, 0) || ""}</td></tr>`), "-")}
    ${d.perlu ? `<h3>Perlu tindak lanjut</h3>${tabel(["Siswa", "Kelas", "Status gizi", "Skrining", "Tindak lanjut"], d.perlu.map((p) => `<tr><td>${esc(p.nama_siswa)}</td><td>${esc(p.kelas)}</td><td>${esc(d.gizi.find((g) => g.kode === p.status_gizi)?.nama || "-")}</td><td>${esc(Object.keys(SKR_NAMA).filter((k) => p[k] === "PERLU").map((k) => SKR_NAMA[k]).join(", "))}</td><td>${esc(p.tindak_lanjut || "")}</td></tr>`), "Tidak ada.")}` : ""}
    <p class="kecil">Data kesehatan siswa bersifat rahasia; tidak masuk nilai rapor.</p>`;
  const gaya = `@page { size: A4; margin: 14mm; } h3 { font-size: 11pt; margin: 10px 0 4px; } p { font-size: 10pt; margin: 6px 0; } .kecil { font-size: 9pt; color: #475569; }
    .dua { display: flex; gap: 16px; } .dua > div { flex: 1; }
    table.data { width: 100%; border-collapse: collapse; font-size: 9pt; } table.data th, table.data td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; } table.data .angka { text-align: right; }`;
  if (!tulisJendela(w, judul, gaya, isi + ttdHtml(sek, { kanan: { jabatan: "Petugas UKS" } }))) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
}

export async function eksporSkriningXlsx(d, namaKelas) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const lembar = (nama, kepala, baris) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(kepala).font = { bold: true };
    baris.forEach((b) => ws.addRow(b));
    ws.columns.forEach((c, i) => { c.width = Math.min(45, Math.max(10, ...[kepala[i], ...baris.map((b) => b[i])].map((x) => String(x ?? "").length + 2))); });
  };
  lembar("Ringkasan", ["Uraian", "Jumlah"], [["Semester", d.nama_periode], ...(namaKelas ? [["Kelas", namaKelas]] : []), ["Siswa", d.siswa], ["Diperiksa", d.diperiksa],
    ...d.gizi.map((x) => [`Gizi: ${x.nama}`, x.jumlah]), ...d.skrining.map((x) => [`${x.nama} perlu perhatian`, x.perlu])]);
  lembar("Per kelas", ["Kelas", "Siswa", "Diperiksa", ...d.gizi.map((g) => g.nama), ...d.skrining.map((x) => `${x.nama} perlu`)],
    d.per_kelas.map((k) => [k.kelas, k.siswa, k.diperiksa, ...k.gizi.map((g) => g.jumlah), ...k.skrining.map((x) => x.perlu)]));
  if (d.perlu) lembar("Perlu tindak lanjut", ["Siswa", "Kelas", "TB (cm)", "BB (kg)", "IMT", "z IMT/U", "Status gizi", "Mata", "Telinga", "Gigi", "Kuku & rambut", "Tindak lanjut"],
    d.perlu.map((p) => [p.nama_siswa, p.kelas, p.tinggi_cm ?? "", p.berat_kg ?? "", p.imt ?? "", p.z_imt ?? "", d.gizi.find((g) => g.kode === p.status_gizi)?.nama || "",
      p.mata || "", p.telinga || "", p.gigi || "", p.kebersihan || "", p.tindak_lanjut || ""]));
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Skrining_UKS_${d.id_periode}${namaKelas ? `_${namaKelas.replace(/\W+/g, "")}` : ""}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
