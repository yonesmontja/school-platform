// Spider web (peta tema PBPM) sebagai SVG murni: satu tema di tengah, cabang melingkar di sekelilingnya.
// Satu fungsi untuk layar, cetak/PDF, Word, dan PNG, jadi tampilannya selalu sama. Tata letak dihitung sendiri
// (radial di sepanjang elips) dan kanvas melebar otomatis bila cabang banyak, sehingga tidak pernah terpotong.

export const WARNA_CABANG = ["#206bc4", "#ae3ec9", "#0ca678", "#f76707", "#d63939", "#4263eb", "#1098ad", "#f59f00", "#74b816", "#d6336c", "#7048e8", "#495057"];

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Pecah teks menjadi baris berdasarkan jumlah huruf; kata yang terlalu panjang dipotong. */
export function bungkus(teks, maks, batasBaris = 6) {
  const kata = String(teks || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const baris = [];
  let kini = "";
  for (let k of kata) {
    while (k.length > maks) { if (kini) { baris.push(kini); kini = ""; } baris.push(k.slice(0, maks - 1) + "-"); k = k.slice(maks - 1); }
    if ((kini ? `${kini} ${k}` : k).length > maks) { baris.push(kini); kini = k; } else kini = kini ? `${kini} ${k}` : k;
  }
  if (kini) baris.push(kini);
  if (baris.length > batasBaris) { baris.length = batasBaris; baris[batasBaris - 1] = `${baris[batasBaris - 1].replace(/.{0,2}$/, "")}…`; }
  return baris;
}

/** Titik pada tepi persegi panjang (pusat cx,cy; setengah lebar/tinggi w,h) searah vektor dx,dy. */
function tepiKotak(cx, cy, w, h, dx, dy) {
  const s = Math.min(w / Math.abs(dx || 1e-9), h / Math.abs(dy || 1e-9));
  return [cx + dx * s, cy + dy * s];
}

/** Titik pada tepi elips (pusat cx,cy; jari-jari rx,ry) searah vektor dx,dy. */
function tepiElips(cx, cy, rx, ry, dx, dy) {
  const s = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry));
  return [cx + dx * s, cy + dy * s];
}

/**
 * @param {object} p
 * @param {string} p.judul       tema di tengah
 * @param {string} [p.kategori]  baris kecil di atas tema (mis. HOBI)
 * @param {string} [p.subjudul]  judul diagram di atas kanvas
 * @param {{judul: string, detail?: string}[]} p.cabang
 * @param {"elips"|"kotak"} [p.bentuk] elips untuk jaring mapel, kotak untuk jaring konsep
 * @returns {{svg: string, lebar: number, tinggi: number}}
 */
