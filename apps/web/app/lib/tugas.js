import { API_ORIGIN, API_URL } from "@/app/lib/config";

// Tugas/PR online: label status, tenggat (waktu sekolah dari server), dan panggilan API (JSON & unggahan).

export const STATUS_TUGAS = {
  BELUM: { label: "Belum mengumpulkan", warna: "secondary" },
  TERKUMPUL: { label: "Terkumpul", warna: "primary" },
  DIKEMBALIKAN: { label: "Dikembalikan", warna: "warning" },
  DINILAI: { label: "Dinilai", warna: "success" },
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** "Senin, 4 Mar 2030 07.00" dari "2030-03-04 07:00" (sudah dalam waktu sekolah). */
export function teksTenggat(lokal) {
  if (!lokal) return "-";
  const [tgl, jam = ""] = lokal.split(" ");
  const [y, m, d] = tgl.split("-").map(Number);
  const hari = HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${hari}, ${d} ${BULAN[m - 1]} ${y}${jam ? ` ${jam.replace(":", ".")}` : ""}`;
}

/** "4 Mar 10.15" dari ISO (zona peramban). */
export function teksWaktu(iso) {
  if (!iso) return "-";
  const t = new Date(iso);
  return `${t.getDate()} ${BULAN[t.getMonth()]} ${String(t.getHours()).padStart(2, "0")}.${String(t.getMinutes()).padStart(2, "0")}`;
}

/** Tanggal lembar nilai bawaan saat mengirim ke Input Nilai: tanggal tenggat, mundur sehari bila jatuh hari Minggu. */
export function tanggalNilaiBawaan(lokal) {
  const tgl = (lokal || "").slice(0, 10);
  if (!tgl) return "";
  const [y, m, d] = tgl.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCDay() === 0) t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

export const ukuranBerkas = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

async function baca(res) {
  const teks = await res.text();
  let data = {};
  try { data = teks ? JSON.parse(teks) : {}; } catch { throw new Error("Respon server tidak valid."); }
  if (!res.ok) throw new Error(data.message || Object.values(data.errors || {})[0]?.[0] || "Terjadi kesalahan pada server");
  return data;
}

/** Panggilan JSON. */
export async function panggilTugas(url, options = {}) {
  const res = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}`, Accept: "application/json", "Content-Type": "application/json", ...(options.headers || {}) },
  });
  return baca(res);
}

/** Unggahan multipart (FormData). */
export async function unggahTugas(url, formData) {
  const res = await fetch(`${API_URL}${url}`, { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}`, Accept: "application/json" }, body: formData });
  return baca(res);
}

/** Tautan berkas bertanda tangan dari server (relatif terhadap /api). */
export const urlBerkas = (b) => (b?.url ? `${API_ORIGIN}${b.url}` : "");
