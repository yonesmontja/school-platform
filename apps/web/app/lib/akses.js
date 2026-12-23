"use client";

import { useEffect, useMemo, useState } from "react";
import { API_URL } from "@/app/lib/config";
export { API_URL };

// Peran: admin, kepsek, guru (staf) · siswa, ortu (portal) · wakakur, wakasis, yayasan (peninjau, lihat saja). Backend tetap memeriksa ulang setiap aksi;
// pembatasan di sini hanya agar menu & tombol yang tidak berlaku tidak ditampilkan.
export const AKSES_EVENT = "akses-berubah";

export const ROLE_LABEL = {
  admin: "Admin",
  kepsek: "Kepala Sekolah",
  guru: "Guru",
  siswa: "Siswa",
  ortu: "Orang Tua / Wali",
  wakakur: "Wakasek Kurikulum",
  wakasis: "Wakasek Kesiswaan",
  yayasan: "Yayasan",
  operator: "Operator Sekolah",
};
export const ROLE_WARNA = { admin: "danger", kepsek: "warning", guru: "primary", siswa: "success", ortu: "info", wakakur: "dark", wakasis: "dark", yayasan: "secondary", operator: "light" };

const STAF = ["admin", "kepsek", "guru"];
const PORTAL = ["siswa", "ortu"];
// Operator Sekolah (staf TU bukan guru): hanya menu Administrasi yang diberikan kepala sekolah, plus akun sendiri
export const OPERATOR = "operator";
// Peninjau: melihat semua menu milik admin & kepala sekolah, tanpa bisa mengubah (server menolak perubahan)
export const PENINJAU = ["wakakur", "wakasis", "yayasan"];

// Penanda di daftar peran: hanya peran yang disebut, tanpa hak baca peninjau (mis. Dokumen Teknis khusus Admin)
export const KHUSUS = "khusus";

/** Peran boleh membuka sesuatu yang dibatasi ke daftar peran; peninjau ikut hak baca admin/kepala sekolah kecuali daftar bertanda KHUSUS. */
export const peranBoleh = (daftar, role) =>
  daftar.includes(role) || (PENINJAU.includes(role) && !daftar.includes(KHUSUS) && (daftar.includes("admin") || daftar.includes("kepsek")));

