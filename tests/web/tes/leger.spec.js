// Leger nilai rapor satu kelas di halaman Rapor: tabel siswa × mapel dengan statistik, ekspor PDF dan Excel (.xlsx).
const fs = require("fs");
const path = require("path");
const { test, expect, API } = require("../bantu");

test("wali kelas membuka leger kelas dan mengekspornya ke PDF dan Excel", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  await masuk("admin");
  // Kelas uji belum punya nilai: sisipkan nilai contoh ke data rapor (di atas dan di bawah KKM) agar leger teruji
  await page.route("**/api/rapor/data**", async (route) => {
    const asal = new URL(route.request().url());
    const res = await fetch(API + asal.pathname + asal.search, { headers: { Authorization: route.request().headers().authorization, Accept: "application/json" } });
    const data = await res.json();
    const contoh = [[90, 80], [60, 72], [78, 65], [85, 95]];
    data.nilai = data.students.flatMap((s, i) => [["MPL-EMTK", contoh[i % 4][0]], ["MPL-EIPA", contoh[i % 4][1]]].map(([id_mapel, nilai]) => ({
      id_nilai: `UJI-${s.id_siswa}-${id_mapel}`, id_siswa: s.id_siswa, id_mapel, id_materi: "MTR-E1", nilai, tipe_nilai: "REGULER",
      poin_S: nilai, poin_T: nilai, poin_N: nilai, poin_K: nilai, poin_M: nilai, materi: { nama_materi: "Pecahan Sederhana" },
    })));
    data.jurnal = [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  });
  await page.goto("/dashboard/rapor");
  // Semester uji yang berisi nilai (lihat SiapkanE2e)
  await page.locator('xpath=//label[contains(normalize-space(.), "Periode")]/following::select[1]').first().selectOption("PER-E2E");
  await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
  await page.locator("[data-tab-leger]").click();

  const leger = page.locator("[data-leger]");
  await expect(leger).toBeVisible({ timeout: 30_000 });
  await expect(leger.locator("thead th").filter({ hasText: "MTK" })).toHaveCount(1);
  await expect(leger.locator("tbody tr").first()).toBeVisible();
  await expect(leger.locator("tfoot")).toContainText("Rata-rata kelas");
  // Nilai terisi; nilai di bawah KKM (MTK 60 < 75, IPA 65 < 70) ditandai merah; statistik per mapel
  const debora = leger.locator("tbody tr", { hasText: "Debora" });
  await expect(debora.locator("td.text-danger").first()).toHaveText("60");
  await expect(leger.locator("tbody tr", { hasText: "Abner" })).toContainText("90");
  await expect(leger.locator("tfoot tr", { hasText: "Tertinggi" })).toContainText("90");
  await expect(leger.locator("tfoot tr", { hasText: "Tuntas" })).toContainText("3/4");
  await leger.screenshot({ path: path.join(__dirname, "../hasil/leger.png") });
  // Peringkat tersembunyi sampai dinyalakan
  await expect(leger.locator("thead th", { hasText: "Peringkat" })).toHaveCount(0);
  await leger.getByLabel("Peringkat").check();
  await expect(leger.locator("thead th", { hasText: "Peringkat" })).toHaveCount(1);

  for (const [tombol, ext] of [["[data-leger-pdf]", ".pdf"], ["[data-leger-xlsx]", ".xlsx"]]) {
    const [unduhan] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), leger.locator(tombol).click()]);
    expect(unduhan.suggestedFilename()).toMatch(new RegExp(`^Leger_.*\\${ext}$`));
    const tujuan = path.join(__dirname, "../hasil", `leger${ext}`);
    await unduhan.saveAs(tujuan);
    const isi = fs.readFileSync(tujuan);
    expect(isi.length).toBeGreaterThan(3000);
    // PDF diawali %PDF, XLSX adalah arsip zip (PK)
    expect(isi.subarray(0, 2).toString()).toBe(ext === ".pdf" ? "%P" : "PK");
  }

  // Klik nama siswa membuka pratinjau rapor siswa itu
  await leger.locator("tbody tr").first().locator("button").first().click();
  await expect(page.locator(".rapor-preview")).toBeVisible({ timeout: 30_000 });
});
