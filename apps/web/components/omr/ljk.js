// Lembar Jawaban Komputer (LJK) bulatan SAPrapor: tata letak (mm, A4 tegak), penggambar (jsPDF atau canvas), dan pembaca
// bulatan dari foto/kamera yang berjalan seluruhnya di peramban (tanpa internet, tanpa pustaka tambahan).
// Pembacaan: ambang adaptif → komponen terhubung → empat penanda sudut → homografi → periksa penanda arah → sampel bulatan.

export const A4 = { w: 210, h: 297 };
const PENANDA = 8; // sisi penanda sudut (mm)
const POJOK = [[10, 10], [192, 10], [192, 279], [10, 279]]; // pojok kiri-atas tiap penanda
export const PUSAT_PENANDA = POJOK.map(([x, y]) => [x + PENANDA / 2, y + PENANDA / 2]); // TL, TR, BR, BL
const ARAH = { x: 22, y: 12, s: 4 }; // penanda arah (kotak kecil di kanan penanda kiri-atas)
const PUSAT_ARAH = [ARAH.x + ARAH.s / 2, ARAH.y + ARAH.s / 2];
const R_BULAT = 2.6;
const ID = { y: [52, 60], x0: 120, dx: 7.5, label: ["Puluhan", "Satuan"] };
const JAWAB = { y0: 76, dy: 6.8, yMaks: 272, kolom: [18, 82, 146], dxLabel: 12, dx: 7 };
const HURUF = ["A", "B", "C", "D", "E"];

/** Butir yang bisa dijawab dengan bulatan: PG & PG kompleks (≤ 5 pilihan) dan benar/salah (satu baris per pernyataan). */
export function susunTata(butir) {
  const baris = [];
  const dilewati = [];
  (butir || []).forEach((b, i) => {
    const nomor = i + 1;
    const s = b.soal || {};
    const n = (s.isi?.pilihan || []).length;
    if ((s.bentuk === "PG" || s.bentuk === "PG_KOMPLEKS") && n >= 2 && n <= 5) baris.push({ idButir: b.id, nomor, label: String(nomor), bentuk: s.bentuk, opsi: HURUF.slice(0, n) });
    else if (s.bentuk === "BENAR_SALAH" && (s.isi?.pernyataan || []).length) (s.isi.pernyataan).forEach((_, j) => baris.push({ idButir: b.id, nomor, label: `${nomor}${String.fromCharCode(97 + j)}`, bentuk: "BENAR_SALAH", sub: j, opsi: ["B", "S"] }));
    else dilewati.push(nomor);
  });
  const perKolom = Math.floor((JAWAB.yMaks - JAWAB.y0) / JAWAB.dy) + 1;
  baris.forEach((r, i) => {
    const k = Math.floor(i / perKolom);
    r.kolom = k;
    r.y = JAWAB.y0 + (i % perKolom) * JAWAB.dy;
    r.xLabel = JAWAB.kolom[k] ?? -99;
    r.x = r.opsi.map((_, j) => (JAWAB.kolom[k] ?? -99) + JAWAB.dxLabel + j * JAWAB.dx);
  });
  return { baris, dilewati, muat: baris.length <= perKolom * JAWAB.kolom.length, maks: perKolom * JAWAB.kolom.length };
}

/**
 * Gambar satu LJK. alat: { kotak(x,y,w,h), bulat(x,y,r,isi), teks(s,x,y,ukuran,{tebal,rata}) } dalam mm.
 * info: { sekolah, judul, nama, kelas, nomor (nomor urut 1-99 atau null untuk lembar kosong), terisi: {label: huruf} (untuk uji) }
 */
