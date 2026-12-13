// Perpustakaan Tahap A: kepala sekolah menambah buku dengan 2 salinan, mencetak label QR, meminjamkan satu salinan ke siswa 4A
// lewat kode kartu pelajar dan kode label (kolom ketik = pemindai USB), mengembalikannya dengan memindai label saja,
// lalu membuka laporan dan mengunduh Excel. Buku dikeluarkan dari katalog lewat API di akhir.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Perpustakaan: buku & label, pinjam lewat kartu, kembali lewat label, laporan", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const kepsek = await masukApi("kepsek");
  const judul = `Buku Uji E2E ${Date.now()}`;
  const kartu = (await kirim(kepsek, "GET", "/kartu-pelajar?id_kelas=KLS-E4A")).data.data[0];
  let idBuku = null;
  try {
    await masuk("kepsek");
    await page.goto("/dashboard/perpustakaan?tab=katalog");
    await page.locator("[data-buku-baru]").click({ timeout: 60_000 });
    await page.locator("#iJudul").fill(judul);
    await page.locator("#iPenulis").fill("Tim Uji");
    await page.locator("#iJumlah").fill("2");
    await page.getByRole("button", { name: "Simpan" }).click();
    const detail = page.locator("[data-detail-buku]");
    await expect(detail).toContainText(judul, { timeout: 30_000 });
    await expect(detail).toContainText("Salinan (2)");
    const kode = (await detail.locator("td.font-monospace").first().textContent()).trim();
    expect(kode).toMatch(/^BK-\d{6}$/);
    idBuku = (await kirim(kepsek, "GET", `/perpustakaan/buku?q=${encodeURIComponent(judul)}`)).data.data[0].id;

    // Label QR: 2 label di jendela cetak
    const [popup] = await Promise.all([page.waitForEvent("popup"), detail.locator("[data-cetak-label]").click()]);
    await expect(popup.locator("[data-label-buku]")).toHaveCount(2, { timeout: 30_000 });
    await popup.close();

    // Sirkulasi: kode kartu pelajar lalu kode label → Pinjamkan
    await page.goto("/dashboard/perpustakaan?tab=sirkulasi");
    const ketik = page.locator("[data-kode-ketik]");
    await ketik.fill(kartu.kode, { timeout: 60_000 });
    await ketik.press("Enter");
    await expect(page.locator("[data-nama-peminjam]")).toHaveText(kartu.nama_siswa, { timeout: 30_000 });
    await ketik.fill(kode.toLowerCase());
    await ketik.press("Enter");
    await expect(page.locator("[data-keranjang]")).toContainText(judul, { timeout: 30_000 });
    await page.locator("[data-pinjamkan]").click();
    await expect(page.locator("[data-pesan-sirkulasi]")).toContainText("1 buku dipinjamkan", { timeout: 30_000 });
    await expect(page.locator("[data-peminjam]")).toContainText(kode);
    await expect(page.locator("[data-daftar-pinjam]")).toContainText(judul, { timeout: 30_000 });

    // Kembali: cukup pindai label buku
    await page.getByRole("button", { name: "Selesai" }).click();
    await ketik.fill(kode);
    await ketik.press("Enter");
    await expect(page.locator(".swal2-popup")).toContainText(kartu.nama_siswa, { timeout: 30_000 });
    await page.getByRole("button", { name: "Catat dikembalikan" }).click();
    await expect(page.locator("[data-pesan-sirkulasi]")).toContainText(`dikembalikan oleh ${kartu.nama_siswa}`, { timeout: 30_000 });

    // Laporan bulan ini + Excel
    await page.getByRole("tab", { name: "Laporan" }).click();
    const lap = page.locator("[data-laporan-perpustakaan]");
    await expect(lap).toContainText(judul, { timeout: 30_000 });
    const [xlsx] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), lap.getByRole("button", { name: "Excel" }).click()]);
    expect(xlsx.suggestedFilename()).toMatch(/^Laporan_Perpustakaan_\d{4}-\d{2}\.xlsx$/);
  } finally {
    if (idBuku) await kirim(kepsek, "POST", `/perpustakaan/buku/${idBuku}/aktif`, { aktif: false });
  }
});
