// Kehadiran guru & staf (Tahap A): kepala sekolah mengatur lokasi & jam kerja; Yakobus Wenda menekan Hadir di Hari Ini
// dari dalam radius lalu Pulang; Ester Rumbiak hadir dari ± 1 km (menunggu tinjauan); kepala sekolah menerima tinjauan,
// mencatat izin operator, membuka rekap bulanan dan mengunduh PDF & Excel. Aturan & catatan dikembalikan lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const LAT = -2.533;
const LNG = 140.717;
const hariIniKalender = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jayapura" });
// Jam kerja 23.58–23.59 setiap hari: presensi kapan pun tidak terlambat, sehingga hasil tes tidak bergantung jam berjalan
const JAM_UJI = Object.fromEntries([1, 2, 3, 4, 5, 6].map((h) => [h, { masuk: "23:58", pulang: "23:59" }]));
const JAM_BAWAAN = Object.fromEntries([1, 2, 3, 4, 5].map((h) => [h, { masuk: "07:00", pulang: "13:00" }]));

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(kepsek, akun) {
  for (const a of akun) await kirim(kepsek, "PUT", "/kehadiran-staf/catat", { id_user: a.data.id, tanggal: hariIniKalender() });
}

test("Kehadiran staf: aturan, Hadir/Pulang dengan radius, tinjauan, catatan izin, rekap PDF & Excel", async ({ page, masuk, browser }) => {
  test.setTimeout(300_000);
  const kepsek = await masukApi("kepsek");
  const guru = await masukApi("guru");
  const guru2 = await masukApi("guru2");
  const operator = await masukApi("operator");
  const akun = [guru, guru2, operator, kepsek];
  await bersihkan(kepsek, akun);
  const atur = await kirim(kepsek, "PUT", "/kehadiran-staf/aturan", { lintang: LAT, bujur: LNG, radius_m: 150, toleransi_menit: 15, jam: JAM_UJI });
  expect(atur.status).toBe(200);
  try {
    // Header situs mengizinkan lokasi (sebelumnya geolocation=() memblokir)
    const ctx = page.context();
    await ctx.grantPermissions(["geolocation"]);
    await ctx.setGeolocation({ latitude: LAT + 0.0003, longitude: LNG, accuracy: 10 });
    await masuk("guru");
    const res = await page.goto("/dashboard/hari-ini");
    expect(res.headers()["permissions-policy"] || "").not.toContain("geolocation=()");
    const kartu = page.locator("[data-kartu-kehadiran]");
    await expect(kartu).toContainText("Kehadiran saya", { timeout: 60_000 });
    await expect(kartu).toContainText("koordinat Anda tidak disimpan");
    await kartu.locator('[data-tombol-kehadiran="MASUK"]').click();
    await expect(page.locator(".swal2-toast")).toContainText(/Hadir tercatat pukul/, { timeout: 30_000 });
    await expect(kartu.locator("[data-badge-kehadiran]")).toHaveText("Hadir");
    await expect(kartu.locator("[data-rincian-kehadiran]")).toContainText("dalam radius");
    await kartu.locator('[data-tombol-kehadiran="PULANG"]').click();
    const tanya = page.getByRole("button", { name: "Ya, pulang" });
    if (await tanya.isVisible({ timeout: 3000 }).catch(() => false)) await tanya.click();
    await expect(kartu.locator("[data-rincian-kehadiran]")).toContainText("Pulang", { timeout: 30_000 });

    // Ester Rumbiak hadir dari ± 1 km: tetap tercatat, menunggu tinjauan kepala sekolah
    const ctx2 = await browser.newContext({ permissions: ["geolocation"], geolocation: { latitude: LAT + 0.009, longitude: LNG, accuracy: 15 } });
    const hal2 = await ctx2.newPage();
    const { alihkanApi } = require("../bantu");
    await alihkanApi(hal2);
    await hal2.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [guru2.access_token, JSON.stringify(guru2.data)]);
    await hal2.goto("/dashboard/kehadiran-staf");
    await hal2.locator('[data-tombol-kehadiran="MASUK"]').click({ timeout: 60_000 });
    await expect(hal2.locator(".swal2-popup")).toContainText("menunggu tinjauan", { timeout: 30_000 });
    await expect(hal2.locator(".swal2-popup")).toContainText("di luar radius");
    await hal2.getByRole("button", { name: "Mengerti" }).click();
    await expect(hal2.locator("[data-rincian-kehadiran]")).toContainText("Menunggu tinjauan kepala sekolah");
    await ctx2.close();

    // Kepala sekolah: pantauan harian, terima tinjauan, catat izin operator
    await masuk("kepsek");
    await page.goto("/dashboard/kehadiran-staf?tab=harian");
    const harian = page.locator("[data-harian-staf]");
    await expect(harian.locator('[data-baris-staf="Yakobus Wenda"]')).toContainText("Hadir", { timeout: 60_000 });
    await expect(harian.locator('[data-hitung-kehadiran="TINJAU"]')).toContainText("1");
    const ester = harian.locator('[data-baris-staf="Ester Rumbiak"]');
    await expect(ester).toContainText("di luar radius");
    await ester.locator("[data-terima-kehadiran]").click();
    await page.locator(".swal2-input").fill("Rapat gugus di sekolah tetangga");
    await page.getByRole("button", { name: "Terima" }).click();
    await expect(ester).toContainText("diterima: Rapat gugus", { timeout: 30_000 });

    const maria = harian.locator('[data-baris-staf="Maria Yeimo"]');
    await maria.locator("[data-koreksi-kehadiran]").click();
    await page.locator("#ks-jenis").selectOption("IZIN");
    await page.locator("#ks-ket").fill("Urusan keluarga");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(maria).toContainText("Izin", { timeout: 30_000 });
    await expect(maria).toContainText("Urusan keluarga");

    // Rekap bulanan: ringkasan, lembar harian, unduh PDF & Excel
    await page.locator('[data-tab-kehadiran="rekap"]').click();
    const rekap = page.locator("[data-rekap-staf]");
    await expect(rekap.locator('[data-rekap-baris="Yakobus Wenda"]')).toBeVisible({ timeout: 60_000 });
    const [pdf] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), rekap.locator('[data-ekspor-kehadiran="pdf"]').click()]);
    expect(pdf.suggestedFilename()).toMatch(/^Rekap_Kehadiran_Staf_\d{4}-\d{2}\.pdf$/);
    const [xlsx] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), rekap.locator('[data-ekspor-kehadiran="xlsx"]').click()]);
    expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
    await rekap.locator("#ks-lembar").check();
    await expect(rekap).toContainText("H hadir · T terlambat");

    // Aturan tersimpan tampil di tab Aturan
    await page.locator('[data-tab-kehadiran="aturan"]').click();
    await expect(page.locator("#ak-radius")).toHaveValue("150");
    await expect(page.locator('[data-jam-hari="Senin"] input[type=time]').first()).toHaveValue("23:58");

    // Operator tanpa submodul Kepegawaian hanya melihat kehadirannya sendiri
    const ops = await kirim(operator, "GET", "/kehadiran-staf/harian");
    expect(ops.status).toBe(403);
    const saya = await kirim(operator, "GET", "/kehadiran-staf/saya");
    expect(saya.data.hari_ini.status.kode).toBe("IZIN");
  } finally {
    await bersihkan(kepsek, akun);
    await kirim(kepsek, "PUT", "/kehadiran-staf/aturan", { lintang: null, bujur: null, radius_m: 150, toleransi_menit: 15, jam: JAM_BAWAAN });
  }
});
