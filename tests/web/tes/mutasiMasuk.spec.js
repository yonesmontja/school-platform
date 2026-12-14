// Mutasi siswa Tahap B (mutasi masuk): admin membuka gelombang SPMB jalur Pindahan → orang tua mendaftar dari halaman publik
// → operator memverifikasi (draf Surat Persetujuan Mutasi Siswa) → kepala sekolah menyetujui (surat terbit) → pendaftar
// melihat hasil + nomor surat → Tarik Data Dapodik → menjadi siswa. Dijalankan setelah spmb.spec & surat.spec.
const { test, expect, api, pilih, API } = require("../bantu");

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const hari = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const NAMA = `Melkias Pindahan ${Date.now() % 100000}`;
const NISN = String(3100000000 + (Date.now() % 99999999));
const akses = {};

test.describe.configure({ mode: "serial" });

async function unggahPublik(jenis) {
  const form = new FormData();
  form.append("nomor_daftar", akses.nomor_daftar); form.append("kode_akses", akses.kode_akses); form.append("jenis", jenis);
  form.append("berkas", new Blob([PDF], { type: "application/pdf" }), `${jenis.toLowerCase()}.pdf`);
  const res = await fetch(`${API}/api/spmb/berkas`, { method: "POST", headers: { Accept: "application/json" }, body: form });
  expect(res.status, await res.clone().text()).toBe(201);
}

test("admin membuka gelombang jalur Pindahan", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  await masuk("admin");
  await page.goto("/dashboard/administrasi/spmb");
  await page.getByRole("button", { name: "Gelombang baru" }).click({ timeout: 90_000 });
  await page.locator("#gJalur").selectOption("PINDAHAN");
  await page.locator("#gNama").fill("Pindahan Uji");
  await page.locator("#gTahun").fill("2030/2031");
  await page.locator("#gBuka").fill(hari(-2));
  await page.locator("#gTutup").fill(hari(60));
  for (const k of ["AKTA", "KK", "FOTO"]) await page.locator(`#gB${k}`).uncheck();
  await expect(page.locator("#gBSURAT_PINDAH")).toHaveCount(0); // berkas pindahan otomatis wajib, tidak dicentang manual
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.locator(".swal2-toast")).toContainText("dibuat");
  await expect(page.locator("[data-jalur-pindahan]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Umumkan hasil" })).toHaveCount(0);
});

test("orang tua mendaftarkan siswa pindahan dari halaman publik", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/spmb");
  const pilihGelombang = page.locator("#spmbGelombang");
  await expect(page.locator("#nama_siswa")).toBeVisible({ timeout: 90_000 });
  if (await pilihGelombang.count()) await pilih(pilihGelombang, "Pindahan Uji");
  await expect(page.locator("[data-info-pindahan]")).toBeVisible();
  await page.locator("#nama_siswa").fill(NAMA);
  await page.locator("#jenis_kelamin").selectOption("L");
  await page.locator("#tempat_lahir").fill("Wamena");
  await page.locator("#tgl_lahir").fill("2017-05-06");
  await page.locator("#alamat").fill("Jl. Pepera 3, Nabire");
  await page.locator("#nama_ayah").fill("Yonas Uji");
  await page.locator("#no_wa").fill("081299990000");
  // NISN & data sekolah asal wajib di jalur pindahan
  await page.getByRole("button", { name: "Kirim pendaftaran" }).click();
  await expect(page.locator("#nisn.is-invalid")).toBeVisible();
  await page.locator("#nisn").fill(NISN);
  await page.locator("#sekolah_asal").fill("SD Inpres Wamena 1");
  await page.locator("#kelas_asal").fill("Kelas 4");
  await page.locator("#kabupaten_asal").fill("Nabire");
  await page.locator("#provinsi_asal").fill("Papua Tengah");
  await page.locator("#alasan_pindah").fill("Orang tua pindah rumah");
  await page.locator("#nomor_surat_pindah").fill("421.2/045/SD-W1/2030");
  await page.locator("#tgl_surat_pindah").fill(hari(-1));
  await page.getByRole("button", { name: "Kirim pendaftaran" }).click();
  await expect(page.locator("[data-spmb-terdaftar]")).toBeVisible();
  akses.nomor_daftar = (await page.locator("[data-nomor]").textContent()).trim();
  akses.kode_akses = (await page.locator("[data-kode]").textContent()).trim();

  await unggahPublik("PERMOHONAN_PINDAH");
  await unggahPublik("SURAT_PINDAH");
  await page.getByRole("button", { name: "Lanjut unggah berkas" }).click();
  await expect(page.locator("[data-status-label]")).toHaveText("Menunggu verifikasi");
  await expect(page.locator('[data-berkas="SURAT_PINDAH"]')).toContainText("menunggu diperiksa");
  await expect(page.locator('[data-berkas="REKOMENDASI"]')).toContainText("Opsional");
  await expect(page.getByText("Persetujuan kepala sekolah")).toBeVisible();
});

