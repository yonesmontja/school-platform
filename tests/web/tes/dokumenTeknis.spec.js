// Dokumen Teknis (khusus Admin): sampul, daftar isi yang melompat ke bab, diagram SVG, data hidup dari sistem;
// kepala sekolah tidak bisa membuka halaman maupun menunya.
const path = require("path");
const { test, expect } = require("../bantu");

test("admin membaca dokumen teknis lengkap dengan diagram dan daftar isi", async ({ page, masuk }) => {
  test.setTimeout(240_000); // API tes tanpa cache: dokumen disusun ulang dari Markdown tiap permintaan
  await masuk("admin");
  await page.goto("/dashboard/dokumen-teknis");
  const dok = page.locator("[data-dokumen-teknis]");
  await expect(dok.locator(".dt-sampul h1")).toContainText("SAPrapor", { timeout: 120_000 });
  await expect(dok.locator("[data-statistik]")).toContainText("Endpoint API");
  expect(await dok.locator("figure.dt-gambar svg").count()).toBeGreaterThanOrEqual(20);
  await expect(dok.locator(".dt-galat")).toHaveCount(0);

  // Daftar isi: cari lalu lompat ke subbab
  await dok.getByPlaceholder("Cari bagian…").fill("use case");
  await dok.locator(".dt-samping a", { hasText: "3.6 Diagram Use Case" }).click();
  await expect(page.locator("#gambar-3-2")).toBeInViewport({ timeout: 10_000 });
  await page.locator("#gambar-3-2").screenshot({ path: path.join(__dirname, "../hasil/dokumen-teknis-usecase.png") });
  await page.screenshot({ path: path.join(__dirname, "../hasil/dokumen-teknis-tengah.png") });
  // Daftar isi tetap terlihat (menempel) saat dokumen digulir jauh ke bawah
  const kotak = await dok.locator(".dt-samping").boundingBox();
  expect(kotak.y).toBeGreaterThanOrEqual(0);

  // Lampiran berisi data hidup dari router
  await expect(dok.locator(".dt-isi").last()).toContainText("/dokumen-teknis");
  await dok.getByPlaceholder("Cari bagian…").fill("");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(__dirname, "../hasil/dokumen-teknis.png") });

  // Tab Panduan Penilaian (Excel): parameter hidup, data telusur rombel, unduh buku kerja ber-rumus
  await page.locator('[data-tab-dt="penilaian"]').click();
  const pp = page.locator("[data-panduan-penilaian]");
  await expect(pp.locator('[data-ringkas="Mode kalkulasi rapor"]')).toContainText(/[123] · /, { timeout: 60_000 });
  await expect(pp.locator('[data-ringkas="Data telusur"]')).toContainText("siswa");
  await page.screenshot({ path: path.join(__dirname, "../hasil/dokumen-teknis-penilaian.png") });
  const [unduhan] = await Promise.all([page.waitForEvent("download"), pp.locator("[data-unduh-xlsx-penilaian]").click()]);
  expect(unduhan.suggestedFilename()).toMatch(/^Panduan_Penilaian_STNKM_.+\.xlsx$/);
  const ExcelJS = require(path.resolve(__dirname, "../../../apps/web/node_modules/exceljs"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await unduhan.path());
  const nama = wb.worksheets.map((w) => w.name);
  expect(nama).toEqual(["Sampul", "1 Alur", "2 Parameter", "3 Rumus", "4 Jurnal (+-)", "5 SOP", "6 Simulasi", "7 Telusur Nilai", "8 Telusur Jurnal", "9 Telusur Rapor", "10 Fitur Pendukung", "11 Banding SIS", "12 Istilah", "Riwayat"]);
  // Rumus hidup memakai nama terdefinisi dari sheet Parameter
  expect(wb.definedNames.model.map((d) => d.name)).toEqual(expect.arrayContaining(["Mode", "Bobot", "BatasRemedial", "KKTP_C", "KKTP_B", "KKTP_SB"]));
  expect(String(wb.getWorksheet("9 Telusur Rapor").getCell("C4").value.formula)).toContain("COUNTIF(T7:T");
  expect(JSON.stringify(wb.getWorksheet("4 Jurnal (+-)").getCell("A4").value)).toContain("negatif dan positif");

  // Menu Akun & Sistem memuat Dokumen Teknis untuk admin, tidak untuk kepala sekolah
  await expect(page.locator('a[href="/dashboard/dokumen-teknis"]').first()).toBeAttached();
  await masuk("kepsek");
  await page.goto("/dashboard/dokumen-teknis");
  await expect(page).not.toHaveURL(/dokumen-teknis/, { timeout: 60_000 });
  await expect(page.locator('a[href="/dashboard/dokumen-teknis"]')).toHaveCount(0);
});
