// Situs uji coba demo.saprapor.com.
// - Situs asli: menu & halaman "Uji Coba (Demo)" khusus Admin; tanpa templat data, tombol aktifkan terkunci dan ada petunjuk.
// - Situs demo (status disimulasikan): pita "MODE UJI COBA" dengan hitung mundur di dasbor & halaman masuk, menu Uji Coba
//   disembunyikan, tautan "Perubahan Anda" membuka Log Aktivitas tersaring ke akun sendiri.
const path = require("path");
const { test, expect } = require("../bantu");

test("admin situs asli membuka halaman kendali uji coba", async ({ page, masuk }) => {
  await masuk("admin");
  await page.goto("/dashboard/uji-coba");
  await expect(page.getByRole("heading", { name: "Uji Coba (Demo)" })).toBeVisible();
  await expect(page.getByText("Templat data uji coba belum dibuat.")).toBeVisible();
  await expect(page.locator("[data-aktifkan-uji-coba]")).toBeDisabled();
  await expect(page.locator('a[href="/dashboard/uji-coba"]').first()).toBeAttached();
  // Di situs asli tidak ada pita uji coba
  await expect(page.locator("[data-pita-uji-coba]")).toHaveCount(0);
  await page.screenshot({ path: path.join(__dirname, "../hasil/uji-coba-admin.png") });
});

test("kepala sekolah tidak melihat menu uji coba", async ({ page, masuk }) => {
  await masuk("kepsek");
  await page.goto("/dashboard");
  await expect(page.locator(".app-main")).toBeVisible();
  await expect(page.locator('a[href="/dashboard/uji-coba"]')).toHaveCount(0);
});

test("situs demo menampilkan pita hitung mundur dan tautan perubahan sendiri", async ({ page, masuk }) => {
  const berakhir = new Date(Date.now() + (6 * 24 + 5.5) * 3600 * 1000).toISOString();
  await page.route("**/api/demo/status", (r) => r.fulfill({
    json: { data: { demo: true, status: "BERJALAN", berakhir_pada: berakhir, sisa_detik: (6 * 24 + 5) * 3600, jam_uji: 168, ai_terpakai: 3, ai_batas: 30, akun_utama: "catrina" } },
  }));

  await page.goto("/login");
  await expect(page.locator("[data-pita-uji-coba]")).toContainText("dihapus otomatis dalam 6 hari 5 jam");

  await masuk("admin");
  await page.goto("/dashboard");
  const pita = page.locator("[data-pita-uji-coba]");
  await expect(pita).toContainText("Mode uji coba");
  await expect(pita).toContainText("AI 3/30 hari ini");
  await expect(page.locator('a[href="/dashboard/uji-coba"]')).toHaveCount(0);
  await page.screenshot({ path: path.join(__dirname, "../hasil/uji-coba-pita.png") });

  await pita.locator("[data-tautan-perubahan-saya]").click();
  await expect(page).toHaveURL(/\/dashboard\/log-aktivitas\?saya=1/);
  const idSaya = await page.evaluate(() => String(JSON.parse(localStorage.getItem("user") || "{}").id || ""));
  await expect(page.getByLabel("Pengguna")).toHaveValue(idSaya);
});