// Halaman yang dibatasi perannya (dicocokkan dengan awalan path); halaman staf lain terbuka untuk semua staf
const ATURAN_HALAMAN = [
  { awalan: "/dashboard/akun", peran: [...STAF, ...PORTAL, OPERATOR] },
  { awalan: "/dashboard/notifikasi", peran: [...STAF, ...PORTAL, OPERATOR] },
  { awalan: "/dashboard/panduan", peran: [...STAF, ...PORTAL, OPERATOR] },
  // Halaman publik unduhan aplikasi Android (ditautkan dari Panduan untuk semua peran)
  { awalan: "/android", peran: [...STAF, ...PORTAL, OPERATOR, ...PENINJAU] },
  // Administrasi Sekolah: halaman memeriksa sendiri submodul yang diberikan (user.administrasi)
  { awalan: "/dashboard/administrasi", peran: [...STAF, OPERATOR] },
  { awalan: "/dashboard/disposisi", peran: [...STAF, OPERATOR] },
  // Kehadiran guru & staf: presensi sendiri untuk guru, kepala sekolah, operator; pantauan/rekap dicek di server
  { awalan: "/dashboard/kehadiran-staf", peran: [...STAF, OPERATOR] },
  // Perpustakaan: petugas (submodul PERPUSTAKAAN), wali kelas, dan guru (pinjaman sendiri); dicek di server
  { awalan: "/dashboard/perpustakaan", peran: [...STAF, OPERATOR] },
  // Bimbingan & konseling: petugas BK (submodul BIMBINGAN, bisa operator) dan wali kelas; dicek di server
  { awalan: "/dashboard/bimbingan", peran: [...STAF, OPERATOR] },
  // UKS: semua guru mencatat kunjungan; petugas UKS (submodul UKS, bisa operator); dicek di server
  { awalan: "/dashboard/uks", peran: [...STAF, OPERATOR] },
  // Pengumuman: semua staf & operator membaca; membuat dicek di server (pengelola, operator ditunjuk, wali kelas, pembina)
  { awalan: "/dashboard/pengumuman", peran: [...STAF, OPERATOR] },
  // Staf membuka portal sebagai "dashboard pribadi siswa" (?siswa=...); server membatasi ke admin, kepsek, wali kelasnya
  { awalan: "/dashboard/portal", peran: [...PORTAL, ...STAF] },
  // Rekam jejak lintas semester: server membatasi ke admin, kepsek, wali kelasnya, dan siswa/orang tuanya
  { awalan: "/dashboard/rekam-jejak", peran: [...PORTAL, ...STAF] },
  { awalan: "/dashboard/ujian", peran: ["siswa"] },
  { awalan: "/dashboard/pengguna", peran: ["admin"] },
  { awalan: "/dashboard/dokumentasi-api", peran: ["admin"] },
  { awalan: "/dashboard/dokumen-teknis", peran: ["admin", KHUSUS] },
  { awalan: "/dashboard/uji-coba", peran: ["admin"] },
  { awalan: "/dashboard/pemakaian", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/pengaturan", peran: ["admin"] },
  // Tanda Tangan Digital: milik sendiri (kepala sekolah & guru), kelola status/PIN/stempel (admin & kepala sekolah)
  { awalan: "/dashboard/tanda-tangan", peran: ["admin", "kepsek", "guru"] },
  // Master data & semester hanya untuk pengelola; guru tetap membacanya lewat dropdown di halaman lain
  // Wali kelas: siswa kelas binaannya (pas foto & dashboard pribadi siswa)
  { awalan: "/dashboard/master-siswa", peran: ["admin", "kepsek", "guru"] },
  // Peringatan dini: pengelola & wali kelas (server menyaring ke kelas binaan)
  { awalan: "/dashboard/peringatan-dini", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/analitik", peran: ["admin", "kepsek", "guru"] },
  // Pesan orang tua: admin, kepala sekolah, wali kelas (server menyaring utas)
  { awalan: "/dashboard/pesan", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/master-keluarga", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/master-guru", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/master-kelas", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/master-mapel", peran: ["admin", "kepsek"] },
  // Mapel gabungan: semua staf melihat; centang lembar verifikasi hanya kepsek/admin (dicek di server)
  { awalan: "/dashboard/mapel-gabungan", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/master-periode", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/pengampu", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/tutup-semester", peran: ["admin"] },
  { awalan: "/dashboard/gladi-semester", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/penilaian-karya", peran: ["admin", "kepsek", "guru"] },
  // Tugas/PR online: guru pengampu mapel & wali kelas (dicek di server), kepala sekolah, admin
  { awalan: "/dashboard/tugas", peran: ["admin", "kepsek", "guru"] },
  // Ekstrakurikuler: semua staf melihat; pengisian dicek di server (pembina, wali kelas untuk pelatih luar)
  { awalan: "/dashboard/ekskul", peran: ["admin", "kepsek", "guru"] },
  // Supervisi akademik: kepala sekolah menjadwalkan; guru melihat supervisi dirinya atau yang ia supervisi (dicek di server)
  { awalan: "/dashboard/supervisi", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/pemetaan-rombel", peran: ["admin", "kepsek"] },
  { awalan: "/dashboard/kenaikan", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/pantauan-kenaikan", peran: ["admin", "kepsek", "guru"] },
  { awalan: "/dashboard/portofolio", peran: ["admin", "kepsek", "guru"] },
  // Asisten AI (baris 43): percakapan pribadi guru, wali kelas, kepala sekolah, admin (peninjau tidak)
  { awalan: "/dashboard/asisten", peran: ["admin", "kepsek", "guru", KHUSUS] },
];

export const halamanAwal = (user) =>
  !user ? "/login" : user.wajib_ganti_password ? "/dashboard/akun" : PORTAL.includes(user.role) ? "/dashboard/portal" : user.role === OPERATOR ? "/dashboard/administrasi" : "/dashboard";

export function bolehBuka(role, pathname) {
  if (!role) return false;
  const aturan = ATURAN_HALAMAN.find((a) => pathname === a.awalan || pathname.startsWith(`${a.awalan}/`));
  return aturan ? peranBoleh(aturan.peran, role) : STAF.includes(role) || PENINJAU.includes(role);
}

export function bacaUser() {
  try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (e) { return null; }
}

export function simpanUser(user) {
  try { localStorage.setItem("user", JSON.stringify(user)); } catch (e) { /* storage diblokir */ }
  window.dispatchEvent(new Event(AKSES_EVENT));
}

export function keluar() {
  try { localStorage.removeItem("token"); localStorage.removeItem("user"); } catch (e) { /* abaikan */ }
  // Sesi berakhir (keluar atau token dicabut): salinan data offline akun ini ikut dihapus (nama cache: public/sw.js).
  // Antrean kiriman yang belum terkirim tidak disentuh.
  try { if (typeof caches !== "undefined") { caches.delete("edurapor-api"); caches.delete("edurapor-halaman"); } } catch (e) { /* abaikan */ }
}

export const authHeaders = (json = true) => ({
  Accept: "application/json",
  ...(json ? { "Content-Type": "application/json" } : {}),
  Authorization: `Bearer ${typeof window === "undefined" ? "" : localStorage.getItem("token")}`,
});

// Turunan izin dari profil akses (/api/me)
export function aksesDari(user) {
  const role = user?.role || null;
  const isAdmin = role === "admin";
  const isKepsek = role === "kepsek";
  const isGuru = role === "guru";
  const isPeninjau = PENINJAU.includes(role);
  const isOperator = role === OPERATOR;
  // Kode submodul Administrasi yang boleh dibuka (SPMB, KEUANGAN, SURAT, INVENTARIS)
  const administrasi = user?.administrasi || [];
  // Peninjau melihat seluruh data seperti pengelola; tombol ubah boleh tampil, tetapi server menolak perubahannya
  const isPengelola = isAdmin || isKepsek || isPeninjau;
  const kelasBinaan = user?.kelas_binaan || [];
  const mapelDiampu = user?.mapel_diampu || [];
  return {
    user, role, isAdmin, isKepsek, isGuru, isPengelola, isPeninjau, isOperator, administrasi,
    bolehAdministrasi: (kode) => (kode ? administrasi.includes(kode) : administrasi.length > 0),
    isStaf: STAF.includes(role) || isPeninjau,
    isPortal: PORTAL.includes(role),
    idGuru: user?.id_guru || null,
    kelasBinaan, mapelDiampu,
    // Rombel yang laporan & data siswanya terbuka (null = semua; guru = diampu + binaan, dihitung server)
    kelasTerjangkau: isPengelola ? null : (user?.kelas_terjangkau ?? (isGuru ? kelasBinaan : [])),
    bolehKelolaKelas: (idKelas) => isPengelola || (isGuru && kelasBinaan.includes(idKelas)),
    bolehNilaiMapel: (idMapel) => isPengelola || (isGuru && mapelDiampu.includes(idMapel)),
    // Guru hanya mengubah data yang ia buat sendiri (jurnal, jadwal)
    milikSendiri: (idGuru) => !isGuru || (!!user?.id_guru && idGuru === user.id_guru),
  };
}

// Profil akses dari localStorage; ikut berubah saat layout menyegarkannya dari /api/me
export function useAkses() {
  const [user, setUser] = useState(null);
  useEffect(() => {
    const muat = () => setUser(bacaUser());
    muat();
    window.addEventListener(AKSES_EVENT, muat);
    window.addEventListener("storage", muat);
    return () => {
      window.removeEventListener(AKSES_EVENT, muat);
      window.removeEventListener("storage", muat);
    };
  }, []);
  return useMemo(() => aksesDari(user), [user]);
}
