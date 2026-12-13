// UKS (fitur D Tahap A): orang tua/siswa mengisi profil kesehatan + izin obat di portal; guru mencatat kunjungan Natan
// (label alergi tampil, hasil kembali ke kelas, tanpa WA/presensi); kunjungan tampil di portal tab Kesehatan.
// Profil semula dipulihkan dan kunjungan uji dihapus lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const ALERGI = "Kacang (uji e2e)";
const KELUHAN = "Pusing uji e2e";
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("UKS: profil kesehatan dari portal, catat kunjungan dengan label alergi, tampil di portal", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const admin = await masukApi("admin");
  const siswa = await masukApi("siswa");
  const idSiswa = siswa.data?.id_siswa;
  expect(idSiswa).toBeTruthy();
  const semula = (await kirim(siswa, "GET", `/portal/uks?id_siswa=${idSiswa}`)).data.data?.profil || null;
  const bersihkan = async () => {
    const d = (await kirim(admin, "GET", "/uks/kunjungan?dari=2000-01-01")).data.data || [];
    for (const k of d.filter((x) => x.keluhan === KELUHAN)) await kirim(admin, "DELETE", `/uks/kunjungan/${k.id}`);
  };
  await bersihkan();
  try {
    // Portal: isi profil kesehatan
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=kesehatan");
    const portal = page.locator("[data-portal-uks]");
    await expect(portal.locator("[data-ubah-profil]")).toBeVisible({ timeout: 90_000 });
    await portal.locator("[data-ubah-profil]").click();
    await portal.locator("#kes-alergi").fill(ALERGI);
    await portal.locator("#kes-izin").check();
    await portal.locator("[data-simpan-kesehatan]").click();
    await expect(portal.locator("[data-status-profil]")).toHaveText("Menunggu diperiksa", { timeout: 30_000 });
    await expect(portal).toContainText(ALERGI);

    // Guru mencatat kunjungan: label alergi tampil saat memilih siswa
    await masuk("guru");
    await page.goto("/dashboard/uks");
    const uks = page.locator("[data-uks]");
    await expect(uks.locator("[data-catat-uks]")).toBeVisible({ timeout: 90_000 });
    await uks.locator("[data-catat-uks]").click();
    await page.locator("#uCari").fill("Natan Murib");
    await expect(page.locator("[data-label-alergi]")).toContainText(ALERGI, { timeout: 30_000 });
    await page.locator("#uKeluhan").fill(KELUHAN);
    await page.locator("#uTindakan").fill("Istirahat 10 menit");
    await page.locator("#uObat").fill("Minyak kayu putih");
    await page.locator("#uHasil").selectOption("KEMBALI");
    await page.locator(".swal2-confirm").click();
    await expect(page.locator(".swal2-toast")).toContainText("Kunjungan UKS dicatat", { timeout: 30_000 });
    const item = uks.locator('[data-kunjungan-uks="Natan Murib"]', { hasText: KELUHAN });
    await expect(item).toBeVisible({ timeout: 30_000 });
    await expect(item.locator("[data-hasil-uks]")).toHaveText("Kembali ke kelas");

    // Portal menampilkan kunjungan
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=kesehatan");
    await expect(page.locator("[data-daftar-uks-portal]")).toContainText(KELUHAN, { timeout: 90_000 });
    await expect(page.locator("[data-daftar-uks-portal]")).toContainText("Minyak kayu putih");
  } finally {
    await bersihkan();
    if (semula) {
      const { status, nama_pengisi, diisi_pada, diperiksa_pada, pemeriksa, izin_obat_pada, ...isi } = semula;
      await kirim(admin, "PUT", `/uks/profil/${idSiswa}`, isi);
    } else {
      await kirim(admin, "DELETE", `/uks/profil/${idSiswa}`);
    }
  }
});
