// UKS Tahap B: wali kelas mengisi lembar pemeriksaan (tinggi/berat Natan) → status gizi IMT/U muncul; rekap skrining;
// portal tab Kesehatan menampilkan pemeriksaan berkala. Hasil semula dipulihkan / hasil uji dihapus lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("UKS: lembar pemeriksaan berkala, status gizi, rekap skrining, dan portal", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const guru = await masukApi("guru");
  const pil = (await kirim(guru, "GET", "/uks/pilihan")).data.data;
  const kelas = pil.kelas_profil[0]?.id_kelas;
  expect(kelas).toBeTruthy();
  const lembar = async () => (await kirim(guru, "GET", `/uks/pemeriksaan?id_kelas=${kelas}&id_periode=${pil.id_periode}`)).data.data.siswa;
  const natan = (await lembar()).find((s) => s.nama_siswa === "Natan Murib");
  expect(natan).toBeTruthy();
  const semula = natan.hasil;
  try {
    await masuk("guru");
    await page.goto("/dashboard/uks?tab=pemeriksaan");
    const tabel = page.locator("[data-tabel-pemeriksaan]");
    const baris = tabel.locator('[data-baris-pemeriksaan="Natan Murib"]');
    await expect(baris).toBeVisible({ timeout: 90_000 });
    await baris.getByLabel("Tinggi Natan Murib").fill("128");
    await baris.getByLabel("Berat Natan Murib").fill("26");
    await baris.getByLabel("Mata Natan Murib").selectOption("BAIK");
    await page.locator("[data-simpan-pemeriksaan]").click();
    await expect(page.locator(".swal2-toast")).toContainText("disimpan", { timeout: 30_000 });
    await expect(baris.locator("[data-status-gizi]")).toContainText("IMT 15.87", { timeout: 30_000 });
    // Status gizi IMT/U butuh tanggal lahir; tanpa itu hanya IMT yang tampil dengan tanda "–".
    if (natan.ada_lahir) await expect(baris.locator("[data-status-gizi] .badge")).toBeVisible();
    else await expect(baris).toContainText("Tanggal lahir belum diisi");

    await page.locator("[data-rekap-skrining-tab]").click();
    await expect(page.locator("[data-rekap-skrining]")).toContainText("sudah diperiksa", { timeout: 60_000 });

    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=kesehatan");
    const kartu = page.locator("[data-pemeriksaan-portal]");
    await expect(kartu).toBeVisible({ timeout: 90_000 });
    await expect(kartu).toContainText("128 cm");
  } finally {
    const kini = (await lembar()).find((s) => s.nama_siswa === "Natan Murib")?.hasil;
    if (semula) {
      const { id, umur_bulan, imt, z_imt, status_gizi, nama_pemeriksa, perlu, id_periode, tanggal, ...isi } = semula;
      await kirim(guru, "POST", "/uks/pemeriksaan", { id_kelas: kelas, id_periode: pil.id_periode, tanggal, baris: [{ id_siswa: natan.id_siswa, ...isi }] });
    } else if (kini) {
      await kirim(guru, "DELETE", `/uks/pemeriksaan/${kini.id}`);
    }
  }
});
