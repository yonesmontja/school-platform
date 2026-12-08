// Pengumuman Tahap B2 di browser: dari agenda Kaldik, "Buat pengumuman" membuka draf (judul & tanggal agenda terisi,
// asal tersimpan), kepala sekolah menandainya untuk beranda publik, dan pengumuman itu tampil di beranda.
// Tahun ajaran khusus tes (2060/2061) agar tidak bentrok dengan tes Kaldik. Data dibersihkan lewat API di akhir.
const { test, expect, masukApi, alihkanApi, API } = require("../bantu");

const TAHUN = "2060/2061";
const AGENDA = "Masa Pengenalan Lingkungan Sekolah (MPLS)"; // agenda baku yang dibuat saat draf dengan standar

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Beranda: agenda Kaldik → draf pengumuman → tampil di beranda publik", async ({ page, masuk, browser }) => {
  test.setTimeout(240_000);
  const admin = await masukApi("admin");
  const kepsek = await masukApi("kepsek");
  // Bersihkan sisa run sebelumnya, lalu buat draf Kaldik khusus tes
  const lama = (await kirim(admin, "GET", "/kaldik")).data.data || [];
  for (const k of lama.filter((x) => x.tahun_ajaran === TAHUN)) await kirim(admin, "DELETE", `/kaldik/${k.id_kaldik}`);
  const dibuat = await kirim(admin, "POST", "/kaldik", { tahun_ajaran: TAHUN, standar: true });
  expect(dibuat.status).toBe(201);
  const idKaldik = dibuat.data.data.id_kaldik;
  const agenda = (await kirim(kepsek, "GET", `/kaldik/${idKaldik}`)).data.data.agenda.find((g) => g.nama === AGENDA);
  expect(agenda).toBeTruthy();
  let idPengumuman = null;
  try {
    // Kepala sekolah: agenda → Buat pengumuman
    await masuk("kepsek");
    await page.goto(`/dashboard/kaldik?tahun=${encodeURIComponent(TAHUN)}`);
    await page.locator('[data-kd-tampilan="daftar"]').click();
    await page.getByRole("button", { name: `Aksi untuk ${AGENDA}` }).click();
    await page.getByText("Buat pengumuman", { exact: true }).click();

    // Formulir terisi dari agenda; beranda publik ditawarkan untuk sasaran Semua
    await expect(page).toHaveURL(/\/dashboard\/pengumuman/, { timeout: 60_000 });
    const form = page.locator("[data-form-pengumuman]");
    await expect(form).toBeVisible({ timeout: 60_000 });
    await expect(form.locator("#pg-judul")).toHaveValue(AGENDA);
    await expect(form.locator("[data-publik-form]")).toBeVisible();
    await form.locator("#pg-publik").check();
    await form.locator("[data-simpan-pengumuman]").click();
    await expect(page.locator(".swal2-popup")).toContainText("Pengumuman ditayangkan", { timeout: 30_000 });
    await form.getByRole("button", { name: "Selesai" }).click();

    // Tersimpan dengan asal agenda dan tanda beranda publik
    const kelola = (await kirim(kepsek, "GET", "/pengumuman?kelola=1")).data.data || [];
    const p = kelola.find((x) => x.judul === AGENDA);
    expect(p).toBeTruthy();
    idPengumuman = p.id;
    expect(p.publik).toBe(true);
    expect(p.sumber.id_agenda).toBe(agenda.id);

    // Beranda publik: tanpa login, pengumuman tampil (judul dan ringkasan)
    // Beranda dibuka di konteks baru tanpa sesi: pengguna yang masih masuk diarahkan ke dashboard
    const publik = await fetch(`${API}/api/pengumuman-publik`).then((r) => r.json());
    expect(publik.data.some((x) => x.judul === AGENDA)).toBe(true);
    const tamu = await browser.newContext();
    try {
      const hal = await tamu.newPage();
      await alihkanApi(hal);
      await hal.goto("/");
      await expect(hal.locator("[data-pengumuman-publik]")).toContainText(AGENDA, { timeout: 60_000 });
    } finally {
      await tamu.close();
    }
  } finally {
    if (idPengumuman) await kirim(kepsek, "DELETE", `/pengumuman/${idPengumuman}`);
    await kirim(admin, "DELETE", `/kaldik/${idKaldik}`);
  }
});
