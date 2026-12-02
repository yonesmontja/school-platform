// Kartu jawaban kelas SAPrapor (mirip Plickers): tiap siswa memegang kartu bernomor berpola 5×5 di dalam bingkai hitam.
// Siswa memutar kartu sehingga huruf jawabannya (A/B/C/D) berada di atas; guru memindai satu kelas sekaligus dengan kamera.
// Pembacaan seluruhnya di peramban: ambang adaptif → komponen terhubung → empat pojok bingkai → homografi → 25 bit data →
// dicocokkan ke kamus (jarak Hamming antar-kode dan antar-putaran ≥ 6, sehingga 2 sel salah baca masih terkoreksi).
import { homografi, petaGelap } from "./ljk";

// 100 kode 25 bit (bit r*5+k = sel baris r kolom k, 1 = hitam) pada posisi tegak (huruf A di atas). Kartu no. n = KAMUS[n-1].
export const KAMUS = [14423678, 32847872, 6812416, 25060096, 24722240, 18058048, 32697344, 19885120, 30460480, 12292352, 27072824, 27537464, 11712576, 30328576, 9625344, 22014464, 2039040, 28525440, 20427776, 17380408, 7273472, 7460096, 15380536, 27024128, 25018368, 31757056, 10270464, 14268928, 19241536, 31683712, 1304768, 6871872, 29940736, 5704248, 14087296, 7816704, 5630208, 14374720, 19629248, 12090880, 25400640, 23378296, 7394104, 24589112, 5956864, 8100920, 29205048, 8877312, 24790080, 5237816, 23577920, 22449408, 31246200, 6582016, 29547577, 20074104, 14918912, 11881792, 28716800, 28567352, 8031744, 9022784, 30478080, 33438912, 5767993, 13691768, 2931072, 32288000, 3994176, 16405120, 2690873, 5054080, 4137664, 27808568, 30890176, 13284160, 29406776, 26607104, 26202112, 28026880, 18733504, 19827456, 16160320, 11531576, 23812352, 13724985, 9225272, 22818304, 21194040, 17289528, 32545657, 23991808, 33280312, 3087033, 19762232, 25184825, 16622400, 6202360, 27899456, 29976640];
export const MAKS_KARTU = KAMUS.length - 1; // 99
const N = 5;
const SEL = N + 2; // bingkai 1 sel di tiap sisi
// Putaran searah jarum jam yang terlihat di kamera → huruf yang sedang di atas (A atas, B kanan, C bawah, D kiri)
const HURUF_PUTAR = ["A", "D", "C", "B"];

const bit = (c, r, k) => (c >> (r * N + k)) & 1;
function putar(c) { // 90° searah jarum jam: baru[r][k] = lama[N-1-k][r]
  let o = 0;
  for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) if (bit(c, N - 1 - k, r)) o |= 1 << (r * N + k);
  return o;
}
const ROTASI = KAMUS.map((c) => { const a = [c]; for (let i = 0; i < 3; i++) a.push(putar(a[i])); return a; });
const jarak = (a, b) => { let x = (a ^ b) >>> 0, n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };

/**
 * Gambar satu kartu di pusat (cx, cy) dengan sisi bingkai `sisi` mm. alat: lihat ljk.js (kotak, teks, garis).
 * info: { nomor, nama, kelas, sekolah }.
 */
export function gambarKartu(alat, { cx, cy, sisi, nomor, nama, kelas }) {
  const s = sisi / SEL, x0 = cx - sisi / 2, y0 = cy - sisi / 2;
  const kode = KAMUS[nomor - 1];
  // bingkai
  alat.kotak(x0, y0, sisi, s); alat.kotak(x0, y0 + sisi - s, sisi, s);
  alat.kotak(x0, y0 + s, s, sisi - 2 * s); alat.kotak(x0 + sisi - s, y0 + s, s, sisi - 2 * s);
  for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) if (bit(kode, r, k)) alat.kotak(x0 + (k + 1) * s, y0 + (r + 1) * s, s + 0.05, s + 0.05);
  // huruf di luar tiap sisi, tegak bila sisi itu di atas
  const j = sisi / 2 + 13, u = 14; // di luar zona putih (± 1 sel) yang diperiksa pembaca
  alat.teks("A", cx, cy - j, u, { tebal: true, rata: "center" });
  alat.teks("B", cx + j, cy - 2, u, { tebal: true, sudut: -90 });
  alat.teks("C", cx + 2, cy + j, u, { tebal: true, sudut: 180 });
  alat.teks("D", cx - j, cy + 2, u, { tebal: true, sudut: 90 });
  // nomor & nama kecil di pojok (cukup untuk dibagikan; tidak terbaca dari jauh)
  alat.teks(`${nomor}`, x0, y0 - 17, 16, { tebal: true });
  alat.teks([nama, kelas].filter(Boolean).join(" · "), x0 + 12, y0 - 17, 8);
}

