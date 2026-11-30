// Kalender Akademik: admin menyusun draf (agenda baku + agenda baru, geser agenda dengan seret-lepas di tampilan Bulan
// beserta pratinjau dampaknya), kepala sekolah menetapkan dan mengunduh dokumen resmi (PDF/XLSX/PNG), Kaldik disalin
// ke tahun berikutnya, dan siswa melihat versi yang berlaku di tab Kalender portal,
// lalu hari libur hasil Kaldik berlaku dan menu Hari Libur menolak perubahan di rentangnya.
// Memakai tahun ajaran jauh (2040/2041) agar tidak memengaruhi tes lain.
const { test, expect, masukApi, API } = require("../bantu");

const TAHUN = "2040/2041";

test("Kalender Akademik: draf, agenda, penetapan oleh kepala sekolah", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  await masuk("admin");
  await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent(TAHUN)}`);
  await page.locator("[data-kaldik-buat]").click();
  await page.getByRole("button", { name: "Buat draf" }).click();
  await expect(page.locator('[data-kaldik-status="DRAF"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-tetapkan-kaldik]")).toHaveCount(0); // admin tidak menetapkan
  // Tampilan Tahun: 12 bulan Juli–Juni
  await page.locator('[data-kd-tampilan="tahun"]').click();
  await expect(page.locator("[data-kd-bulan-mini]")).toHaveCount(12);
  await page.locator('[data-kd-tampilan="daftar"]').click();
  await expect(page.locator("tr", { hasText: "Masa Pengenalan Lingkungan Sekolah" }).locator("[data-agenda-cek]")).toBeVisible();
  await expect(page.locator('[data-ringkasan="Ganjil"] [data-minggu-efektif]')).not.toHaveText("");

  // Tambah libur sekolah 1 Agustus 2040 (Rabu)
  await page.locator("[data-tambah-agenda]").click();
  await page.locator("#agNama").fill("Libur HUT Sekolah E2E");
  await page.locator("#agKat").selectOption("LIBUR_SEKOLAH");
  await page.locator("#agMulai").fill("2040-08-01");
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.locator("tr", { hasText: "Libur HUT Sekolah E2E" })).toBeVisible();

  // Tampilan Bulan: seret libur dari Rabu 1 Agustus ke Jumat 3 Agustus; dampak tampil sebelum dilepas
  await page.locator('[data-kd-tampilan="bulan"]').click();
  await page.locator("[data-kd-bulan]").selectOption("2040-08");
  const batang = page.locator("[data-kd-batang]", { hasText: "Libur HUT Sekolah E2E" });
  await expect(batang).toBeVisible();
  const a = await batang.boundingBox();
  const b = await page.locator('[data-kd-bulan-besar] [data-tgl="2040-08-03"]').boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, a.y + a.height / 2, { steps: 8 });
  await expect(page.locator("[data-kd-pratinjau]")).toContainText("3 Agu");
  await expect(page.locator("[data-kd-pratinjau] [data-kd-dampak]")).toContainText("tanggal jadi libur");
  await page.mouse.up();
  await expect(page.locator(".swal2-popup")).toContainText("Pindahkan");
  await page.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(page.locator('[data-kd-bulan-besar] [data-tgl="2040-08-03"]')).toHaveClass(/kd-libur/);
  await expect(page.locator('[data-kd-bulan-besar] [data-tgl="2040-08-01"]')).not.toHaveClass(/kd-libur/);

  // Draf bisa diekspor (bertanda air DRAF, tanpa tanda tangan)
  await page.locator("[data-kaldik-ekspor]").click();
  const unduhDraf = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Unduh" }).click();
  const draf = await unduhDraf;
  expect(draf.suggestedFilename()).toBe("Kalender_Akademik_2040-2041_draf.pdf");
  await draf.saveAs(require("path").join(__dirname, "../hasil/kaldik-draf.pdf"));
  await expect(page.locator(".swal2-popup")).toHaveCount(0, { timeout: 10_000 });

  // Kepala sekolah menetapkan
  await masuk("kepsek");
  await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent(TAHUN)}`);
  await page.locator("[data-tetapkan-kaldik]").click();
  await expect(page.locator(".swal2-popup")).toContainText("berlaku di seluruh aplikasi");
  await page.locator("#kdSk").fill("421/E2E/2040");
  await page.getByRole("button", { name: "Tetapkan" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("ditetapkan");
  await page.locator(".swal2-confirm").click();
  await expect(page.locator('[data-kaldik-status="DITETAPKAN"]')).toBeVisible();
  await expect(page.locator('[data-kaldik-status="DITETAPKAN"]')).toContainText("SK 421/E2E/2040");

  // Ekspor dokumen resmi versi 1: PDF, XLSX, PNG
  const fs = require("fs");
  const path = require("path");
  for (const [format, tanda] of [["pdf", "%PDF"], ["xlsx", "PK"], ["png", "PNG"]]) {
    await page.locator("[data-kaldik-ekspor]").click();
    await page.locator("#ekFormat").selectOption(format);
    const unduh = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Unduh" }).click();
    const d = await unduh;
    expect(d.suggestedFilename()).toBe(`Kalender_Akademik_2040-2041_v1.${format}`);
    const tujuan = path.join(__dirname, `../hasil/kaldik-ekspor.${format}`);
    await d.saveAs(tujuan);
    const isi = fs.readFileSync(tujuan);
    expect(isi.length).toBeGreaterThan(5000);
    expect(isi.subarray(0, tanda.length).toString("latin1")).toBe(tanda);
    await expect(page.locator(".swal2-popup")).toHaveCount(0, { timeout: 10_000 });
  }

  // Hari libur hasil Kaldik berlaku; menu Hari Libur menolak perubahan di rentangnya
  const admin = await masukApi("admin");
  const h = await (await fetch(`${API}/api/hari-libur?tahun=2040`, { headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json" } })).json();
  expect(h.data.find((x) => x.tanggal.startsWith("2040-08-03"))?.id_kaldik).toBeTruthy();
  expect(h.data.find((x) => x.tanggal.startsWith("2040-08-01"))).toBeFalsy();
  const tolak = await fetch(`${API}/api/hari-libur`, {
    method: "POST", headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ tanggal: "2040-09-04", nama: "Coba", jenis: "SEKOLAH" }),
  });
  expect(tolak.status).toBe(409);
  await page.screenshot({ path: require("path").join(__dirname, "../hasil/kaldik.png"), fullPage: true });

  // Salin ke 2041/2042: tanggal sekolah digeser 52 minggu (Jumat 3 Agu 2040 → Jumat 2 Agu 2041)
  await masuk("admin");
  await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent("2041/2042")}`);
  await page.locator("[data-kaldik-buat]").click();
  await expect(page.locator("#kdSalin")).toBeChecked();
  await page.getByRole("button", { name: "Buat draf" }).click();
  await expect(page.locator('[data-kaldik-status="DRAF"]')).toBeVisible({ timeout: 30_000 });
  const salinan = await (await fetch(`${API}/api/kaldik/KDK-2041-2042`, { headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json" } })).json();
  const hut = salinan.data.agenda.find((g) => g.nama === "Libur HUT Sekolah E2E");
  expect(String(hut.mulai).slice(0, 10)).toBe("2041-08-02");
  expect(hut.perlu_cek).toBe(true);

  // Portal siswa: tab Kalender menampilkan versi yang berlaku (bukan draf) dan bisa diunduh
  await masuk("siswa");
  await page.goto("/dashboard/portal?tab=kalender");
  await expect(page.locator("[data-kaldik-portal]")).toContainText("Kalender Akademik 2040/2041", { timeout: 30_000 });
  await expect(page.locator("[data-kaldik-portal]")).toContainText("SK 421/E2E/2040");
  await expect(page.locator("[data-kaldik-mendatang] li").first()).toBeVisible();
  await expect(page.locator("[data-kd-bulan-mini]")).toHaveCount(12);
  const unduhPortal = page.waitForEvent("download", { timeout: 60_000 });
  await page.locator("[data-kaldik-portal-pdf]").click();
  expect((await unduhPortal).suggestedFilename()).toBe("Kalender_Akademik_2040-2041_v1.pdf");
  await page.screenshot({ path: require("path").join(__dirname, "../hasil/kaldik-portal.png"), fullPage: true });
});
