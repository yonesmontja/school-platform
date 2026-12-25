// Peta Pengetahuan (kurikulum PBPM): pohon filosofi → tema → cabang → materi → IKTP berwarna ketuntasan kelas.
// Klik simpul menyorot jalur & membuka panel rincian; tombol "Sampai IKTP" membuka seluruh pohon; tampilan Daftar.
const { test, expect } = require("../bantu");

test("guru membuka Peta Pengetahuan, menyorot jalur dan membaca rincian simpul", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  await masuk("guru");
  await page.goto("/dashboard/peta-pengetahuan");

  const pohon = page.locator("[data-pohon]");
  const akar = pohon.locator('[data-simpul="akar"]');
  await expect(akar).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-rincian-kosong]")).toBeVisible();
  await expect(page.locator("[data-legenda]")).toContainText("Belum dinilai");

  // Buka sampai IKTP, lalu pilih satu materi: jalurnya tersorot dan panel berisi tautan
  await page.locator('[data-buka="iktp"]').click();
  const materi = pohon.locator('[data-jenis="materi"]').first();
  await expect(materi).toBeVisible({ timeout: 30_000 });
  await materi.click();
  await expect(materi).toHaveAttribute("aria-selected", "true");
  const rincian = page.locator("[data-rincian]");
  await expect(rincian).toContainText("Tujuan pembelajaran");
  await expect(rincian.locator("[data-rincian-tautan]")).toHaveAttribute("href", "/dashboard/master-materi");
  await expect(akar).toHaveAttribute("opacity", "1"); // leluhur ikut disorot, tidak diredupkan
  await page.screenshot({ path: test.info().outputPath("peta-pengetahuan.png"), fullPage: true });

  // Jalur di panel: klik "Filosofi lembaga" memilih akar
  await rincian.getByRole("button", { name: "Filosofi lembaga" }).click();
  await expect(page.locator('[data-rincian="akar"]')).toContainText("Filosofi Lembaga");

  // Tampilan daftar bertingkat
  await page.locator('[data-tampil="daftar"]').click();
  await expect(page.locator('[data-daftar] [data-daftar-simpul="akar"]')).toBeVisible();
});