/** Tata letak cetak: dua kartu per halaman A4 tegak. */
export const POSISI_KARTU = [{ cx: 105, cy: 76 }, { cx: 105, cy: 222 }];
export const SISI_KARTU = 98;

/**
 * Baca semua kartu dalam satu gambar. Mengembalikan [{ nomor, huruf, jarak, pojok: [[x,y]×4] }] (satu per nomor).
 * Gambar sebaiknya resolusi penuh kamera (sisi terpanjang ±1600-1920 px) agar kartu di belakang kelas tetap terbaca.
 */
export function bacaKartu(img) {
  const { W, H, g, gelap } = petaGelap(img, 0.85);
  const n = W * H;
  const label = new Int32Array(n);
  const piksel = new Int32Array(n); // piksel tiap komponen berurutan
  let id = 0, isi = 0;
  const hasil = new Map();
  const titik = (x, y) => { // abu-abu bilinear (tepat di antara piksel, penting saat sel hanya 3-4 px)
    if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return 255;
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (g[y0 * W + x0] * (1 - fx) + g[y0 * W + x1] * fx) * (1 - fy) + (g[y1 * W + x0] * (1 - fx) + g[y1 * W + x1] * fx) * fy;
  };
  let jari = 1; // jari-jari sampel: sepertiga sel, tetapi tidak sampai menyentuh sel tetangga saat kartu kecil
  const ambil = (x, y) => {
    if (jari < 0.5) return titik(x, y);
    let t = 0;
    for (const dy of [-jari, 0, jari]) for (const dx of [-jari, 0, jari]) t += titik(x + dx, y + dy);
    return t / 9;
  };
  for (let s0 = 0; s0 < n; s0++) {
    if (!gelap[s0] || label[s0]) continue;
    id++;
    const awal = isi;
    piksel[isi++] = s0; label[s0] = id;
    let minX = W, minY = H, maxX = 0, maxY = 0, sx = 0, sy = 0;
    for (let q = awal; q < isi; q++) {
      const p = piksel[q];
      const px = p % W, py = (p - px) / W;
      sx += px; sy += py;
      if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py;
      if (px > 0 && gelap[p - 1] && !label[p - 1]) { label[p - 1] = id; piksel[isi++] = p - 1; }
      if (px < W - 1 && gelap[p + 1] && !label[p + 1]) { label[p + 1] = id; piksel[isi++] = p + 1; }
      if (py > 0 && gelap[p - W] && !label[p - W]) { label[p - W] = id; piksel[isi++] = p - W; }
      if (py < H - 1 && gelap[p + W] && !label[p + W]) { label[p + W] = id; piksel[isi++] = p + W; }
    }
    const jumlah = isi - awal, w = maxX - minX + 1, h = maxY - minY + 1;
    if (jumlah < 120 || w < 16 || h < 16 || w / h < 0.4 || w / h > 2.5) continue;
    const padat = jumlah / (w * h);
    if (padat < 0.18 || padat > 0.92) continue;
    // Empat pojok: terjauh dari pusat, terjauh dari pojok itu, lalu terjauh di kedua sisi diagonal
    const cx = sx / jumlah, cy = sy / jumlah;
    const xy = (p) => { const x = p % W; return [x, (p - x) / W]; };
    let a = null, da = -1;
    for (let q = awal; q < isi; q++) { const [x, y] = xy(piksel[q]); const d = (x - cx) ** 2 + (y - cy) ** 2; if (d > da) { da = d; a = [x, y]; } }
    let c = null, dc = -1;
    for (let q = awal; q < isi; q++) { const [x, y] = xy(piksel[q]); const d = (x - a[0]) ** 2 + (y - a[1]) ** 2; if (d > dc) { dc = d; c = [x, y]; } }
    let b = null, db = 0, d4 = null, dd = 0;
    const vx = c[0] - a[0], vy = c[1] - a[1];
    for (let q = awal; q < isi; q++) {
      const [x, y] = xy(piksel[q]);
      const t = (x - a[0]) * vy - (y - a[1]) * vx;
      if (t > db) { db = t; b = [x, y]; }
      if (t < dd) { dd = t; d4 = [x, y]; }
    }
    if (!b || !d4) continue;
    const pojok = [a, b, c, d4];
    const sisi = pojok.map((p, i) => Math.hypot(p[0] - pojok[(i + 1) % 4][0], p[1] - pojok[(i + 1) % 4][1]));
    const sMin = Math.min(...sisi), sMax = Math.max(...sisi);
    if (sMin < 14 || sMax / sMin > 1.8) continue;
    const sel = (sisi.reduce((t, v) => t + v, 0) / 4) / SEL;
    jari = sel >= 5 ? sel / 4 : 0;
    // Urutkan searah jarum jam (y ke bawah) mulai dari pojok yang paling mengarah ke kiri-atas
    const pc = [pojok.reduce((t, p) => t + p[0], 0) / 4, pojok.reduce((t, p) => t + p[1], 0) / 4];
    const urut = pojok.map((p) => ({ p, sudut: Math.atan2(p[1] - pc[1], p[0] - pc[0]) })).sort((u, v) => u.sudut - v.sudut);
    const beda = (s) => Math.abs(Math.atan2(Math.sin(s + 0.75 * Math.PI), Math.cos(s + 0.75 * Math.PI)));
    let mulai = 0;
    urut.forEach((u, i) => { if (beda(u.sudut) < beda(urut[mulai].sudut)) mulai = i; });
    const q4 = [0, 1, 2, 3].map((i) => urut[(mulai + i) % 4].p);
    const m = homografi([[0, 0], [SEL, 0], [SEL, SEL], [0, SEL]], q4);
    if (!m) continue;
    // Bingkai (24 sel) harus gelap, cincin luar (zona putih) harus terang
    const tepi = [], luar = [];
    for (let i = 0; i < SEL; i++) {
      [[i, 0], [i, SEL - 1], [0, i], [SEL - 1, i]].forEach(([k, r]) => tepi.push(ambil(...m(k + 0.5, r + 0.5))));
      [[i + 0.5, -0.45], [i + 0.5, SEL + 0.45], [-0.45, i + 0.5], [SEL + 0.45, i + 0.5]].forEach(([k, r]) => luar.push(ambil(...m(k, r))));
    }
    const rTepi = tepi.reduce((t, v) => t + v, 0) / tepi.length;
    const rLuar = luar.reduce((t, v) => t + v, 0) / luar.length;
    if (rLuar - rTepi < 35) continue;
    const ambang = (rTepi + rLuar) / 2;
    if (tepi.filter((v) => v < ambang).length < tepi.length - 4) continue;
    let kode = 0;
    for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) if (ambil(...m(k + 1.5, r + 1.5)) < ambang) kode |= 1 << (r * N + k);
    let terbaik = null;
    ROTASI.forEach((rot, i) => rot.forEach((c4, k) => {
      const d = jarak(kode, c4);
      if (!terbaik || d < terbaik.jarak) terbaik = { nomor: i + 1, putaran: k, jarak: d };
    }));
    if (!terbaik || terbaik.jarak > 2 || terbaik.nomor > MAKS_KARTU) continue;
    const lama = hasil.get(terbaik.nomor);
    if (!lama || terbaik.jarak < lama.jarak) hasil.set(terbaik.nomor, { nomor: terbaik.nomor, huruf: HURUF_PUTAR[terbaik.putaran], jarak: terbaik.jarak, pojok: q4 });
  }
  return [...hasil.values()].sort((a, b) => a.nomor - b.nomor);
}

