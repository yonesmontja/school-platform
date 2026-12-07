// Supervisi akademik: kepala sekolah menjadwalkan supervisi Yakobus Wenda (sesi jadwal Matematika 4A hari ini) dengan
// supervisor guru senior Ester Rumbiak; guru mengisi pra-observasi; skor belum terlihat oleh guru sebelum selesai;
// supervisor memberi skor 1–4 tiap butir, kesimpulan, lalu Selesai (nilai & predikat otomatis); guru menulis refleksi;
// keduanya menandatangani dengan PIN; lembar PDF terunduh. Data & PIN dibersihkan lewat API di akhir.
const { test, expect, masukApi, SANDI, API } = require("../bantu");

// Sesi jadwal e2e dibuat pada tanggal kalender hari ini (zona sekolah), termasuk akhir pekan
// Tanggal yang sama dengan seed (siapkan.js mengisi E2E_TANGGAL); cadangan: hari ini saat tes berjalan
const hariIni = () => process.env.E2E_TANGGAL || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jayapura" });

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(kepsek, admin) {
  const daftar = (await kirim(kepsek, "GET", "/supervisi?id_periode=PER-E2E")).data.data || [];
  for (const s of daftar) {
    if (s.status === "SELESAI") await kirim(kepsek, "POST", `/supervisi/${s.id}/buka`, { alasan: "Bersih-bersih tes" });
    await kirim(kepsek, "DELETE", `/supervisi/${s.id}`);
  }
  const tte = (await kirim(admin, "GET", "/tte/kelola")).data.data || [];
  for (const b of tte.filter((x) => x.pin_diatur)) await kirim(admin, "POST", `/tte/kelola/${b.id}/reset-pin`, {});
}

