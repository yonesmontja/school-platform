// Tugas & PR online: guru (wali 4A, pengampu Matematika) membuat tugas + lampiran; siswa (Natan) mengumpulkan foto + jawaban
// dari portal; guru mengembalikan dengan catatan, mencatat Rahel "dikumpulkan di kelas" dan menilainya; orang tua Abner
// mengumpulkan, lalu dinilai dan nilai tampil di portal. Nilai TIDAK dikirim ke Input Nilai di sini (dicakup tes backend)
// agar lembar nilai tes lain tetap seperti semula; tugas dibersihkan lewat API.
const { test, expect, masukApi, API, hariIni } = require("../bantu");

const JUDUL = "PR Pecahan E2E";
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(guru) {
  const daftar = (await kirim(guru, "GET", "/tugas?id_periode=PER-E2E")).data.data || [];
  for (const t of daftar.filter((x) => x.judul === JUDUL)) {
    const d = (await kirim(guru, "GET", `/tugas/${t.id}`)).data.data;
    for (const s of d?.siswa || []) if (s.status === "DINILAI") await kirim(guru, "PUT", `/tugas/${t.id}/siswa/${s.id_siswa}`, { aksi: "NILAI", nilai: null });
    await kirim(guru, "DELETE", `/tugas/${t.id}`);
  }
}

