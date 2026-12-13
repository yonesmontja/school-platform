"use client";
// Kehadiran guru & staf: label status, pengambilan lokasi HP, dan pencatatan Hadir/Pulang (antre offline bila tanpa sinyal).
import { API_URL } from "@/app/lib/config";
import { galatJaringan, sedangOffline, tambahAntrean } from "@/app/lib/antrean";
import { minta } from "@/components/banksoal/api";

export const LABEL = {
  HADIR: "Hadir", TERLAMBAT: "Terlambat", IZIN: "Izin", SAKIT: "Sakit", CUTI: "Cuti", DINAS_LUAR: "Dinas luar",
  TANPA_KETERANGAN: "Tanpa keterangan", BELUM: "Belum presensi", LIBUR: "Bukan hari kerja",
};
export const WARNA = {
  HADIR: "success", TERLAMBAT: "warning", IZIN: "info", SAKIT: "info", CUTI: "info", DINAS_LUAR: "primary",
  TANPA_KETERANGAN: "danger", BELUM: "secondary", LIBUR: "light",
};
/** Kode satu huruf untuk lembar rekap bulanan. */
export const SINGKAT = { HADIR: "H", TERLAMBAT: "T", IZIN: "I", SAKIT: "S", CUTI: "C", DINAS_LUAR: "D", TANPA_KETERANGAN: "A", BELUM: "", LIBUR: "-" };
export const KETERANGAN = { IZIN: "Izin", SAKIT: "Sakit", CUTI: "Cuti", DINAS_LUAR: "Dinas luar" };
export const NAMA_HARI = { 1: "Senin", 2: "Selasa", 3: "Rabu", 4: "Kamis", 5: "Jumat", 6: "Sabtu" };
export const LOKASI = { DALAM: "dalam radius", LUAR: "di luar radius", TANPA: "tanpa lokasi" };

export const tanggalPanjang = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const tanggalPendek = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });
export const namaBulan = (b) => new Date(`${b}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

/** Teks keterangan tambahan status: terlambat n menit, pulang cepat, belum presensi pulang. */
export function rincianStatus(st) {
  if (!st) return "";
  return [st.terlambat_menit ? `terlambat ${st.terlambat_menit} menit` : "", st.pulang_cepat ? "pulang cepat" : "", st.belum_pulang ? "tanpa presensi pulang" : ""].filter(Boolean).join(" · ");
}

/**
 * Lokasi HP saat ini: { lintang, bujur, akurasi } atau null bila GPS mati/ditolak/terlalu lama.
 * Koordinat hanya dikirim ke server untuk dihitung jaraknya ke sekolah; server tidak menyimpannya.
 */
export function ambilLokasi(batasMs = 12000) {
  return new Promise((selesai) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return selesai(null);
    navigator.geolocation.getCurrentPosition(
      (p) => selesai({ lintang: p.coords.latitude, bujur: p.coords.longitude, akurasi: Math.round(p.coords.accuracy || 0) }),
      () => selesai(null),
      { enableHighAccuracy: true, timeout: batasMs, maximumAge: 30000 },
    );
  });
}

/**
 * Catat Hadir (MASUK) / Pulang (PULANG). Tanpa sinyal: disimpan di HP beserta jam saat tombol ditekan, lalu
 * dikirim otomatis. Hasil: { antre: true } atau respons server { message, catatan, status }.
 */
export async function catatKehadiran(aksi, { pakaiLokasi = true } = {}) {
  const waktu = new Date().toISOString();
  const lokasi = pakaiLokasi ? await ambilLokasi() : null;
  const body = { aksi, waktu, ...(lokasi || {}) };
  const antre = async () => {
    await tambahAntrean({ jenis: "kehadiran", url: `${API_URL}/kehadiran-staf/saya`, body,
      label: `${aksi === "MASUK" ? "Hadir" : "Pulang"} ${new Date(waktu).toLocaleString("id-ID", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` });
    return { antre: true, lokasi: !!lokasi };
  };
  if (sedangOffline()) return antre();
  try {
    return { ...(await minta("POST", "/kehadiran-staf/saya", body)), lokasi: !!lokasi };
  } catch (e) {
    if (galatJaringan(e)) return antre();
    throw e;
  }
}

// ============================== IZIN & GURU PENGGANTI (Tahap B) ==============================
export const STATUS_IZIN = {
  DIAJUKAN: { label: "Menunggu keputusan", warna: "warning" }, DISETUJUI: { label: "Disetujui", warna: "success" },
  DITOLAK: { label: "Ditolak", warna: "danger" }, DIBATALKAN: { label: "Dibatalkan", warna: "secondary" },
};
export const rentangTeks = (a, b) => {
  const f = (t, o) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", o);
  return a === b ? f(a, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : `${f(a, { day: "numeric", month: "short" })} – ${f(b, { day: "numeric", month: "short", year: "numeric" })}`;
};

/** Kirim pengajuan izin (multipart bila ada lampiran). */
export async function kirimIzin(isian, berkas = []) {
  const fd = new FormData();
  Object.entries(isian).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== "") fd.append(k, v); });
  berkas.forEach((f) => fd.append("lampiran[]", f));
  const res = await fetch(`${API_URL}/kehadiran-staf/izin`, { method: "POST", headers: { Accept: "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` }, body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors && Object.values(data.errors)[0]?.[0]) || data.message || `Gagal (status ${res.status}).`);
  return data;
}

/** Buka lampiran izin (berkas privat) di tab baru. */
export async function bukaLampiranIzin(id, n) {
  const jendela = window.open("", "_blank");
  const res = await fetch(`${API_URL}/kehadiran-staf/izin/${id}/lampiran/${n}`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });
  if (!res.ok) { jendela?.close(); throw new Error("Lampiran tidak dapat dibuka."); }
  const url = URL.createObjectURL(await res.blob());
  if (jendela) jendela.location.href = url; else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
