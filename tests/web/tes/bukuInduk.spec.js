// Cetak Buku Induk: dokumen A4 tersendiri (kop, lembar identitas A–E, lajur hasil belajar lintas semester,
// catatan tiap semester), bukan cetakan halaman web Rekam Jejak.
const path = require("path");
const { test, expect } = require("../bantu");

test("cetak buku induk memakai template dokumen khusus", async ({ page, masuk }) => {
  test.setTimeout(120_000);
  await page.context().addInitScript(() => { window.print = () => {}; });
  await masuk("admin");
  await page.goto("/dashboard/rekam-jejak?siswa=SIS-E1");
  const tombol = page.locator("[data-cetak-buku-induk]");
  await expect(tombol).toBeVisible({ timeout: 30_000 });
  const [dok] = await Promise.all([page.waitForEvent("popup"), tombol.click()]);
  await expect(dok.locator(".judul-induk h1")).toHaveText("BUKU INDUK PESERTA DIDIK", { timeout: 30_000 });
  await expect(dok.locator(".kop-resmi")).toBeVisible();
  for (const judul of ["A. Keterangan tentang diri peserta didik", "B. Keterangan orang tua kandung", "C. Keterangan wali", "D. Riwayat pendidikan", "E. Meninggalkan sekolah", "F. Perkembangan hasil belajar"]) {
    await expect(dok.locator(".bagian h2", { hasText: judul })).toHaveCount(1);
  }
  await expect(dok.locator("table.lajur thead th").nth(3)).toContainText("·"); // kolom semester: kelas + tahun ajaran · semester
  await expect(dok.locator("table.lajur tbody tr.ringkas").first()).toContainText("Rata-rata");
  // Tanda tangan kepala sekolah tidak berupa gambar (ruang tanda tangan basah)
  await expect(dok.locator(".ttd-induk img")).toHaveCount(0);
  await dok.pdf({ path: path.join(__dirname, "../hasil/buku-induk.pdf"), format: "A4", printBackground: true, preferCSSPageSize: true });
});
