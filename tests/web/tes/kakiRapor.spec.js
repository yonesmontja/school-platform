// Kaki halaman rapor: setiap halaman kecuali sampul memuat nomor SK kepala sekolah (Pengaturan Rapor Semester,
// dibekukan saat terbit), kode verifikasi, tanggal terbit/sah, dan "Halaman x dari y" (margin @page saat dicetak).
// Judul sampul tiga baris. Nomor SK dikosongkan lagi di akhir. Memakai kelas 5A (admin yang menerbitkan) agar rapor
// terbit di sini tidak menghalangi pengesahan kelas 4A di tes lain.
const path = require("path");
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const SK = "421.2/015/SAP-E2E/XII/2026";

test("Kaki halaman rapor: nomor SK, kode, tanggal, dan nomor halaman di setiap halaman kecuali sampul", async ({ page, browser, masuk }) => {
  test.setTimeout(180_000);
  const kepsek = await masukApi("kepsek");
  const admin = await masukApi("admin");
  const atur = (await kirim(kepsek, "GET", "/rapor/pengaturan?id_periode=PER-E2E")).data.data;
  const dasar = { tanggal_rapor: atur.tanggal_rapor, mode_kalkulasi: atur.mode_kalkulasi, bobot: atur.bobot, tampilan_kokurikuler: atur.tampilan_kokurikuler };
  try {
    // Mengisi nomor SK yang masih kosong tidak perlu alasan
    expect((await kirim(kepsek, "PUT", "/rapor/pengaturan/PER-E2E", { ...dasar, nomor_sk: SK })).status).toBe(200);
    const isi = {
      id_kelas: "KLS-E5A", id_periode: "PER-E2E", mode_kalkulasi: atur.mode_kalkulasi, tanggal_rapor: atur.tanggal_rapor,
      siswa: [{ id_siswa: "SIS-E6", rata_umum: 81, mapel: [{ nama: "Matematika", kkm: 75, nilai: 81 }] }],
    };
    expect((await kirim(admin, "POST", "/rapor/terbit", { ...isi, pin: "" })).status).toBe(200);

    // Tangkap HTML jendela cetak
    await page.context().addInitScript(() => {
      window.__cetak = "";
      window.open = () => ({ document: { write: (h) => { window.__cetak += h; }, close() {} }, focus() {}, print() {}, close() {} });
    });
    await masuk("admin");
    await page.goto("/dashboard/rapor");
    await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E5A");
    await page.locator('xpath=//label[contains(normalize-space(.), "Peserta Didik")]/following::select[1]').first().selectOption("SIS-E6");
    const kaki = page.locator(".rapor-preview [data-kaki-rapor]");
    await expect(kaki.first()).toContainText(`SK Kepala Sekolah No. ${SK}`, { timeout: 60_000 });
    await expect(kaki.first()).toContainText("Diterbitkan");
    await expect(page.locator(".rapor-preview [data-judul-sampul]")).toHaveText("LAPORANHASIL CAPAIAN KOMPETENSIPESERTA DIDIK");
    // Semua halaman kecuali sampul berkaki
    const halaman = await page.locator(".rapor-preview .rp-page").count();
    await expect(kaki).toHaveCount(halaman - 1);
    await expect(page.locator(".rapor-preview .rp-sampul [data-kaki-rapor]")).toHaveCount(0);

    await page.getByRole("button", { name: /Cetak PDF/ }).click();
    await expect.poll(() => page.evaluate(() => window.__cetak.length), { timeout: 15_000 }).toBeGreaterThan(1000);
    const html = await page.evaluate(() => window.__cetak);
    expect(html).toContain('"Halaman " counter(page) " dari " counter(pages)');
    expect(html).toContain(".rp-sampul { page: sampul; }");
    expect(html).toContain(`SK Kepala Sekolah No. ${SK}`);

    // PDF dari HTML cetak (Chromium memasang kaki di margin setiap lembar)
    const p2 = await browser.newPage();
    await p2.setContent(html, { waitUntil: "load" });
    await p2.pdf({ path: path.join(__dirname, "../hasil/rapor-kaki.pdf"), preferCSSPageSize: true });
    await p2.close();
  } finally {
    await kirim(kepsek, "PUT", "/rapor/pengaturan/PER-E2E", { ...dasar, nomor_sk: null, alasan: "kembalikan data uji e2e" });
  }
});
