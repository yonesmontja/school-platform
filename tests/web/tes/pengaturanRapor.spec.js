// Pengaturan rapor resmi per semester di Pusat Rapor: wali kelas hanya melihat (tanggal, kalkulasi, kokurikuler);
// kepala sekolah/admin menetapkan dan mengubahnya (perubahan wajib beralasan). Data uji: PER-E2E, 2 Desember 2026, Hibrida.
const path = require("path");
const { test, expect } = require("../bantu");

const pilihPeriodeKelas = async (page) => {
  await page.locator('xpath=//label[contains(normalize-space(.), "Periode")]/following::select[1]').first().selectOption("PER-E2E");
  await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
};

test("wali kelas melihat pengaturan rapor semester tanpa bisa mengubahnya", async ({ page, masuk }) => {
  test.setTimeout(90_000);
  await masuk("guru");
  await page.goto("/dashboard/rapor");
  await pilihPeriodeKelas(page);
  const panel = page.locator("[data-pengaturan-semester]");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.locator("[data-tanggal-rapor]")).toHaveText("2 Desember 2026");
  await expect(panel).toContainText("Hibrida");
  await expect(panel).toContainText("ditetapkan kepala sekolah atau admin");
  await expect(panel.locator("[data-atur-pengaturan]")).toHaveCount(0);
  // Pilihan kalkulasi & tanggal tidak lagi bisa diubah dari halaman ini
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await expect(page.locator("[data-terbitkan]")).toBeEnabled({ timeout: 30_000 });
});

test("kepala sekolah membuka form pengaturan rapor semester; perubahan perlu alasan", async ({ page, masuk }) => {
  test.setTimeout(90_000);
  await masuk("kepsek");
  await page.goto("/dashboard/rapor");
  await pilihPeriodeKelas(page);
  const panel = page.locator("[data-pengaturan-semester]");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await panel.locator("[data-atur-pengaturan]").click();
  await expect(panel.locator("#aturTanggal")).toHaveValue("2026-12-02");
  await expect(panel.locator("#aturKoku option[value=tidak]")).toHaveCount(1);
  // Mengubah tanpa alasan ditolak server
  await panel.locator("#aturTanggal").fill("2026-12-03");
  await panel.locator("[data-simpan-pengaturan]").click();
  await expect(page.getByText(/Tulis alasan perubahan/)).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "OK" }).click();
  await panel.screenshot({ path: path.join(__dirname, "../hasil/pengaturan-rapor.png") });
  await panel.getByRole("button", { name: "Batal" }).click();
  await expect(panel.locator("[data-tanggal-rapor]")).toHaveText("2 Desember 2026");
});
