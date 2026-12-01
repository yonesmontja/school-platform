// Gladi Tutup Semester dari aplikasi: admin menjalankan gladi pada salinan data, memantau sampai selesai, membaca temuan,
// mencatat tindak lanjut, lalu mengunduh berita acara (PDF) dan Excel. Data asli tidak berubah (semester aktif tetap).
const { test, expect, masukApi, API } = require("../bantu");

test("Gladi Tutup Semester: jalankan pada salinan, baca hasil, tindak lanjut, berita acara", async ({ page, masuk }) => {
  test.setTimeout(300_000);
  const admin = await masukApi("admin");
  const aktif = async () => (await (await fetch(`${API}/api/gladi-semester`, { headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json" } })).json()).aktif?.id_periode;
  const sebelum = await aktif();

  await masuk("admin");
  await page.goto("/dashboard/gladi-semester");
  await page.locator("[data-jalankan-gladi]").click({ timeout: 60_000 });
  await page.getByRole("button", { name: "Jalankan", exact: true }).click();
  // Selesai dalam beberapa puluh detik (halaman memantau sendiri)
  await expect(page.locator("[data-status-gladi]")).toHaveAttribute("data-status-gladi", /LULUS|TEMUAN/, { timeout: 240_000 });
  expect(await aktif()).toBe(sebelum);

  await page.getByRole("button", { name: "Semua", exact: true }).click();
  await expect(page.locator('[data-item-gladi="OK"]').first()).toBeVisible();
  await expect(page.locator("[data-detail-gladi]")).toContainText("Daftar periksa");

  // Tindak lanjut sebuah temuan (bila ada)
  const temuan = page.locator('[data-item-gladi="PERHATIAN"], [data-item-gladi="GAGAL"]').first();
  if (await temuan.count()) {
    await temuan.locator("[data-tindak-lanjut]").click();
    await page.locator(".swal2-textarea").fill("Sudah dicek wali kelas");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(temuan).toContainText("Sudah dibenahi", { timeout: 15_000 });
  }

  for (const jenis of ["pdf", "xlsx"]) {
    const unduh = page.waitForEvent("download", { timeout: 60_000 });
    await page.locator(`[data-ekspor-gladi="${jenis}"]`).click();
    expect((await unduh).suggestedFilename()).toMatch(new RegExp(`^Berita_Acara_Gladi_Tutup_Semester_.*\\.${jenis}$`));
  }
});
