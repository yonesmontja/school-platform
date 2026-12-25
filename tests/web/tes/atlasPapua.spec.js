// Atlas Papua: peta Tanah Papua → Papua Tengah → Nabire → distrik, isi atlas oleh kepala sekolah, guru hanya membaca.
const { test, expect } = require("../bantu");

test("kepala sekolah mengisi atlas Nabire, guru membacanya", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  await masuk("kepsek");
  await page.goto("/dashboard/atlas-papua");

  const peta = page.locator("[data-peta-atlas]");
  await expect(peta).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-rincian-atlas="prov:PAPUA_TENGAH"]')).toContainText("Papua Tengah");
  await expect(peta.locator('[data-kabupaten="Nabire"]')).toBeVisible();

  // Pilih Nabire (daftar kabupaten di panel; titik tengah bentuk Nabire jatuh di laut sehingga klik peta tidak andal)
  await page.locator('[data-rincian-atlas="prov:PAPUA_TENGAH"] [data-anak="kab:Nabire"]').click();
  const rincian = page.locator('[data-rincian-atlas="kab:Nabire"]');
  await expect(rincian).toBeVisible();
  await expect(rincian.locator("[data-anak-atlas]")).toContainText("14 distrik");

  // Isi atlas Nabire
  await rincian.locator("[data-ubah-atlas]").click();
  const form = page.locator("[data-form-atlas]");
  await form.getByPlaceholder("atau ketik nama suku").fill("Suku Uji Pesisir");
  await form.getByRole("button", { name: "Tambah", exact: true }).click();
  await form.getByLabel("Bahasa daerah (pisahkan dengan koma)").fill("Bahasa Uji A, Bahasa Uji B");
  await form.getByLabel("Potensi alam").fill("Hutan sagu, pesisir, dan sungai.");
  await form.locator("[data-simpan-atlas]").click();
  await expect(rincian).toContainText("Hutan sagu, pesisir, dan sungai.", { timeout: 30_000 });
  await expect(rincian).toContainText("Suku Uji Pesisir");
  await page.screenshot({ path: test.info().outputPath("atlas-papua.png"), fullPage: true });

  // Distrik
  await rincian.locator('[data-anak="distrik:IDN.034.004.008"]').click();
  await expect(page.locator('[data-rincian-atlas="distrik:IDN.034.004.008"]')).toContainText("123,6 km²");

  // Guru: hanya baca
  await masuk("guru");
  await page.goto("/dashboard/atlas-papua");
  await page.locator('[data-loncat="kab:Nabire"]').click();
  const r2 = page.locator('[data-rincian-atlas="kab:Nabire"]');
  await expect(r2).toContainText("Bahasa Uji A, Bahasa Uji B", { timeout: 60_000 });
  await expect(r2.locator("[data-ubah-atlas]")).toHaveCount(0);
  await expect(page.locator("[data-sebaran-suku]")).toBeVisible();
});
