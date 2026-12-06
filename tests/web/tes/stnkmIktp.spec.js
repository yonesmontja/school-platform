// STNKM per IKTP: pada materi ber-indikator, metode manual mengisi poin S-T-N-K-M per indikator
// (Input Nilai: pilih indikator aktif; Import Excel: satu sheet per IKTP). Nilai IKTP = rata-rata kelima poin,
// nilai materi = rata-rata IKTP, poin materi = rata-rata poin IKTP per dimensi.
const path = require("path");
const XLSX = require(path.join(__dirname, "../../../apps/web/node_modules/xlsx"));
const { test, expect, pilih, selectBerlabel, API } = require("../bantu");

const META = { id_kelas: "KLS-E4A", id_mapel: "MPL-EMTK", id_periode: "PER-E2E", id_jenis: "JNS-UH", id_materi: "MTR-E1" };

async function lembar(sesi, tanggal) {
  const res = await fetch(`${API}/api/nilai/students?${new URLSearchParams({ ...META, tanggal })}`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${sesi.access_token}` } });
  return (await res.json()).students;
}

test("Input Nilai: poin S-T-N-K-M diisi per indikator, nilai dan poin materi dirata-rata dari indikator", async ({ page, masuk }) => {
  const sesi = await masuk("guru");
  await page.goto("/dashboard/nilai");
  await pilih(selectBerlabel(page, "Kelas"), "4A");
  await pilih(selectBerlabel(page, "Mata Pelajaran"), "Matematika");
  await pilih(selectBerlabel(page, "Jenis Penilaian"), "Ulangan");
  await pilih(selectBerlabel(page, "Materi"), "Pecahan Sederhana");
  await page.locator("input[type=date]").first().fill("2026-10-20");

  await page.getByLabel("Isi poin STNKM (S, T, N, K, M) secara manual").check();
  // Tunggu lembar termuat: memuat lembar mengatur ulang indikator yang dipilih
  await expect(page.getByLabel("Poin S Abner Kogoya")).toBeVisible();
  await page.getByRole("button", { name: /Menyebutkan pembilang/ }).click();
  await page.getByRole("button", { name: /Membandingkan dua pecahan/ }).click();
  await expect(page.locator("[data-petunjuk-iktp-manual]")).toContainText("indikator 1");

  const isi = async (no, siswa, poin) => {
    for (const [d, v] of Object.entries(poin)) await page.getByLabel(`Poin ${d} indikator ${no} ${siswa}`).fill(v);
  };
  await isi(1, "Abner Kogoya", { S: "80", T: "70", N: "90", K: "80", M: "80" });
  await expect(page.locator('[data-nilai-iktp="IND-E1-SIS-E1"]')).toHaveText("80");
  // Pindah ke indikator 2 lewat judul kolom
  await page.locator('[data-pilih-iktp="IND-E2"]').click();
  await expect(page.locator("[data-petunjuk-iktp-manual]")).toContainText("indikator 2");
  await isi(2, "Abner Kogoya", { S: "70", T: "80", N: "70", K: "60", M: "70" });
  await expect(page.getByLabel("Nilai Abner Kogoya", { exact: true })).toHaveText("75");
  // Poin di luar 0-100: ditandai dan menahan simpan
  await page.getByLabel("Poin S indikator 2 Debora Tabuni").fill("150");
  await expect(page.locator('[data-nilai-iktp="IND-E2-SIS-E2"]')).toHaveClass(/btn-outline-danger/);
  await page.getByLabel("Poin S indikator 2 Debora Tabuni").fill("");

  await page.getByRole("button", { name: "Simpan Nilai Kelas" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("Nilai disimpan");

  const abner = (await lembar(sesi, "2026-10-20")).find((s) => s.id_siswa === "SIS-E1");
  expect(abner.metode_stnkm).toBe("MANUAL");
  expect(abner.nilai).toBe(75);
  expect(abner.poin).toEqual({ S: 75, T: 75, N: 80, K: 70, M: 75 });
  expect(abner.nilai_indikator).toEqual({ "IND-E1": 80, "IND-E2": 70 });
  expect(abner.poin_indikator["IND-E2"]).toEqual({ S: 70, T: 80, N: 70, K: 60, M: 70 });

  // Dibuka ulang: poin indikator kembali terisi
  await page.reload();
  // Lembar yang termuat ulang bisa dianggap punya perubahan belum disimpan sehingga penjaga "Buang perubahan?"
  // muncul dan menahan perubahan filter (isian tanggal dikembalikan ke nilai sebelumnya); jawab "Ya, buang".
  const buangPerubahan = async () => {
    const buang = page.getByRole("button", { name: "Ya, buang" });
    await buang.waitFor({ state: "visible", timeout: 2000 }).catch(() => {});
    if (await buang.isVisible().catch(() => false)) await buang.click();
  };
  await pilih(selectBerlabel(page, "Kelas"), "4A");
  await buangPerubahan();
  await pilih(selectBerlabel(page, "Mata Pelajaran"), "Matematika");
  await buangPerubahan();
  await pilih(selectBerlabel(page, "Jenis Penilaian"), "Ulangan");
  await buangPerubahan();
  await pilih(selectBerlabel(page, "Materi"), "Pecahan Sederhana");
  // Memilih materi bisa mengatur ulang tanggal setelah diisi: isi ulang sampai lembar 20 Okt yang termuat.
  await expect(async () => {
    const tgl = page.locator("input[type=date]").first();
    if ((await tgl.inputValue()) === "2026-10-20") await tgl.fill("");
    await tgl.fill("2026-10-20");
    await buangPerubahan();
    await expect(tgl).toHaveValue("2026-10-20");
    await expect(page.getByLabel("Poin T indikator 1 Abner Kogoya")).toHaveValue("70", { timeout: 5000 });
  }).toPass({ timeout: 60_000 });
});

test("Import Excel Apa Adanya: template satu sheet per IKTP, poin per indikator disimpan, Rata-rata yang beda diperingatkan", async ({ page, masuk }) => {
  const sesi = await masuk("guru");
  await page.goto("/dashboard/import-excel");
  await page.getByText("Apa Adanya").click();
  await pilih(selectBerlabel(page, "Kelas"), "4A");
  await pilih(selectBerlabel(page, "Mata Pelajaran"), "Matematika");
  await pilih(selectBerlabel(page, "Jenis Penilaian"), "Ulangan Harian");
  await pilih(selectBerlabel(page, "Topik / Materi"), "Pecahan Sederhana");
  await page.locator('input[type="date"]').fill("2026-10-21");
  await expect(page.getByText("Yang dibaca sheet IKTP")).toBeVisible();

  const [unduhan] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Unduh Template" }).click()]);
  expect(unduhan.suggestedFilename()).toMatch(/Nilai_MANUAL_IKTP/);
  const tpl = XLSX.readFile(await unduhan.path());
  // Satu sheet per indikator aktif (tes lain bisa menambah indikator materi ini), lalu sheet referensi; tanpa Format_Data
  expect(tpl.SheetNames.slice(0, 2)).toEqual(["IKTP 1 (IND-E1)", "IKTP 2 (IND-E2)"]);
  expect(tpl.SheetNames.slice(-2)).toEqual(["Data Siswa", "Petunjuk"]);
  expect(tpl.SheetNames.every((n) => /^IKTP \d+ \(IND-/.test(n) || ["Data Siswa", "Petunjuk"].includes(n))).toBe(true);
  expect(XLSX.utils.sheet_to_json(tpl.Sheets["IKTP 1 (IND-E1)"], { header: 1 })[0]).toEqual(["id_siswa", "nama_siswa", "S", "T", "N", "K", "M", "Rata-rata", "tipe"]);

  const unggah = async (isi1, isi2) => {
    const wb = XLSX.utils.book_new();
    const judul = ["id_siswa", "nama_siswa", "S", "T", "N", "K", "M", "Rata-rata", "tipe"];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([judul, ...isi1]), "IKTP 1 (IND-E1)");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([judul, ...isi2]), "IKTP 2 (IND-E2)");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    await page.locator('input[type="file"]').setInputFiles({ name: "iktp.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  };
  const tabel = page.locator(".card").filter({ hasText: "Pratinjau" }).locator("table");

  // Poin indikator 2 Debora bukan angka: error
  await unggah([["SIS-E1", "Abner Kogoya", 80, 70, 90, 80, 80, 80, ""]], [["SIS-E2", "Debora Tabuni", "abc", 70, "", "", "", "", ""]]);
  await expect(tabel.locator("tr").filter({ hasText: "Debora Tabuni" })).toContainText("Indikator 2: poin S bukan angka 0-100");
  await expect(page.getByRole("button", { name: /Simpan \d+ Baris/ })).toBeDisabled();

  await unggah(
    [["SIS-E1", "Abner Kogoya", 80, 70, 90, 80, 80, 80, ""], ["SIS-E2", "Debora Tabuni", 70, 70, 70, 70, 70, 90, ""]],
    // Natan: indikator 2 tanpa aspek Skill (S kosong) tetap dihitung dari 4 aspek, dengan peringatan karena siswa lain diisi
    [["SIS-E1", "Abner Kogoya", 70, 80, 70, 60, 70, "", ""], ["SIS-E3", "Natan Murib", "", 80, 90, 70, 80, "", ""]],
  );
  const natan = tabel.locator("tr").filter({ hasText: "Natan Murib" });
  await expect(natan).toContainText("2: 80");
  await expect(natan.locator("[data-peringatan-rata]")).toContainText("Indikator 2: aspek S kosong padahal diisi untuk siswa lain; dihitung dari 4 aspek");
  const abner = tabel.locator("tr").filter({ hasText: "Abner Kogoya" });
  await expect(abner).toContainText("1: 80 · 2: 70");
  await expect(abner).toContainText("75");
  await expect(tabel.locator("tr").filter({ hasText: "Debora Tabuni" }).locator("[data-peringatan-rata]"))
    .toContainText("Indikator 1: Rata-rata di file 90, disimpan 70");

  await page.getByRole("button", { name: /Simpan 3 Baris/ }).click();
  await page.getByRole("button", { name: "Ya, simpan" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("Import Berhasil");

  const data = await lembar(sesi, "2026-10-21");
  const a = data.find((s) => s.id_siswa === "SIS-E1"), d = data.find((s) => s.id_siswa === "SIS-E2");
  expect(a.metode_stnkm).toBe("MANUAL");
  expect(a.nilai).toBe(75);
  expect(a.poin).toEqual({ S: 75, T: 75, N: 80, K: 70, M: 75 });
  expect(d.nilai).toBe(70);
  expect(d.nilai_indikator).toEqual({ "IND-E1": 70 });
  const n = data.find((s) => s.id_siswa === "SIS-E3");
  expect(n.nilai).toBe(80);
  expect(n.poin_indikator["IND-E2"]).toEqual({ S: null, T: 80, N: 90, K: 70, M: 80 });
  // Aspek S tidak dinilai indikator mana pun untuk Natan: poin S materi 0
  expect(n.poin).toEqual({ S: 0, T: 80, N: 90, K: 70, M: 80 });
});

async function kirim(sesi, url, body) {
  const res = await fetch(`${API}/api${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${sesi.access_token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
  return res.json();
}

test("lembar lama tanpa IKTP diperbarui lewat impor IKTP: siswa tertinggal & remedial diperingatkan, nilai lama tampil di Input Nilai", async ({ page, masuk }) => {
  const sesi = await masuk("guru");
  // Lembar lama (manual, tanpa IKTP): Abner 50 lalu remedial 80, Debora 72
  await kirim(sesi, "/nilai/batch", { ...META, tanggal: "2026-10-22", metode_stnkm: "MANUAL", records: [
    { id_siswa: "SIS-E1", nilai: 50, poin_S: 50, poin_T: 50, poin_N: 50, poin_K: 50, poin_M: 50 },
    { id_siswa: "SIS-E2", nilai: 72, poin_S: 72, poin_T: 72, poin_N: 72, poin_K: 72, poin_M: 72 },
  ] });
  const abnerLama = (await lembar(sesi, "2026-10-22")).find((s) => s.id_siswa === "SIS-E1");
  await kirim(sesi, "/remedial", { id_nilai: [abnerLama.id_nilai], opsi_tindakan: "Tes Ulang", tanggal_rencana: "2026-10-23" });
  await kirim(sesi, "/nilai/batch", { ...META, tanggal: "2026-10-23", tipe_nilai: "REMEDIAL", metode_stnkm: "MANUAL", records: [
    { id_siswa: "SIS-E1", nilai: 80, poin_S: 80, poin_T: 80, poin_N: 80, poin_K: 80, poin_M: 80 },
  ] });

  await page.goto("/dashboard/import-excel");
  await page.getByText("Apa Adanya").click();
  await pilih(selectBerlabel(page, "Kelas"), "4A");
  await pilih(selectBerlabel(page, "Mata Pelajaran"), "Matematika");
  await pilih(selectBerlabel(page, "Jenis Penilaian"), "Ulangan Harian");
  await pilih(selectBerlabel(page, "Topik / Materi"), "Pecahan Sederhana");
  await page.locator('input[type="date"]').fill("2026-10-22");

  // File hanya berisi Abner (per IKTP); Debora tertinggal
  const wb = XLSX.utils.book_new();
  const judul = ["id_siswa", "nama_siswa", "S", "T", "N", "K", "M", "Rata-rata", "tipe"];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([judul, ["SIS-E1", "Abner Kogoya", 80, 80, 80, 80, 80, "", ""]]), "IKTP 1 (IND-E1)");
  await page.locator('input[type="file"]').setInputFiles({ name: "iktp.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) });

  const tabel = page.locator(".card").filter({ hasText: "Pratinjau" }).locator("table");
  const abner = tabel.locator("tr").filter({ hasText: "Abner Kogoya" });
  await expect(abner).toContainText("50 · tanpa IKTP");
  await expect(abner.locator("[data-peringatan-rata]")).toContainText("Remedial sudah tercatat (80)");
  await expect(page.locator("[data-siswa-tertinggal]")).toContainText("1 siswa");
  await expect(page.locator("[data-siswa-tertinggal]")).toContainText("Debora Tabuni (72)");
  await page.getByRole("button", { name: /Simpan 1 Baris/ }).click();
  await expect(page.locator(".swal2-popup")).toContainText("nilai lamanya tetap");
  await expect(page.locator(".swal2-popup")).toContainText("rapor tetap memakai nilai remedialnya");
  await page.getByRole("button", { name: "Ya, simpan" }).click();
  await expect(page.locator(".swal2-popup")).toContainText("Import Berhasil");

  // Lembar bercampur: Debora tampil dengan nilai lama tanpa IKTP, bukan "–"
  await page.goto(`/dashboard/nilai?${new URLSearchParams({ ...META, tanggal: "2026-10-22" })}`);
  await expect(page.locator('[data-nilai-tanpa-iktp="SIS-E2"]')).toContainText("72");
  await expect(page.locator('[data-nilai-tanpa-iktp="SIS-E2"]')).toContainText("tanpa IKTP");
  await expect(page.getByLabel("Nilai Abner Kogoya", { exact: true })).toHaveText("80");
});