test("Supervisi akademik: jadwal, pra-observasi, penilaian, refleksi, tanda tangan, PDF", async ({ page, masuk }) => {
  test.setTimeout(600_000);
  const kepsek = await masukApi("kepsek");
  const admin = await masukApi("admin");
  const guru = await masukApi("guru");
  const guru2 = await masukApi("guru2");
  await bersihkan(kepsek, admin);
  try {
    // Kepala sekolah menjadwalkan: sesi jadwal hari ini terisi otomatis, supervisor guru senior
    await masuk("kepsek");
    await page.goto("/dashboard/supervisi");
    await page.locator("[data-jadwalkan-supervisi]").click({ timeout: 90_000 });
    const form = page.locator("[data-form-supervisi]");
    await form.locator("#sv-guru").selectOption({ label: "Yakobus Wenda" });
    await form.locator("#sv-tanggal").fill(hariIni());
    await form.locator("[data-sesi-supervisi] label").filter({ hasText: "08:00" }).click({ timeout: 30_000 });
    await form.locator("#sv-supervisor").selectOption({ label: "Ester Rumbiak (guru senior)" });
    await form.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator("[data-detail-supervisi]")).toContainText("Supervisi Yakobus Wenda", { timeout: 30_000 });
    await expect(page.locator("[data-detail-supervisi]")).toContainText("Matematika");
    await expect(page.locator("[data-tahap-supervisi]")).toHaveText(/Dijadwalkan/);

    // Guru: mengisi pra-observasi; penilaian belum terlihat
    await masuk("guru");
    await page.goto("/dashboard/supervisi");
    await expect(page.locator("[data-tunggu-supervisi]")).toContainText("Isi pra-observasi", { timeout: 90_000 });
    await page.locator('[data-baris-supervisi="Yakobus Wenda"]').click();
    await page.locator("#pra-tujuan").fill("Siswa dapat membandingkan dua pecahan berpenyebut berbeda.");
    await page.locator("#pra-fokus").fill("Cara saya melayani siswa yang belum paham.");
    await page.locator("[data-simpan-pra]").click();
    await expect(page.locator(".swal2-toast")).toContainText("Pra-observasi tersimpan");
    await expect(page.locator("[data-penilaian]")).toContainText("terlihat setelah supervisi diselesaikan");

    // Supervisor: skor tiap butir (OB1 = 4, selebihnya 3), kesimpulan, Selesai
    await masuk("guru2");
    // Hari Ini supervisor: supervisi hari ini menunggu dinilai
    await page.goto("/dashboard/hari-ini");
    await expect(page.locator('[data-supervisi-hari-ini="NILAI"]')).toContainText("Supervisi Yakobus Wenda hari ini", { timeout: 90_000 });
    await page.goto("/dashboard/supervisi");
    await expect(page.locator("[data-tunggu-supervisi]")).toContainText("Isi penilaian", { timeout: 90_000 });
    await page.locator('[data-baris-supervisi="Yakobus Wenda"]').click();
    await expect(page.locator("[data-pra-observasi]")).toContainText("membandingkan dua pecahan", { timeout: 30_000 });
    const tiga = page.locator('[data-skor$="-3"]');
    await expect(tiga.first()).toBeVisible();
    const n = await tiga.count();
    expect(n).toBe(28);
    for (let i = 0; i < n; i++) await tiga.nth(i).click();
    await page.locator('[data-skor="OB1-4"]').click();
    await expect(page.locator("[data-nilai-supervisi]")).toHaveText("75,6");
    await page.locator("[data-penilaian-instrumen=OBSERVASI] textarea").fill("Apersepsi memakai kue lapis, siswa antusias.");
    await page.locator("[data-simpan-penilaian]").click();
    await expect(page.locator(".swal2-toast")).toContainText("Penilaian tersimpan");
    await page.locator("#sv-kekuatan").fill("Apersepsi kontekstual dan suasana kelas menggembirakan.");
    await page.locator("#sv-perbaikan").fill("Pembagian waktu kegiatan inti.");
    await page.locator("#sv-rekomendasi").fill("Ikut coaching diferensiasi bersama guru senior.");
    await page.locator("[data-selesai-supervisi]").click();
    await page.locator(".swal2-confirm").click();
    await expect(page.locator("[data-tahap-supervisi]")).toHaveText(/Selesai/, { timeout: 30_000 });
    await expect(page.locator("[data-predikat-supervisi]")).toHaveText("Cukup");

    // PIN tanda tangan kedua guru (lewat API)
    for (const s of [guru, guru2]) {
      expect((await kirim(s, "PUT", "/tte/saya", { bentuk: "BLOK" })).status).toBe(200);
      expect((await kirim(s, "POST", "/tte/saya/pin", { pin: "730518", pin_confirmation: "730518", sandi: SANDI })).status).toBe(200);
    }

    // Guru: hasil terbuka, refleksi, tanda tangan dengan PIN
    await masuk("guru");
    await page.goto("/dashboard/supervisi");
    await page.locator('[data-baris-supervisi="Yakobus Wenda"]').click({ timeout: 90_000 });
    await expect(page.locator("[data-penilaian]")).toContainText("Pembagian waktu kegiatan inti", { timeout: 30_000 });
    await expect(page.locator('[data-skor="OB1-4"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator("#sv-refleksi").fill("Saya akan memakai pengatur waktu agar kegiatan inti tidak terburu-buru.");
    await page.locator("[data-simpan-refleksi]").click();
    await expect(page.locator(".swal2-toast")).toContainText("Refleksi tersimpan");
    await page.locator("[data-ttd-supervisi]").click();
    await page.locator('input.swal2-input[data-pin-masuk="1"]').fill("730518");
    await page.locator(".swal2-confirm").click();
    await expect(page.locator("[data-tanda-tangan-supervisi]")).toContainText("Yakobus Wenda", { timeout: 30_000 });

    // Supervisor menandatangani; lembar PDF terunduh
    await masuk("guru2");
    await page.goto("/dashboard/supervisi");
    await expect(page.locator("[data-tunggu-supervisi]")).toContainText("Tandatangani", { timeout: 90_000 });
    await page.locator('[data-baris-supervisi="Yakobus Wenda"]').click();
    await page.locator("[data-ttd-supervisi]").click({ timeout: 30_000 });
    await page.locator('input.swal2-input[data-pin-masuk="1"]').fill("730518");
    await page.locator(".swal2-confirm").click();
    await expect(page.locator("[data-tahap-supervisi]")).toHaveText(/Ditandatangani/, { timeout: 30_000 });
    const unduh = page.waitForEvent("download");
    await page.locator("[data-pdf-supervisi]").click();
    expect((await unduh).suggestedFilename()).toMatch(/^Supervisi_Yakobus_Wenda_.+\.pdf$/);

    // Supervisor menyusun tindak lanjut bertenggat
    await page.locator("[data-tambah-tl]").click();
    await page.locator("#tl-jenis").selectOption("COACHING");
    await page.locator("#tl-tenggat").fill(hariIni());
    await page.locator("#tl-uraian").fill("Coaching pengatur waktu kegiatan inti");
    await page.locator("[data-simpan-tl]").click();
    await expect(page.locator('[data-baris-tl="Coaching pengatur waktu kegiatan inti"]')).toContainText("Coaching", { timeout: 30_000 });

    // Guru: pengingat tindak lanjut di Hari Ini, tandai selesai dengan hasil, riwayat terlihat
    await masuk("guru");
    await page.goto("/dashboard/hari-ini");
    await expect(page.locator('[data-supervisi-hari-ini="TINDAK_LANJUT"]')).toContainText("tenggat hari ini", { timeout: 90_000 });
    await page.locator('[data-supervisi-hari-ini="TINDAK_LANJUT"]').click();
    const tl = page.locator('[data-baris-tl="Coaching pengatur waktu kegiatan inti"]');
    await tl.locator("[data-tandai-tl]").click({ timeout: 60_000 });
    await page.locator("textarea.swal2-textarea").fill("Coaching selesai; kegiatan inti kini memakai pengatur waktu.");
    await page.locator(".swal2-confirm").click();
    await expect(tl).toContainText("Coaching selesai", { timeout: 30_000 });
    await expect(tl.locator("[data-tandai-tl]")).toHaveText("Batalkan selesai");
    await expect(page.locator("[data-riwayat-guru]")).toContainText("75,6");

    // Kepala sekolah: daftar menampilkan nilai & predikat; tab Instrumen
    await masuk("kepsek");
    await page.goto("/dashboard/supervisi");
    await expect(page.locator('[data-baris-supervisi="Yakobus Wenda"]')).toContainText("75,6", { timeout: 90_000 });
    // Rekap sekolah: cakupan, butir terlemah, riwayat guru, ekspor PDF & Excel
    await page.getByRole("tab", { name: "Rekap sekolah" }).click();
    await expect(page.locator("[data-rekap-cakupan]")).toContainText("1", { timeout: 30_000 });
    await expect(page.locator("[data-butir-lemah]")).toBeVisible();
    await expect(page.locator("[data-tabel-rekap]")).toContainText("1/1");
    await page.locator('[data-buka-riwayat="Yakobus Wenda"]').click();
    await expect(page.locator(".modal [data-riwayat-guru]")).toContainText("2026/2027 Ganjil", { timeout: 30_000 });
    await page.locator(".modal .btn-close").click();
    const pdfRekap = page.waitForEvent("download");
    await page.locator("[data-rekap-pdf]").click();
    expect((await pdfRekap).suggestedFilename()).toMatch(/^Rekap_Supervisi_.+\.pdf$/);
    const xlsxRekap = page.waitForEvent("download");
    await page.locator("[data-rekap-xlsx]").click();
    expect((await xlsxRekap).suggestedFilename()).toMatch(/^Rekap_Supervisi_.+\.xlsx$/);
    await page.getByRole("tab", { name: "Instrumen" }).click();
    await expect(page.locator("[data-instrumen=OBSERVASI]")).toContainText("Menggembirakan");
  } finally {
    await bersihkan(kepsek, admin);
    for (const s of [guru, guru2]) await kirim(s, "PUT", "/tte/saya", { bentuk: "GORESAN" });
  }
});
