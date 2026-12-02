// Kartu jawaban kelas (mirip Plickers): pembaca mengenali banyak kartu dalam satu foto kelas (berbagai putaran, kecil,
// berderau); hasil pindai satu soal tersimpan ke lembar koreksi paket; soal bisa ditampilkan besar; kartu bisa dicetak.
const { test, expect, pilih, masukApi, alihkanApi } = require("../bantu");

/** Foto kelas sintetis: kartu [nomor, x, y, putaran (derajat), ukuran px] di atas latar bergradasi + derau. */
async function fotoKelas(page, kartu) {
  return page.evaluate((kartu) => {
    const L = window.SAPraporLJK;
    const satu = (nomor) => {
      const c = document.createElement("canvas");
      c.width = 600; c.height = 600;
      const x = c.getContext("2d");
      x.fillStyle = "#f4f1ea"; x.fillRect(0, 0, 600, 600);
      L.gambarKartu(L.alatCanvas(x, 4), { cx: 75, cy: 75, sisi: L.SISI_KARTU, nomor, nama: "Uji", kelas: "4A" });
      return c;
    };
    const k = document.createElement("canvas");
    k.width = 1600; k.height = 900;
    const f = k.getContext("2d");
    const gr = f.createLinearGradient(0, 0, 1600, 900); gr.addColorStop(0, "#6b6255"); gr.addColorStop(1, "#b9b0a0");
    f.fillStyle = gr; f.fillRect(0, 0, 1600, 900);
    kartu.forEach(([n, x, y, sudut, ukuran]) => {
      const s = (ukuran * 150) / L.SISI_KARTU;
      f.save(); f.filter = "blur(0.8px)"; f.translate(x, y); f.rotate((sudut * Math.PI) / 180);
      f.drawImage(satu(n), -s / 2, -s / 2, s, s);
      f.restore();
    });
    const d = f.getImageData(0, 0, 1600, 900);
    for (let i = 0; i < d.data.length; i += 4) { const z = (Math.random() - 0.5) * 30; d.data[i] += z; d.data[i + 1] += z; d.data[i + 2] += z; }
    f.putImageData(d, 0, 0);
    return { png: k.toDataURL("image/png").split(",")[1], baca: L.bacaKartu(d).map((h) => `${h.nomor}:${h.huruf}`) };
  }, kartu);
}

