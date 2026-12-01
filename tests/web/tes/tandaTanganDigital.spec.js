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

test("Tanda Tangan Digital: kepala sekolah menandatangani surat dengan PIN, tercetak berstempel dan berkode", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  const kepsek = await masukApi("kepsek");
  const admin = await masukApi("admin");
  try {
    // Kepala sekolah memakai Blok TTE dengan PIN; surat diajukan admin
    await kirim(kepsek, "PUT", "/tte/saya", { bentuk: "BLOK" });
    const pin = await kirim(kepsek, "POST", "/tte/saya/pin", { pin: "582047", pin_confirmation: "582047", sandi: SANDI });
    expect(pin.status).toBe(200);
    const draf = await kirim(admin, "POST", "/administrasi/surat/keluar", {
      tanggal: new Date().toLocaleDateString("en-CA"), kode_klasifikasi: "421.2", perihal: "Undangan Rapat TTE", tujuan: "Yth. Orang Tua Siswa", sifat: "Biasa", isi: "<p>Undangan rapat orang tua.</p>",
    });
    expect(draf.status).toBe(201);
    await kirim(admin, "POST", `/administrasi/surat/keluar/${draf.data.data.id}/ajukan`, {});

    await masuk("kepsek");
    await page.goto("/dashboard/administrasi/surat?tab=keluar&status=DIAJUKAN");
    const baris = page.locator('[data-surat-keluar="Undangan Rapat TTE"]');
    await baris.getByRole("button", { name: "Aksi untuk Undangan Rapat TTE" }).click({ timeout: 30_000 });
    await page.getByRole("menuitem", { name: "Tandatangani & terbitkan" }).click();
    await page.getByRole("button", { name: "Tandatangani", exact: true }).click();
    // Dialog PIN: salah dulu, lalu benar
    await page.locator(".swal2-input").fill("111222");
    await page.locator(".swal2-confirm").click();
    await expect(page.locator("[data-pin-galat]")).toContainText("PIN salah");
    await page.locator(".swal2-input").fill("582047");
    await page.locator(".swal2-confirm").click();
    await expect(page.locator(".swal2-toast")).toContainText("Ditandatangani secara digital");

    const surat = (await kirim(kepsek, "GET", `/administrasi/surat/keluar/${draf.data.data.id}`)).data.data;
    expect(surat.tte.stempel).toBe(true);
    await page.locator("select[aria-label='Saring status surat']").selectOption("");
    const popup = page.waitForEvent("popup");
    await baris.getByTitle("Lihat / cetak").click();
    const cetak = await popup;
    await expect(cetak.locator(`[data-tte-ruang="${surat.tte.kode}"] img[alt='Stempel sekolah']`)).toBeVisible({ timeout: 30_000 });
    await expect(cetak.locator("body")).toContainText(`Kode TTE ${surat.tte.kode}`);
    await cetak.close();

    // Verifikasi surat menautkan ke verifikasi tanda tangan elektronik
    await page.goto(`/verifikasi/${surat.kode_verifikasi}`, { waitUntil: "domcontentloaded" });
    await page.locator(`[data-kode-tte="${surat.tte.kode}"]`).click();
    await expect(page.locator('[data-verifikasi-tte="sah"]')).toContainText("Undangan Rapat TTE");
    await expect(page.locator('[data-verifikasi-tte="sah"]')).toContainText("Dibubuhkan");
  } finally {
    // PIN kepala sekolah direset agar tes lain berjalan tanpa dialog PIN
    const saya = (await kirim(kepsek, "GET", "/tte/saya")).data.data;
    const akun = (await kirim(admin, "GET", "/tte/kelola")).data.data.find((b) => b.role === "kepsek" && b.pin_diatur);
    if (akun) await kirim(admin, "POST", `/tte/kelola/${akun.id}/reset-pin`, {});
    if (saya?.bentuk === "BLOK") await kirim(kepsek, "PUT", "/tte/saya", { bentuk: "GORESAN" });
  }
});

