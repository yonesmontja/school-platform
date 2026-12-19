// Pustaka Dokumen: admin mengunggah dokumen resmi (langsung dipakai AI), mengizinkan guru mengunggah,
// unggahan guru menunggu persetujuan kepala sekolah, lalu bagian dokumen terlihat di uji pencarian.
const path = require("path");
const { test, expect, unggahApi, API } = require("../bantu");

test.describe.configure({ mode: "serial" });
const BERKAS = { nama: "berkas", path: path.join(__dirname, "../data/cp-bahasa-inggris.txt"), tipe: "text/plain" };

test("admin mengunggah dokumen resmi dan mengizinkan guru; guru mengajukan, kepala sekolah menyetujui", async ({ page, masuk }) => {
  const admin = await masuk("admin");
  await unggahApi(admin, "/dokumen-rujukan", { judul: "CP Bahasa Inggris E2E", jenis: "CP" }, BERKAS);
  await page.goto("/dashboard/pustaka-dokumen");
  const baris = page.locator("tr", { hasText: "CP Bahasa Inggris E2E" });
  await expect(baris).toContainText("Dipakai AI");
  await expect(baris).toContainText("karakter");

  // Detail: teks yang dibaca AI
  await baris.getByRole("button", { name: "CP Bahasa Inggris E2E", exact: true }).click();
  const detail = page.getByRole("dialog", { name: /Dokumen CP Bahasa Inggris E2E/ });
  await expect(detail).toContainText("Elemen Menyimak");
  await detail.getByRole("button", { name: "Tutup" }).click();

  // Uji pencarian menampilkan bagian dokumen yang dibaca AI
  await page.getByText("Uji: bagian dokumen mana yang dibaca AI?").click();
  await page.getByLabel("Topik uji").fill("bahasa inggris menyimak kosakata");
  await page.getByLabel("Topik uji").press("Enter");
  await expect(page.locator("pre", { hasText: "Elemen Menyimak" })).toBeVisible();

  // Admin mengizinkan guru mengunggah
  const izin = page.getByLabel("Izinkan semua guru mengunggah dan memperbarui dokumen");
  await izin.click();
  await expect(page.locator(".swal2-toast")).toContainText("Semua guru kini bisa mengunggah");
  await expect(izin).toBeChecked();

  const guru = await masuk("guru");
  await unggahApi(guru, "/dokumen-rujukan", { judul: "Panduan Guru E2E", jenis: "PANDUAN" }, BERKAS);
  await page.goto("/dashboard/pustaka-dokumen");
  await expect(page.getByRole("button", { name: "Tambah dokumen" })).toBeVisible();
  await expect(page.locator("tr", { hasText: "Panduan Guru E2E" })).toContainText("Menunggu persetujuan");

  await masuk("kepsek");
  await page.goto("/dashboard/pustaka-dokumen?status=DIAJUKAN");
  const ajuan = page.locator("tr", { hasText: "Panduan Guru E2E" });
  await ajuan.getByRole("button", { name: /^Aksi dokumen/ }).click();
  await page.locator(".menu-aksi").getByRole("menuitem", { name: "Setujui (dipakai AI)" }).click();
  await page.getByRole("button", { name: /^Semua/ }).click();
  await expect(page.locator("tr", { hasText: "Panduan Guru E2E" })).toContainText("Dipakai AI");
});

test("admin menghubungkan Google Drive; kepala sekolah melihat tombol impor, guru tidak", async ({ page, masuk }) => {
  const admin = await masuk("admin");
  const simpan = (nilai) => fetch(`${API}/api/dokumen-rujukan/drive/konfig`, {
    method: "PUT", headers: { Authorization: `Bearer ${admin.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(nilai),
  });
  await simpan({ client_id: "", api_key: "", app_id: "" });
  await page.goto("/dashboard/pustaka-dokumen");
  const kartu = page.getByTestId("imporDrive");
  await expect(kartu).toContainText("Belum terhubung");

  await kartu.getByRole("button", { name: "Atur Google Drive" }).click();
  await page.getByLabel("OAuth Client ID").fill("salah");
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.locator(".swal2-validation-message")).toContainText("apps.googleusercontent.com");
  await page.getByLabel("OAuth Client ID").fill("123456789012-e2euji.apps.googleusercontent.com");
  await page.getByLabel("API key (dibatasi ke Picker API)").fill("AIzaSyE2E-kunciContohUntukUjiSajaYangPanjang");
  await page.getByLabel("Nomor proyek (Project number)").fill("123456789012");
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(kartu.getByRole("button", { name: "Impor dari Google Drive" })).toBeVisible();

  await masuk("kepsek");
  await page.goto("/dashboard/pustaka-dokumen");
  await expect(kartu.getByRole("button", { name: "Perbarui dari Drive" })).toBeVisible();
  await expect(kartu.getByRole("button", { name: "Atur Google Drive" })).toHaveCount(0);

  await masuk("guru");
  await page.goto("/dashboard/pustaka-dokumen");
  await expect(page.locator("tr", { hasText: "Panduan Guru E2E" })).toBeVisible();
  await expect(kartu).toHaveCount(0);
  await simpan({ client_id: "", api_key: "", app_id: "" });
});