export function gambarLjk(alat, tata, info = {}) {
  POJOK.forEach(([x, y]) => alat.kotak(x, y, PENANDA, PENANDA));
  alat.kotak(ARAH.x, ARAH.y, ARAH.s, ARAH.s);
  alat.teks(String(info.sekolah || "").toUpperCase(), 105, 16, 11, { tebal: true, rata: "center" });
  alat.teks("LEMBAR JAWABAN · SAPrapor", 105, 21, 8.5, { rata: "center" });
  alat.teks(String(info.judul || ""), 14, 30, 10, { tebal: true });
  alat.teks(`Nama  : ${info.nama || "...................................................."}`, 14, 38, 9.5);
  alat.teks(`Kelas : ${info.kelas || "................"}`, 14, 45, 9.5);
  alat.teks(info.nomor ? `No. urut: ${info.nomor}` : "No. urut: hitamkan dua angka", 14, 52, 9.5);
  alat.teks("Hitamkan bulatan sampai penuh dengan pensil 2B atau pulpen hitam. Jangan melipat lembar ini.", 14, 60, 7.5);
  const pul = info.nomor ? Math.floor(info.nomor / 10) % 10 : null, sat = info.nomor ? info.nomor % 10 : null;
  ID.y.forEach((y, r) => {
    alat.teks(ID.label[r], ID.x0 - 4, y + 1.2, 7.5, { rata: "right" });
    for (let d = 0; d < 10; d++) {
      const x = ID.x0 + d * ID.dx;
      const isi = (r === 0 ? pul : sat) === d;
      alat.bulat(x, y, R_BULAT, isi);
      if (!isi) alat.teks(String(d), x, y + 1, 6.5, { rata: "center" });
    }
  });
  alat.teks("No. urut", ID.x0 + 4.5 * ID.dx, ID.y[0] - 5, 7.5, { rata: "center", tebal: true });
  tata.baris.forEach((b) => {
    alat.teks(b.label, b.xLabel + 7, b.y + 1.2, 8, { rata: "right", tebal: true });
    b.opsi.forEach((o, j) => {
      const isi = info.terisi?.[b.label]?.includes(o);
      alat.bulat(b.x[j], b.y, R_BULAT, isi);
      if (!isi) alat.teks(o, b.x[j], b.y + 1, 6.5, { rata: "center" });
    });
  });
}

/** Alat gambar untuk canvas (skala px per mm). */
export function alatCanvas(ctx, skala) {
  return {
    kotak: (x, y, w, h) => { ctx.fillStyle = "#000"; ctx.fillRect(x * skala, y * skala, w * skala, h * skala); },
    bulat: (x, y, r, isi) => {
      ctx.beginPath(); ctx.arc(x * skala, y * skala, r * skala, 0, Math.PI * 2);
      if (isi) { ctx.fillStyle = "#111"; ctx.fill(); } else { ctx.strokeStyle = "#555"; ctx.lineWidth = Math.max(1, 0.25 * skala); ctx.stroke(); }
    },
    teks: (s, x, y, ukuran, { tebal = false, rata = "left", sudut = 0 } = {}) => {
      ctx.save(); ctx.translate(x * skala, y * skala); if (sudut) ctx.rotate((-sudut * Math.PI) / 180);
      ctx.fillStyle = "#222"; ctx.font = `${tebal ? "bold " : ""}${ukuran * 0.3528 * skala}px Arial`; ctx.textAlign = rata; ctx.fillText(s, 0, 0);
      ctx.restore();
    },
    garis: (x1, y1, x2, y2) => { ctx.strokeStyle = "#999"; ctx.lineWidth = Math.max(1, 0.2 * skala); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(x1 * skala, y1 * skala); ctx.lineTo(x2 * skala, y2 * skala); ctx.stroke(); ctx.setLineDash([]); },
  };
}

/** Alat gambar untuk jsPDF (satuan mm). */
export function alatPdf(doc) {
  return {
    kotak: (x, y, w, h) => { doc.setFillColor(0, 0, 0); doc.rect(x, y, w, h, "F"); },
    bulat: (x, y, r, isi) => { doc.setLineWidth(0.25); doc.setDrawColor(90, 90, 90); if (isi) { doc.setFillColor(15, 15, 15); doc.circle(x, y, r, "FD"); } else doc.circle(x, y, r, "S"); },
    teks: (s, x, y, ukuran, { tebal = false, rata = "left", sudut = 0 } = {}) => { doc.setFont("helvetica", tebal ? "bold" : "normal").setFontSize(ukuran).setTextColor(30, 30, 30); doc.text(String(s), x, y, sudut ? { angle: sudut } : { align: rata }); },
    garis: (x1, y1, x2, y2) => { doc.setLineDashPattern([2, 2], 0); doc.setLineWidth(0.2); doc.setDrawColor(150, 150, 150); doc.line(x1, y1, x2, y2); doc.setLineDashPattern([], 0); },
  };
}

