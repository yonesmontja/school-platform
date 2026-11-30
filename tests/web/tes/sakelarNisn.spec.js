// Sakelar NISN: NISN yang tersimpan belum resmi, jadi bawaannya tidak tercetak di rapor. Admin menyalakan
// "Aktifkan NISN" di Pengaturan Sekolah (dengan konfirmasi ringkasan NISN), lalu NISN tampil di sampul rapor.
// Halaman masuk menyebut username, bukan NISN. Sakelar dimatikan lagi di akhir.
const { test, expect, masukApi, API } = require("../bantu");

const aturNisn = async (sesi, nyala) => fetch(`${API}/api/settings`, {
  method: "POST", headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
  body: JSON.stringify({ tampilkan_nisn: nyala }),
});

const bukaSampul = async (page) => {
  await page.goto("/dashboard/rapor");
  await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
  await page.locator('xpath=//label[contains(normalize-space(.), "Peserta Didik")]/following::select[1]').first().selectOption("SIS-E3");
  await expect(page.locator(".rapor-preview [data-nisn-rapor]")).toBeAttached({ timeout: 30_000 });
};

test("Sakelar NISN: rapor tanpa NISN sampai admin mengaktifkannya", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  const admin = await masukApi("admin");
  try {
    await aturNisn(admin, false);
    await masuk("admin");
    await bukaSampul(page);
    await expect(page.locator(".rapor-preview [data-nisn-rapor]")).toHaveText("");
    await expect(page.locator(".rapor-preview")).not.toContainText("9000003");

    // Aktifkan NISN di Pengaturan: konfirmasi menampilkan ringkasan NISN siswa aktif
    await page.goto("/dashboard/pengaturan");
    const sakelar = page.locator("[data-sakelar-nisn]");
    await expect(sakelar).not.toBeChecked({ timeout: 30_000 });
    await sakelar.click();
    await expect(page.getByText("Aktifkan NISN?")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".swal2-html-container")).toContainText("belum diubah sejak sakelar ini dibuat");
    await page.getByRole("button", { name: "Ya, aktifkan" }).click();
    await expect(sakelar).toBeChecked();
    await page.getByRole("button", { name: /Simpan Pengaturan/ }).click();
    await expect(page.locator(".swal2-popup")).toContainText(/berhasil|disimpan/i, { timeout: 30_000 });

    await bukaSampul(page);
    await expect(page.locator(".rapor-preview [data-nisn-rapor]")).toHaveText("9000003");
  } finally {
    await aturNisn(admin, false);
  }
});

test("Halaman masuk siswa meminta username, bukan NISN", async ({ page }) => {
  await page.goto("/login?peran=siswa");
  await expect(page.locator("label[for=masuk-login]")).toHaveText("Username siswa", { timeout: 60_000 });
  await expect(page.locator(".masuk-petunjuk")).not.toContainText("NISN");
});
