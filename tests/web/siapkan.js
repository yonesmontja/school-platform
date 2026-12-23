// Sebelum tes: pastikan API tes berjalan, kosongkan & isi ulang database sekolah fiktif, lalu panaskan
// halaman web agar tes pertama tidak kehabisan waktu menunggu kompilasi (next dev) atau server dingin.
const { execSync } = require("node:child_process");
const path = require("node:path");

const API = process.env.API_E2E || "http://127.0.0.1:8090";
const WEB = process.env.WEB_URL || "http://localhost:3001";
const HALAMAN = [
  "/login", "/dashboard", "/dashboard/nilai", "/dashboard/jurnal", "/dashboard/presensi", "/dashboard/rapor",
  "/dashboard/portal", "/dashboard/notifikasi", "/dashboard/akun", "/dashboard/jadwal",
];
const jalankan = (cmd) => execSync(cmd, { stdio: "inherit", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });

async function tunggu(url, kali = 60) {
  for (let i = 0; i < kali; i++) {
    try { if ((await fetch(url)).ok) return; } catch (e) { /* belum siap */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function hariLibur(sampai) {
  const login = await fetch(`${API}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ login: "admin.e2e", password: "Uji-E2E-2026" }),
  });
  if (!login.ok) throw new Error(`Login admin e2e gagal: ${login.status}`);
  const { access_token } = await login.json();
  const [y, m, d] = sampai.split("-").map(Number);
  const awal = new Date(Date.UTC(y, m - 1, d - 60)).toISOString().slice(0, 10);
  const res = await fetch(`${API}/api/hari-libur?dari=${awal}&sampai=${sampai}`, {
    headers: { Authorization: `Bearer ${access_token}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Daftar hari libur gagal: ${res.status}`);
  return (await res.json()).data.map((h) => String(h.tanggal).slice(0, 10));
}

module.exports = async () => {
  const infra = path.resolve(__dirname, "../../infra");
  jalankan(`docker compose -f "${path.join(infra, "docker-compose.yml")}" --profile e2e up -d --build core-api-e2e`);
  // Pastikan server web (build produksi di :3002 / jalur kerja :3001) sudah melayani sebelum tes pertama.
  // Tanpa ini tes masuk pertama bisa menabrak server yang belum siap dan gagal tanpa sebab yang jelas.
  await tunggu(`${WEB}/login`, 120);
  // Panaskan halaman sambil API tes bersiap
  const panas = Promise.all(HALAMAN.map((p) => fetch(WEB + p).catch(() => {})));
  await tunggu(`${API}/api/health`, 120);
  // Tanggal seed = tanggal tes (zona sekolah), diteruskan ke spec lewat env agar tidak berbeda bila run melewati tengah malam
  const tanggal = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jayapura" });
  process.env.E2E_TANGGAL = tanggal;
  jalankan(`docker exec -e E2E_TANGGAL=${tanggal} school_core_api_e2e php artisan e2e:siapkan`);
  // Hari libur kalender (mis. cuti bersama) 60 hari terakhir: bantu.js melompatinya seperti akhir pekan,
  // karena nilai, jurnal, dan presensi menolak tanggal libur. Diteruskan ke worker lewat env.
  // E2E_HARI_LIBUR yang sudah diisi (mis. "[]" saat menelusuri tes) tidak ditimpa.
  process.env.E2E_HARI_LIBUR ??= JSON.stringify(await hariLibur(tanggal));
  await panas;
};