test("Kartu kelas: baca banyak kartu, layar proyektor langsung, simpan jawaban satu soal, tampilkan soal, cetak kartu", async ({ page, masuk, browser }) => {
  test.setTimeout(240_000);
  await masuk("guru");
  const res = await page.goto("/dashboard/bank-soal");
  // Header situs harus mengizinkan kamera (Permissions-Policy camera=() pernah memblokir pemindai di HP)
  expect(res.headers()["permissions-policy"] || "").not.toContain("camera=()");
  expect(await page.evaluate(() => document.featurePolicy?.allowsFeature?.("camera") ?? true)).toBe(true);
  await page.getByRole("button", { name: /Paket Soal/ }).click();
  await page.getByRole("button", { name: "Paket baru" }).click();
  const editor = page.getByRole("dialog", { name: "Paket soal baru" });
  const judul = `Kartu E2E ${Date.now()}`;
  await editor.getByLabel("Judul paket").fill(judul);
  await pilih(editor.getByLabel("Kelas yang mengerjakan"), "4A");
  await pilih(editor.getByLabel("Jenis penilaian di Input Nilai"), "Ulangan Harian");
  await editor.getByLabel("Tanggal").fill("2026-01-08");
  await editor.getByRole("button", { name: "Simpan paket" }).click();
  await page.getByRole("button", { name: "Tambah soal" }).click();
  const pilihan = page.getByRole("dialog", { name: "Tambah soal ke paket" });
  await pilihan.locator(".pilih-soal", { hasText: "senilai dengan 1/2" }).getByLabel("Pilih soal").check();
  await pilihan.getByRole("button", { name: /Tambahkan 1 soal/ }).click();
  await page.getByRole("button", { name: "Koreksi" }).click();
  await expect(page.locator("[data-buka-kartu]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("tr", { hasText: "Rahel Yikwa" })).toBeVisible({ timeout: 60_000 }); // lembar koreksi (daftar siswa) sudah termuat

  // 1) Pembaca: 8 kartu dengan putaran berbeda, ada yang kecil dan miring
  const uji = await fotoKelas(page, [[1, 150, 150, 0, 160], [2, 450, 160, 90, 130], [3, 750, 170, 180, 110], [4, 1050, 180, 270, 90],
    [12, 1350, 200, 7, 70], [27, 200, 600, 186, 60], [50, 600, 620, 95, 50], [99, 1000, 640, -8, 44]]);
  expect(uji.baca).toEqual(["1:A", "2:D", "3:C", "4:B", "12:A", "27:C", "50:D", "99:A"]);

  // 2) Pindai foto kelas: kartu 1 = A, 2 = C, 3 = B (diputar), 30 = bukan siswa kelas ini
  const foto = await fotoKelas(page, [[1, 300, 250, 2, 150], [2, 700, 260, 178, 140], [3, 1100, 300, 272, 120], [30, 600, 650, 0, 100]]);
  await page.locator("[data-buka-kartu]").click();
  const modal = page.locator("[data-kartu-kelas]");
  await modal.locator("[data-kartu-foto]").setInputFiles({ name: "kelas.png", mimeType: "image/png", buffer: Buffer.from(foto.png, "base64") });
  await expect(modal.locator("[data-status-kartu]")).toContainText("Terbaca 4 kartu", { timeout: 30_000 });
  await expect(modal.locator("[data-jumlah-kartu]")).toHaveText("3 dari 4 menjawab");
  await expect(modal).toContainText("Kartu no. 30 tidak ada di daftar kelas ini");
  await modal.getByLabel("Tampilkan jawaban").check();
  await expect(modal.locator("[data-kartu-siswa='1']")).toContainText(": A");
  await expect(modal.locator("[data-kartu-siswa='3']")).toContainText(": B");
  await expect(modal.locator("[data-sebaran-kartu]")).toBeVisible();

  // Layar proyektor di "laptop" (tab lain, akun sama): soal + siapa yang sudah dipindai, langsung dari HP guru
  const laptop = await browser.newPage({ baseURL: test.info().project.use.baseURL }); // laptop: peramban lain, akun guru yang sama
  await alihkanApi(laptop);
  const sesi = await masukApi("guru");
  await laptop.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [sesi.access_token, JSON.stringify(sesi.data)]);
  await laptop.goto("/dashboard/bank-soal");
  await laptop.getByRole("button", { name: /Paket Soal/ }).click();
  await laptop.locator(".kartu-paket", { hasText: judul }).getByRole("button", { name: "Koreksi" }).click();
  await expect(laptop.locator("tr", { hasText: "Rahel Yikwa" })).toBeVisible({ timeout: 60_000 });
  await laptop.locator("[data-buka-proyektor]").click();
  const lp = laptop.locator("[data-layar-proyektor]");
  await expect(lp.locator("[data-sambung-layar]")).toContainText("Langsung dari HP guru", { timeout: 20_000 });
  await expect(lp.locator("[data-soal-layar]")).toContainText("senilai dengan 1/2");
  await expect(lp.locator("[data-jumlah-layar]")).toContainText("3");
  await expect(lp.locator("[data-layar-siswa='4']")).not.toHaveClass(/bg-primary|bg-success|bg-danger/);
  await expect(lp.locator("[data-benar-layar]")).toHaveCount(0);
  await modal.getByLabel("Benar/salah di proyektor").check();
  await expect(lp.locator("[data-benar-layar]")).toBeVisible({ timeout: 15_000 });
  await expect(lp.locator("[data-opsi-layar].border-success")).toHaveCount(1);
  await expect(lp.locator("[data-layar-siswa='1']")).toHaveClass(/bg-success|bg-danger/);

  // Layar soal untuk proyektor
  await modal.locator("[data-tampil-soal]").click();
  await expect(page.locator("[data-layar-soal]")).toContainText("senilai dengan 1/2");
  await page.locator("[data-layar-soal]").getByRole("button", { name: "Tutup" }).click();

  await modal.locator("[data-simpan-kartu]").click();
  await expect(modal.locator("[data-status-kartu]")).toContainText("Tersimpan: 3 jawaban", { timeout: 15_000 });
  await expect(lp).toContainText("Tersimpan 3 jawaban", { timeout: 15_000 });
  await laptop.close();
  await modal.getByRole("button", { name: "Tutup" }).first().click();
  for (const h of ["A", "C", "B"]) await expect(page.locator(`input[value='${h}']`).first()).toBeVisible({ timeout: 15_000 });

  // 3) Cetak kartu (PDF)
  const unduh = page.waitForEvent("download", { timeout: 60_000 });
  await page.locator("[data-cetak-kartu]").click();
  expect((await unduh).suggestedFilename()).toMatch(/^Kartu_Kelas_.*\.pdf$/);
});