// ============================== PEMBACA ==============================
export function homografi(src, dst) {
  // 8 persamaan: u = (a x + b y + c) / (g x + h y + 1), v = (d x + e y + f) / (g x + h y + 1)
  const A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let c = 0; c < 8; c++) { // eliminasi Gauss dengan pivot
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      B[r] -= f * B[c];
    }
  }
  const h = B.map((b, i) => b / A[i][i]);
  return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
}

/** Skala abu-abu + ambang adaptif (Bradley): piksel gelap bila lebih gelap `rasio` dari rata-rata jendela sekitarnya. */
export function petaGelap(img, rasio = 0.8) {
  const { width: W, height: H, data } = img;
  const n = W * H;
  const g = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  // Ambang adaptif (Bradley): gelap bila lebih gelap 20% dari rata-rata jendela sekitarnya
  const ii = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += g[y * W + x]; ii[(y + 1) * (W + 1) + x + 1] = ii[y * (W + 1) + x + 1] + s; } }
  const rw = Math.max(8, Math.round(Math.max(W, H) / 16));
  const gelap = new Uint8Array(n);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - rw), y1 = Math.min(H - 1, y + rw);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - rw), x1 = Math.min(W - 1, x + rw);
      const luas = (x1 - x0 + 1) * (y1 - y0 + 1);
      const jml = ii[(y1 + 1) * (W + 1) + x1 + 1] - ii[y0 * (W + 1) + x1 + 1] - ii[(y1 + 1) * (W + 1) + x0] + ii[y0 * (W + 1) + x0];
      gelap[y * W + x] = g[y * W + x] * luas < jml * rasio && g[y * W + x] < 170 ? 1 : 0;
    }
  }
  return { W, H, g, gelap };
}

/**
 * Baca LJK dari ImageData (sebaiknya sisi terpanjang ±1000-1400 px). Mengembalikan
 * { ok, alasan?, nomor, jawaban: {idButir: teks}, baris: [{label, nilai: [kegelapan], pilih}], peringatan: [], sudut }.
 */
