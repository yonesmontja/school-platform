// Tabel Materi menampilkan ringkasan penilaian: belum/sudah dinilai, penilaian terakhir, cakupan siswa,
// cakupan IKTP (nilai tanpa IKTP ditandai), serta penanda nama materi kembar; bisa disaring per status.
const { test, expect, masukApi, API } = require("../bantu");

async function kirim(sesi, path, body) {
  const res = await fetch(`${API}/api${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} gagal: ${res.status} ${await res.text()}`);
  return res.json();
}

test("Materi: kolom Penilaian menunjukkan nilai tanpa IKTP, belum dinilai, dan nama kembar", async ({ page, masuk }) => {
  const admin = await masukApi("admin");
  const dasar = { nama_materi: "Ringkasan Penilaian E2E", id_mapel: "MPL-EMTK", id_kelas: "KLS-E4A", id_periode: "PER-E2E", id_kategori: "KAT-E1", mat_S: 1, mat_T: 1, mat_N: 1, mat_K: 1, mat_M: 1, indikator: [{ deskripsi: "Menulis lambang pecahan" }] };
  const dinilai = (await kirim(admin, "/materi", dasar)).data;
  await kirim(admin, "/materi", dasar);
  // Satu siswa dinilai langsung (tanpa IKTP)
  await kirim(admin, "/nilai/batch", { id_kelas: "KLS-E4A", id_mapel: "MPL-EMTK", id_periode: "PER-E2E", id_jenis: "JNS-UH", id_materi: dinilai.id_materi, tanggal: "2026-10-27", metode_stnkm: "OTOMATIS", records: [{ id_siswa: "SIS-E1", nilai: 80 }] });

  await masuk("admin");
  await page.goto("/dashboard/master-materi");
  await page.getByPlaceholder("Cari data...").fill("Ringkasan Penilaian E2E");
  const sel = page.locator("[data-penilaian]");
  await expect(sel).toHaveCount(2);
  const sudah = page.locator('[data-penilaian="tanpa_iktp"]');
  await expect(sudah).toContainText("27 Okt 2026");
  await expect(sudah.locator("[data-penilaian-iktp]")).toHaveText("IKTP 0/1 · nilai tanpa IKTP");
  await expect(sudah.locator("[data-penilaian-siswa]")).toHaveText(/^1\/\d+ siswa$/);
  await expect(page.locator('[data-penilaian="belum"]')).toContainText("Belum dinilai");
  await expect(page.locator("[data-materi-kembar]")).toHaveCount(2);

  // Saring: hanya yang belum dinilai, lalu yang IKTP-nya belum lengkap
  await page.locator("[data-saring-penilaian]").selectOption("belum");
  await expect(sel).toHaveCount(1);
  await expect(page.locator('[data-penilaian="belum"]')).toBeVisible();
  await page.locator("[data-saring-penilaian]").selectOption("iktp");
  await expect(sel).toHaveCount(1);
  await expect(sudah).toBeVisible();

  // Tanggal terakhir membuka lembarnya di Input Nilai
  await sudah.locator("[data-penilaian-terakhir]").click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/nilai\\?.*id_materi=${dinilai.id_materi}`));
  await expect(page).toHaveURL(/tanggal=2026-10-27/);
});
