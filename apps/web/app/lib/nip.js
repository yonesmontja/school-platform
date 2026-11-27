// Sakelar NIP (Pengaturan → Profil Kepala Sekolah). Sekolah swasta tidak memakai NIP: label "NIP" diganti "NIK"
// dan baris "NIP. …" tidak dicetak di tanda tangan dokumen. Data sekolah tanpa sakelar dianggap NIP mati.
"use client";
import { useEffect, useState } from "react";
import { API_URL } from "@/app/lib/config";

export const nipAktif = (sek) => sek?.tampilkan_nip === true || sek?.tampilkan_nip === 1 || sek?.tampilkan_nip === "1";

/** Label nomor induk guru: "NIP / NIK" bila NIP dipakai, selain itu "NIK". */
export const labelNomorGuru = (sek) => (nipAktif(sek) ? "NIP / NIK" : "NIK");

let janji = null;
/** Hook: status sakelar NIP dari /settings (dimuat sekali per halaman). */
export function useNipAktif() {
  const [aktif, setAktif] = useState(false);
  useEffect(() => {
    let hidup = true;
    janji ??= fetch(`${API_URL}/settings`, { headers: { Accept: "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((r) => (r.ok ? r.json() : null)).then((d) => nipAktif(d?.data ?? d)).catch(() => { janji = null; return false; });
    janji.then((v) => { if (hidup) setAktif(v); });
    return () => { hidup = false; };
  }, []);
  return aktif;
}
