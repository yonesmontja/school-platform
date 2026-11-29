// Kalender Akademik: admin menyusun draf (agenda baku + agenda baru), kepala sekolah menetapkan,
// lalu hari libur hasil Kaldik berlaku dan menu Hari Libur menolak perubahan di rentangnya.
// Memakai tahun ajaran jauh (2040/2041) agar tidak memengaruhi tes lain.
const { test, expect, masukApi, API } = require("../bantu");

const TAHUN = "2040/2041";

test("Kalender Akademik: draf, agenda, penetapan oleh kepala sekolah", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  await masuk("admin");
  await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent(TAHUN)}`);
  await page.locator("[data-kaldik-buat]").click();
  await page.getByRole("button", { name: "Buat draf" }).click();
  await expect(page.locator('[data-kaldik-status="DRAF"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-tetapkan-kaldik]")).toHaveCount(0); // admin tidak menetapkan
  await expect(page.locator("tr", { hasText: "Masa Pengenalan Lingkungan Sekolah" }).locator("[data-agenda-cek]")).toBeVisible();
  await expect(page.locator('[data-ringkasan="Ganjil"] [data-minggu-efektif]')).not.toHaveText("");

  // Tambah libur sekolah 1 Agustus 2040 (Rabu)
  await page.locator("[data-tambah-agenda]").click();
  await page.locator("#agNama").fill("Libur HUT Sekolah E2E");
  await page.locator("#agKat").selectOption("LIBUR_SEKOLAH");
  await page.locator("#agMulai").fill("2040-08-01");
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.locator("tr", { hasText: "Libur HUT Sekolah E2E" })).toBeVisible();

  // Kepala sekolah menetapkan
  await masuk("kepsek");
  await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent(TAHUN)}`);
  await page.locator("[data-tetapkan-kaldik]").click();
  await expect(page.locator(".swal2-popup")).toContainText("berlaku di seluruh aplikasi");
  await page.locator("#kdSk").fill("421/E2E/2040");
  await page.getByRole("button", { name: "Tetapkan" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("ditetapkan");
  await page.locator(".swal2-confirm").click();
  await expect(page.locator('[data-kaldik-status="DITETAPKAN"]')).toBeVisible();
  await expect(page.locator('[data-kaldik-status="DITETAPKAN"]')).toContainText("SK 421/E2E/2040");

  // Hari libur hasil Kaldik berlaku; menu Hari Libur menolak perubahan di rentangnya
  const admin = await masukApi("admin");
  const h = await (await fetch(`${API}/api/hari-libur?tahun=2040`, { headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json" } })).json();
  expect(h.data.find((x) => x.tanggal.startsWith("2040-08-01"))?.id_kaldik).toBeTruthy();
  const tolak = await fetch(`${API}/api/hari-libur`, {
    method: "POST", headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ tanggal: "2040-09-04", nama: "Coba", jenis: "SEKOLAH" }),
  });
  expect(tolak.status).toBe(409);
  await page.screenshot({ path: require("path").join(__dirname, "../hasil/kaldik.png"), fullPage: true });
});
