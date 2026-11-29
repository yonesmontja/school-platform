// Halaman IKTP & Ketuntasan: daftar IKTP per materi (rapikan awalan "Indikator N -", edit deskripsi, pratinjau frasa rapor),
// peta ketuntasan siswa × IKTP, dan ekspor PDF/Excel.
const fs = require("fs");
const path = require("path");
const { test, expect, masukApi, API } = require("../bantu");

async function kirim(sesi, path, body, method = "POST") {
  const res = await fetch(`${API}/api${path}`, {
    method, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} gagal: ${res.status} ${await res.text()}`);
  return res.json();
}

test("IKTP & Ketuntasan: rapikan nomor, ubah deskripsi, peta ketuntasan, ekspor", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  const admin = await masukApi("admin");
  const materi = (await kirim(admin, "/materi", {
    nama_materi: "Peta IKTP E2E", id_mapel: "MPL-EMTK", id_kelas: "KLS-E4A", id_periode: "PER-E2E", id_kategori: "KAT-E1",
    mat_S: 1, mat_T: 1, mat_N: 1, mat_K: 1, mat_M: 1,
    indikator: [{ deskripsi: "Indikator 7 - Menulis lambang pecahan" }, { deskripsi: "Membaca pecahan biasa" }],
  })).data;
  const [i1, i2] = materi.indikator.sort((a, b) => a.urutan - b.urutan).map((i) => i.id_indikator);
  await kirim(admin, "/nilai/batch", {
    id_kelas: "KLS-E4A", id_mapel: "MPL-EMTK", id_periode: "PER-E2E", id_jenis: "JNS-UH", id_materi: materi.id_materi, tanggal: "2026-10-28",
    records: [{ id_siswa: "SIS-E1", nilai_indikator: { [i1]: 80, [i2]: 60 } }, { id_siswa: "SIS-E2", nilai_indikator: { [i1]: 90 } }],
  });

  await masuk("admin");
  await page.goto(`/dashboard/iktp?id_periode=PER-E2E&id_kelas=KLS-E4A&id_mapel=MPL-EMTK`);
  const baris1 = page.locator(`[data-iktp="${i1}"]`);
  await expect(baris1).toBeVisible({ timeout: 30_000 });
  await expect(baris1.locator("[data-iktp-bernomor]")).toBeVisible();
  // Pratinjau frasa rapor sudah tanpa nomor
  await expect(baris1).toContainText("… dalam menulis lambang pecahan.");
  await expect(baris1).toContainText("2/");

  // Rapikan nomor: pratinjau lalu terapkan
  await page.locator("[data-rapikan-iktp]").click();
  await expect(page.locator(".swal2-popup")).toContainText("Menulis lambang pecahan");
  await page.getByRole("button", { name: "Ya, rapikan" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("dirapikan");
  await page.locator(".swal2-confirm").click();
  await expect(baris1.locator("[data-deskripsi-iktp]")).toHaveText("Menulis lambang pecahan");
  await expect(baris1.locator("[data-iktp-bernomor]")).toHaveCount(0);

  // Ubah deskripsi IKTP 2
  await page.locator(`[data-ubah-iktp="${i2}"]`).click();
  await page.getByLabel("Deskripsi IKTP").fill("Membaca pecahan biasa dengan benar");
  await page.locator("[data-simpan-iktp]").click();
  await expect(page.locator(`[data-iktp="${i2}"] [data-deskripsi-iktp]`)).toHaveText("Membaca pecahan biasa dengan benar");

  for (const ext of [".pdf", ".xlsx"]) {
    const [u] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.locator(ext === ".pdf" ? "[data-iktp-pdf]" : "[data-iktp-xlsx]").click()]);
    expect(u.suggestedFilename()).toMatch(new RegExp(`^Daftar_IKTP_.*\\${ext}$`));
    const tujuan = path.join(__dirname, "../hasil", `daftar-iktp${ext}`);
    await u.saveAs(tujuan);
    expect(fs.readFileSync(tujuan).subarray(0, 2).toString()).toBe(ext === ".pdf" ? "%P" : "PK");
  }
  await page.locator("[data-daftar-iktp]").screenshot({ path: path.join(__dirname, "../hasil/daftar-iktp.png") });

  // Peta ketuntasan
  await page.locator("[data-tab-peta-iktp]").click();
  const peta = page.locator("[data-peta-iktp]");
  await expect(peta.locator(`[data-peta-sel="SIS-E1|${i1}"]`)).toHaveText("80");
  await expect(peta.locator(`[data-peta-sel="SIS-E1|${i1}"]`)).toHaveClass(/table-success/);
  await expect(peta.locator(`[data-peta-sel="SIS-E1|${i2}"]`)).toHaveClass(/table-danger/);
  await expect(peta.locator(`[data-peta-sel="SIS-E2|${i2}"]`)).toHaveText("·");
  const [u] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.locator("[data-iktp-pdf]").click()]);
  expect(u.suggestedFilename()).toMatch(/^Peta_Ketuntasan_IKTP_.*\.pdf$/);
  await peta.screenshot({ path: path.join(__dirname, "../hasil/peta-iktp.png") });
});
