// Penilaian Karya (AI): buat penilaian, rubrik STNKM dari AI (ditiru) lalu disimpan, foto karya diunggah (seperti kamera HP),
// usulan AI (ditiru) diperiksa dan disetujui guru, disimpan ke e-portofolio, dan rekap diekspor PDF.
const { test, expect } = require("../bantu");

const level = (n) => [1, 2, 3, 4].map((s) => ({ skor: s, label: `L${s}`, deskriptor: `${n} level ${s}` }));
const KRITERIA = [
  { kode: "U-S", kelompok: "UMUM", dimensi: "S", nama: "Keterampilan menggambar", deskripsi: "", id_indikator: null, level: level("S") },
  { kode: "U-K", kelompok: "UMUM", dimensi: "K", nama: "Kerapian", deskripsi: "", id_indikator: null, level: level("K") },
  { kode: "P1", kelompok: "SPESIFIK", dimensi: "T", nama: "Pembilang & penyebut", deskripsi: "", id_indikator: "IND-E1", level: level("T") },
];

test("Penilaian karya: rubrik STNKM, foto, usulan AI, persetujuan, portofolio, ekspor", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  await page.route("**/api/penilaian-karya/rubrik/ai", (r) => r.fulfill({ json: { data: KRITERIA } }));
  await masuk("admin");
  await page.goto("/dashboard/penilaian-karya");
  await page.locator("[data-karya-baru]").click({ timeout: 60_000 });
  await page.locator("#kbJudul").fill("Gambar pecahan sederhana");
  await page.locator("#kbKelas").selectOption("KLS-E4A");
  await page.locator("#kbMapel").selectOption("MPL-EMTK");
  await expect(page.locator('#kbMateri option[value="MTR-E1"]')).toHaveCount(1, { timeout: 30_000 });
  await page.locator("#kbMateri").selectOption("MTR-E1");
  await page.locator("#kbJenis").selectOption("JNS-UH");
  await page.locator("[data-buat-karya]").click();
  await expect(page.locator("[data-detail-karya]")).toBeVisible({ timeout: 60_000 });

  // Rubrik dari AI (umum + spesifik), disimpan dan dipakai
  await page.locator("[data-rubrik-baru]").click();
  await page.locator("[data-rubrik-ai]").click();
  await expect(page.locator("[data-kriteria-rubrik]")).toHaveCount(3);
  await page.locator("[data-simpan-rubrik]").click();
  await expect(page.locator("[data-rubrik-aktif]")).toContainText("3 kriteria", { timeout: 30_000 });

  // Foto karya (seperti dari kamera HP)
  const png = await page.evaluate(() => { const k = document.createElement("canvas"); k.width = 300; k.height = 200; const c = k.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, 300, 200); c.fillStyle = "#c00"; c.fillRect(20, 20, 130, 160); return k.toDataURL("image/png").split(",")[1]; });
  await page.locator('[data-input-foto="SIS-E1"]').setInputFiles({ name: "karya.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const baris = page.locator('[data-baris-karya="SIS-E1"]');
  await expect(baris.locator('img[alt="Foto karya 1"]')).toBeVisible({ timeout: 30_000 });

  // Usulan AI (ditiru), diperiksa lalu disetujui
  await page.route("**/api/penilaian-karya/*/siswa/SIS-E1/baca", (r) => r.fulfill({ json: { message: "3 dari 3 kriteria dinilai AI.", data: {
    id_siswa: "SIS-E1", status: "USULAN_AI", skor: { "U-S": 3, "U-K": 4, P1: 2 }, alasan: { "U-S": "Bentuk pecahan jelas" }, transkrip: "1/2", umpan_balik: "Bagus.", nilai: 75, poin: { S: 75, T: 50, K: 100 }, jumlah_foto: 1,
  } } }));
  await page.locator('[data-baca-ai="SIS-E1"]').click();
  const panel = page.locator('[data-panel-periksa="SIS-E1"]');
  await expect(panel).toContainText("AI: Bentuk pecahan jelas");
  await expect(panel.locator("[data-nilai-pratinjau]")).toHaveText("75");
  await panel.getByLabel("Pembilang & penyebut level 3").check();
  await expect(panel.locator("[data-nilai-pratinjau]")).toHaveText("83.33");
  await panel.locator("[data-setujui-karya]").click();
  await expect(baris.locator('[data-status-karya="DISETUJUI"]')).toBeVisible({ timeout: 30_000 });
  await expect(baris).toContainText("83.33");

  // Simpan ke e-portofolio, lalu ekspor rekap
  await baris.getByTitle("Simpan ke e-portofolio").click();
  await expect(baris.getByTitle("Simpan ke e-portofolio")).toHaveCount(0, { timeout: 30_000 });
  const unduh = page.waitForEvent("download", { timeout: 60_000 });
  await page.locator('[data-ekspor-karya="pdf"]').click();
  expect((await unduh).suggestedFilename()).toMatch(/^Penilaian_Karya_.*\.pdf$/);
});