// Berpijak pada "hari ini" versi tes (jam halaman dibekukan di hari sekolah terakhir saat akhir pekan),
// bukan jam mesin: di akhir pekan keduanya beda dan tenggat bisa jatuh di pekan yang salah.
const tanggal = (tambah) => { const t = new Date(`${hariIni()}T12:00:00`); t.setDate(t.getDate() + tambah); if (t.getDay() === 0) t.setDate(t.getDate() + 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };

test("Tugas & PR: buat, kumpulkan dari portal, kembalikan, dikumpulkan di kelas, nilai", async ({ page, masuk }) => {
  test.setTimeout(300_000);
  const guru = await masukApi("guru");
  await bersihkan(guru);
  const png = async () => Buffer.from(await page.evaluate(() => {
    const k = document.createElement("canvas"); k.width = 240; k.height = 160; const c = k.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, 240, 160); c.fillStyle = "#06c"; c.fillRect(20, 20, 100, 120);
    return k.toDataURL("image/png").split(",")[1];
  }), "base64");
  try {
    // Guru membuat tugas lewat portal (foto/teks), tenggat seminggu lagi, lalu melampirkan foto soal
    await masuk("guru");
    await page.goto("/dashboard/tugas");
    await page.locator("[data-tugas-baru]").click({ timeout: 90_000 });
    const form = page.locator("[data-form-tugas]");
    await form.locator("#tg-judul").fill(JUDUL);
    await form.locator("#tg-kelas").selectOption({ label: "4A" });
    await form.locator("#tg-mapel").selectOption({ label: "Matematika" });
    await form.locator("#tg-petunjuk").fill("Kerjakan soal pecahan di buku halaman 12, lalu foto hasilnya.");
    await form.locator("#tg-tenggat").fill(tanggal(7));
    await form.locator("#tg-jam").fill("07:00");
    await form.locator("[data-simpan-tugas]").click();
    const detail = page.locator(`[data-detail-tugas="${JUDUL}"]`);
    await expect(detail).toBeVisible({ timeout: 60_000 });
    await expect(detail.locator("[data-petunjuk-tugas]")).toContainText("halaman 12");
    await page.locator("[data-input-lampiran]").setInputFiles({ name: "soal.png", mimeType: "image/png", buffer: await png() });
    await expect(detail.locator("[data-berkas-tugas] img")).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('[data-siswa-tugas="Natan Murib"]')).toContainText("Belum mengumpulkan");

    // Siswa (Natan) mengumpulkan jawaban + foto dari portal
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=tugas");
    const kartu = page.locator(`[data-kartu-tugas="${JUDUL}"]`);
    await expect(kartu).toContainText("Belum mengumpulkan", { timeout: 90_000 });
    await expect(kartu.locator("[data-berkas-tugas] img")).toHaveCount(1);
    await kartu.locator("[data-kumpulkan-tugas]").click();
    await kartu.locator("textarea").fill("1/2 lebih besar dari 1/4");
    await kartu.locator("[data-pilih-berkas-tugas]").setInputFiles({ name: "jawaban.png", mimeType: "image/png", buffer: await png() });
    await kartu.locator("[data-kirim-tugas]").click();
    await expect(kartu).toContainText("Terkumpul", { timeout: 30_000 });

    // Guru: kembalikan Natan dengan catatan; Rahel dikumpulkan di kelas lalu dinilai
    await masuk("guru");
    await page.goto("/dashboard/tugas");
    await page.locator(`[data-baris-tugas="${JUDUL}"]`).getByRole("link", { name: JUDUL }).click({ timeout: 90_000 });
    const natan = page.locator('[data-siswa-tugas="Natan Murib"]');
    await expect(natan).toContainText("Terkumpul", { timeout: 60_000 });
    await natan.locator("[data-buka-periksa]").click();
    const panel = page.locator('[data-periksa-tugas="Natan Murib"]');
    await expect(panel.locator("[data-jawaban-tugas]")).toContainText("1/2 lebih besar dari 1/4");
    await expect(panel.locator("[data-berkas-tugas] img")).toHaveCount(1);
    await panel.locator("#tg-komentar").fill("Tuliskan juga gambar pecahannya.");
    await panel.locator("[data-kembalikan-tugas]").click();
    await expect(natan).toContainText("Dikembalikan", { timeout: 30_000 });

    await page.locator('[data-siswa-tugas="Rahel Yikwa"] [data-buka-periksa]').click();
    const rahel = page.locator('[data-periksa-tugas="Rahel Yikwa"]');
    await rahel.locator("[data-kumpul-kelas]").click();
    await expect(rahel).toContainText("Di kelas", { timeout: 30_000 });
    await rahel.locator("#tg-nilai").fill("80");
    await rahel.locator("[data-simpan-nilai-tugas]").click();
    await expect(page.locator('[data-siswa-tugas="Rahel Yikwa"]')).toContainText("Dinilai", { timeout: 30_000 });
    await expect(page.locator('[data-siswa-tugas="Rahel Yikwa"]')).toContainText("80");
    await page.locator('[data-saring-tugas="DINILAI"]').click();
    await expect(page.locator("[data-siswa-tugas]")).toHaveCount(1);

    // Tahap B: Kabari orang tua (pesan nilai Rahel), unduh rekap Excel tugas ini
    await page.locator("[data-kabari-ortu-tugas]").click();
    await page.locator('.swal2-radio input[value="DINILAI"]').check();
    await page.locator(".swal2-confirm").click();
    await expect(page.locator('[data-pesan-wa="Rahel Yikwa"]')).toContainText("80", { timeout: 30_000 });
    await expect(page.locator("[data-pesan-wa]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    const [xlsx] = await Promise.all([page.waitForEvent("download"), page.locator('[data-ekspor-tugas="xlsx"]').click()]);
    expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);

    // Kalender beban (tenggat seminggu lagi = pekan berikutnya) dan rekap kelas 4A
    await page.goto("/dashboard/tugas");
    await page.locator('[data-tampilan-tugas="kalender"]').click({ timeout: 90_000 });
    await expect(page.locator("[data-kalender-beban]")).toBeVisible();
    await page.getByRole("button", { name: "Pekan berikutnya" }).click();
    await expect(page.locator("[data-kalender-beban]")).toContainText(JUDUL, { timeout: 30_000 });
    await page.locator('[data-tampilan-tugas="rekap"]').click();
    await page.locator("#rk-kelas").selectOption({ label: "4A" });
    await expect(page.locator('[data-rekap-siswa="Rahel Yikwa"]')).toContainText("80", { timeout: 30_000 });
    await expect(page.locator("[data-rekap-kelas]")).toContainText(JUDUL);
    const [pdf] = await Promise.all([page.waitForEvent("download"), page.locator('[data-ekspor-rekap="pdf"]').click()]);
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);

    // Orang tua Abner mengumpulkan dari portal; guru menilai; nilai tampil di portal
    await masuk("ortu");
    await page.goto("/dashboard/portal?tab=tugas");
    const kartuOrtu = page.locator(`[data-kartu-tugas="${JUDUL}"]`);
    await kartuOrtu.locator("[data-kumpulkan-tugas]").click({ timeout: 90_000 });
    await kartuOrtu.locator("textarea").fill("Sudah dikerjakan di buku.");
    await kartuOrtu.locator("[data-kirim-tugas]").click();
    await expect(kartuOrtu).toContainText("Terkumpul", { timeout: 30_000 });

    const t = ((await kirim(guru, "GET", "/tugas?id_periode=PER-E2E")).data.data || []).find((x) => x.judul === JUDUL);
    expect((await kirim(guru, "PUT", `/tugas/${t.id}/siswa/SIS-E1`, { aksi: "NILAI", nilai: 90, komentar: "Bagus" })).status).toBe(200);
    await page.reload();
    await expect(kartuOrtu.locator("[data-nilai-tugas]")).toContainText("Nilai: 90", { timeout: 60_000 });
    await expect(kartuOrtu).not.toContainText("Ganti kiriman");
  } finally {
    await bersihkan(guru);
  }
});
