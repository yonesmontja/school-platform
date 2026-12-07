// Pengumuman Tahap B (konfirmasi & Kabari WA): wali kelas 4A membuat pengumuman kelas yang meminta konfirmasi;
// siswa menjawab Setuju, orang tua menjawab Tidak setuju dengan alasan; guru melihat rekap konfirmasi PDF/Excel;
// Kabari WA menyusun pesan per orang tua dan menahan kirim di jam tenang (kecuali Darurat). Data dibersihkan lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(admin) {
  const daftar = (await kirim(admin, "GET", "/pengumuman?kelola=1")).data.data || [];
  for (const p of daftar.filter((x) => x.judul.startsWith("E2E Konfirmasi"))) await kirim(admin, "DELETE", `/pengumuman/${p.id}`);
}

test("Konfirmasi orang tua & Kabari WA", async ({ page, masuk }) => {
  test.setTimeout(420_000);
  const admin = await masukApi("admin");
  await bersihkan(admin);
  const JUDUL = "E2E Konfirmasi rapat orang tua";
  try {
    // Wali kelas 4A membuat pengumuman berkonfirmasi dengan tenggat
    await masuk("guru");
    await page.goto("/dashboard/pengumuman");
    await page.locator("[data-buat-pengumuman]").click({ timeout: 90_000 });
    const form = page.locator("[data-form-pengumuman]");
    await form.locator("#pg-judul").fill(JUDUL);
    await form.locator("#pg-kat").selectOption("KEGIATAN");
    await form.locator("[data-target-pengumuman] label").filter({ hasText: "4A" }).click();
    await form.locator(".editor-kaya-tulis").click();
    await page.keyboard.type("Rapat orang tua Sabtu pukul 08.00 di aula.");
    // Konfirmasi: pertanyaan wajib, tenggat opsional
    const blok = form.locator("[data-konfirmasi-form]");
    await expect(blok).toBeVisible();
    await blok.locator("#pg-perlu").check();
    await expect(blok.locator("#pg-tanya")).toBeVisible();
    await form.locator("[data-simpan-pengumuman]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Pertanyaan konfirmasi belum diisi", { timeout: 30_000 });
    await page.locator(".swal2-confirm").click();
    await blok.locator("#pg-tanya").fill("Apakah Bapak/Ibu bisa hadir?");
    await form.locator("[data-simpan-pengumuman]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Pengumuman ditayangkan", { timeout: 30_000 });
    await form.getByRole("button", { name: "Selesai" }).click();

    // Kolom Konfirmasi mulai dari 0, dibuka lewat rekap
    const baris = page.locator(`[data-baris-pengumuman="${JUDUL}"]`);
    await expect(baris.locator(`[data-buka-konfirmasi="${JUDUL}"]`)).toBeVisible({ timeout: 30_000 });
    await baris.locator(`[data-buka-konfirmasi="${JUDUL}"]`).click();
    const rekap = page.locator("[data-rekap-konfirmasi]");
    await expect(rekap).toContainText("Apakah Bapak/Ibu bisa hadir?", { timeout: 30_000 });
    // Kelas 4A di seed e2e (SiapkanE2e) punya 4 siswa: Abner, Debora, Natan, Rahel
    await expect(rekap.locator('[data-rekap-konfirmasi-angka="belum"]')).toContainText("4");
    await rekap.locator(".btn-close").click();

    // Siswa 4A menjawab Setuju dari portal
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=pengumuman");
    const kartu = page.locator(`[data-kartu-pengumuman="${JUDUL}"]`);
    await expect(kartu).toBeVisible({ timeout: 90_000 });
    await kartu.click();
    const konfirmasi = page.locator("[data-konfirmasi-pengumuman]");
    await expect(konfirmasi).toContainText("Apakah Bapak/Ibu bisa hadir?");
    await expect(konfirmasi).toContainText("Belum dijawab");
    await konfirmasi.locator("[data-konfirmasi-setuju]").first().click();
    await konfirmasi.locator("[data-kirim-konfirmasi]").click();
    await expect(konfirmasi.locator('[data-jawaban="SETUJU"]')).toBeVisible({ timeout: 30_000 });
    await page.locator("[data-detail-pengumuman] .btn-close").click();

    // Jawaban terakhir berlaku: ubah ke Tidak setuju wajib beralasan
    await kartu.click();
    const k2 = page.locator("[data-konfirmasi-pengumuman]");
    await k2.locator("[data-konfirmasi-tidak]").first().click();
    await k2.locator("[data-kirim-konfirmasi]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Alasan diperlukan", { timeout: 15_000 });
    await page.locator(".swal2-confirm").click();
    await k2.locator("textarea").fill("Ada acara keluarga");
    await k2.locator("[data-kirim-konfirmasi]").click();
    await expect(k2.locator('[data-jawaban="TIDAK"]')).toBeVisible({ timeout: 30_000 });
    await expect(k2).toContainText("Ada acara keluarga");
    await page.locator("[data-detail-pengumuman] .btn-close").click();

    // Guru: rekap konfirmasi memuat jawaban, saringan, dan ekspor
    await masuk("guru");
    await page.goto("/dashboard/pengumuman");
    await page.getByRole("tab", { name: "Buatan saya" }).click({ timeout: 90_000 });
    await page.locator(`[data-buka-konfirmasi="${JUDUL}"]`).click();
    const rekap2 = page.locator("[data-rekap-konfirmasi]");
    await expect(rekap2.locator('[data-rekap-konfirmasi-angka="tidak"]')).toContainText("1", { timeout: 30_000 });
    await expect(rekap2.locator('[data-rekap-konfirmasi-angka="belum"]')).toContainText("3");
    await expect(rekap2.locator('[data-konfirmasi-baris="Natan Murib"]')).toContainText("Tidak setuju");
    await expect(rekap2).toContainText("Ada acara keluarga");
    await rekap2.locator("select").selectOption("belum");
    await expect(rekap2.locator("[data-konfirmasi-baris]")).toHaveCount(3);
    // Ekspor PDF & Excel
    const [pdf] = await Promise.all([page.waitForEvent("download"), rekap2.locator('[data-ekspor-konfirmasi="pdf"]').click()]);
    expect(pdf.suggestedFilename()).toMatch(/^Konfirmasi_.+\.pdf$/);
    await expect(rekap2).toBeVisible({ timeout: 30_000 });
    const rekap3 = page.locator("[data-rekap-konfirmasi]");
    const [xlsx] = await Promise.all([page.waitForEvent("download"), rekap3.locator('[data-ekspor-konfirmasi="xlsx"]').click()]);
    expect(xlsx.suggestedFilename()).toMatch(/^Konfirmasi_.+\.xlsx$/);
    await rekap3.locator(".btn-close").click();

    // Kabari WA: daftar pesan per siswa + jam tenang menahan kirim
    await page.locator(`[data-kabari-pengumuman="${JUDUL}"]`).click({ timeout: 30_000 });
    const wa = page.locator("[data-kabari-wa]");
    await expect(wa).toBeVisible({ timeout: 30_000 });
    await expect(wa.locator("[data-kontak-wa]").first()).toBeVisible();
    // Pesan memuat judul dan pertanyaan konfirmasi
    await expect(wa).toContainText(JUDUL);
    await expect(wa).toContainText("Apakah Bapak/Ibu bisa hadir?");
    await expect(wa.locator("[data-jendela-wa]")).toBeVisible();
    await wa.locator(".modal-footer").getByRole("button", { name: "Tutup" }).click();

    // Pengumuman sekolah berkonfirmasi: sasaran staf tidak menampilkan tombol Kabari WA (tidak ada penerima portal)
    const staf = await kirim(admin, "POST", "/pengumuman", { judul: "E2E Konfirmasi dinas staf", isi: "<p>Dinas.</p>", kategori: "UMUM", sasaran: "STAF", perlu_konfirmasi: true, pertanyaan_konfirmasi: "Hadir?" });
    expect(staf.status).toBe(201);
    // Konfirmasi diabaikan untuk sasaran staf
    expect(staf.data.data.perlu_konfirmasi).toBe(false);
  } finally {
    await bersihkan(admin);
  }
});