export function svgJaring({ judul, kategori, subjudul, cabang = [], bentuk = "elips", warnaTetap = null }) {
  // Ada layer di bawah cabang → tata letak melingkar bertingkat
  if (cabang.some((c) => (c.anak || []).length)) return svgBerlapis({ judul, kategori, subjudul, cabang, bentuk, warnaTetap });
  const n = cabang.length;
  const tambah = Math.max(0, n - 8);
  const W = 1200 + tambah * 80, H = 800 + tambah * 50;
  const atas = subjudul ? 56 : 16;
  const cx = W / 2, cy = atas + (H - atas) / 2;
  const nodeW = 236;
  const rx = W / 2 - nodeW / 2 - 24, ry = (H - atas) / 2 - 92;
  const pusatW = 150, pusatH = 62; // setengah ukuran kotak pusat
  const huruf = "font-family:'Segoe UI',Helvetica,Arial,sans-serif";

  const simpul = cabang.map((c, i) => {
    const sudut = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
    const x = cx + rx * Math.cos(sudut), y = cy + ry * Math.sin(sudut);
    const judulBaris = bungkus(c.judul, 24, 2);
    const detailBaris = bungkus(c.detail, bentuk === "elips" ? 30 : 32, bentuk === "elips" ? 4 : 6);
    const tinggiTeks = judulBaris.length * 19 + (detailBaris.length ? 6 + detailBaris.length * 16 : 0);
    const h = Math.max(bentuk === "elips" ? 76 : 64, tinggiTeks + (bentuk === "elips" ? 34 : 24));
    const w = bentuk === "elips" ? nodeW + 24 : nodeW;
    return { ...c, x, y, w, h, judulBaris, detailBaris, tinggiTeks, warna: warnaTetap || WARNA_CABANG[i % WARNA_CABANG.length] };
  });

  const panah = simpul.map((s) => {
    const dx = s.x - cx, dy = s.y - cy;
    const [x1, y1] = tepiKotak(cx, cy, pusatW, pusatH, dx, dy);
    const [x2, y2] = bentuk === "elips" ? tepiElips(s.x, s.y, s.w / 2 + 4, s.h / 2 + 4, -dx, -dy) : tepiKotak(s.x, s.y, s.w / 2 + 5, s.h / 2 + 5, -dx, -dy);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#4a78c2" stroke-width="3.5" marker-end="url(#ujung)"/>`;
  }).join("");

  const node = simpul.map((s) => {
    const kotak = bentuk === "elips"
      ? `<ellipse cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" rx="${s.w / 2}" ry="${s.h / 2}" fill="#ffffff" stroke="${s.warna}" stroke-width="3"/>`
      : `<rect x="${(s.x - s.w / 2).toFixed(1)}" y="${(s.y - s.h / 2).toFixed(1)}" width="${s.w}" height="${s.h}" rx="12" fill="#ffffff" stroke="${s.warna}" stroke-width="2.5"/>`
        + `<rect x="${(s.x - s.w / 2).toFixed(1)}" y="${(s.y - s.h / 2).toFixed(1)}" width="7" height="${s.h}" rx="3" fill="${s.warna}"/>`;
    let y = s.y - s.tinggiTeks / 2 + 14;
    const teks = s.judulBaris.map((b) => { const t = `<text x="${s.x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:16px;font-weight:700" fill="#111827">${esc(b)}</text>`; y += 19; return t; }).join("")
      + (s.detailBaris.length ? (y += 4, "") : "")
      + s.detailBaris.map((b) => { const t = `<text x="${s.x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:13.5px" fill="#374151">${esc(b)}</text>`; y += 16; return t; }).join("");
    return `<g>${kotak}${teks}</g>`;
  }).join("");

  const temaBaris = bungkus(judul || "Tema", 22, 2);
  let ty = cy - ((kategori ? 18 : 0) + temaBaris.length * 22) / 2 + 16;
  const pusat = `<rect x="${cx - pusatW}" y="${cy - pusatH}" width="${pusatW * 2}" height="${pusatH * 2}" rx="6" fill="#ffffff" stroke="#3b6db3" stroke-width="3"/>`
    + (kategori ? `<text x="${cx}" y="${ty.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:15px;font-weight:700;letter-spacing:1.5px" fill="#3b6db3">${esc(String(kategori).toUpperCase())}</text>` : "")
    + temaBaris.map((b) => { ty += kategori || b !== temaBaris[0] ? 22 : 0; return `<text x="${cx}" y="${ty.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:20px;font-weight:700" fill="#111827">${esc(b)}</text>`; }).join("");

  const kepala = subjudul ? `<text x="${cx}" y="34" text-anchor="middle" style="${huruf};font-size:22px;font-weight:700" fill="#111827">${esc(subjudul)}</text>` : "";
  const kosong = n ? "" : `<text x="${cx}" y="${cy + pusatH + 48}" text-anchor="middle" style="${huruf};font-size:15px" fill="#6b7280">Belum ada cabang. Tambahkan di daftar atau susun dengan AI.</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(subjudul || "Spider web")}: ${esc(judul)}">`
    + `<defs><marker id="ujung" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4a78c2"/></marker></defs>`
    + `<rect width="${W}" height="${H}" fill="#ffffff"/>${kepala}${panah}${pusat}${node}${kosong}</svg>`;
  return { svg, lebar: W, tinggi: H };
}

// Ukuran simpul per layer (layer 1 = cabang). Huruf: [judul, detail] px; kar: huruf per baris; baris: maks. baris detail.
const LAYER = {
  1: { w: 214, fJ: 15.5, fD: 12.5, karJ: 22, karD: 29, baris: 3 },
  2: { w: 178, fJ: 13.5, fD: 11.5, karJ: 22, karD: 28, baris: 2 },
  3: { w: 156, fJ: 12.5, fD: 11, karJ: 20, karD: 25, baris: 2 },
  4: { w: 142, fJ: 12, fD: 10.5, karJ: 19, karD: 23, baris: 1 },
};

