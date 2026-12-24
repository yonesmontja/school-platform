// Penanda kurikulum PBPM: aset (Manusia–Budaya–Alam) × STES (Sains–Teknologi–Entrepreneurship–Sosial).
// Kode sama dengan App\Support\StesAset di core-api. Rumus sekolah: aset + STES = abad-21.

export const STES = [
  { kode: "SAINS", label: "Sains", singkat: "S", ikon: "bi-search", warna: "#0d6efd", arti: "Mengamati dan menjelaskan" },
  { kode: "TEKNOLOGI", label: "Teknologi", singkat: "T", ikon: "bi-tools", warna: "#6f42c1", arti: "Membuat alat atau cara kerja" },
  { kode: "ENTREPRENEURSHIP", label: "Entrepreneurship", singkat: "E", ikon: "bi-shop", warna: "#fd7e14", arti: "Mengolah menjadi produk bernilai" },
  { kode: "SOSIAL", label: "Sosial", singkat: "So", ikon: "bi-people", warna: "#20c997", arti: "Hidup bersama, melayani, berkomunikasi" },
];

export const ASET = [
  { kode: "MANUSIA", label: "Manusia", ikon: "bi-person-heart", warna: "#d63384", arti: "Diri, keluarga, masyarakat" },
  { kode: "BUDAYA", label: "Budaya", ikon: "bi-feather", warna: "#b35c00", arti: "Adat, bahasa, kearifan dan karya budaya Papua" },
  { kode: "ALAM", label: "Alam", ikon: "bi-tree", warna: "#198754", arti: "Tanah, kebun, hutan, laut, hewan, tumbuhan" },
];

const urut = (daftar, sah) => sah.map((x) => x.kode).filter((k) => (daftar || []).includes(k));

/** Rapikan daftar kode (urutan baku, hanya kode sah). */
export const rapikanStes = (d) => urut(d, STES);
export const rapikanAset = (d) => urut(d, ASET);

export const labelStes = (kode) => STES.find((s) => s.kode === kode)?.label || kode;
export const labelAset = (kode) => ASET.find((a) => a.kode === kode)?.label || kode;

/** Teks ringkas "Sains, Sosial × Alam" untuk tabel & ekspor. */
export const teksPenanda = (stes, aset) => {
  const s = rapikanStes(stes).map(labelStes).join(", ");
  const a = rapikanAset(aset).map(labelAset).join(", ");
  return s || a ? `${s || "–"} × ${a || "–"}` : "";
};
