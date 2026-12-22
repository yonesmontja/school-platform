// Ekstrakurikuler: admin membuat ekskul wajib (Pramuka, kelas 4–5, pembina guru2) dan pilihan (Tari, pelatih luar);
// pembina mengisi pertemuan + presensi lalu nilai (usulan predikat dari kehadiran + draf keterangan); wali kelas 4A
// mengatur anggota Tari untuk kelasnya; rapor menampilkan bagian C. Ekstrakurikuler; portal orang tua tab Ekskul.
// Data dibersihkan lewat API di akhir agar rapor/sidik di tes lain tetap seperti semula.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(admin) {
  const daftar = (await kirim(admin, "GET", "/ekskul?id_periode=PER-E2E")).data.data || [];
  for (const e of daftar.filter((x) => ["Pramuka E2E", "Tari E2E"].includes(x.nama))) {
    const d = (await kirim(admin, "GET", `/ekskul/${e.id}?id_periode=PER-E2E`)).data;
    const nilai = Object.keys(d.nilai || {}).map((id) => ({ id_siswa: id, predikat: null }));
    if (nilai.length) await kirim(admin, "PUT", `/ekskul/${e.id}/nilai`, { id_periode: "PER-E2E", nilai });
    for (const p of d.pertemuan || []) await kirim(admin, "DELETE", `/ekskul/pertemuan/${p.id}`);
    if (e.jenis === "PILIHAN") await kirim(admin, "PUT", `/ekskul/${e.id}/anggota`, { id_periode: "PER-E2E", id_siswa: [] });
    await kirim(admin, "DELETE", `/ekskul/${e.id}`);
  }
}

