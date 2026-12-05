import { API_URL } from "@/app/lib/config";

// Supervisi akademik: label, skala skor, predikat, perhitungan nilai (sama dengan SupervisiService di server).

export const SKALA = { 1: "Kurang", 2: "Cukup", 3: "Baik", 4: "Sangat Baik" };
export const PREDIKAT = [[91, "Amat Baik"], [81, "Baik"], [71, "Cukup"], [0, "Kurang"]];
export const WARNA_PREDIKAT = { "Amat Baik": "success", Baik: "primary", Cukup: "warning", Kurang: "danger" };
export const NAMA_INSTRUMEN = { TELAAH_MODUL: "Telaah Modul Ajar", OBSERVASI: "Observasi Pembelajaran", PASCA: "Pasca-Observasi" };

export function predikat(nilai) {
  if (nilai === null || nilai === undefined) return null;
  return PREDIKAT.find(([b]) => nilai >= b)?.[1] || "Kurang";
}

/** { per: {kode: persen|null}, nilai, predikat, kurang: {kode: jumlah butir belum diskor} } */
export function hitung(instrumen = [], skor = {}) {
  const per = {};
  const kurang = {};
  for (const ins of instrumen) {
    const butir = ins.butir || [];
    const isi = butir.map((b) => skor?.[ins.kode]?.[b.kode]).filter((v) => v !== null && v !== undefined && v !== "");
    const belum = butir.length - isi.length;
    if (belum > 0) kurang[ins.kode] = belum;
    per[ins.kode] = butir.length && !belum ? Math.round((isi.reduce((a, b) => a + Number(b), 0) / (butir.length * 4)) * 10000) / 100 : null;
  }
  const lengkap = Object.values(per).filter((v) => v !== null);
  const nilai = lengkap.length ? Math.round((lengkap.reduce((a, b) => a + b, 0) / lengkap.length) * 100) / 100 : null;
  return { per, nilai, predikat: predikat(nilai), kurang };
}

/** Tahap supervisi untuk lencana: Dijadwalkan → Selesai → Ditandatangani. */
export function tahap(s) {
  if (s.status !== "SELESAI") return { label: "Dijadwalkan", warna: "secondary", ikon: "bi-calendar-event" };
  if (s.ttd_supervisor && s.ttd_guru) return { label: "Ditandatangani", warna: "success", ikon: "bi-patch-check" };
  return { label: "Selesai", warna: "info", ikon: "bi-check2-circle" };
}

/** Hal yang menunggu akun ini pada satu supervisi (untuk daftar). */
export function tungguSaya(s) {
  const p = s.peran || {};
  if (p.guru && s.status !== "SELESAI" && !s.pra_diisi) return "Isi pra-observasi";
  if (p.menilai && s.status !== "SELESAI") return "Isi penilaian";
  if (p.guru && s.status === "SELESAI" && !s.refleksi_diisi) return "Tulis refleksi";
  if (p.guru && s.status === "SELESAI" && !s.ttd_guru) return "Tandatangani";
  if (p.supervisor && s.status === "SELESAI" && !s.ttd_supervisor) return "Tandatangani";
  return null;
}

export const teksTanggal = (t) => (t ? new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "-");
export const angka = (v) => (v === null || v === undefined ? "-" : Number(v).toLocaleString("id-ID", { maximumFractionDigits: 2 }));

/** Panggilan API supervisi (galat server → Error berpesan). */
export async function panggilSupervisi(url, options = {}) {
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

/** Foto bukti (berkas privat) sebagai object URL. */
export async function urlFoto(id, n) {
  const res = await fetch(`${API_URL}/supervisi/${id}/foto/${n}`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });
  if (!res.ok) throw new Error("Foto tidak dapat dimuat.");
  return URL.createObjectURL(await res.blob());
}
