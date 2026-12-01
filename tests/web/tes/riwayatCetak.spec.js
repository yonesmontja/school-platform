// Muatan lokal & riwayat cetak rapor: mapel Muatan Lokal tercetak di bagian tersendiri dengan jumlah & rata-rata per kelompok
// dan seluruhnya; setiap Cetak PDF tercatat per siswa (kartu di Pusat Rapor → halaman Riwayat Cetak Rapor, ekspor PDF & Excel).
// Kelompok IPA dikembalikan di akhir.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Muatan lokal di rapor dan riwayat cetak rapor per siswa", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  const admin = await masukApi("admin");
  try {
    expect((await kirim(admin, "PUT", "/subjects/MPL-EIPA", { nama_mapel: "IPA", kkm: 70, id_guru: "GR-E2", kelompok: "Muatan Lokal", nama_rapor: "Ilmu Alam Lokal" })).status).toBe(200);
    await page.context().addInitScript(() => {
      window.open = () => ({ document: { write() {}, close() {} }, focus() {}, print() {}, close() {} });
    });
    await masuk("admin");
    await page.goto("/dashboard/rapor");
    await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
    await page.locator('xpath=//label[contains(normalize-space(.), "Peserta Didik")]/following::select[1]').first().selectOption("SIS-E2");

    // Tabel A: blok Muatan Lokal dengan nama di rapor, jumlah & rata-rata per kelompok dan seluruh mapel
    const pratinjau = page.locator(".rapor-preview");
    await expect(pratinjau.locator('[data-kelompok-mapel="Muatan Lokal"]')).toBeVisible({ timeout: 60_000 });
    await expect(pratinjau.locator('[data-kelompok-mapel="Mata Pelajaran Umum"]')).toBeVisible();
    await expect(pratinjau).toContainText("Ilmu Alam Lokal");
    await expect(pratinjau).toContainText("Rata-rata nilai Muatan Lokal");
    await expect(pratinjau).toContainText("Jumlah nilai seluruh mata pelajaran");

    // Kartu riwayat cetak: belum → 1 kali setelah Cetak PDF
    const kartu = page.locator("[data-kartu-cetak-rapor]");
    await expect(kartu.locator("[data-jumlah-cetak]")).toHaveText("Belum dicetak", { timeout: 30_000 });
    await page.getByRole("button", { name: /Cetak PDF/ }).click();
    await expect(kartu.locator("[data-jumlah-cetak]")).toHaveText("1 kali dicetak", { timeout: 30_000 });
    await expect(kartu).toContainText("Terakhir");

    // Halaman Riwayat Cetak Rapor tersaring ke siswa itu
    await kartu.click();
    await expect(page).toHaveURL(/riwayat-cetak\?.*id_siswa=SIS-E2/, { timeout: 60_000 });
    const ringkas = page.locator("[data-tabel-ringkasan-cetak] tbody tr");
    await expect(ringkas).toHaveCount(1, { timeout: 30_000 });
    await expect(ringkas.first()).toContainText("Debora Tabuni");
    const rinci = page.locator("[data-tabel-rincian-cetak] tbody tr");
    await expect(rinci).toHaveCount(1);
    await expect(rinci.first()).toContainText("Rapor lengkap");
    await expect(rinci.first()).toContainText("Admin");

    // Ekspor PDF & Excel template resmi
    for (const jenis of ["pdf", "xlsx"]) {
      const unduh = page.waitForEvent("download", { timeout: 60_000 });
      await page.locator(`[data-ekspor-riwayat="${jenis}"]`).click();
      const d = await unduh;
      expect(d.suggestedFilename()).toMatch(new RegExp(`^Riwayat_Cetak_Rapor_.*\\.${jenis}$`));
    }
  } finally {
    await kirim(admin, "PUT", "/subjects/MPL-EIPA", { nama_mapel: "IPA", kkm: 70, id_guru: "GR-E2", kelompok: "Mata Pelajaran Umum", nama_rapor: "" });
  }
});
