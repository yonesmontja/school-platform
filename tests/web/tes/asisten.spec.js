// Asisten AI (roadmap baris 43, Tahap A): guru mengobrol dengan Claude (respons ditiru karena API e2e tidak punya key),
// jawaban Markdown tampil sebagai tabel/daftar yang aman, dan kepala sekolah membuka tab Pemakaian & kuota tanpa isi percakapan.
const { test, expect } = require("../bantu");

test.describe.configure({ timeout: 120000 });

const JAWABAN = "## Spider web Kebun Mama\n\n| Mapel | Kegiatan |\n|---|---|\n| Matematika | Menghitung hasil panen |\n\n- Realita: kebun keluarga\n- **Produk**: buku cerita kebun\n\n<script>window.diretas = true</script>";

test("guru bercakap dengan Asisten AI dan jawabannya tampil rapi", async ({ page, masuk }) => {
  await masuk("guru");
  let dikirim = null;
  await page.route(/\/api\/asisten$/, (route) => route.fulfill({ json: {
    data: [], kuota: { batas_usd: 5, terpakai_usd: 0, sisa_usd: 5 }, aktif: true, siap: true, maks_percakapan: 30, simpan_hari: 183,
  } }));
  await page.route(/\/api\/asisten\/kirim$/, async (route) => {
    dikirim = route.request().postData() || "";
    const kini = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 600));
    await route.fulfill({ json: {
      success: true, terpotong: false,
      percakapan: { id: 777001, judul: "Bantu spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini },
      pesan: [
        { id: 1, peran: "user", isi: "Bantu spider web Kebun Mama", lampiran: [], created_at: kini },
        { id: 2, peran: "assistant", isi: JAWABAN, model: "claude-sonnet-5-5", biaya_usd: 0.01, lampiran: [], created_at: kini,
          alat: [{ nama: "peta_tema", kelas: "KLS-X", nama_kelas: "4A" }, { nama: "ringkasan_kelas", kelas: "KLS-Y", galat: true }] },
      ],
      kuota: { batas_usd: 5, terpakai_usd: 0.01, sisa_usd: 4.99 },
    } });
  });

  await page.goto("/dashboard/asisten");
  await expect(page.getByRole("heading", { name: "Asisten AI" })).toBeVisible();
  const kotak = page.getByLabel("Pesan untuk Asisten AI");
  await kotak.fill("Bantu spider web Kebun Mama");
  await kotak.press("Enter");
  await expect(page.locator("[data-asisten-menulis]")).toBeVisible();

  const jawab = page.locator("[data-asisten-pesan='assistant']");
  await expect(jawab.getByRole("cell", { name: "Menghitung hasil panen" })).toBeVisible();
  await expect(jawab.locator("strong", { hasText: "Produk" })).toBeVisible();
  await expect(jawab).toContainText("<script>"); // tampil sebagai teks, tidak dijalankan
  // Tahap B: tanda data SAPrapor yang dibaca asisten (nama kelas, bukan ID; yang ditolak ditandai merah)
  await expect(jawab.locator("[data-asisten-alat]")).toContainText("Data SAPrapor: peta tema · 4A");
  await expect(jawab.locator("[data-asisten-alat] .bg-danger-subtle")).toContainText("ringkasan kelas · KLS-Y");
  expect(await page.evaluate(() => window.diretas)).toBeUndefined();
  expect(dikirim).toContain("SONNET");
  await expect(page.locator("[data-judul-percakapan]")).toHaveText("Bantu spider web Kebun Mama");
  await expect(page.locator("[data-kuota]")).toContainText("$0.01 dari $5.00");
  await expect(page.locator("[data-daftar-percakapan]").getByRole("button", { name: "Bantu spider web Kebun Mama", exact: true })).toBeVisible();
  await page.screenshot({ path: "hasil/asisten-guru.png", fullPage: true });
});

test("kepala sekolah melihat pemakaian & kuota, tanpa isi percakapan", async ({ page, masuk }) => {
  await masuk("kepsek");
  await page.goto("/dashboard/asisten");
  await page.getByRole("button", { name: "Pemakaian & kuota" }).click();
  await expect(page.getByLabel("Kuota per akun per bulan (USD)")).toBeVisible();
  await expect(page.getByText("Isi percakapan bersifat pribadi")).toBeVisible();
});
