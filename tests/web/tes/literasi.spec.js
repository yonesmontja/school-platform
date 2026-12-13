// Literasi (Perpustakaan Tahap B): siswa (Natan) mencatat bacaan di portal tab Membaca; wali kelas 4A menetapkan target,
// memeriksa catatan dengan tanggapan di tab Literasi; siswa melihat tanda diperiksa dan tanggapan. Dibersihkan lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const JUDUL = "Petualangan Kancil E2E";
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

async function bersihkan(guru, siswa) {
  const pil = (await kirim(guru, "GET", "/perpustakaan/literasi/pilihan")).data.data;
  const kelas = pil?.kelas?.[0]?.id_kelas;
  if (!kelas) return null;
  const j = ((await kirim(guru, "GET", `/perpustakaan/literasi/jurnal?id_kelas=${kelas}&status=SEMUA`)).data.data || []).filter((x) => x.judul === JUDUL);
  if (j.length) await kirim(guru, "POST", "/perpustakaan/literasi/periksa", { id: j.map((x) => x.id), batal: true });
  for (const x of j) await kirim(siswa, "DELETE", `/portal/literasi/${x.id}`);
  await kirim(guru, "PUT", "/perpustakaan/literasi/target", { id_kelas: kelas, target_buku: null });
  return kelas;
}

test("Literasi: jurnal membaca dari portal, target, dan pemeriksaan wali kelas", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const guru = await masukApi("guru");
  const siswaApi = await masukApi("siswa");
  const kelas = await bersihkan(guru, siswaApi);
  expect(kelas).toBeTruthy();
  try {
    // Wali kelas menetapkan target 3 buku (lewat API; dialognya sederhana)
    expect((await kirim(guru, "PUT", "/perpustakaan/literasi/target", { id_kelas: kelas, target_buku: 3 })).status).toBe(200);

    // Siswa mencatat bacaan dari portal
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=literasi");
    const portal = page.locator("[data-portal-literasi]");
    await expect(portal).toContainText("dari target 3", { timeout: 90_000 });
    await portal.locator("[data-catat-bacaan]").click();
    const form = page.locator("[data-form-jurnal]");
    await form.locator("#lit-judul").fill(JUDUL);
    await form.locator("#lit-menit").fill("25");
    await form.locator("#lit-selesai").check();
    await form.locator("#lit-kesan").fill("Kancil cerdik menyeberang sungai.");
    await form.locator("[data-simpan-jurnal]").click();
    const item = portal.locator("[data-daftar-jurnal] .list-group-item", { hasText: JUDUL });
    await expect(item).toContainText("Menunggu diperiksa", { timeout: 30_000 });
    await expect(item).toContainText("25 menit");
    await expect(portal.locator("[data-buku-selesai]")).toContainText(/[1-9]\d* buku selesai/);

    // Wali kelas memeriksa di Perpustakaan › Literasi dengan tanggapan
    await masuk("guru");
    await page.goto("/dashboard/perpustakaan?tab=literasi");
    const lit = page.locator("[data-literasi]");
    const jurnal = lit.locator("[data-jurnal-kelas] [data-jurnal]", { hasText: JUDUL });
    await expect(jurnal).toBeVisible({ timeout: 90_000 });
    await expect(lit.locator("[data-rekap-literasi]")).toContainText("Natan");
    await jurnal.locator("[data-periksa-satu]").click();
    await page.locator(".swal2-input").fill("Hebat, ceritakan di kelas ya!");
    await page.locator(".swal2-confirm").click();
    await lit.locator("button", { hasText: "Sudah diperiksa" }).click();
    await expect(lit.locator("[data-jurnal-kelas] [data-jurnal]", { hasText: JUDUL })).toContainText("Hebat, ceritakan di kelas ya!", { timeout: 30_000 });

    // Siswa melihat tanda diperiksa dan tanggapan; catatan terkunci
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=literasi");
    const lagi = page.locator("[data-portal-literasi] [data-daftar-jurnal] .list-group-item", { hasText: JUDUL });
    await expect(lagi).toContainText("Diperiksa wali kelas", { timeout: 90_000 });
    await expect(lagi).toContainText("Hebat, ceritakan di kelas ya!");
    await expect(lagi.locator("button", { hasText: "Ubah" })).toHaveCount(0);
  } finally {
    await bersihkan(guru, siswaApi);
  }
});
