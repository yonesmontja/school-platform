// Sakelar NISN (Pengaturan Sekolah → "Aktifkan NISN"). NISN yang tersimpan belum tentu NISN resmi dari pemerintah,
// jadi selama sakelar mati NISN dikosongkan di rapor, buku induk, kartu, kuitansi, ekspor, dan dokumen lain.
// Layar internal staf (Master Siswa, input nilai, pencarian) tetap menampilkannya. Login siswa memakai username.
"use client";
import { useEffect, useState } from "react";
import { API_URL } from "@/app/lib/config";

export const nisnAktif = (sek) => sek?.tampilkan_nisn === true || sek?.tampilkan_nisn === 1 || sek?.tampilkan_nisn === "1";

let janji = null;
/** Status sakelar NISN dari /settings (dimuat sekali, dipakai semua ekspor). */
export function muatNisnAktif() {
  janji ??= fetch(`${API_URL}/settings`, { headers: { Accept: "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` } })
    .then((r) => (r.ok ? r.json() : null)).then((d) => nisnAktif(d?.data ?? d)).catch(() => { janji = null; return false; });
  return janji;
}

/** Lupakan status tersimpan (setelah pengaturan disimpan). */
export function lupakanNisnAktif() { janji = null; }

/** Hook: status sakelar NISN. null selama dimuat (anggap mati). */
export function useNisnAktif() {
  const [aktif, setAktif] = useState(null);
  useEffect(() => {
    let hidup = true;
    muatNisnAktif().then((v) => { if (hidup) setAktif(v); });
    return () => { hidup = false; };
  }, []);
  return aktif;
}

/** NISN untuk dokumen: apa adanya bila sakelar menyala, selain itu kosong. */
export const nisnDok = (nisn, aktif) => (aktif ? String(nisn ?? "") : "");

/** Salinan baris dengan kolom nisn dikosongkan bila sakelar NISN mati (untuk ekspor tabel). */
export async function barisTanpaNisn(baris, kunci = "nisn") {
  if (await muatNisnAktif()) return baris;
  return (baris || []).map((b) => (b && typeof b === "object" ? { ...b, [kunci]: "" } : b));
}
