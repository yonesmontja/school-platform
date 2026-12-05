import { API_URL } from "@/app/lib/config";

/** Kategori pengumuman: label, warna badge Bootstrap, ikon. */
export const KATEGORI = {
  UMUM: { label: "Umum", warna: "secondary", ikon: "bi-megaphone" },
  AKADEMIK: { label: "Akademik", warna: "primary", ikon: "bi-mortarboard" },
  KEGIATAN: { label: "Kegiatan", warna: "success", ikon: "bi-flag" },
  LIBUR: { label: "Libur", warna: "info", ikon: "bi-calendar-x" },
  KEUANGAN: { label: "Keuangan", warna: "warning", ikon: "bi-cash-coin" },
  DARURAT: { label: "Darurat", warna: "danger", ikon: "bi-exclamation-octagon" },
};

export const SASARAN = {
  SEMUA: "Semua warga sekolah",
  STAF: "Guru & staf",
  PORTAL: "Semua orang tua & siswa",
  TINGKAT: "Orang tua & siswa per tingkat",
  KELAS: "Orang tua & siswa per kelas",
  EKSKUL: "Anggota ekskul",
};

export const STATUS = {
  AKTIF: { label: "Tayang", warna: "success" },
  TERJADWAL: { label: "Terjadwal", warna: "info" },
  ARSIP: { label: "Arsip", warna: "secondary" },
};

export const PERAN_PEMBUAT = { SEKOLAH: "Sekolah", WALI_KELAS: "Wali kelas", PEMBINA: "Pembina ekskul" };

export async function panggilPengumuman(url, options = {}) {
  const res = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { Authorization: `Bearer ${localStorage.getItem("token")}`, Accept: "application/json", ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(options.headers || {}) },
  });
  const teks = await res.text();
  let data = {};
  try { data = teks ? JSON.parse(teks) : {}; } catch { throw new Error("Respon server tidak valid."); }
  if (!res.ok) throw new Error(data.message || Object.values(data.errors || {})[0]?.[0] || "Terjadi kesalahan pada server");
  return data;
}

/** "Senin, 4 Mar 2030 10.00" dari "Y-m-d H:i" (waktu sekolah). */
export function teksWaktu(lokal) {
  if (!lokal) return "-";
  const [tgl, jam] = lokal.split(" ");
  const d = new Date(`${tgl}T00:00:00`);
  return `${d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric" })}${jam ? ` ${jam.replace(":", ".")}` : ""}`;
}

/** "Y-m-d H:i" → nilai input datetime-local, dan sebaliknya. */
export const keInput = (lokal) => (lokal ? lokal.replace(" ", "T") : "");
export const dariInput = (v) => (v ? v.replace("T", " ").slice(0, 16) : null);

/** Beri tahu komponen lain (pita, lencana) bahwa status dibaca berubah. */
export const PENGUMUMAN_EVENT = "pengumuman-berubah";
export const kabariBerubah = () => { try { window.dispatchEvent(new Event(PENGUMUMAN_EVENT)); } catch { /* abaikan */ } };
