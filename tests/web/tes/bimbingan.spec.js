// Bimbingan & konseling (fitur C Tahap B): wali kelas 4A membuka kasus untuk Natan, mencatat sesi, menutup kasus dengan ringkasan;
// rekap BK menghitung kasus selesai. Dibersihkan lewat API oleh admin (hapus kasus hanya petugas).
const { test, expect, masukApi, API } = require("../bantu");

const JUDUL = "Uji e2e bimbingan";
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
async function bersihkan(admin) {
  const d = (await kirim(admin, "GET", "/bimbingan/kasus?status=SEMUA")).data.data || [];
  for (const k of d.filter((x) => x.judul === JUDUL)) await kirim(admin, "DELETE", `/bimbingan/kasus/${k.id}`);
}

test("Bimbingan: buka kasus, catat sesi, tutup kasus, rekap", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const admin = await masukApi("admin");
  await bersihkan(admin);
  try {
    await masuk("guru");
    await page.goto("/dashboard/bimbingan");
    const area = page.locator("[data-bimbingan]");
    await expect(area.locator("[data-kasus-baru]")).toBeVisible({ timeout: 90_000 });

    // Buka kasus baru
    await area.locator("[data-kasus-baru]").click();
    await page.locator("#kKelas").selectOption({ index: 1 });
    await expect(page.locator("#kSiswa option", { hasText: "Natan Murib" })).toHaveCount(1, { timeout: 30_000 });
    await page.locator("#kSiswa").selectOption({ label: "Natan Murib" });
    await page.locator("#kJudul").fill(JUDUL);
    await page.locator("#kLatar").fill("Latar rahasia untuk uji.");
    await page.locator(".swal2-confirm").click();
    const detail = page.locator('[data-detail-kasus="Natan Murib"]');
    await expect(detail).toContainText(JUDUL, { timeout: 30_000 });
    await expect(detail).toContainText("Latar rahasia untuk uji.");

    // Catat sesi
    await detail.locator("[data-catat-sesi]").click();
    await page.locator("#sCat").fill("Natan bercerita tentang kesulitan bangun pagi.");
    await page.locator("#sRen").fill("Pantau kehadiran sepekan");
    await page.locator(".swal2-confirm").click();
    await expect(detail.locator("[data-daftar-sesi]")).toContainText("kesulitan bangun pagi", { timeout: 30_000 });
    await expect(area.locator('[data-kasus="Natan Murib"]').first()).toContainText("1 sesi", { timeout: 30_000 });

    // Tutup kasus (ringkasan wajib)
    await detail.locator("[data-tutup-kasus]").click();
    await page.locator(".swal2-textarea").fill("Kehadiran membaik.");
    await page.locator(".swal2-confirm").click();
    await expect(detail.locator("[data-status-kasus]")).toHaveText("Selesai", { timeout: 30_000 });
    await expect(detail).toContainText("Kehadiran membaik.");

    // Rekap
    await page.getByRole("tab", { name: "Rekap" }).click();
    const rekap = page.locator("[data-rekap-bk]");
    await expect(rekap).toContainText("kasus", { timeout: 60_000 });
    await expect(rekap).toContainText("4A");
  } finally {
    await bersihkan(admin);
  }
});
