// Tab Penilaian di halaman Rapor: kelengkapan penilaian tiap siswa per mapel → jenis penilaian (lembar dinilai / diadakan),
// saring mapel & siswa belum lengkap, tampilan rata-rata, ekspor PDF dan Excel.
const fs = require("fs");
const path = require("path");
const { test, expect, API } = require("../bantu");

test("wali kelas melihat kelengkapan penilaian per mapel dan jenis, lalu mengekspornya", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  await masuk("admin");
  // Rekap contoh: Matematika Ulangan 2 lembar (siswa 1 lengkap, siswa 2 sebagian, lainnya belum), UAS/PAS 1 lembar untuk semua
  await page.route("**/api/rapor/rekap-penilaian**", async (route) => {
    const asal = new URL(route.request().url());
    const res = await fetch(`${API}/api/rapor/data${asal.search}`, { headers: { Authorization: route.request().headers().authorization, Accept: "application/json" } });
    const siswa = (await res.json()).students.map((s) => s.id_siswa);
    const n = (id_siswa, id_jenis, tanggal, nilai) => ({ id_siswa, id_mapel: "MPL-EMTK", id_jenis, id_materi: "MTR-E1", nama_materi: "Pecahan Sederhana", tanggal, nilai });
    const nilai = [
      n("SIS-E1", "JNS-UH", "2026-10-05", 80), n("SIS-E1", "JNS-UH", "2026-10-12", 90), n("SIS-E2", "JNS-UH", "2026-10-05", 70),
      ...siswa.map((s) => n(s, "JNS-PAS", "2026-11-23", 75)),
    ];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      nilai, remedial: [{ id_siswa: "SIS-E2", id_mapel: "MPL-EMTK", jumlah: 1 }],
      jenis: [{ id_jenis: "JNS-UH", kategori_penilaian: "Ulangan", jenis_asesmen: "FORMATIF" }, { id_jenis: "JNS-PAS", kategori_penilaian: "UAS/PAS", jenis_asesmen: "SUMATIF" }],
    }) });
  });
  await page.goto("/dashboard/rapor");
  await page.locator('xpath=//label[contains(normalize-space(.), "Periode")]/following::select[1]').first().selectOption("PER-E2E");
  await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
  await page.locator("[data-tab-penilaian]").click();

  const rekap = page.locator("[data-rekap-penilaian]");
  await expect(rekap).toBeVisible({ timeout: 30_000 });
  await expect(rekap.locator("thead th", { hasText: "MTK" })).toHaveAttribute("colspan", "2");
  await expect(rekap.locator("thead th", { hasText: "UAS/PAS" })).toContainText("1 lbr");
  const baris = rekap.locator("tbody tr");
  const jumlahSiswa = await baris.count();
  expect(jumlahSiswa).toBeGreaterThan(2);
  const sel = (id, jenis) => rekap.locator(`[data-rekap-sel="${id}|matematika|${jenis}"]`);
  const kosong = rekap.locator('[data-rekap-sel$="|matematika|JNS-UH"][data-tingkat="kosong"]').first();
  await expect(sel("SIS-E1", "JNS-UH")).toHaveText("2/2");
  await expect(sel("SIS-E1", "JNS-UH")).toHaveAttribute("data-tingkat", "lengkap");
  await expect(sel("SIS-E2", "JNS-UH")).toHaveText("1/2");
  await expect(sel("SIS-E2", "JNS-UH")).toHaveAttribute("data-tingkat", "sebagian");
  await expect(sel("SIS-E2", "JNS-UH")).toHaveAttribute("title", /Belum dinilai:\n12 Okt · Pecahan Sederhana/);
  await expect(kosong).toHaveText("0/2");
  await expect(baris.filter({ has: page.locator('[data-rekap-sel="SIS-E1|matematika|JNS-UH"]') })).toContainText("100%");
  await expect(baris.filter({ has: page.locator('[data-rekap-sel="SIS-E2|matematika|JNS-UH"]') })).toContainText("1 remed");
  await expect(rekap.locator("tfoot")).toContainText(`1/${jumlahSiswa}`);

  await rekap.screenshot({ path: path.join(__dirname, "../hasil/rekap-penilaian.png") });

  // Rata-rata nilai
  await rekap.locator('[data-rekap-tampil="rata"]').click();
  await expect(sel("SIS-E1", "JNS-UH")).toHaveText("85");
  await expect(rekap.locator('[data-rekap-sel$="|matematika|JNS-UH"][data-tingkat="kosong"]').first()).toHaveText("·");
  await rekap.locator('[data-rekap-tampil="lengkap"]').click();

  // Hanya siswa yang belum lengkap
  await rekap.locator("[data-rekap-belum]").check();
  await expect(baris).toHaveCount(jumlahSiswa - 1);

  for (const [tombol, ext] of [["[data-rekap-pdf]", ".pdf"], ["[data-rekap-xlsx]", ".xlsx"]]) {
    const [unduhan] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), rekap.locator(tombol).click()]);
    expect(unduhan.suggestedFilename()).toMatch(new RegExp(`^Rekap_Penilaian_.*\\${ext}$`));
    const tujuan = path.join(__dirname, "../hasil", `rekap-penilaian${ext}`);
    await unduhan.saveAs(tujuan);
    const isi = fs.readFileSync(tujuan);
    expect(isi.length).toBeGreaterThan(3000);
    expect(isi.subarray(0, 2).toString()).toBe(ext === ".pdf" ? "%P" : "PK");
  }
});
