// Gambar untuk tanda tangan elektronik di dokumen: goresan (dimuat dengan akun staf; akun portal tidak menerimanya)
// dan cap sekolah: gambar cap unggahan yang dibekukan saat menandatangani (privat, hanya staf), atau stempel yang dibuat
// dari logo. Dipakai rapor, surat, Kalender Akademik, dan laporan ekspor.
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

const cacheBerkas = new Map();
const berkasPrivat = (url) => { if (!cacheBerkas.has(url)) cacheBerkas.set(url, ttdDataUrl(url)); return cacheBerkas.get(url); };

/**
 * Gambar cap untuk satu tanda tangan: cap unggahan yang dibekukan (stempel_url), stempel otomatis dari logo, atau tidak
 * ada. Akun portal tidak menerima alamat cap unggahan (stempel_unggah tanpa stempel_url), jadi tanpa gambar cap.
 */
export function capTte(t, sek) {
  if (!t?.stempel) return null;
  if (t.stempel_url) return berkasPrivat(t.stempel_url);
  if (t.stempel_unggah) return null;
  return stempelSekolah(sek);
}

/** Lengkapi satu tanda tangan dengan gambar: { ...tte, gambar (goresan), stempelGambar }. */
export async function lengkapiTte(tte, sek) {
  if (!tte || tte.dicabut) return null;
  const [gambar, stempelGambar] = await Promise.all([
    tte.bentuk === "GORESAN" && tte.goresan_url ? berkasPrivat(tte.goresan_url) : null,
    capTte(tte, sek),
  ]);
  return { ...tte, gambar, stempelGambar };
}

/** Rapor resmi: lengkapi tte_wali & tte_kepsek setiap baris terbit (goresan yang sama hanya diunduh sekali). */
export async function lengkapiTteRapor(terbit, sek) {
  if (!terbit?.length) return terbit;
  const isi = (t) => lengkapiTte(t, sek);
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
  // Cap bulat utuh (persegi, tidak ikut batas tinggi gambar dokumen), di lapisan atas tanda tangan, tinta "menembus" (multiply)
  const d = Math.round(tinggi * 1.3);
  const cap = t.stempelGambar ? `<img src="${t.stempelGambar}" alt="Stempel sekolah" data-tte-cap style="position:absolute;left:${-Math.round(tinggi * 0.32)}px;top:${-Math.round((d - tinggi) / 2)}px;width:${d}px;height:${d}px;max-width:none;max-height:none;object-fit:contain;z-index:2;mix-blend-mode:multiply;pointer-events:none">` : "";
  const isi = t.bentuk === "GORESAN" && t.gambar
    ? `<img src="${t.gambar}" alt="Tanda tangan" style="max-height:${tinggi - 4}px;max-width:200px;position:relative;z-index:1">`
    : `<span style="position:relative;z-index:1;display:inline-flex;gap:6px;align-items:center;border:1.5px solid #1e3a8a;border-radius:5px;padding:3px 7px;background:#f8fafc;font:9.5px/1.3 Arial,sans-serif;color:#0f172a;text-align:left">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="" style="width:40px;height:40px">` : ""}
        <span><b style="color:#1e3a8a">Ditandatangani secara elektronik</b><br>${esc(tgl(t.waktu))} · Kode ${esc(t.kode)}</span></span>`;
  return `<div style="position:relative;height:${tinggi}px;display:flex;align-items:center" data-tte-ruang="${esc(t.kode)}">${cap}${isi}</div>`;
}
