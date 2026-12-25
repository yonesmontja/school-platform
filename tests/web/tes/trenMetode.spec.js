// Tab Tren Laporan STNKM: lima metode pilihan (Theil-Sen + MK, OLS garis/kuadratik, LOESS, EWMA, Holt) dan Profil kelas.
// Data e2e belum punya ≥ 8 hari penilaian, jadi respons tren & profil diganti data sintetis (siswa e2e fiktif) yang
// dihitung mesin statistik asli (StatistikTren) dan disimpan di data/tren-metode.json.
const { test, expect } = require("../bantu");
const DATA = require("../data/tren-metode.json");

test("guru berganti metode analisis tren dan membaca profil kelas", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  let terakhirAi = null;
  await page.route(/\/api\/laporan\/stnkm\/tren\/profil\?/, (route) => route.fulfill({ json: { data: DATA.profil } }));
  await page.route(/\/api\/laporan\/stnkm\/tren\?/, (route) => {
    const u = new URL(route.request().url());
    const m = u.searchParams.get("metode") || "THEIL_SEN";
    const kunci = m === "OLS" && u.searchParams.get("derajat") === "2" ? "OLS2" : m;
    return route.fulfill({ json: { data: DATA[kunci] } });
  });
  await page.route(/\/api\/laporan\/stnkm\/tren\/analisis$/, (route) => {
    terakhirAi = JSON.parse(route.request().postData() || "{}");
    return route.fulfill({ json: { data: { isi: { ringkasan: "Menurut EWMA, Debora Tabuni bergeser naik.", sorotan: [], saran: ["Perkuat Teknologi lewat konteks kebun."], keterbatasan: "Data 11 hari." }, angka: { metode: "EWMA" } } } });
  });

  await masuk("guru");
  await page.goto("/dashboard/laporan-stnkm?id_kelas=KLS-E4A&id_periode=PER-E2E&tab=tren");
  const tab = page.locator("[data-tab-tren]");
  await expect(tab).toBeVisible({ timeout: 60_000 });
  const pilih = tab.locator("[data-metode-tren]");
  await expect(pilih).toHaveValue("THEIL_SEN");
  await expect(tab.locator("[data-cara-baca]")).toContainText("Mann-Kendall");
  const debora = tab.locator("[data-tabel-tren] tbody tr", { hasText: "Debora Tabuni" });
  await expect(debora).toContainText("Tidak ada tren nyata");

  // Profil kelas: sebaran, suku disembunyikan (< 5), STES × Aset, bacaan cepat
  await expect(tab.locator("[data-sebaran]")).toContainText("Kemencengan");
  await expect(tab.locator("[data-profil-suku]")).toContainText("minimal 5 siswa");
  await expect(tab.locator("[data-penguasaan-stes]")).toContainText("Entrepreneurship");
  await expect(tab.locator("[data-bacaan-cepat]")).toContainText("Belum ada materi bertanda Entrepreneurship");

  // Regresi kuadratik: Debora turun lalu naik
  await pilih.selectOption("OLS");
  await tab.locator("[data-derajat-tren] button", { hasText: "Kuadratik" }).click();
  await expect(tab.locator("[data-kartu-tren]")).toHaveAttribute("data-metode-kartu", "OLS");
  await tab.locator('[data-pilih-siswa="SIS-E2"]').click();
  await expect(tab.locator("[data-kartu-tren]")).toContainText("turun lalu naik");
  await expect(debora).toContainText("Naik nyata");

  // LOESS dan Holt
  await pilih.selectOption("LOESS");
  await expect(debora).toContainText("Pola naik");
  await expect(debora).toContainText("turun lalu naik");
  await pilih.selectOption("HOLT");
  await expect(tab.locator("[data-tabel-tren] thead")).toContainText("Prakiraan");
  await tab.locator('[data-pilih-siswa="SIS-E4"]').click();
  await expect(tab.locator("[data-kartu-tren]")).toContainText("Prakiraan 30 hari");
  await page.screenshot({ path: test.info().outputPath("tren-holt.png"), fullPage: true });

  // EWMA: batas kendali, AI bekerja sesuai metode
  await pilih.selectOption("EWMA");
  await expect(tab.locator("[data-kartu-tren]")).toContainText("Batas kendali");
  await expect(tab.locator('[data-pilih-siswa="SIS-E4"]').locator("xpath=ancestor::tr")).toContainText("Bergeser turun");
  await page.screenshot({ path: test.info().outputPath("tren-ewma.png"), fullPage: true });
  await tab.locator("[data-analisis-ai]").click();
  await expect(tab.locator("[data-panel-ai]")).toContainText("EWMA");
  expect(terakhirAi.metode).toBe("EWMA");
});
