// Pengumuman: wali kelas 4A (guru) membuat pengumuman untuk kelasnya + lampiran; admin menayangkan pengumuman Darurat
// untuk semua; siswa (4A) melihat pita merah dan tab Pengumuman di portal, membuka keduanya (pita hilang); guru melihat
// rekap siapa yang sudah membaca; guru lain melihat Darurat di Hari Ini. Data dibersihkan lewat API di akhir.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(admin) {
  const daftar = (await kirim(admin, "GET", "/pengumuman?kelola=1")).data.data || [];
  for (const p of daftar.filter((x) => x.judul.startsWith("E2E "))) await kirim(admin, "DELETE", `/pengumuman/${p.id}`);
}

test("Pengumuman: wali kelas, darurat, portal, tanda dibaca", async ({ page, masuk }) => {
  test.setTimeout(420_000);
  const admin = await masukApi("admin");
  await bersihkan(admin);
  const png = async () => Buffer.from(await page.evaluate(() => {
    const k = document.createElement("canvas"); k.width = 240; k.height = 160; const c = k.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, 240, 160); c.fillStyle = "#c30"; c.fillRect(20, 20, 100, 120);
    return k.toDataURL("image/png").split(",")[1];
  }), "base64");
  try {
    // Wali kelas 4A: hanya bisa mengumumkan ke kelas binaannya
    await masuk("guru");
    await page.goto("/dashboard/pengumuman");
    await page.locator("[data-buat-pengumuman]").click({ timeout: 90_000 });
    const form = page.locator("[data-form-pengumuman]");
    await expect(form.locator("#pg-sasaran option")).toHaveCount(1);
    await form.locator("#pg-judul").fill("E2E Kerja bakti kelas 4A");
    await form.locator("#pg-kat").selectOption("KEGIATAN");
    await form.locator("[data-target-pengumuman] label").filter({ hasText: "4A" }).click();
    await form.locator(".editor-kaya-tulis").click();
    await page.keyboard.type("Sabtu pagi kerja bakti, bawa sapu dan kain lap.");
    await form.locator("[data-simpan-pengumuman]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Pengumuman ditayangkan", { timeout: 30_000 });
    await form.locator("[data-lampiran-pengumuman]").setInputFiles({ name: "denah.png", mimeType: "image/png", buffer: await png() });
    await expect(form.locator("[data-berkas-tugas] img")).toHaveCount(1, { timeout: 30_000 });
    await form.getByRole("button", { name: "Selesai" }).click();
    await expect(page.locator('[data-baris-pengumuman="E2E Kerja bakti kelas 4A"]')).toContainText("Kelas 4A", { timeout: 30_000 });
    await expect(page.locator('[data-buka-rekap="E2E Kerja bakti kelas 4A"]')).toHaveText("0 akun");

    // Admin: pengumuman darurat untuk semua warga sekolah
    const d = await kirim(admin, "POST", "/pengumuman", { judul: "E2E Darurat sekolah diliburkan", isi: "<p>Banjir di sekitar sekolah. Belajar di rumah.</p>", kategori: "DARURAT", sasaran: "SEMUA" });
    expect(d.status).toBe(201);

    // Siswa 4A: pita merah + tab Pengumuman di portal
    await masuk("siswa");
    await page.goto("/dashboard/portal");
    await expect(page.locator("[data-pita-darurat]")).toContainText("E2E Darurat sekolah diliburkan", { timeout: 90_000 });
    await page.getByRole("button", { name: /Pengumuman/ }).first().click();
    const kartu = page.locator('[data-kartu-pengumuman="E2E Kerja bakti kelas 4A"]');
    await expect(kartu).toContainText("Baru", { timeout: 30_000 });
    await kartu.click();
    const detail = page.locator("[data-detail-pengumuman]");
    await expect(detail).toContainText("bawa sapu dan kain lap");
    await expect(detail.locator("[data-berkas-tugas] img")).toHaveCount(1);
    await detail.getByRole("button", { name: "Tutup" }).last().click();
    await expect(kartu).not.toContainText("Baru");
    // Membuka pengumuman darurat dari pita → pita hilang
    await page.locator("[data-pita-darurat] a").first().click();
    await expect(page.locator("[data-detail-pengumuman]")).toContainText("Belajar di rumah", { timeout: 30_000 });
    await page.locator("[data-detail-pengumuman] .btn-close").click();
    await expect(page.locator("[data-pita-darurat]")).toHaveCount(0, { timeout: 30_000 });

    // Wali kelas: rekap dibaca
    await masuk("guru");
    await page.goto("/dashboard/pengumuman");
    await page.getByRole("tab", { name: "Buatan saya" }).click({ timeout: 90_000 });
    await page.locator('[data-buka-rekap="E2E Kerja bakti kelas 4A"]').click();
    const rekap = page.locator("[data-rekap-dibaca]");
    await expect(rekap.locator("[data-rekap-siswa]")).toContainText(/^[1-9]/, { timeout: 30_000 });
    await rekap.locator("select").selectOption("sudah");
    await expect(rekap).toContainText("(siswa)");
    await rekap.locator(".btn-close").click();

    // Guru lain: Darurat tampil di Hari Ini dan pita
    await masuk("guru2");
    await page.goto("/dashboard/hari-ini");
    await expect(page.locator('[data-pengumuman-hari-ini="E2E Darurat sekolah diliburkan"]')).toContainText("Baru", { timeout: 90_000 });
    await expect(page.locator("[data-pita-darurat]")).toBeVisible();
  } finally {
    await bersihkan(admin);
  }
});
