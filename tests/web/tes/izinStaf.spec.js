// Kehadiran staf Tahap B: Yakobus Wenda mengajukan izin mulai hari ini (sesi seed JDW-E1 Matematika 4A 08.00); kepala sekolah
// menyetujui dan menunjuk Ester Rumbiak sebagai guru pengganti dengan catatan tugas; Ester melihat sesi pengganti di
// Hari Ini dan membuka presensi per mapel 4A; kepala sekolah membuka rekap izin dan mengunduh Excel. Dibersihkan lewat API.
const { test, expect, masukApi, API, alihkanApi } = require("../bantu");

// Tanggal seed (sesi JDW-E1 dibuat pada tanggal ini, termasuk akhir pekan); izin sampai 7 hari ke depan agar selalu memuat hari kerja
const hariIni = () => process.env.E2E_TANGGAL || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jayapura" });
const plus7 = () => { const d = new Date(`${hariIni()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); };

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(kepsek) {
  const daftar = (await kirim(kepsek, "GET", `/kehadiran-staf/izin?mulai=${hariIni()}&selesai=${plus7()}`)).data.data || [];
  for (const i of daftar.filter((x) => ["DIAJUKAN", "DISETUJUI"].includes(x.status))) await kirim(kepsek, "POST", `/kehadiran-staf/izin/${i.id}/batal`);
}

test("Izin staf: ajukan, setujui, guru pengganti, Hari Ini pengganti, rekap izin", async ({ page, masuk, browser }) => {
  test.setTimeout(300_000);
  const kepsek = await masukApi("kepsek");
  const guru = await masukApi("guru");
  const guru2 = await masukApi("guru2");
  await bersihkan(kepsek);
  try {
    // Guru mengajukan izin dari tab Izin & pengganti
    await masuk("guru");
    await page.goto("/dashboard/kehadiran-staf?tab=izin");
    await page.locator("[data-ajukan-izin]").click({ timeout: 60_000 });
    const form = page.locator("[data-form-izin]");
    await form.locator("#iz-jenis").selectOption("IZIN");
    await form.locator("#iz-mulai").fill(hariIni());
    await form.locator("#iz-selesai").fill(plus7());
    await form.locator("#iz-alasan").fill("Mengantar orang tua berobat ke rumah sakit");
    await form.locator("[data-kirim-izin]").click();
    await expect(page.locator('[data-izin] [data-status-izin="DIAJUKAN"]')).toBeVisible({ timeout: 30_000 });

    // Kepala sekolah menyetujui lalu menunjuk pengganti
    await masuk("kepsek");
    await page.goto("/dashboard/kehadiran-staf?tab=izin");
    const kartu = page.locator('[data-izin="Yakobus Wenda"]').first();
    await kartu.getByRole("button").first().click({ timeout: 60_000 });
    await kartu.locator("[data-setujui-izin]").click();
    await page.getByRole("button", { name: "Setujui" }).click();
    await expect(page.locator(".swal2-popup")).toContainText("perlu guru pengganti", { timeout: 30_000 });
    await page.getByRole("button", { name: "Atur pengganti" }).click();
    const sesi = kartu.locator("[data-sesi-pengganti]").filter({ hasText: "08:00" });
    await expect(sesi).toContainText("Belum ada pengganti", { timeout: 30_000 });
    await sesi.locator("[data-tunjuk-pengganti]").click();
    await page.locator("#pg-guru").selectOption("GR-E2");
    await page.locator("#pg-cat").fill("Lanjutkan latihan soal halaman 24");
    await page.getByRole("button", { name: "Simpan" }).click();
    await expect(sesi).toContainText("Pengganti: Ester Rumbiak", { timeout: 30_000 });

    // Rekap izin per staf + Excel
    await page.locator("[data-rekap-izin]").click();
    await expect(page.locator('[data-rekap-izin-baris="Yakobus Wenda"]')).toContainText("1", { timeout: 30_000 });
    const [xlsx] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.locator('[data-ekspor-izin="xlsx"]').click()]);
    expect(xlsx.suggestedFilename()).toMatch(/^Rekap_Izin_Staf_.*\.xlsx$/);

    // Ester melihat sesi pengganti di Hari Ini (tanpa alasan izin) dan membuka presensi per mapel 4A
    const ctx2 = await browser.newContext();
    const hal2 = await ctx2.newPage();
    await alihkanApi(hal2);
    await hal2.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [guru2.access_token, JSON.stringify(guru2.data)]);
    await hal2.goto("/dashboard/hari-ini");
    const pg = hal2.locator("[data-sesi-pengganti-hari-ini]").filter({ hasText: "08:00" });
    await expect(pg).toContainText("Menggantikan Yakobus Wenda", { timeout: 60_000 });
    await expect(pg).toContainText("Lanjutkan latihan soal halaman 24");
    await expect(hal2.locator("body")).not.toContainText("rumah sakit");
    const presensi = await kirim(guru2, "GET", `/presensi/mapel?id_kelas=KLS-E4A&id_mapel=MPL-EMTK&tanggal=${hariIni()}`);
    expect(presensi.status).toBe(200);
    await ctx2.close();

    // Status harian guru hari ini = Izin (atau bukan hari kerja bila tes berjalan di akhir pekan/hari libur)
    const h = await kirim(kepsek, "GET", "/kehadiran-staf/harian");
    expect(["IZIN", "LIBUR"]).toContain(h.data.staf.find((s) => s.nama === "Yakobus Wenda").status.kode);
  } finally {
    await bersihkan(kepsek);
  }
});
