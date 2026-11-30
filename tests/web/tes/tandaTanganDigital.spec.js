// Tanda Tangan Digital: kepala sekolah menggores tanda tangan di layar (tanpa unggah), memilih bentuk, membuat PIN,
// melihat pratinjau berstempel, dan mengatur stempel; PIN guru yang terkunci direset admin; kode palsu ditolak
// di halaman verifikasi publik. Goresan dihapus di akhir karena API tes memakai folder penyimpanan yang sama.
const { test, expect, masukApi, API, AKUN, SANDI } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Tanda Tangan Digital: goresan, PIN, stempel, reset PIN, verifikasi", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  const kepsek = await masukApi("kepsek");
  try {
    await masuk("kepsek");
    await page.goto("/dashboard/tanda-tangan");
    await expect(page.locator("[data-papan-gores]")).toBeVisible({ timeout: 30_000 });

    // Gores tanda tangan dengan tetikus
    const kanvas = page.locator("[data-papan-gores] canvas");
    const kotak = await kanvas.boundingBox();
    await page.mouse.move(kotak.x + 40, kotak.y + 120);
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) await page.mouse.move(kotak.x + 40 + i * 9, kotak.y + 120 - Math.sin(i / 2) * 40, { steps: 2 });
    await page.mouse.up();
    await page.locator("[data-gores-simpan]").click();
    await expect(page.locator("[data-tte-goresan-ada] img")).toBeVisible({ timeout: 15_000 });

    // Pratinjau kepala sekolah memuat goresan dan stempel sekolah
    await expect(page.locator("[data-tte-pratinjau] [data-tte-goresan] img[alt='Goresan tanda tangan']")).toBeVisible();
    await expect(page.locator("[data-tte-pratinjau] [data-tte-stempel]")).toBeVisible({ timeout: 15_000 });
    const saya = (await kirim(kepsek, "GET", "/tte/saya")).data.data;
    expect(saya.goresan_url).toBeTruthy();
    expect((await kirim(kepsek, "GET", "/settings")).data.ttd_kepsek_url).toBe(saya.goresan_url); // dokumen lama ikut

    // Bentuk Blok TTE
    await page.locator('[data-tte-bentuk="BLOK"]').click();
    await expect(page.locator('[data-tte-bentuk="BLOK"]')).toBeChecked();
    await expect(page.locator("[data-tte-pratinjau] [data-tte-blok]")).toBeVisible();
    await expect(page.locator("[data-tte-goresan-ada] img")).toBeVisible(); // goresan tetap tersimpan
    await page.locator('[data-tte-bentuk="GORESAN"]').click();
    await expect(page.locator('[data-tte-bentuk="GORESAN"]')).toBeChecked();
    await expect(page.locator("[data-tte-pratinjau] [data-tte-goresan] img[alt='Goresan tanda tangan']")).toBeVisible();

    // PIN: angka berurutan ditolak, PIN layak diterima
    await page.locator("#tPin").fill("123456");
    await page.locator("#tPin2").fill("123456");
    await page.locator("#tSandi").fill(SANDI);
    await page.locator("[data-tte-pin-simpan]").click();
    await expect(page.locator(".swal2-html-container")).toContainText("berurutan");
    await page.getByRole("button", { name: "OK" }).click();
    await page.locator("#tPin").fill("582047");
    await page.locator("#tPin2").fill("582047");
    await page.locator("[data-tte-pin-simpan]").click();
    await expect(page.locator(".swal2-title")).toHaveText("PIN tanda tangan dibuat.");
    await page.getByRole("button", { name: "OK" }).click();
    await expect(page.locator('[data-tte-pin-status="diatur"]')).toBeVisible();

    // Kelola: stempel diganti ungu
    await page.locator('[data-tte-tab="kelola"]').click();
    await expect(page.locator("[data-tte-stempel-pratinjau] img")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Ungu" }).click();
    await page.locator("[data-tte-stempel-simpan]").click();
    await expect(page.locator(".swal2-toast")).toContainText("Stempel sekolah disimpan");

    // PIN guru terkunci setelah 5 kali salah, lalu direset admin
    const guru = await masukApi("guru");
    expect((await kirim(guru, "POST", "/tte/saya/pin", { pin: "730518", pin_confirmation: "730518", sandi: SANDI })).status).toBe(200);
    for (let i = 0; i < 5; i++) await kirim(guru, "POST", "/tte/saya/cek-pin", { pin: "000001" });
    expect((await kirim(guru, "POST", "/tte/saya/cek-pin", { pin: "730518" })).status).toBe(422);

    await masuk("admin");
    await page.goto("/dashboard/tanda-tangan");
    const baris = page.locator(`[data-tte-akun="${AKUN.guru}"]`);
    await expect(baris).toContainText("Terkunci", { timeout: 30_000 });
    await expect(page.locator(`[data-tte-akun="${AKUN.kepsek}"]`)).toContainText("Sudah");
    await baris.locator("[data-tte-reset-pin]").click();
    await page.locator(".swal2-confirm").click();
    await expect(baris).toContainText("Belum");
    expect((await kirim(guru, "GET", "/tte/saya")).data.data.pin_diatur).toBe(false);

    // Kode palsu ditolak di halaman verifikasi publik
    await page.goto("/verifikasi/tte/ZZZZZZZZZZ");
    await expect(page.locator('[data-verifikasi-tte="tidak-ditemukan"]')).toBeVisible({ timeout: 30_000 });
  } finally {
    await kirim(kepsek, "DELETE", "/tte/saya/goresan");
  }
});