/**
 * Spider web bertingkat: cabang (layer 1) melingkar di sekitar tema, anaknya di lingkar luar berikutnya dalam juring
 * induknya. Juring dibagi menurut jumlah daun sehingga cabang yang rimbun mendapat ruang lebih; jari-jari tiap lingkar
 * dihitung dari jarak sudut terkecil antarsimpul sehingga simpul tidak bertumpuk, dan kanvas melebar mengikutinya.
 */
function svgBerlapis({ judul, kategori, subjudul, cabang, bentuk, warnaTetap }) {
  const huruf = "font-family:'Segoe UI',Helvetica,Arial,sans-serif";
  const daun = (s) => ((s.anak || []).length ? s.anak.reduce((n, a) => n + daun(a), 0) : 1);
  const semua = []; // semua simpul: {layer, sudut, induk, warna, ...}
  const total = cabang.reduce((n, c) => n + daun(c), 0) || 1;
  const sebar = (daftar, layer, a0, a1, induk, warnaInduk) => {
    const jumlah = daftar.reduce((n, s) => n + daun(s), 0) || 1;
    let a = a0;
    daftar.forEach((s, i) => {
      const lebar = ((a1 - a0) * daun(s)) / jumlah;
      const warna = warnaInduk || warnaTetap || WARNA_CABANG[i % WARNA_CABANG.length];
      const L = LAYER[Math.min(layer, 4)];
      const judulBaris = bungkus(s.judul, L.karJ, 2);
      const detailBaris = bungkus(s.detail, L.karD, L.baris);
      const tinggiTeks = judulBaris.length * (L.fJ + 3) + (detailBaris.length ? 4 + detailBaris.length * (L.fD + 3) : 0);
      const simpul = { ...s, layer, sudut: a + lebar / 2, induk, warna, judulBaris, detailBaris, tinggiTeks,
        w: layer === 1 && bentuk === "elips" ? L.w + 22 : L.w, h: Math.max(layer === 1 ? 58 : 38, tinggiTeks + (layer === 1 ? 26 : 16)) };
      semua.push(simpul);
      sebar(s.anak || [], layer + 1, a, a + lebar, simpul, warna);
      a += lebar;
    });
  };
  // Cabang pertama tepat di atas tema
  const awal = -Math.PI / 2 - (Math.PI * daun(cabang[0] || {})) / total;
  sebar(cabang, 1, awal, awal + 2 * Math.PI, null, null);

  // Jari-jari tiap layer: cukup jauh dari layer dalam & cukup lebar untuk simpul terpadat di layer itu
  const maksLayer = Math.max(...semua.map((s) => s.layer));
  const r = [0];
  for (let L = 1; L <= maksLayer; L++) {
    const di = semua.filter((s) => s.layer === L).sort((a, b) => a.sudut - b.sudut);
    // Dua simpul bersebelahan (selisih sudut d) di lingkar r berjarak tali busur 2r·sin(d/2) searah garis singgung.
    // Kotak tidak bertumpuk bila jarak mendatar ≥ rata-rata lebar ATAU jarak tegak ≥ rata-rata tinggi.
    let perlu = 0;
    if (di.length > 1) di.forEach((s, i) => {
      const b = di[(i + 1) % di.length];
      const d = i === di.length - 1 ? b.sudut + 2 * Math.PI - s.sudut : b.sudut - s.sudut;
      const tengah = s.sudut + d / 2;
      const lebar = (s.w + b.w) / 2 + 10, tinggi = (s.h + b.h) / 2 + 8;
      const tali = Math.min(lebar / Math.max(0.05, Math.abs(Math.sin(tengah))), tinggi / Math.max(0.05, Math.abs(Math.cos(tengah))));
      perlu = Math.max(perlu, tali / (2 * Math.max(0.01, Math.sin(Math.min(Math.PI, d) / 2))));
    });
    const dekat = L === 1 ? 150 + 62 + Math.max(...di.map((s) => s.h)) / 2 + 70 : r[L - 1] + (LAYER[L - 1].w + LAYER[Math.min(L, 4)].w) / 2 + 24; // di sisi kiri/kanan simpul berjajar mendatar
    r[L] = Math.min(3200, Math.max(L === 1 ? 300 : 0, dekat, perlu));
  }
  const R = r[maksLayer];
  const tepiX = Math.max(...semua.filter((s) => s.layer === maksLayer).map((s) => s.w)) / 2 + 28;
  const tepiY = Math.max(...semua.filter((s) => s.layer === maksLayer).map((s) => s.h)) / 2 + 28;
  const atas = subjudul ? 56 : 16;
  const W = Math.round(2 * (R + tepiX)), H = Math.round(2 * (R + tepiY) + atas);
  const cx = W / 2, cy = atas + (H - atas) / 2;
  semua.forEach((s) => { s.x = cx + r[s.layer] * Math.cos(s.sudut); s.y = cy + r[s.layer] * Math.sin(s.sudut); });

  const pusatW = 150, pusatH = 62;
  const elips = (s) => s.layer === 1 && bentuk === "elips";
  const ujung = (s, dx, dy) => (elips(s) ? tepiElips(s.x, s.y, s.w / 2 + 3, s.h / 2 + 3, dx, dy) : tepiKotak(s.x, s.y, s.w / 2 + 3, s.h / 2 + 3, dx, dy));
  const garis = semua.map((s) => {
    const [px, py, pw, ph] = s.induk ? [s.induk.x, s.induk.y] : [cx, cy, pusatW, pusatH];
    const dx = s.x - px, dy = s.y - py;
    const [x1, y1] = s.induk ? ujung(s.induk, dx, dy) : tepiKotak(cx, cy, pw, ph, dx, dy);
    const [x2, y2] = ujung(s, -dx, -dy);
    const tebal = [0, 3.2, 2.2, 1.7, 1.4][Math.min(s.layer, 4)];
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${s.layer === 1 ? "#4a78c2" : s.warna}" stroke-opacity="${s.layer === 1 ? 1 : 0.75}" stroke-width="${tebal}"${s.layer === 1 ? ' marker-end="url(#ujung)"' : ""}/>`;
  }).join("");

  const node = semua.map((s) => {
    const L = LAYER[Math.min(s.layer, 4)];
    const x = s.x.toFixed(1), y0 = (s.y - s.h / 2).toFixed(1), x0 = (s.x - s.w / 2).toFixed(1);
    const kotak = elips(s)
      ? `<ellipse cx="${x}" cy="${s.y.toFixed(1)}" rx="${s.w / 2}" ry="${s.h / 2}" fill="#ffffff" stroke="${s.warna}" stroke-width="3"/>`
      : s.layer === 1
        ? `<rect x="${x0}" y="${y0}" width="${s.w}" height="${s.h}" rx="12" fill="#ffffff" stroke="${s.warna}" stroke-width="2.5"/><rect x="${x0}" y="${y0}" width="7" height="${s.h}" rx="3" fill="${s.warna}"/>`
        : `<rect x="${x0}" y="${y0}" width="${s.w}" height="${s.h}" rx="9" fill="${s.warna}" fill-opacity="${s.layer === 2 ? 0.13 : 0.07}" stroke="${s.warna}" stroke-width="${s.layer === 2 ? 1.6 : 1.2}"/>`;
    let y = s.y - s.tinggiTeks / 2 + L.fJ - 2;
    const teks = s.judulBaris.map((b) => { const t = `<text x="${x}" y="${y.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:${L.fJ}px;font-weight:700" fill="#111827">${esc(b)}</text>`; y += L.fJ + 3; return t; }).join("")
      + (s.detailBaris.length ? (y += 4, "") : "")
      + s.detailBaris.map((b) => { const t = `<text x="${x}" y="${y.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:${L.fD}px" fill="#374151">${esc(b)}</text>`; y += L.fD + 3; return t; }).join("");
    return `<g data-layer="${s.layer}">${kotak}${teks}</g>`;
  }).join("");

  const temaBaris = bungkus(judul || "Tema", 22, 2);
  let ty = cy - ((kategori ? 18 : 0) + temaBaris.length * 22) / 2 + 16;
  const pusat = `<rect x="${cx - pusatW}" y="${cy - pusatH}" width="${pusatW * 2}" height="${pusatH * 2}" rx="6" fill="#ffffff" stroke="#3b6db3" stroke-width="3"/>`
    + (kategori ? `<text x="${cx}" y="${ty.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:15px;font-weight:700;letter-spacing:1.5px" fill="#3b6db3">${esc(String(kategori).toUpperCase())}</text>` : "")
    + temaBaris.map((b) => { ty += kategori || b !== temaBaris[0] ? 22 : 0; return `<text x="${cx}" y="${ty.toFixed(1)}" text-anchor="middle" style="${huruf};font-size:20px;font-weight:700" fill="#111827">${esc(b)}</text>`; }).join("");
  const kepala = subjudul ? `<text x="${cx}" y="34" text-anchor="middle" style="${huruf};font-size:22px;font-weight:700" fill="#111827">${esc(subjudul)}</text>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(subjudul || "Spider web")}: ${esc(judul)} (${maksLayer} layer)">`
    + `<defs><marker id="ujung" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4a78c2"/></marker></defs>`
    + `<rect width="${W}" height="${H}" fill="#ffffff"/>${kepala}${garis}${pusat}${node}</svg>`;
  return { svg, lebar: W, tinggi: H };
}

/** Simpul pohon peta tema → simpul diagram {judul, detail, anak}, dipotong sampai layer `sampai` (cabang = 1). */
const keDiagram = (daftar = [], sampai, layer) => (layer > sampai ? [] : daftar.map((s) => ({ judul: s.label, detail: s.detail, anak: keDiagram(s.anak, sampai, layer + 1) })));

/**
 * Dua diagram peta tema: jaring mata pelajaran (dengan kalibrasi) dan jaring konsep, beserta layer di bawah cabang.
 * opsi.sampai: tampilkan sampai layer n (bawaan semua); opsi.fokusMapel / fokusKonsep: id cabang → cabang itu menjadi
 * pusat dan anaknya melingkar di sekelilingnya.
 */
export function diagramPeta(peta, opsi = {}) {
  const sampai = opsi.sampai || 4;
  const buat = (daftar, jenis, fokus) => {
    const judulCabang = (c) => (jenis === "mapel" ? c.nama : c.label);
    const detailCabang = (c) => (jenis === "mapel" ? c.kalibrasi : c.detail);
    const subjudul = jenis === "mapel" ? "Spider Web Mata Pelajaran" : "Spider Web Konsep";
    const i = fokus ? daftar.findIndex((c) => c.id === fokus) : -1;
    if (i >= 0) {
      const c = daftar[i];
      return svgJaring({ judul: judulCabang(c), kategori: peta.judul, subjudul: `${subjudul}: ${judulCabang(c)}`, bentuk: "kotak",
        warnaTetap: WARNA_CABANG[i % WARNA_CABANG.length], cabang: keDiagram(c.anak, sampai, 2) });
    }
    return svgJaring({ judul: peta.judul, kategori: peta.jaring?.kategori, subjudul, bentuk: jenis === "mapel" ? "elips" : "kotak",
      cabang: daftar.map((c) => ({ judul: judulCabang(c), detail: detailCabang(c), anak: keDiagram(c.anak, sampai, 2) })) });
  };
  return {
    mapel: buat(peta.jaring?.mapel || [], "mapel", opsi.fokusMapel),
    konsep: buat(peta.jaring?.konsep || [], "konsep", opsi.fokusKonsep),
  };
}

/** SVG → data URL PNG (latar putih), skala 2× agar tajam saat dicetak. */
export function svgKePng({ svg, lebar, tinggi }, skala = 2) {
  return new Promise((ok, gagal) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = () => {
      const kanvas = document.createElement("canvas");
      kanvas.width = Math.round(lebar * skala);
      kanvas.height = Math.round(tinggi * skala);
      const ctx = kanvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, kanvas.width, kanvas.height);
      ctx.drawImage(img, 0, 0, kanvas.width, kanvas.height);
      URL.revokeObjectURL(url);
      ok(kanvas.toDataURL("image/png"));
    };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error("Diagram tidak bisa diubah menjadi gambar.")); };
    img.src = url;
  });
}
