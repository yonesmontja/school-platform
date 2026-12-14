// Cetak surat keluar resmi: kop sekolah, nomor/sifat/lampiran/perihal, isi, tanda tangan kepala sekolah,
// dan kode verifikasi keaslian (dicek di halaman publik /verifikasi/<kode>).
import { nipAktif } from "@/app/lib/nip";
import Swal from "sweetalert2";
import QRCode from "qrcode";
import { minta } from "@/components/banksoal/api";
import { esc, kopHtml, muatSekolah, siapkanJendela, tulisJendela, tanggalPanjang } from "@/app/lib/dokumenResmi";
import { htmlRuangTte, lengkapiTte } from "@/components/tte/gambarTte";

const GAYA = `
  @page { size: A4; margin: 15mm 18mm 18mm; }
  .surat { font-size: 11.5pt; line-height: 1.5; position: relative; }
  .surat .kepala { display: flex; justify-content: space-between; gap: 16px; margin: 6px 0 12px; }
  .surat .kepala table td { padding: 0 6px 0 0; vertical-align: top; }
  .surat .tujuan { margin-bottom: 12px; white-space: pre-line; }
  .surat .judul-surat { text-align: center; margin: 14px 0 16px; }
  .surat .judul-surat .nama-surat { font-weight: bold; text-decoration: underline; }
  .surat .isi ol { margin: 0 0 8px; padding-left: 22px; }
  .surat .isi ol li { text-align: justify; }
  .surat .isi table { border-collapse: collapse; margin: 4px 0; }
  .surat .isi td { padding: 1px 10px 1px 0; vertical-align: top; }
  .surat .isi p { margin: 0 0 8px; text-align: justify; }
  .surat .ttd { width: 280px; margin-left: auto; margin-top: 18px; text-align: left; }
  .surat .ttd .ruang { height: 70px; display: flex; align-items: center; }
  .surat .ttd .ruang img { max-height: 66px; max-width: 200px; }
  .surat .ttd .nama { font-weight: bold; text-decoration: underline; }
  .surat .verifikasi { margin-top: 22px; border-top: 1px solid #cfd6e4; padding-top: 6px; font-size: 8.5pt; color: #475569; display: flex; align-items: center; gap: 10px; }
  .surat .verifikasi .qr { width: 22mm; height: 22mm; flex: none; }
  .surat .verifikasi .qr svg { width: 100%; height: 100%; display: block; }
  .surat .digital { font-size: 8.5pt; color: #166534; }
  .surat .cap { position: absolute; top: 40%; left: 10%; transform: rotate(-25deg); font-size: 64pt; color: rgba(185, 28, 28, .15); font-weight: bold; pointer-events: none; }
`;

/** Ganti {{nomor}} dan {{tanggal}} di isi surat saat dicetak. */
export const isiCetak = (s) => String(s.isi || "")
  .replace(/\{\{\s*nomor\s*\}\}/g, esc(s.nomor || "(nomor terisi setelah terbit)"))
  .replace(/\{\{\s*tanggal\s*\}\}/g, esc(tanggalPanjang(s.tanggal)));

/**
 * Cetak surat keluar. `path` = sumber data selain Surat & Arsip (mis. menu Mutasi Siswa atau portal orang tua untuk
 * Surat Persetujuan Mutasi). Bentuk KETERANGAN: judul bergaris bawah di tengah + nomor, tanpa blok "Kepada Yth.".
 */
export async function cetakSurat(id, { path } = {}) {
  const w = siapkanJendela();
  try {
    const [r, sek] = await Promise.all([minta("GET", path || `/administrasi/surat/keluar/${id}`), muatSekolah({ muatTtd: true })]);
    const s = r.data;
    const digital = Boolean(s.ditandatangani_at);
    const tautan = s.kode_verifikasi ? `${window.location.origin}/verifikasi/${s.kode_verifikasi}` : null;
    // QR berisi tautan verifikasi; SVG sebaris supaya langsung tercetak tanpa menunggu gambar dimuat.
    const qr = tautan ? await QRCode.toString(tautan, { type: "svg", margin: 0, errorCorrectionLevel: "M" }) : "";
    // Tanda tangan elektronik ber-PIN: goresan/blok TTE kepala sekolah + stempel sekolah (dibekukan saat menandatangani)
    const tte = s.tte && !s.tte.dicabut ? await lengkapiTte(s.tte, sek) : null;
    const cap = s.status === "BATAL" ? "DIBATALKAN" : s.status !== "TERBIT" ? "DRAF" : null;
    const keterangan = s.bentuk === "KETERANGAN";
    const tempatTanggal = `${esc(sek?.kota || "")}${sek?.kota ? ", " : ""}${esc(tanggalPanjang(s.tanggal))}`;
    const kepala = keterangan
      ? `<div class="judul-surat"><div class="nama-surat">${esc(String(s.perihal || "").toUpperCase())}</div><div>Nomor : ${esc(s.nomor || "(terisi setelah terbit)")}</div></div>`
      : `<div class="kepala">
        <table><tbody>
          <tr><td>Nomor</td><td>: ${esc(s.nomor || "-")}</td></tr>
          <tr><td>Sifat</td><td>: ${esc(s.sifat)}</td></tr>
          <tr><td>Lampiran</td><td>: ${esc(s.lampiran || "-")}</td></tr>
          <tr><td>Perihal</td><td>: <b>${esc(s.perihal)}</b></td></tr>
        </tbody></table>
        <div>${tempatTanggal}</div>
      </div>
      <div class="tujuan">Kepada Yth.<br>${esc(s.tujuan)}</div>`;
    const badan = `<div class="surat">${cap ? `<div class="cap">${cap}</div>` : ""}${kopHtml(sek)}
      ${kepala}
      <div class="isi">${isiCetak(s)}</div>
      <div class="ttd">${keterangan ? `${tempatTanggal}<br>` : ""}Kepala Sekolah,
        ${tte ? htmlRuangTte(tte) : `<div class="ruang">${digital && sek?.ttdDataUrl ? `<img src="${sek.ttdDataUrl}" alt="Tanda tangan">` : ""}</div>`}
        <div class="nama">${esc(tte?.nama || sek?.nama_kepsek || "..............................")}</div>${(tte ? tte.nip : sek?.nip_kepsek && nipAktif(sek) && sek.nip_kepsek) ? `<div>NIP. ${esc(tte ? tte.nip : sek.nip_kepsek)}</div>` : ""}
        ${digital ? `<div class="digital">Ditandatangani secara elektronik ${esc(tanggalPanjang(s.ditandatangani_at))}${tte ? ` · Kode TTE <b>${esc(tte.kode)}</b>` : ""}</div>` : ""}
      </div>
      ${tautan ? `<div class="verifikasi"><div class="qr" data-qr-verifikasi>${qr}</div><div>Pindai kode QR atau buka <b>${esc(tautan)}</b> untuk memeriksa keaslian surat ini.<br>Kode verifikasi: <b>${esc(s.kode_verifikasi)}</b>${tte ? ` · Tanda tangan elektronik: <b>${esc(`${window.location.origin}/verifikasi/tte/${tte.kode}`)}</b>` : ""}</div></div>` : ""}
    </div>`;
    if (!tulisJendela(w, `Surat ${s.nomor || "draf"} - ${s.perihal}`, GAYA, badan)) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info");
  } catch (e) {
    w?.close();
    Swal.fire("Gagal", e.message, "error");
  }
}