test("Tanda Tangan Digital: rapor ditandatangani wali kelas dan disahkan kepala sekolah dengan PIN", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  const guru = await masukApi("guru");
  const kepsek = await masukApi("kepsek");
  const admin = await masukApi("admin");
  try {
    for (const [sesi, p] of [[guru, "730518"], [kepsek, "582047"]]) {
      await kirim(sesi, "PUT", "/tte/saya", { bentuk: "BLOK" });
      expect((await kirim(sesi, "POST", "/tte/saya/pin", { pin: p, pin_confirmation: p, sandi: SANDI })).status).toBe(200);
    }
    // Nilai berbeda dari tes lain agar terbit sebagai versi baru (bertanda tangan PIN)
    const isi = {
      id_kelas: "KLS-E4A", id_periode: "PER-E2E", mode_kalkulasi: "2", tanggal_rapor: "2026-12-02",
      siswa: [{ id_siswa: "SIS-E3", rata_umum: 83, mapel: [{ nama: "Matematika", kkm: 75, nilai: 83 }] }],
    };
    expect((await kirim(guru, "POST", "/rapor/terbit", { ...isi, pin: "" })).status).toBe(422);
    expect((await kirim(guru, "POST", "/rapor/terbit", { ...isi, pin: "730518" })).status).toBe(200);
    expect((await kirim(kepsek, "POST", "/rapor/terbit/sahkan", { id_kelas: "KLS-E4A", id_periode: "PER-E2E", pin: "582047" })).status).toBe(200);

    // Cetak staf: blok TTE wali kelas dan kepala sekolah, stempel pada kepala sekolah
    await masuk("admin");
    await page.goto("/dashboard/rapor");
    await page.locator('xpath=//label[contains(normalize-space(.), "Kelas")]/following::select[1]').first().selectOption("KLS-E4A");
    await page.locator('xpath=//label[contains(normalize-space(.), "Peserta Didik")]/following::select[1]').first().selectOption("SIS-E3");
    // Wali kelas di kaki setiap halaman, kepala sekolah (berstempel) di halaman biodata
    await expect(page.locator(".rapor-preview [data-tte-rapor]").first()).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => page.locator(".rapor-preview [data-tte-rapor]").evaluateAll((el) => new Set(el.map((e) => e.dataset.tteRapor)).size)).toBe(2);
    await expect(page.locator(".rapor-preview .rp-tte-cap").first()).toBeVisible({ timeout: 15_000 });
    // Cap bulat utuh (lebar = tinggi, tidak tergencet batas gambar ruang tanda tangan) dan di atas tanda tangan
    const cap = page.locator(".rapor-preview .rp-tte-cap").first();
    const kotakCap = await cap.boundingBox();
    expect(Math.abs(kotakCap.width - kotakCap.height)).toBeLessThan(1.5);
    expect(kotakCap.width).toBeGreaterThan(70);
    expect(await cap.evaluate((e) => Number(getComputedStyle(e).zIndex) > Number(getComputedStyle(e.nextElementSibling).zIndex || 0))).toBe(true);

    // Portal siswa: blok berkode (tanpa goresan), stempel tetap tampil
    await masuk("siswa");
    await page.goto("/dashboard/portal");
    await page.locator("ul.nav-pills .nav-link").filter({ hasText: "Rapor" }).click();
    await expect(page.locator(".rapor-preview [data-tte-rapor]").first()).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => page.locator(".rapor-preview [data-tte-rapor]").evaluateAll((el) => new Set(el.map((e) => e.dataset.tteRapor)).size)).toBe(2);
    await expect(page.locator(".rapor-preview .rp-tte-cap").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".rapor-preview .rp-tte-gores")).toHaveCount(0);
    await page.locator(".rapor-preview .rp-tte-cap").first().locator("xpath=ancestor::div[contains(@class,'rp-page')]").screenshot({ path: require("path").join(__dirname, "../hasil/tte-rapor-portal.png") });
  } finally {
    // PIN direset dan bentuk dikembalikan agar tes lain berjalan tanpa dialog PIN
    const daftar = (await kirim(admin, "GET", "/tte/kelola")).data.data || [];
    for (const b of daftar.filter((x) => x.pin_diatur)) await kirim(admin, "POST", `/tte/kelola/${b.id}/reset-pin`, {});
    for (const sesi of [guru, kepsek]) await kirim(sesi, "PUT", "/tte/saya", { bentuk: "GORESAN" });
  }
});