test("Ekstrakurikuler: ekskul wajib & pilihan, presensi, nilai, rapor, portal", async ({ page, masuk }) => {
  test.setTimeout(300_000);
  const admin = await masukApi("admin");
  await bersihkan(admin);
  try {
    // Admin membuat Pramuka (wajib kelas 4–5, pembina Ester Rumbiak) dan Tari (pilihan, pelatih luar)
    await masuk("admin");
    await page.goto("/dashboard/ekskul");
    await page.locator("[data-tambah-ekskul]").click({ timeout: 90_000 });
    const form = page.locator("[data-form-ekskul]");
    await form.locator("#ek-nama").fill("Pramuka E2E");
    await form.getByRole("button", { name: "Wajib", exact: true }).click();
    await form.getByRole("button", { name: "Kelas 4", exact: true }).click();
    await form.getByRole("button", { name: "Kelas 5", exact: true }).click();
    await form.getByLabel("Guru pembina").selectOption({ label: "Ester Rumbiak" });
    await form.locator("#ek-hari").selectOption("5");
    await form.locator("#ek-mulai").fill("14:00");
    await form.locator("#ek-selesai").fill("15:30");
    await form.locator("#ek-tempat").fill("Lapangan");
    await form.getByRole("button", { name: "Simpan" }).click();
    const pramuka = page.locator('[data-kartu-ekskul="Pramuka E2E"]');
    await expect(pramuka).toContainText("Kelas 4, 5", { timeout: 30_000 });
    await expect(pramuka).toContainText("Jumat, 14.00–15.30 · Lapangan");
    await expect(pramuka).toContainText("6 anggota");

    await page.locator("[data-tambah-ekskul]").click();
    await form.locator("#ek-nama").fill("Tari E2E");
    await form.getByLabel("Pembina dari luar sekolah (tanpa akun)").check();
    await form.getByLabel("Nama pelatih").fill("Bu Sanggar");
    await form.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator('[data-kartu-ekskul="Tari E2E"]')).toContainText("Bu Sanggar (pelatih luar)", { timeout: 30_000 });

    // Pembina (guru2) mengisi pertemuan + presensi
    await masuk("guru2");
    await page.goto("/dashboard/ekskul");
    await expect(pramuka).toContainText("Anda bisa mengisi", { timeout: 90_000 });
    await pramuka.getByRole("link", { name: "Pramuka E2E" }).click();
    await expect(page.locator('[data-detail-ekskul="Pramuka E2E"]')).toBeVisible({ timeout: 60_000 });
    await page.locator("[data-pertemuan-baru]").click();
    const fp = page.locator("[data-form-pertemuan]");
    // PER-E2E (Ganjil) tanpa tanggal_selesai → batas bawaan 19 Des; setelahnya tanggal hari ini ditolak server.
    const kini = new Date();
    if (kini.getMonth() === 11 && kini.getDate() > 19) await fp.locator("#pt-tanggal").fill(`${kini.getFullYear()}-12-18`);
    await fp.locator("#pt-kegiatan").fill("Tali temali");
    await fp.locator('[data-presensi-ekskul="Debora Tabuni"]').getByRole("button", { name: "S", exact: true }).click();
    await fp.locator('[data-presensi-ekskul="Simon Wonda"]').getByRole("button", { name: "A", exact: true }).click();
    await expect(fp).toContainText("Hadir 4 · Sakit 1 · Izin 0 · Alpa 1");
    await fp.locator("[data-simpan-pertemuan]").click();
    await expect(page.locator("[data-pertemuan]").first()).toContainText("Tali temali", { timeout: 30_000 });
    await expect(page.locator("[data-pertemuan]").first()).toContainText("Hadir 4 · Sakit 1 · Izin 0 · Alpa 1");

    // Nilai: usulan predikat dari kehadiran (hadir 100% → Sangat Baik; alpa → Kurang), draf keterangan, simpan
    await page.locator('[data-tab-ekskul="nilai"]').click();
    await page.locator("[data-usul-predikat]").click();
    const abner = page.locator('[data-nilai-ekskul="Abner Kogoya"]');
    await expect(abner.getByLabel("Predikat Abner Kogoya")).toHaveValue("SB");
    await expect(page.getByLabel("Predikat Simon Wonda")).toHaveValue("K");
    await page.locator("[data-draf-keterangan]").click();
    await expect(abner.getByLabel("Keterangan Abner Kogoya")).toHaveValue("Sangat aktif dan bersemangat mengikuti kegiatan Pramuka E2E, terutama tali temali. Kehadiran 100%.");
    await page.locator("[data-simpan-nilai-ekskul]").click();
    await expect(page.locator("[data-simpan-nilai-ekskul]")).toHaveText("Simpan", { timeout: 30_000 });
    await expect(abner).toContainText("Ester Rumbiak");

    // Rekap PDF & Excel (presensi, nilai, kegiatan)
    for (const [jenis, pola] of [["pdf", /^Ekskul_Pramuka_E2E_.*\.pdf$/], ["xlsx", /^Ekskul_Pramuka_E2E_.*\.xlsx$/]]) {
      const unduh = page.waitForEvent("download", { timeout: 60_000 });
      await page.locator(`[data-ekspor-ekskul="${jenis}"]`).click();
      expect((await unduh).suggestedFilename()).toMatch(pola);
    }

    // Wali kelas 4A (guru) mengatur anggota Tari (pelatih luar) untuk kelasnya saja, dan hanya melihat Pramuka
    await masuk("guru");
    await page.goto("/dashboard/ekskul");
    await expect(pramuka).not.toContainText("Anda bisa mengisi", { timeout: 90_000 });
    await expect(page.locator('[data-kartu-ekskul="Tari E2E"]')).toContainText("Anda mengisi untuk kelas Anda");
    await page.locator('[data-kartu-ekskul="Tari E2E"]').getByRole("link", { name: "Tari E2E" }).click();
    await page.locator('[data-tab-ekskul="anggota"]').click({ timeout: 60_000 });
    await page.locator("[data-atur-anggota-buka]").click();
    const atur = page.locator("[data-atur-anggota]");
    await expect(atur).not.toContainText("Simon Wonda"); // kelas 5A bukan kelas binaannya
    await atur.getByLabel("Abner Kogoya").check();
    await atur.getByLabel("Rahel Yikwa").check();
    await atur.locator("[data-simpan-anggota]").click();
    await expect(page.getByText("2 anggota semester ini.")).toBeVisible({ timeout: 30_000 });

    // Rapor 4A: bagian C. Ekstrakurikuler, Ketidakhadiran bergeser ke D
    await masuk("admin");
    await page.goto("/dashboard/rapor");
    await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A", { timeout: 90_000 });
    await page.locator('xpath=//label[contains(normalize-space(.), "Peserta Didik")]/following::select[1]').first().selectOption("SIS-E1");
    const tabel = page.locator(".rapor-preview [data-rapor-ekskul]").first();
    await expect(tabel).toContainText("Pramuka E2E", { timeout: 60_000 });
    await expect(tabel).toContainText("Sangat Baik");
    await expect(page.locator(".rapor-preview").first()).toContainText("D. KETIDAKHADIRAN");

    // Portal orang tua (anak SIS-E1): tab Ekskul
    await masuk("ortu");
    await page.goto("/dashboard/portal?tab=ekskul");
    const kartu = page.locator("[data-portal-ekskul]");
    await expect(kartu).toContainText("Pramuka E2E", { timeout: 90_000 });
    await expect(kartu).toContainText("Kehadiran: 100% (1 dari 1 pertemuan)");
    await expect(kartu).toContainText("Predikat: Sangat Baik");
  } finally {
    await bersihkan(admin);
  }
});