/** Butir yang bisa dijawab dengan kartu: PG dengan 2-4 pilihan, atau benar/salah dengan satu pernyataan (A = Benar, B = Salah). */
export function butirKartu(butir) {
  return (butir || []).map((b, i) => ({ ...b, nomor: i + 1 })).filter((b) => {
    const s = b.soal || {};
    if (s.bentuk === "PG") return (s.isi?.pilihan || []).length >= 2 && (s.isi?.pilihan || []).length <= 4;
    return s.bentuk === "BENAR_SALAH" && (s.isi?.pernyataan || []).length === 1;
  });
}

/** Huruf kartu → teks jawaban koreksi ("A".."D" untuk PG, "B"/"S" untuk benar/salah); null bila di luar pilihan. */
export function teksKartu(soal, huruf) {
  if (soal.bentuk === "BENAR_SALAH") return huruf === "A" ? "B" : huruf === "B" ? "S" : null;
  const i = "ABCD".indexOf(huruf);
  return i >= 0 && i < (soal.isi?.pilihan || []).length ? huruf : null;
}

/** Huruf kunci untuk ditampilkan (PG: indeks kunci; benar/salah: A = Benar, B = Salah). */
export function kunciKartu(soal) {
  const k = soal.kunci?.jawaban;
  if (soal.bentuk === "BENAR_SALAH") return Array.isArray(k) ? (k[0] ? "A" : "B") : null;
  return Number.isInteger(k) ? "ABCD"[k] : null;
}