test("Tanda Tangan Digital: kepala sekolah mengesahkan buku induk dengan PIN; tanpa PIN ruang tanda tangan kosong", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  await page.context().addInitScript(() => { window.print = () => {}; });
  const kepsek = await masukApi("kepsek");
  const admin = await masukApi("admin");
  try {
    await kirim(kepsek, "PUT", "/tte/saya", { bentuk: "BLOK" });
    expect((await kirim(kepsek, "POST", "/tte/saya/pin", { pin: "582047", pin_confirmation: "582047", sandi: SANDI })).status).toBe(200);

    await masuk("kepsek");
    await page.goto("/dashboard/rekam-jejak?siswa=SIS-E1");
    const tombol = page.locator("[data-cetak-buku-induk]");
    await expect(tombol).toBeVisible({ timeout: 30_000 });

    // Tanpa tanda tangan: jendela cetak tanpa gambar di ruang tanda tangan
    await tombol.click();
    const [tanpa] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Tanpa tanda tangan" }).click()]);
    await expect(tanpa.locator(".judul-induk h1")).toHaveText("BUKU INDUK PESERTA DIDIK", { timeout: 30_000 });
    await expect(tanpa.locator(".ttd-induk img")).toHaveCount(0);
    await tanpa.close();

    // Dengan PIN: blok TTE + stempel + kode di ruang tanda tangan kepala sekolah
    await tombol.click();
    await page.getByRole("button", { name: "Tandatangani dengan PIN" }).click();
    await page.locator(".swal2-input").fill("582047");
    await page.locator(".swal2-confirm").click();
    const [dok] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Buka dokumen" }).click()]);
    await expect(dok.locator(".ttd-induk img[alt='Stempel sekolah']")).toBeVisible({ timeout: 30_000 });
    await expect(dok.locator(".ttd-induk")).toContainText("Ditandatangani secara elektronik · Kode");
    const kode = (await dok.locator(".ttd-induk").textContent()).match(/Kode ([A-Z0-9]{10})/)[1];
    await dok.close();
    await page.goto(`/verifikasi/tte/${kode}`);
    await expect(page.locator('[data-verifikasi-tte="sah"]')).toContainText("Buku induk");
  } finally {
    const daftar = (await kirim(admin, "GET", "/tte/kelola")).data.data || [];
    for (const b of daftar.filter((x) => x.pin_diatur)) await kirim(admin, "POST", `/tte/kelola/${b.id}/reset-pin`, {});
    await kirim(kepsek, "PUT", "/tte/saya", { bentuk: "GORESAN" });
  }
});

test("Tanda Tangan Digital: kepala sekolah mengunggah cap basah (latar dihapus), mematikan cap, lalu kembali otomatis", async ({ page, masuk }) => {
  test.setTimeout(150_000);
  const kepsek = await masukApi("kepsek");
  try {
    await masuk("kepsek");
    // Foto cap tiruan: lingkaran tinta biru di atas kertas krem
    const png = await page.evaluate(() => {
      const k = document.createElement("canvas"); k.width = 420; k.height = 300;
      const c = k.getContext("2d");
      c.fillStyle = "#f4efe2"; c.fillRect(0, 0, 420, 300);
      c.strokeStyle = "#1e3a8a"; c.lineWidth = 9; c.beginPath(); c.arc(210, 150, 110, 0, Math.PI * 2); c.stroke();
      c.fillStyle = "#1e3a8a"; c.font = "bold 40px Arial"; c.textAlign = "center"; c.fillText("SAH", 210, 165);
      return k.toDataURL("image/png").split(",")[1];
    });
    await page.goto("/dashboard/tanda-tangan");
    await page.getByRole("button", { name: /Kelola & stempel/ }).click();
    await expect(page.locator("[data-tte-stempel-pratinjau] img")).toBeVisible({ timeout: 30_000 });
    await page.locator("label[for=capUnggah]").click();
    await expect(page.locator("#capUnggah")).toBeChecked();
    await page.locator("[data-tte-cap-berkas]").setInputFiles({ name: "cap.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    const pratinjau = page.locator("[data-tte-stempel-pratinjau] img");
    // Latar krem terhapus: sudut gambar hasil olahan transparan, cap dipotong persegi 600 px
    await expect.poll(() => pratinjau.evaluate(async (img) => {
      await img.decode();
      const k = document.createElement("canvas"); k.width = img.naturalWidth; k.height = img.naturalHeight;
      const c = k.getContext("2d"); c.drawImage(img, 0, 0);
      return { alpha: c.getImageData(3, 3, 1, 1).data[3], w: img.naturalWidth, h: img.naturalHeight };
    }).catch(() => null), { timeout: 15_000 }).toEqual({ alpha: 0, w: 600, h: 600 });
    await expect(page.locator("#capUnggah")).toBeChecked();
    await page.locator("[data-tte-stempel-simpan]").click();
    await expect(page.locator("[data-tte-cap-hapus]")).toBeVisible({ timeout: 15_000 });
    const st = (await kirim(kepsek, "GET", "/tte/saya")).data.data;
    expect([st.stempel, st.stempel_sekolah.sumber]).toEqual([true, "UNGGAH"]);

    // Sakelar cap dimatikan: tanda tangan kepala sekolah berikutnya tanpa cap
    await page.locator("[data-tte-cap-aktif]").click();
    await page.locator("[data-tte-stempel-simpan]").click();
    await expect.poll(async () => (await kirim(kepsek, "GET", "/tte/saya")).data.data.stempel, { timeout: 15_000 }).toBe(false);
  } finally {
    await kirim(kepsek, "PUT", "/tte/stempel", { warna: "#1e3a8a", aktif: true, hapus_gambar: true });
  }
});
