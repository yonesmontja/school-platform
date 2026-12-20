// LJK bulatan (mirip ZipGrade/Evalbee): pembaca di peramban mengenali lembar yang miring, berderau, dan terbalik; hasil
// pindai dari foto langsung tersimpan sebagai jawaban siswa di koreksi paket (skor otomatis), dan PDF LJK bisa diunduh.
const { test, expect, pilih } = require("../bantu");

test("LJK bulatan: baca lembar miring/terbalik, pindai dari foto tersimpan, cetak LJK", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  await masuk("guru");
  await page.goto("/dashboard/bank-soal");
  await page.getByRole("button", { name: /Paket Soal/ }).click();
  await page.getByRole("button", { name: "Paket baru" }).click();
  const editor = page.getByRole("dialog", { name: "Paket soal baru" });
  await editor.getByLabel("Judul paket").fill("LJK E2E");
  await pilih(editor.getByLabel("Kelas yang mengerjakan"), "4A");
  await pilih(editor.getByLabel("Jenis penilaian di Input Nilai"), "Ulangan Harian");
  await editor.getByLabel("Tanggal").fill("2026-01-07");
  await editor.getByRole("button", { name: "Simpan paket" }).click();
  await page.getByRole("button", { name: "Tambah soal" }).click();
  const pilihan = page.getByRole("dialog", { name: "Tambah soal ke paket" });
  await pilihan.locator(".pilih-soal", { hasText: "senilai dengan 1/2" }).getByLabel("Pilih soal").check();
  await pilihan.getByRole("button", { name: /Tambahkan 1 soal/ }).click();
  await page.getByRole("button", { name: "Koreksi" }).click();
  await expect(page.locator("[data-buka-pindai]")).toBeVisible({ timeout: 30_000 });

  // 1) Pembaca: lembar sintetis berisi PG, PG kompleks, benar/salah; difoto miring + derau, lalu terbalik
  const hasil = await page.evaluate(() => {
    const L = window.SAPraporLJK;
    const butir = [
      { id: 11, soal: { bentuk: "PG", isi: { pilihan: ["a", "b", "c", "d"] } } },
      { id: 12, soal: { bentuk: "PG_KOMPLEKS", isi: { pilihan: ["a", "b", "c", "d", "e"] } } },
      { id: 13, soal: { bentuk: "BENAR_SALAH", isi: { pernyataan: ["p", "q", "r"] } } },
      { id: 14, soal: { bentuk: "URAIAN", isi: {} } },
      { id: 15, soal: { bentuk: "PG", isi: { pilihan: ["a", "b", "c"] } } },
    ];
    const tata = L.susunTata(butir);
    const s = 5;
    const lembar = document.createElement("canvas");
    lembar.width = 210 * s; lembar.height = 297 * s;
    const c = lembar.getContext("2d");
    c.fillStyle = "#fbfaf6"; c.fillRect(0, 0, lembar.width, lembar.height);
    L.gambarLjk(L.alatCanvas(c, s), tata, { sekolah: "SD Uji", judul: "Uji", nama: "Debora", kelas: "4A", nomor: 27, terisi: { 1: "C", 2: "AD", "3a": "B", "3b": "S", "3c": "B", 5: "" } });
    const foto = (sudut, skala) => {
      const k = document.createElement("canvas");
      k.width = 1300; k.height = 1700;
      const x = k.getContext("2d");
      const gr = x.createLinearGradient(0, 0, 1300, 1700); gr.addColorStop(0, "#c9c4b8"); gr.addColorStop(1, "#8f8a80");
      x.fillStyle = gr; x.fillRect(0, 0, 1300, 1700);
      x.translate(650, 850); x.rotate((sudut * Math.PI) / 180); x.scale(skala, skala);
      x.drawImage(lembar, -lembar.width / 2, -lembar.height / 2);
      x.setTransform(1, 0, 0, 1, 0, 0);
      const d = x.getImageData(0, 0, 1300, 1700);
      for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 30; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
      return d;
    };
    const a = L.bacaLjk(foto(6, 1.05), tata);
    const b = L.bacaLjk(foto(183, 1.0), tata);
    return { a: { ok: a.ok, alasan: a.alasan, nomor: a.nomor, jawaban: a.jawaban, peringatan: a.peringatan }, b: { ok: b.ok, alasan: b.alasan, nomor: b.nomor, jawaban: b.jawaban }, dilewati: tata.dilewati };
  });
  expect(hasil.dilewati).toEqual([4]);
  for (const r of [hasil.a, hasil.b]) {
    expect(r.ok, r.alasan).toBe(true);
    expect(r.nomor).toBe(27);
    expect(r.jawaban).toEqual({ 11: "C", 12: "AD", 13: "BSB", 15: "" });
  }

  // 2) Pindai dari foto: LJK siswa no. urut 1 menjawab A → tersimpan di koreksi
  const png = await page.evaluate(async () => {
    const L = window.SAPraporLJK;
    const tata = L.susunTata([{ id: 1, soal: { bentuk: "PG", isi: { pilihan: ["a", "b", "c", "d"] } } }]);
    const s = 5, k = document.createElement("canvas");
    k.width = 210 * s; k.height = 297 * s;
    const c = k.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, k.width, k.height);
    L.gambarLjk(L.alatCanvas(c, s), tata, { nomor: 1, terisi: { 1: "A" } });
    return k.toDataURL("image/png").split(",")[1];
  });
  await expect(page.locator("[data-buka-pindai]")).toBeEnabled({ timeout: 30_000 }); // daftar siswa sudah dimuat
  await page.locator("[data-buka-pindai]").click();
  await page.locator("[data-pindai-foto]").setInputFiles({ name: "ljk.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const kartu = page.locator("[data-hasil-pindai]");
  await expect(kartu).toContainText("no. 1", { timeout: 30_000 });
  await expect(kartu).toContainText("1:A");
  await expect(page.locator("[data-status-pindai]")).toContainText("Tersimpan");
  await page.locator("[data-pemindai-ljk]").getByRole("button", { name: "Tutup" }).click();
  await expect(page.locator("input[value='A']").first()).toBeVisible({ timeout: 15_000 });

  // 3) Cetak LJK (PDF)
  const unduh = page.waitForEvent("download", { timeout: 60_000 });
  await page.locator("[data-cetak-ljk]").click();
  expect((await unduh).suggestedFilename()).toMatch(/^LJK_.*\.pdf$/);
});
