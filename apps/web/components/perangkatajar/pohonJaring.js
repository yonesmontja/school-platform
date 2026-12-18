// Spider web berlapis: operasi pohon murni untuk anak bertingkat sebuah cabang (layer 2..MAKS_LAYER; cabang = layer 1).
// Simpul: {id, label, detail, tp? (hanya pohon mapel), anak: []}. Alamat simpul = path indeks dari daftar anak cabang,
// mis. [0, 2] = anak ke-3 dari sub-cabang pertama (layer 3). Batas sama dengan server (PetaTema::MAKS_*).

export const MAKS_LAYER = 4;
export const MAKS_ANAK = 8;
export const MAKS_SIMPUL = 200;

export const idSimpul = () => Math.random().toString(36).slice(2, 10);
export const simpulBaru = (label = "") => ({ id: idSimpul(), label, detail: "", anak: [] });

/** Kedalaman daftar (kosong = 0, simpul tanpa anak = 1). */
export const kedalaman = (daftar = []) => (daftar.length ? 1 + Math.max(...daftar.map((s) => kedalaman(s.anak || []))) : 0);

/** Jumlah simpul di daftar beserta seluruh keturunannya. */
export const hitungSimpul = (daftar = []) => daftar.reduce((n, s) => n + 1 + hitungSimpul(s.anak || []), 0);

/** Jumlah simpul satu spider web: cabang + semua layer di bawahnya. */
export const totalSimpul = (cabang = []) => cabang.length + cabang.reduce((n, c) => n + hitungSimpul(c.anak || []), 0);

/** Layer tertinggi di bawah tema (cabang = 1). */
export const layerJaring = (cabang = []) => (cabang.length ? 1 + Math.max(0, ...cabang.map((c) => kedalaman(c.anak || []))) : 0);

/** Simpul di alamat path. */
export const ambil = (daftar, path) => path.reduce((d, i, k) => (k === path.length - 1 ? d[i] : d[i].anak), daftar);

/** Ganti daftar anak di alamat path ([] = daftar akar) lewat fn(daftar) → daftar baru. */
function ubahDaftar(daftar, path, fn) {
  if (!path.length) return fn(daftar);
  const [i, ...sisa] = path;
  return daftar.map((s, j) => (j === i ? { ...s, anak: ubahDaftar(s.anak || [], sisa, fn) } : s));
}

/** Ubah simpul di path dengan patch (objek) atau fn(simpul). */
export const ubahSimpul = (daftar, path, patch) =>
  ubahDaftar(daftar, path.slice(0, -1), (d) => d.map((s, j) => (j === path.at(-1) ? (typeof patch === "function" ? patch(s) : { ...s, ...patch }) : s)));

/** Tambah anak baru di bawah simpul path ([] = sub-cabang langsung di bawah cabang). */
export const tambahAnak = (daftar, path, simpul = simpulBaru()) => ubahDaftar(daftar, path, (d) => [...d, simpul]);

export const hapusSimpul = (daftar, path) => ubahDaftar(daftar, path.slice(0, -1), (d) => d.filter((_, j) => j !== path.at(-1)));

/** Geser simpul naik (-1) / turun (+1) di antara saudaranya. */
export const geserSimpul = (daftar, path, arah) => ubahDaftar(daftar, path.slice(0, -1), (d) => {
  const i = path.at(-1), j = i + arah;
  if (j < 0 || j >= d.length) return d;
  const baru = [...d];
  [baru[i], baru[j]] = [baru[j], baru[i]];
  return baru;
});

/** Layer simpul di path (sub-cabang langsung = 2). */
export const layerDi = (path) => path.length + 1;

/** Bisakah simpul di path menerima anak baru? */
export function bisaTambahAnak(daftar, path, total) {
  if (total >= MAKS_SIMPUL) return false;
  if (!path.length) return daftar.length < MAKS_ANAK;
  return layerDi(path) < MAKS_LAYER && (ambil(daftar, path).anak || []).length < MAKS_ANAK;
}

/** Turun tingkat: simpul menjadi anak terakhir saudara di atasnya. */
export function bisaTurun(daftar, path) {
  if (path.at(-1) === 0) return false;
  const kakak = ambil(daftar, [...path.slice(0, -1), path.at(-1) - 1]);
  const s = ambil(daftar, path);
  // Simpul pindah ke layer+1; keturunannya ikut turun satu layer
  return (kakak.anak || []).length < MAKS_ANAK && layerDi(path) + 1 + kedalaman(s.anak || []) <= MAKS_LAYER;
}
export function turunTingkat(daftar, path) {
  if (!bisaTurun(daftar, path)) return daftar;
  const s = ambil(daftar, path);
  const kakakPath = [...path.slice(0, -1), path.at(-1) - 1];
  return tambahAnak(hapusSimpul(daftar, path), kakakPath, s);
}

/** Naik tingkat: simpul pindah tepat setelah induknya (tidak bisa naik menjadi cabang layer 1). */
export function bisaNaik(daftar, path) {
  if (path.length < 2) return false;
  const tujuan = path.length === 2 ? daftar : ambil(daftar, path.slice(0, -2)).anak || [];
  return tujuan.length < MAKS_ANAK;
}
export function naikTingkat(daftar, path) {
  if (!bisaNaik(daftar, path)) return daftar;
  const s = ambil(daftar, path);
  const induk = path.slice(0, -1);
  const tanpa = hapusSimpul(daftar, path);
  return ubahDaftar(tanpa, induk.slice(0, -1), (d) => [...d.slice(0, induk.at(-1) + 1), s, ...d.slice(induk.at(-1) + 1)]);
}

/** Buang TP simpul yang tidak lagi tertaut ke cabangnya. */
export const pangkasTp = (daftar = [], tpSah = []) =>
  daftar.map((s) => ({ ...s, ...(s.tp ? { tp: s.tp.filter((t) => tpSah.includes(t)) } : {}), anak: pangkasTp(s.anak || [], tpSah) }));

/** Batasi pohon sampai layer tertentu (untuk tampilan "sampai layer n"); layer cabang = 1. */
export const potongLayer = (daftar = [], sampai, layer = 2) =>
  layer > sampai ? [] : daftar.map((s) => ({ ...s, anak: potongLayer(s.anak || [], sampai, layer + 1) }));

/** Kerangka bernomor (1.1, 1.1.1 …) untuk dokumen: [{nomor, layer, label, detail, tp}] */
export function kerangkaBernomor(daftar = [], awalan = "", layer = 2) {
  return daftar.flatMap((s, i) => {
    const nomor = `${awalan}${i + 1}`;
    return [{ nomor, layer, label: s.label, detail: s.detail, tp: s.tp || [] }, ...kerangkaBernomor(s.anak || [], `${nomor}.`, layer + 1)];
  });
}
