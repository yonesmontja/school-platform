// Mutasi siswa Tahap A (mutasi keluar): orang tua mengajukan pindah sekolah dari portal dan mengunggah berkas;
// admin (pemegang semua submodul) meminta perbaikan; orang tua mengirim ulang; admin memverifikasi sehingga draf
// Surat Persetujuan Mutasi diajukan ke kepala sekolah. Persetujuan, Dapodik, dan status siswa diuji di MutasiTest
// (backend) agar siswa e2e tetap aktif. Pengajuan uji dibatalkan lalu dihapus lewat API.
const path = require("path");
const { test, expect, masukApi, unggahApi, API } = require("../bantu");

const TUJUAN = "SD Negeri Uji Mutasi E2E";
const BERKAS = { nama: "berkas", path: path.join(__dirname, "../data/pas-foto.png"), tipe: "image/png" };
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Mutasi keluar: ajukan dari portal, unggah berkas, perbaikan, kirim ulang, verifikasi", async ({ page, masuk }) => {
  test.setTimeout(300_000);
  const admin = await masukApi("admin");
  const ortu = await masukApi("ortu");
  const bersihkan = async () => {
    const d = (await kirim(admin, "GET", "/administrasi/mutasi?q=" + encodeURIComponent(TUJUAN))).data.data || [];
    for (const m of d) {
      if (["DIAJUKAN", "PERLU_PERBAIKAN", "DIVERIFIKASI", "DISETUJUI"].includes(m.status)) await kirim(admin, "POST", `/administrasi/mutasi/${m.id}/batal`, { alasan: "Bersih-bersih tes e2e" });
      await kirim(admin, "DELETE", `/administrasi/mutasi/${m.id}`);
    }
  };
  await bersihkan();
  try {
    // Orang tua mengajukan dari portal tab Pindah Sekolah
    await masuk("ortu");
    await page.goto("/dashboard/portal?tab=mutasi");
    const portal = page.locator("[data-portal-mutasi]");
    await expect(portal.locator("[data-ajukan-mutasi]")).toBeVisible({ timeout: 90_000 });
    await portal.locator("[data-ajukan-mutasi]").click();
    await portal.locator("#pmt-sekolah_tujuan").fill(TUJUAN);
    await portal.locator("#pmt-kecamatan_tujuan").fill("Wanggar");
    await portal.locator("#pmt-kabupaten_tujuan").fill("Nabire");
    await portal.locator("#pmt-provinsi_tujuan").fill("Papua Tengah");
    await portal.locator("#pmt-alasan").fill("Ikut orang tua pindah tugas");
    await expect(portal.locator("#pmt-nama_pemohon")).toHaveValue("Paulus Kogoya");
    await portal.locator("[data-simpan-mutasi]").click();
    const kartu = portal.locator("[data-mutasi-portal]", { hasText: TUJUAN });
    await expect(kartu.locator("[data-status-mutasi]")).toHaveText("Menunggu pemeriksaan", { timeout: 30_000 });
    await expect(kartu.locator("[data-cetak-permohonan]")).toBeVisible();
    await expect(kartu.locator("[data-kelengkapan]")).toContainText("belum diunggah");

    // Berkas diunggah lewat API (Chromium uji tidak meneruskan isi berkas dari halaman)
    const id = (await kirim(admin, "GET", "/administrasi/mutasi?q=" + encodeURIComponent(TUJUAN))).data.data[0].id;
    await unggahApi(ortu, `/portal/mutasi/${id}/berkas`, { jenis: "PERMOHONAN" }, BERKAS);

    // Admin: berkas wajib belum lengkap → minta perbaikan
    await masuk("admin");
    await page.goto(`/dashboard/administrasi/mutasi?id=${id}`);
    const rincian = page.locator("[data-rincian-mutasi]");
    await expect(rincian.locator("[data-status-mutasi]")).toHaveText("Menunggu pemeriksaan", { timeout: 90_000 });
    await expect(rincian.locator("[data-berkas-mutasi]")).toContainText("Surat permohonan pindah sekolah");
    await rincian.locator("[data-minta-perbaikan]").click();
    await page.locator(".swal2-input").fill("Lampirkan surat pernyataan bermaterai Rp10.000.");
    await page.locator(".swal2-confirm").click();
    await expect(rincian.locator("[data-status-mutasi]")).toHaveText("Perlu perbaikan", { timeout: 30_000 });

    // Orang tua melihat catatan, melengkapi pernyataan, lalu kirim ulang
    await unggahApi(ortu, `/portal/mutasi/${id}/berkas`, { jenis: "PERNYATAAN" }, BERKAS);
    await masuk("ortu");
    await page.goto("/dashboard/portal?tab=mutasi");
    await expect(kartu).toContainText("Lampirkan surat pernyataan bermaterai", { timeout: 90_000 });
    await kartu.locator("[data-kirim-ulang]").click();
    await expect(kartu.locator("[data-status-mutasi]")).toHaveText("Menunggu pemeriksaan", { timeout: 30_000 });

    // Admin memverifikasi → draf Surat Persetujuan Mutasi diajukan ke kepala sekolah
    await masuk("admin");
    await page.goto(`/dashboard/administrasi/mutasi?id=${id}`);
    await expect(rincian.locator("[data-verifikasi-mutasi]")).toBeVisible({ timeout: 90_000 });
    await rincian.locator("[data-verifikasi-mutasi]").click();
    await expect(rincian.locator("[data-status-mutasi]")).toHaveText("Menunggu persetujuan kepala sekolah", { timeout: 30_000 });
    await expect(rincian.locator("[data-lihat-surat]")).toContainText("Pratinjau Surat Persetujuan");

    // Kepala sekolah melihat tombol persetujuan
    await masuk("kepsek");
    await page.goto(`/dashboard/administrasi/mutasi?id=${id}`);
    await expect(rincian.locator("[data-setujui-mutasi]")).toBeVisible({ timeout: 90_000 });
  } finally {
    await bersihkan();
  }
});
