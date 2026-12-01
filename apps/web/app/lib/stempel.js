// Stempel sekolah yang dibuat otomatis dari logo: cap bulat bergaris ganda, nama sekolah melingkar di atas,
// teks (bawaan: kota) melingkar di bawah, logo satu warna di tengah, sedikit tekstur tinta agar tampak seperti cap basah.
// Hanya dibubuhkan pada pengesahan kepala sekolah. Hasilnya PNG transparan (data URL), sama di layar, PDF, dan cetak.

export const WARNA_STEMPEL = [
  ["#1e3a8a", "Biru tinta"],
  ["#5b21b6", "Ungu"],
  ["#9f1239", "Merah"],
  ["#14532d", "Hijau"],
  ["#111827", "Hitam"],
];

const hexKeRgb = (hex) => {
  const h = String(hex || "#1e3a8a").replace("#", "");
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
};

// Acak tetap (dari teks) agar tekstur tinta stempel selalu sama untuk sekolah yang sama
function acakTetap(benih) {
  let h = 2166136261;
  for (const c of String(benih)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const muatGambar = (src) => new Promise((ok) => {
  if (!src) return ok(null);
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => ok(null);
  img.src = src;
});

/** Tulis teks melengkung: atas = searah jarum jam berpusat di puncak; bawah = terbaca dari kiri ke kanan berpusat di dasar. */
function teksMelingkar(ctx, teks, cx, cy, r, ukuran, atas, maksSudut) {
  let fs = ukuran;
  ctx.font = `700 ${fs}px Arial, Helvetica, sans-serif`;
  const jarak = fs * 0.12;
  const lebar = () => [...teks].reduce((n, ch) => n + ctx.measureText(ch).width + jarak, 0) - jarak;
  while (lebar() / r > maksSudut && fs > 8) { fs -= 1; ctx.font = `700 ${fs}px Arial, Helvetica, sans-serif`; }
  const sudutTotal = lebar() / r;
  let sudut = atas ? -Math.PI / 2 - sudutTotal / 2 : Math.PI / 2 + sudutTotal / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const ch of teks) {
    const w = ctx.measureText(ch).width;
    const tengah = sudut + (atas ? 1 : -1) * (w / 2) / r;
    ctx.save();
    ctx.translate(cx + r * Math.cos(tengah), cy + r * Math.sin(tengah));
    ctx.rotate(atas ? tengah + Math.PI / 2 : tengah - Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    sudut += (atas ? 1 : -1) * (w + jarak) / r;
  }
}

/**
 * Buat gambar stempel. sek: { nama_sekolah, kota }, stempel: { warna, teks }, logoDataUrl: logo sekolah (boleh null).
 * Mengembalikan data URL PNG persegi (ukuran px), atau null di luar peramban.
 */
export async function buatStempel({ namaSekolah, teks, warna = "#1e3a8a", logoDataUrl = null, ukuran = 480 }) {
  if (typeof document === "undefined") return null;
  const S = ukuran;
  const c = S / 2;
  const kanvas = document.createElement("canvas");
  kanvas.width = kanvas.height = S;
  const ctx = kanvas.getContext("2d");
  const [r, g, b] = hexKeRgb(warna);
  const tinta = `rgb(${r},${g},${b})`;
  ctx.strokeStyle = ctx.fillStyle = tinta;

  const rLuar = S * 0.47;
  const rDalam = S * 0.315;
  ctx.lineWidth = S * 0.024;
  ctx.beginPath(); ctx.arc(c, c, rLuar, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = S * 0.007;
  ctx.beginPath(); ctx.arc(c, c, rLuar - S * 0.032, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = S * 0.012;
  ctx.beginPath(); ctx.arc(c, c, rDalam, 0, Math.PI * 2); ctx.stroke();

  const rTeks = (rLuar - S * 0.032 + rDalam) / 2;
  const atas = String(namaSekolah || "SEKOLAH").toUpperCase().trim();
  const bawah = String(teks || "").toUpperCase().trim();
  teksMelingkar(ctx, atas, c, c, rTeks, S * 0.07, true, bawah ? Math.PI * 1.12 : Math.PI * 1.75);
  if (bawah) teksMelingkar(ctx, bawah, c, c, rTeks, S * 0.062, false, Math.PI * 0.62);
  if (bawah) {
    // Bintang pemisah di kiri dan kanan
    for (const sisi of [-1, 1]) {
      const x = c + sisi * rTeks, y = c;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? S * 0.011 : S * 0.026;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx[i ? "lineTo" : "moveTo"](x + rr * Math.cos(a), y + rr * Math.sin(a));
      }
      ctx.closePath(); ctx.fill();
    }
  }

  // Logo satu warna di tengah: bagian gelap logo menjadi tinta, bagian terang menjadi transparan
  const logo = await muatGambar(logoDataUrl);
  if (logo) {
    const kotak = rDalam * 1.42;
    const skala = Math.min(kotak / logo.naturalWidth, kotak / logo.naturalHeight);
    const w = Math.max(1, Math.round(logo.naturalWidth * skala));
    const h = Math.max(1, Math.round(logo.naturalHeight * skala));
    const lk = document.createElement("canvas");
    lk.width = w; lk.height = h;
    const lc = lk.getContext("2d");
    lc.drawImage(logo, 0, 0, w, h);
    try {
      const data = lc.getImageData(0, 0, w, h);
      const p = data.data;
      for (let i = 0; i < p.length; i += 4) {
        const terang = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / 255;
        const a = Math.min(1, Math.max(0, (1 - terang) * 1.35)) * (p[i + 3] / 255);
        p[i] = r; p[i + 1] = g; p[i + 2] = b; p[i + 3] = Math.round(a * 255);
      }
      lc.putImageData(data, 0, 0);
      ctx.drawImage(lk, c - w / 2, c - h / 2);
    } catch { /* gambar lintas asal: lewati logo */ }
  } else {
    ctx.font = `700 ${S * 0.09}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("SAH", c, c);
  }

  // Tekstur tinta: bintik-bintik terhapus tipis, tetap sama setiap kali dibuat
  const acak = acakTetap(atas + bawah + warna);
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) {
    const a = acak() * Math.PI * 2, d = Math.sqrt(acak()) * rLuar * 1.02;
    ctx.globalAlpha = 0.25 + acak() * 0.6;
    ctx.beginPath(); ctx.arc(c + d * Math.cos(a), c + d * Math.sin(a), S * (0.002 + acak() * 0.006), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // Sedikit transparan seperti cap basah di atas tanda tangan
  const akhir = document.createElement("canvas");
  akhir.width = akhir.height = S;
  const ak = akhir.getContext("2d");
  ak.globalAlpha = 0.82;
  ak.translate(c, c);
  ak.rotate((-8 * Math.PI) / 180);
  ak.drawImage(kanvas, -c, -c);
  return akhir.toDataURL("image/png");
}

/** Muat berkas gambar (File) menjadi elemen Image. */
export function muatBerkasGambar(berkas) {
  return new Promise((ok, gagal) => {
    const url = URL.createObjectURL(berkas);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error("Berkas bukan gambar yang bisa dibaca.")); };
    img.src = url;
  });
}

/**
 * Olah foto/pindaian cap basah menjadi PNG persegi berlatar transparan: piksel terang dan pucat (kertas) dihapus
 * sesuai ambang 0-100 (makin tinggi makin banyak latar terhapus, tepinya halus), lalu dipotong persegi di sekitar
 * tinta cap dan diperkecil ke ukuran x ukuran. Tinta tetap berwarna aslinya.
 */
export function olahGambarCap(img, ambang = 50, ukuran = 600) {
  const maks = 1400;
  const skala = Math.min(1, maks / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * skala));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * skala));
  const k = document.createElement("canvas");
  k.width = w; k.height = h;
  const ctx = k.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const p = data.data;
  const batas = 250 - ambang * 1.3; // kecerahan di atas ini dianggap kertas
  const lunak = 28;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], g = p[i + 1], b = p[i + 2];
    const terang = 0.299 * r + 0.587 * g + 0.114 * b;
    const jenuh = Math.max(r, g, b) - Math.min(r, g, b);
    // Tinta berwarna (jenuh) dipertahankan walau cukup terang
    const nilai = terang - jenuh * 0.9;
    let a = nilai >= batas ? 0 : nilai <= batas - lunak ? 1 : (batas - nilai) / lunak;
    a *= p[i + 3] / 255;
    p[i + 3] = Math.round(a * 255);
    if (a > 0.12) {
      const n = i / 4, x = n % w, y = (n - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) throw new Error("Tinta cap tidak terlihat. Turunkan penghapusan latar atau pakai foto yang lebih jelas.");
  ctx.putImageData(data, 0, 0);
  // Persegi di sekitar tinta (sisi terpanjang + sedikit ruang), dipusatkan
  const sisi = Math.round(Math.max(x1 - x0, y1 - y0) * 1.04) + 2;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const akhir = document.createElement("canvas");
  akhir.width = akhir.height = ukuran;
  akhir.getContext("2d").drawImage(k, cx - sisi / 2, cy - sisi / 2, sisi, sisi, 0, 0, ukuran, ukuran);
  return akhir.toDataURL("image/png");
}
