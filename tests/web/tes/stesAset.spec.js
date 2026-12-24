// STES × Aset (kurikulum PBPM): guru menandai materi dengan tombol STES & aset, heatmap menghitung cakupan & capaian,
// klik sel membuka daftar materinya; Filosofi Lembaga diubah kepala sekolah dan sakelar beranda tersimpan.
const { test, expect, api, masukApi, API } = require("../bantu");

async function kirim(sesi, method, path, body) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} gagal: ${res.status} ${await res.text()}`);
  return res.json();
}

test("guru menandai materi STES × Aset, lalu heatmap menghitungnya di selnya", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  await masuk("guru");
  await page.goto("/dashboard/master-materi");
  await page.getByRole("button", { name: /Tambah Data/ }).click({ timeout: 60_000 });

  const modal = page.locator(".modal-content");
  const pilihan = modal.locator("select.form-select");
  await pilihan.nth(0).selectOption({ label: "Matematika" });
  await pilihan.nth(1).selectOption({ label: "4A" });
  await pilihan.nth(2).selectOption({ index: 1 });
  await pilihan.nth(3).selectOption({ label: "Pemahaman Konsep (semua mapel)" });
  await modal.getByPlaceholder("Contoh: Sistem Tata Surya").fill("Hitung Hasil Kebun E2E");

  const penanda = modal.locator('[data-penanda-stes-aset="materi"]');
  await expect(penanda).toBeVisible();
  await penanda.locator('[data-penanda="stes-ENTREPRENEURSHIP"]').click();
  await penanda.locator('[data-penanda="aset-ALAM"]').click();
  await expect(penanda.locator('[data-penanda="stes-ENTREPRENEURSHIP"]')).toHaveAttribute("aria-pressed", "true");
  await modal.screenshot({ path: test.info().outputPath("form-materi-penanda.png") });
  await modal.getByRole("button", { name: "Simpan" }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });

  await page.getByPlaceholder("Cari data...").fill("Hitung Hasil Kebun E2E");
  // Kolom PBPM bisa terlipat ke baris rincian di layar sempit: cukup periksa teks barisnya
  await expect(page.locator(".tabulator-row").filter({ hasText: "Hitung Hasil Kebun E2E" })).toContainText("Entrepreneurship × Alam", { timeout: 30_000 });

  // Heatmap: sel Entrepreneurship × Alam memuat materi itu
  await page.goto("/dashboard/stes-aset");
  const sel = page.locator('[data-sel="ENTREPRENEURSHIP-ALAM"]');
  await expect(sel).toBeVisible({ timeout: 60_000 });
  await expect(sel).not.toContainText("belum disentuh");
  await sel.click();
  await expect(page.locator("[data-daftar-materi]").first()).toContainText("Hitung Hasil Kebun E2E");
  await page.locator('[data-ukuran="capaian"]').click();
  await expect(page.locator('[data-heatmap="capaian"]')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("heatmap-stes-aset.png"), fullPage: true });
});

test("kepala sekolah mengubah Filosofi Lembaga; guru hanya melihat", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  const kepsek = await masukApi("kepsek");
  const awal = (await api(kepsek, "/filosofi")).data;
  try {
    await masuk("kepsek");
    await page.goto("/dashboard/stes-aset?tab=filosofi");
    const kartu = page.locator("[data-filosofi]");
    await expect(kartu.locator('[data-isian="visi"]')).toHaveValue("Mencintai dan Memiliki Daerahnya", { timeout: 60_000 });
    await kartu.locator('[data-isian="visi"]').fill("Mencintai dan Memiliki Daerahnya E2E");
    await kartu.locator("[data-sakelar-filosofi]").check();
    await kartu.locator("[data-simpan-filosofi]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Filosofi tersimpan");

    const publik = await (await fetch(`${API}/api/sekolah-publik`)).json();
    expect(publik.data.filosofi.visi).toBe("Mencintai dan Memiliki Daerahnya E2E");

    await masuk("guru");
    await page.goto("/dashboard/stes-aset?tab=filosofi");
    await expect(page.locator('[data-filosofi] [data-isian="visi"]')).toHaveAttribute("readonly", "");
    await expect(page.locator("[data-simpan-filosofi]")).toHaveCount(0);
  } finally {
    await kirim(kepsek, "PUT", "/filosofi", { filosofi: awal.filosofi, tampilkan: awal.tampilkan });
  }
});