export function bacaLjk(img, tata) {
  const { W, H, gelap } = petaGelap(img);
  const n = W * H;
  // Komponen terhubung gelap → kandidat penanda (persegi, padat)
  const label = new Int32Array(n);
  const tumpuk = new Int32Array(n);
  const kandidat = [];
  let id = 0;
  for (let s = 0; s < n; s++) {
    if (!gelap[s] || label[s]) continue;
    id++;
    let top = 0; tumpuk[top++] = s; label[s] = id;
    let jumlah = 0, minX = W, minY = H, maxX = 0, maxY = 0, sx = 0, sy = 0;
    while (top) {
      const p = tumpuk[--top];
      const px = p % W, py = (p - px) / W;
      jumlah++; sx += px; sy += py;
      if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py;
      if (px > 0 && gelap[p - 1] && !label[p - 1]) { label[p - 1] = id; tumpuk[top++] = p - 1; }
      if (px < W - 1 && gelap[p + 1] && !label[p + 1]) { label[p + 1] = id; tumpuk[top++] = p + 1; }
      if (py > 0 && gelap[p - W] && !label[p - W]) { label[p - W] = id; tumpuk[top++] = p - W; }
      if (py < H - 1 && gelap[p + W] && !label[p + W]) { label[p + W] = id; tumpuk[top++] = p + W; }
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    if (jumlah < n * 0.00008 || jumlah > n * 0.03) continue;
    if (w / h < 0.55 || w / h > 1.8 || jumlah / (w * h) < 0.65) continue;
    kandidat.push({ x: sx / jumlah, y: sy / jumlah, luas: jumlah });
  }
  if (kandidat.length < 4) return { ok: false, alasan: "Empat penanda sudut belum terlihat. Pastikan seluruh lembar masuk bingkai dan cukup terang." };
  // Pilih kandidat paling ekstrem ke tiap pojok gambar (di antara yang berukuran sebanding dengan yang terbesar)
  const besar = Math.max(...kandidat.map((k) => k.luas));
  const layak = kandidat.filter((k) => k.luas >= besar * 0.25);
  const skor = [(k) => k.x + k.y, (k) => (W - k.x) + k.y, (k) => (W - k.x) + (H - k.y), (k) => k.x + (H - k.y)];
  const sudut = skor.map((f) => layak.reduce((a, b) => (f(b) < f(a) ? b : a)));
  if (new Set(sudut).size < 4) return { ok: false, alasan: "Penanda sudut tidak lengkap. Foto seluruh lembar dari atas." };
  // Sampel kegelapan pada titik lembar (mm) dengan pemetaan m
  const sampel = (m, x, y, r) => {
    const [u, v] = m(x, y), [u2, v2] = m(x + r, y);
    const rp = Math.max(1.5, Math.hypot(u2 - u, v2 - v) * 0.7);
    let t = 0, d = 0;
    for (let yy = Math.round(v - rp); yy <= Math.round(v + rp); yy++) for (let xx = Math.round(u - rp); xx <= Math.round(u + rp); xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H || (xx - u) ** 2 + (yy - v) ** 2 > rp * rp) continue;
      t++; d += gelap[yy * W + xx];
    }
    return t ? d / t : 0;
  };
  const titik = sudut.map((k) => [k.x, k.y]);
  let m = homografi(PUSAT_PENANDA, titik);
  if (!m || sampel(m, ...PUSAT_ARAH, 1.6) < 0.5) {
    // Lembar terbalik: tukar pojok berseberangan
    const m2 = homografi(PUSAT_PENANDA, [titik[2], titik[3], titik[0], titik[1]]);
    if (m2 && sampel(m2, ...PUSAT_ARAH, 1.6) >= 0.5) m = m2;
    else return { ok: false, alasan: "Penanda arah tidak terbaca. Pastikan lembar tidak terpotong atau tertutup." };
  }
  const putuskan = (nilai, banyak) => {
    const urut = nilai.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    const isi = urut.filter(([v]) => v >= 0.45).map(([, i]) => i).sort((a, b) => a - b);
    if (banyak) return { pilih: isi, ganda: false };
    if (!isi.length) return { pilih: [], ganda: false };
    if (isi.length === 1 || urut[0][0] - urut[1][0] > 0.3) return { pilih: [urut[0][1]], ganda: false };
    return { pilih: [], ganda: true };
  };
  const peringatan = [];
  const digit = ID.y.map((y, r) => {
    const v = Array.from({ length: 10 }, (_, d) => sampel(m, ID.x0 + d * ID.dx, y, R_BULAT));
    const p = putuskan(v, false);
    if (p.ganda) peringatan.push(`${ID.label[r]} no. urut terhitam lebih dari satu`);
    return p.pilih.length ? p.pilih[0] : null;
  });
  const nomor = digit[0] != null && digit[1] != null ? digit[0] * 10 + digit[1] : null;
  if (nomor == null || nomor === 0) return { ok: false, alasan: "Nomor urut siswa belum terbaca.", peringatan };
  const hasilBaris = tata.baris.map((b) => {
    const nilai = b.x.map((x) => sampel(m, x, b.y, R_BULAT));
    const p = putuskan(nilai, b.bentuk === "PG_KOMPLEKS");
    if (p.ganda) peringatan.push(`Nomor ${b.label}: lebih dari satu bulatan terhitam`);
    return { label: b.label, idButir: b.idButir, bentuk: b.bentuk, sub: b.sub, nilai, pilih: p.pilih.map((i) => b.opsi[i]) };
  });
  // Gabung per butir: PG = satu huruf, PG kompleks = beberapa huruf, benar/salah = B/S per pernyataan ("?" bila kosong)
  const jawaban = {};
  hasilBaris.forEach((r) => {
    if (r.bentuk === "BENAR_SALAH") {
      const t = (jawaban[r.idButir] || "").split("");
      t[r.sub] = r.pilih[0] || "?";
      jawaban[r.idButir] = Array.from(t, (c) => c || "?").join("");
    } else jawaban[r.idButir] = r.pilih.join("");
  });
  return { ok: true, nomor, jawaban, baris: hasilBaris, peringatan, sudut: titik };
}