test("operator memverifikasi; kepala sekolah menyetujui dan surat terbit", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  await masuk("admin");
  await page.goto("/dashboard/administrasi/spmb?jalur=PINDAHAN");
  await page.locator(`[data-pendaftar="${akses.nomor_daftar}"]`).click({ timeout: 90_000 });
  const detail = page.locator(`[data-detail="${akses.nomor_daftar}"]`);
  await expect(detail).toContainText("421.2/045/SD-W1/2030");
  await detail.getByLabel("Status Surat permohonan pindah dari orang tua/wali").selectOption("SAH");
  await detail.getByLabel("Status Surat keterangan pindah dari sekolah asal").selectOption("SAH");
  await detail.getByRole("button", { name: "Tandai terverifikasi" }).click();
  await expect(detail.locator("[data-status-detail]")).toHaveText("Menunggu persetujuan kepala sekolah");
  await expect(detail.locator("[data-surat-pindahan]")).toContainText("draf");
  await expect(detail.locator("[data-setujui-pindahan]")).toBeVisible(); // admin juga boleh menyetujui; di sini kepala sekolah

  await masuk("kepsek");
  await page.goto("/dashboard/administrasi/spmb?jalur=PINDAHAN&status=TERVERIFIKASI");
  await page.locator(`[data-pendaftar="${akses.nomor_daftar}"]`).click({ timeout: 90_000 });
  await detail.locator("[data-setujui-pindahan]").click();
  await expect(page.locator(".swal2-toast")).toContainText("Surat Persetujuan Mutasi Siswa terbit");
  await expect(detail.locator("[data-status-detail]")).toHaveText("Diterima, menunggu Dapodik");
  await expect(detail.locator("[data-surat-pindahan]")).toContainText("/421.2/");

  const popup = page.waitForEvent("popup");
  await detail.locator("[data-cetak-surat-pindahan]").click();
  const cetak = await popup;
  await expect(cetak.locator("body")).toContainText("SURAT PERSETUJUAN MUTASI SISWA");
  await expect(cetak.locator("body")).toContainText("Telah diterima untuk melanjutkan pendidikan");
  await expect(cetak.locator("body")).toContainText(NAMA);
  await cetak.close();
});

test("pendaftar melihat hasil dan nomor surat; operator menarik data Dapodik", async ({ page, masuk }) => {
  test.setTimeout(180_000);
  await page.goto("/spmb?cek=1");
  await page.locator("#cekNomor").fill(akses.nomor_daftar, { timeout: 90_000 });
  await page.locator("#cekKode").fill(akses.kode_akses);
  await page.getByRole("button", { name: "Lihat status" }).click();
  await expect(page.locator("[data-status-label]")).toHaveText("Diterima, menunggu Dapodik");
  await expect(page.locator("[data-pindahan-diterima]")).toContainText("/421.2/");
  await expect(page.getByRole("button", { name: "Konfirmasi daftar ulang" })).toHaveCount(0);

  const sesi = await masuk("admin");
  await page.goto("/dashboard/administrasi/mutasi?tab=masuk");
  await expect(page.locator(`[data-baris-masuk="${NAMA}"]`)).toContainText("Diterima, menunggu Dapodik", { timeout: 90_000 });
  await page.goto("/dashboard/administrasi/spmb?jalur=PINDAHAN&status=DITERIMA");
  await page.locator(`[data-pendaftar="${akses.nomor_daftar}"]`).click({ timeout: 90_000 });
  const detail = page.locator(`[data-detail="${akses.nomor_daftar}"]`);
  await detail.locator("[data-selesaikan-pendaftar]").click();
  await expect(page.locator(".swal2-html-container")).toContainText(NISN);
  await page.locator("#pKelas").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Jadikan siswa" }).click();
  await expect(page.locator(".swal2-validation-message")).toContainText("Tarik dulu data siswa di Dapodik");
  await page.locator("#pDapodik").check();
  await page.getByRole("button", { name: "Jadikan siswa" }).click();
  await expect(page.locator(".swal2-toast")).toContainText("kini tercatat sebagai siswa");
  await expect(detail.locator("[data-status-detail]")).toHaveText("Menjadi siswa");

  const siswa = await api(sesi, `/students?search=${encodeURIComponent(NAMA)}`);
  const baru = siswa.data.find((s) => s.nama_siswa === NAMA);
  expect(baru).toBeTruthy();
  // Bersihkan: siswa uji dihapus agar tes berikutnya (berjalan menurut abjad) tidak melihat anggota kelas tambahan
  const res = await fetch(`${API}/api/students/${baru.id_siswa}`, { method: "DELETE", headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json" } });
  expect(res.status).toBe(200);
});
