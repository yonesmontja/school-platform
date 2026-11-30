// Gambar untuk tanda tangan elektronik di dokumen: goresan (dimuat dengan akun staf; akun portal tidak menerimanya)
// dan stempel sekolah (dibuat dari logo, sekali per halaman). Dipakai rapor, surat, dan Kalender Akademik.
import { ttdDataUrl } from "@/app/lib/ttd";
import { muatLogo } from "@/app/lib/dokumenResmi";
import { buatStempel } from "@/app/lib/stempel";

const cacheStempel = new Map();

/** Stempel sekolah dari pengaturan (nama_sekolah, kota, stempel_warna, stempel_teks, logo). */
export async function stempelSekolah(sek) {
  const kunci = [sek?.nama_sekolah, sek?.stempel_teks ?? sek?.kota, sek?.stempel_warna, sek?.logo_sekolah_url].join("|");
  if (!cacheStempel.has(kunci)) {
    cacheStempel.set(kunci, (async () => {
      const logo = sek?.logoDataUrl !== undefined ? sek.logoDataUrl : await muatLogo(sek);
      return buatStempel({ namaSekolah: sek?.nama_sekolah, teks: sek?.stempel_teks ?? sek?.kota, warna: sek?.stempel_warna || "#1e3a8a", logoDataUrl: logo });
    })());
  }
  return cacheStempel.get(kunci);
}

/** Lengkapi satu tanda tangan dengan gambar: { ...tte, gambar (goresan), stempelGambar }. */
export async function lengkapiTte(tte, sek) {
  if (!tte || tte.dicabut) return null;
  const [gambar, stempelGambar] = await Promise.all([
    tte.bentuk === "GORESAN" && tte.goresan_url ? ttdDataUrl(tte.goresan_url) : null,
    tte.stempel ? stempelSekolah(sek) : null,
  ]);
  return { ...tte, gambar, stempelGambar };
}

/** Rapor resmi: lengkapi tte_wali & tte_kepsek setiap baris terbit (goresan yang sama hanya diunduh sekali). */
export async function lengkapiTteRapor(terbit, sek) {
  if (!terbit?.length) return terbit;
  const goresan = new Map();
  const ambil = (url) => { if (!goresan.has(url)) goresan.set(url, ttdDataUrl(url)); return goresan.get(url); };
  const isi = async (t) => {
    if (!t || t.dicabut) return null;
    const [gambar, stempelGambar] = await Promise.all([
      t.bentuk === "GORESAN" && t.goresan_url ? ambil(t.goresan_url) : null,
      t.stempel ? stempelSekolah(sek) : null,
    ]);
    return { ...t, gambar, stempelGambar };
  };
  return Promise.all(terbit.map(async (r) => ({ ...r, tte_wali: await isi(r.tte_wali), tte_kepsek: await isi(r.tte_kepsek) })));
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tgl = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "");

/**
 * HTML ruang tanda tangan untuk dokumen cetak (surat, Kaldik): goresan + stempel, atau blok "Ditandatangani secara
 * elektronik". qrDataUrl opsional (QR ke /verifikasi/tte/{kode}). Tinggi tetap agar tata letak dokumen tidak bergeser.
 */
export function htmlRuangTte(t, { qrDataUrl = null, tinggi = 70 } = {}) {
  if (!t) return "";
  const cap = t.stempelGambar ? `<img src="${t.stempelGambar}" alt="Stempel sekolah" style="position:absolute;left:-14px;top:${-tinggi * 0.28}px;width:${tinggi * 1.35}px;height:${tinggi * 1.35}px;pointer-events:none">` : "";
  const isi = t.bentuk === "GORESAN" && t.gambar
    ? `<img src="${t.gambar}" alt="Tanda tangan" style="max-height:${tinggi - 4}px;max-width:200px;position:relative">`
    : `<span style="position:relative;display:inline-flex;gap:6px;align-items:center;border:1.5px solid #1e3a8a;border-radius:5px;padding:3px 7px;background:#f8fafc;font:9.5px/1.3 Arial,sans-serif;color:#0f172a;text-align:left">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="" style="width:40px;height:40px">` : ""}
        <span><b style="color:#1e3a8a">Ditandatangani secara elektronik</b><br>${esc(tgl(t.waktu))} · Kode ${esc(t.kode)}</span></span>`;
  return `<div style="position:relative;height:${tinggi}px;display:flex;align-items:center" data-tte-ruang="${esc(t.kode)}">${cap}${isi}</div>`;
}
