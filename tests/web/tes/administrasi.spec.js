// Administrasi Sekolah Tahap A: kepala sekolah menunjuk operator dan memilih submodulnya; operator hanya melihat menu Administrasi.
const { test, expect } = require("../bantu");

test.describe.configure({ mode: "serial" });

test("akun operator tanpa penunjukan tidak bisa membuka menu pembelajaran", async ({ page, masuk }) => {
  await masuk("operator");
  await page.goto("/dashboard");
  // Halaman awal operator = Administrasi; tanpa submodul tampil pesan dari server
  await expect(page).toHaveURL(/\/dashboard\/administrasi$/);
  await expect(page.getByText("belum diberikan kepada akun Anda")).toBeVisible();
  await page.goto("/dashboard/jadwal");
  await expect(page).toHaveURL(/\/dashboard\/administrasi$/);
  await expect(page.locator(".app-sidebar")).not.toContainText("Jadwal");
});

// Menu aksi tertutup bila halaman tergulir (mis. tata letak bergeser setelah simpan); buka ulang sampai itemnya tampil
async function bukaAksi(page, tombol, item) {
  await expect(async () => {
    await page.getByRole("button", { name: tombol }).click();
    await expect(page.getByRole("menuitem", { name: item })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("menuitem", { name: item }).click();
}

test("kepsek menunjuk operator; operator melihat submodul yang dicentang saja", async ({ page, masuk }) => {
  await masuk("kepsek");
  await page.goto("/dashboard/administrasi");
  await expect(page.locator("[data-submodul]")).toHaveCount(10);
  await page.getByRole("button", { name: "Tunjuk operator" }).click();
  await page.locator("#opAkun").selectOption({ label: "Maria Yeimo · Operator Sekolah · operator.e2e" });
  await page.getByLabel(/^Surat & Arsip/).check();
  await page.getByLabel(/^Inventaris/).check();
  await page.locator("#opCatatan").fill("Staf tata usaha");
  await page.getByRole("button", { name: "Tunjuk", exact: true }).click();
  await expect(page.locator(".swal2-toast")).toContainText("ditunjuk sebagai operator");
  const baris = page.locator('[data-operator="operator.e2e"]');
  await expect(baris).toContainText("Surat & Arsip");
  await expect(baris).toContainText("Inventaris");

  // Ubah submodul lewat menu ⋮: tambah SPMB
  await bukaAksi(page, "Aksi untuk Maria Yeimo", "Ubah submodul");
  await page.getByLabel(/^SPMB/).check();
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(baris).toContainText("SPMB");

  await masuk("operator");
  await page.goto("/dashboard/administrasi");
  await expect(page.locator("[data-penunjukan]")).toContainText("SPMB, Surat & Arsip, Inventaris");
  await expect(page.locator("[data-submodul]")).toHaveCount(3);
  await expect(page.locator('[data-submodul="KEUANGAN"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tunjuk operator" })).toHaveCount(0);
  await expect(page.locator(".app-sidebar")).toContainText("Administrasi");

  // Panduan operator langsung membuka tab Administrasi Sekolah, hanya bagian submodul yang diberikan
  await page.goto("/dashboard/panduan");
  await expect(page.getByText("SPMB: membuka gelombang pendaftaran")).toBeVisible();
  await expect(page.getByText("Menunjuk operator administrasi")).toHaveCount(0);
});

test("admin melihat daftar operator tanpa bisa menunjuk; kepsek mencabut", async ({ page, masuk }) => {
  await masuk("admin");
  await page.goto("/dashboard/administrasi");
  await expect(page.locator('[data-operator="operator.e2e"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Tunjuk operator" })).toHaveCount(0);
  await expect(page.getByText("Hanya kepala sekolah yang dapat menunjuk")).toBeVisible();

  await masuk("kepsek");
  await page.goto("/dashboard/administrasi");
  await bukaAksi(page, "Aksi untuk Maria Yeimo", "Cabut penunjukan");
  await page.getByRole("button", { name: "Cabut", exact: true }).click();
  await expect(page.getByText("Belum ada operator.")).toBeVisible();
});
