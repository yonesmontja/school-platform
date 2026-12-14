// Cetak Surat Permohonan Pindah Sekolah (templat 1) dan Surat Pernyataan Orang Tua (templat 2) yang sudah terisi data
// pengajuan. Kedua surat ditandatangani basah oleh orang tua/wali (pernyataan di atas materai Rp10.000), lalu dipindai
// dan diunggah kembali di portal/menu Mutasi Siswa. Surat Persetujuan Mutasi (templat 3) dicetak lewat Surat & Arsip.
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { esc, siapkanJendela, tulisJendela, tanggalPanjang } from "@/app/lib/dokumenResmi";

const GAYA = `
  @page { size: A4; margin: 22mm 22mm 20mm; }
  body { font-family: Cambria, "Times New Roman", serif; font-size: 12pt; line-height: 1.6; }
  .judul { text-align: center; font-weight: bold; text-decoration: underline; font-size: 13pt; margin: 0 0 22px; }
  .tempat { width: 260px; margin-left: auto; margin-bottom: 18px; }
  table.data { border-collapse: collapse; margin: 4px 0 12px 24px; }
  table.data td { padding: 1px 8px 1px 0; vertical-align: top; }
  table.data td:first-child { width: 170px; }
  p { margin: 0 0 12px; text-align: justify; }
  .ttd { width: 260px; margin-left: auto; margin-top: 26px; }
  .ttd .ruang { height: 86px; position: relative; }
  .materai { position: absolute; left: -100px; top: 10px; width: 80px; height: 56px; border: 1px dashed #64748b; color: #64748b;
    font-size: 8pt; display: flex; align-items: center; justify-content: center; text-align: center; line-height: 1.2; }
  .ttd .nama { font-weight: bold; text-decoration: underline; }
  .catatan { margin-top: 34px; font-size: 9pt; color: #475569; border-top: 1px solid #cbd5e1; padding-top: 6px; font-family: "Segoe UI", Arial, sans-serif; }
`;

const titik = (v, n = 30) => (v ? esc(v) : "&hellip;".repeat(n / 3));
const baris = (pasangan) => `<table class="data"><tbody>${pasangan.map(([k, v]) => `<tr><td>${k}</td><td>: ${titik(v)}</td></tr>`).join("")}</tbody></table>`;
const wilayahTujuan = (t) => [t.sekolah && esc(t.sekolah), t.kecamatan && `Kecamatan ${esc(t.kecamatan)}`, t.kabupaten && `Kabupaten/Kota ${esc(t.kabupaten)}`, t.provinsi && `Provinsi ${esc(t.provinsi)}`].filter(Boolean).join(", ");

function permohonan(d) {
  const ttl = [d.siswa.tempat_lahir, d.siswa.tgl_lahir].filter(Boolean).join(", ");
  return `<div class="judul">SURAT PERMOHONAN PINDAH SEKOLAH</div>
    <div class="tempat">${titik(d.sekolah.kota, 15)}, ${esc(tanggalPanjang(d.tanggal))}<br>Kepada<br>Yth. Kepala ${titik(d.sekolah.nama)}<br>di&ndash;<br>&nbsp;&nbsp;&nbsp;&nbsp;Tempat</div>
    <p>Saya yang bertanda tangan di bawah ini:</p>
    ${baris([["Nama", d.pemohon.nama], ["Alamat", d.pemohon.alamat]])}
    <p>Sebagai ${esc(d.pemohon.hubungan === "Wali" ? "Wali" : "Orang Tua")} murid dari:</p>
    ${baris([["Nama", d.siswa.nama], ["NISN", d.siswa.nisn], ["Tempat/Tanggal Lahir", ttl], ["Kelas", d.siswa.kelas]])}
    <p>Dengan ini mengajukan permohonan pindah sekolah ke ${wilayahTujuan(d.tujuan) || titik("")} dengan alasan ${titik(d.alasan)}.</p>
    <p>Demikian, atas persetujuan Bapak/Ibu Kepala Sekolah saya ucapkan terima kasih.</p>
    <div class="ttd">Pemohon,<br>Orang Tua/Wali Siswa<div class="ruang"></div><div class="nama">${titik(d.pemohon.nama)}</div></div>
    <div class="catatan">Nomor pengajuan ${esc(d.nomor)}. Tanda tangani, pindai/foto, lalu unggah sebagai "Surat permohonan pindah sekolah".</div>`;
}

function pernyataan(d) {
  const ttl = [d.siswa.tempat_lahir, d.siswa.tgl_lahir].filter(Boolean).join(", ");
  return `<div class="judul">SURAT PERNYATAAN ORANG TUA</div>
    <p>Saya yang bertanda tangan di bawah ini:</p>
    ${baris([["Nama", d.pemohon.nama], ["Alamat", d.pemohon.alamat]])}
    <p>Bertindak untuk dan atas nama Orang Tua/Wali dari:</p>
    ${baris([["Nama", d.siswa.nama], ["NISN", d.siswa.nisn], ["Tempat/Tanggal Lahir", ttl], ["Kelas", d.siswa.kelas]])}
    <p>Dengan ini menyatakan akan bertanggung jawab penuh apabila anak saya tidak diterima di sekolah tujuan, yaitu ${wilayahTujuan(d.tujuan) || titik("")}.</p>
    <p>Demikian pernyataan ini saya buat dengan sebenar-benarnya tanpa ada unsur paksaan dari pihak mana pun, untuk dapat dipergunakan sebagaimana mestinya. Atas perhatiannya diucapkan terima kasih.</p>
    <div class="ttd">${titik(d.sekolah.kota, 15)}, ${esc(tanggalPanjang(d.tanggal))}<br>Hormat saya,<div class="ruang"><div class="materai">Materai<br>Rp10.000</div></div><div class="nama">${titik(d.pemohon.nama)}</div></div>
    <div class="catatan">Nomor pengajuan ${esc(d.nomor)}. Tempel materai Rp10.000, tanda tangani di atasnya, lalu unggah sebagai "Surat pernyataan orang tua".</div>`;
}

/** jenis: "permohonan" | "pernyataan"; dasar: "/portal/mutasi" atau "/administrasi/mutasi". */
export async function cetakSuratOrtu(dasar, id, jenis) {
  const w = siapkanJendela();
  try {
    const { data } = await minta("GET", `${dasar}/${id}/cetak`);
    const badan = jenis === "pernyataan" ? pernyataan(data) : permohonan(data);
    const judul = `${jenis === "pernyataan" ? "Surat Pernyataan Orang Tua" : "Surat Permohonan Pindah Sekolah"} - ${data.siswa.nama || ""}`;
    if (!tulisJendela(w, judul, GAYA, badan)) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
  } catch (e) {
    w?.close();
    Swal.fire("Gagal", e.message, "error");
  }
}
