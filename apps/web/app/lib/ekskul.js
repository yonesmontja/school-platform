import { API_URL } from "@/app/lib/config";

// Ekstrakurikuler: label, jadwal, kehadiran, usulan predikat, dan draf keterangan rapor (tanpa AI, bisa diubah pembina).

export const HARI = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
export const PREDIKAT = { SB: "Sangat Baik", B: "Baik", C: "Cukup", K: "Kurang" };
export const STATUS_HADIR = [
  { k: "H", label: "Hadir", warna: "success" },
  { k: "S", label: "Sakit", warna: "info" },
  { k: "I", label: "Izin", warna: "warning" },
  { k: "A", label: "Alpa", warna: "danger" },
];

export const labelPredikat = (k) => PREDIKAT[k] || "-";

/** "Jumat, 14.00–15.30 · Lapangan" */
export function teksJadwal(e) {
  const jam = e?.jam_mulai ? `${e.jam_mulai.replace(":", ".")}${e.jam_selesai ? `–${e.jam_selesai.replace(":", ".")}` : ""}` : "";
  const waktu = [HARI[e?.hari] || "", jam].filter(Boolean).join(", ");
  return [waktu, e?.tempat].filter(Boolean).join(" · ") || "Jadwal belum diatur";
}

/** "Kelas 1–3", "Kelas 4, 6", atau "Semua kelas". */
export function teksTingkat(tingkat) {
  const t = [...(tingkat || [])].map(Number).sort((a, b) => a - b);
  if (!t.length) return "Semua kelas";
  const berurut = t.every((v, i) => i === 0 || v === t[i - 1] + 1);
  return `Kelas ${berurut && t.length > 2 ? `${t[0]}–${t[t.length - 1]}` : t.join(", ")}`;
}

/** Persen hadir dari rekap {H,S,I,A,total}; null bila belum ada pertemuan tercatat. */
export const persenHadir = (r) => (r?.total ? Math.round((100 * (r.H || 0)) / r.total) : null);

/** Usulan predikat dari kehadiran: ≥ 90% SB, ≥ 75% B, ≥ 60% C, selebihnya K. */
export function usulPredikat(rekap) {
  const p = persenHadir(rekap);
  if (p === null) return "";
  return p >= 90 ? "SB" : p >= 75 ? "B" : p >= 60 ? "C" : "K";
}

const RAGAM = {
  SB: (n) => `Sangat aktif dan bersemangat mengikuti kegiatan ${n}`,
  B: (n) => `Aktif mengikuti kegiatan ${n} dengan baik`,
  C: (n) => `Cukup aktif mengikuti kegiatan ${n}; perlu meningkatkan keterlibatan`,
  K: (n) => `Perlu bimbingan dan motivasi agar lebih aktif mengikuti kegiatan ${n}`,
};

/**
 * Draf keterangan rapor dari predikat, kegiatan pertemuan yang diikuti (hadir), dan persen kehadiran.
 * Maks. 300 karakter agar muat di kolom rapor & format e-Rapor.
 */
export function drafKeterangan({ nama, predikat, kegiatan = [], rekap }) {
  if (!predikat || !RAGAM[predikat]) return "";
  const pokok = [...new Set(kegiatan.map((k) => String(k || "").trim()).filter(Boolean))].slice(0, 2);
  let t = RAGAM[predikat](nama);
  if (pokok.length && (predikat === "SB" || predikat === "B")) t += `, terutama ${pokok.join(" dan ").toLowerCase()}`;
  t += ".";
  const p = persenHadir(rekap);
  if (p !== null) t += ` Kehadiran ${p}%.`;
  return t.length > 300 ? `${t.slice(0, 297).trimEnd()}…` : t;
}

/** Panggilan API ekskul (galat server → Error berpesan). */
export async function panggilEkskul(url, options = {}) {
  const res = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}`, Accept: "application/json", "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const teks = await res.text();
  let data = {};
  try { data = teks ? JSON.parse(teks) : {}; } catch { throw new Error("Respon server tidak valid."); }
  if (!res.ok) throw new Error(data.message || Object.values(data.errors || {})[0]?.[0] || "Terjadi kesalahan pada server");
  return data;
}
