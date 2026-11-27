// Mapel gabungan (PJOK): admin mencentang materi mapel lain di lembar verifikasi, lalu melihat nilai proses.
// Sakelar NIP di Pengaturan: bawaan mati, kolom NIP kepala sekolah baru muncul bila dinyalakan.
const { test, expect, masukApi, API } = require("../bantu");

async function panggil(sesi, method, path, body) {
  const res = await fetch(`${API}/api${path}`, {
    method, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => ({}));
}

test("admin memverifikasi materi PJOK dan melihat nilai prosesnya", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  const sesi = await masukApi("admin");
  const nama = `PJOK Uji ${Date.now()}`;
  const mapel = (await panggil(sesi, "POST", "/subjects", { nama_mapel: nama, kelompok: "Wajib", kkm: 75 })).data;
  try {
    await masuk("admin");
    await page.goto("/dashboard/mapel-gabungan");
    await page.locator("#pilihMapel").selectOption(mapel.id_mapel);
    const lembar = page.locator("[data-lembar-verifikasi]");
    await expect(lembar).toBeVisible({ timeout: 30_000 });

    // Centang satu materi Matematika, simpan, dan konfirmasi
    const baris = lembar.locator("tr", { hasText: "Pecahan Sederhana" }).first();
    await baris.locator("input[type=checkbox]").check();
    await expect(page.getByText("ada perubahan yang belum disimpan")).toBeVisible();
    await page.locator("[data-simpan-verifikasi]").click();
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText(/Lembar verifikasi .* disimpan: 1 materi/)).toBeVisible({ timeout: 15_000 });
    await expect(lembar.locator("tr", { hasText: "Pecahan Sederhana" }).first().locator("input[type=checkbox]")).toBeChecked();
    await expect(lembar.locator("tr", { hasText: "Pecahan Sederhana" }).first()).toContainText("Admin");

    // Nilai proses satu kelas
    await page.getByRole("tab", { name: "Nilai proses" }).click();
    await expect(page.locator("[data-nilai-proses], .alert-warning").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Belum ada materi yang dicentang")).toHaveCount(0);

    // Sakelar NIP: bawaan mati, kolom NIP kepala sekolah tersembunyi sampai dinyalakan (tidak disimpan)
    await page.goto("/dashboard/pengaturan");
    const sakelar = page.locator("[data-sakelar-nip]");
    await expect(sakelar).toBeVisible({ timeout: 30_000 });
    await expect(sakelar).not.toBeChecked();
    await expect(page.locator("#nipKepsek")).toHaveCount(0);
    await sakelar.check();
    await expect(page.locator("#nipKepsek")).toBeVisible();
  } finally {
    await panggil(sesi, "DELETE", `/subjects/${mapel.id_mapel}`);
  }
});
