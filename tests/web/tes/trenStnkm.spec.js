// Tab Tren Laporan STNKM: tren per siswa & kelas (Theil-Sen + Mann-Kendall), saring status, grafik per siswa,
// dan panel Analisis AI. Data e2e belum punya nilai ≥ 5 hari, jadi semua siswa berstatus "Data belum cukup".
const { test, expect } = require("../bantu");

test("guru membuka tab Tren Laporan STNKM dan memilih siswa", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  await masuk("guru");
  await page.goto("/dashboard/laporan-stnkm?id_kelas=KLS-E4A&id_periode=PER-E2E&tab=tren");

  const tab = page.locator("[data-tab-tren]");
  await expect(tab).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-tab="tren"]')).toHaveAttribute("aria-selected", "true");
  await expect(tab.locator("[data-kartu-tren]")).toContainText("Tren rata-rata kelas");
  await expect(tab.locator("[data-cara-baca]")).toContainText("Theil-Sen");

  const baris = tab.locator("[data-tabel-tren] tbody tr");
  await expect(baris.first()).toBeVisible();
  await expect(baris.first().locator('[data-status-tren="kurang"]')).toBeVisible();

  // Saring: "Turun nyata" kosong, "Data belum cukup" berisi semua siswa
  await tab.locator('[data-saring-tren="turun"]').click();
  await expect(tab.locator("[data-tabel-tren]")).toContainText("Tidak ada siswa dengan status ini");
  await tab.locator('[data-saring-tren="kurang"]').click();
  const siswa = tab.locator("[data-pilih-siswa]").first();
  const nama = (await siswa.textContent()).trim();
  await siswa.click();
  await expect(tab.locator("[data-kartu-tren]")).toContainText(`Tren ${nama}`);
  await expect(tab.locator("[data-analisis-ai]")).toContainText(nama);

  // Sumber jurnal dan kembali ke tab Rekap
  await tab.locator('[data-sumber-tren] button', { hasText: "Jurnal" }).click();
  await expect(tab.locator("[data-kartu-tren]")).toContainText("Tren rata-rata kelas");
  await page.screenshot({ path: test.info().outputPath("tren-stnkm.png"), fullPage: true });
  await page.locator('[data-tab="rekap"]').click();
  await expect(page.locator("[data-sumber-stnkm]")).toBeVisible({ timeout: 30_000 });
});
