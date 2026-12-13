// Poin karakter (fitur C Tahap A): wali kelas 4A mencatat apresiasi & pembinaan untuk Natan dari tab Catat, memberi tindak lanjut
// di Rekap kelas; siswa melihat poin apresiasi dan tindak lanjut di portal tab Karakter. Dibersihkan lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const BUTIR = ["Membantu teman yang kesulitan", "Terlambat masuk kelas"];
const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
async function bersihkan(guru) {
  const d = (await kirim(guru, "GET", "/karakter/catatan?saya=1")).data.data || [];
  for (const c of d.filter((x) => BUTIR.includes(x.nama_butir) && x.nama_siswa === "Natan Murib")) await kirim(guru, "DELETE", `/karakter/catatan/${c.id}`);
}

test("Poin karakter: catat cepat, tindak lanjut wali kelas, tampil di portal", async ({ page, masuk }) => {
  test.setTimeout(240_000);
  const guru = await masukApi("guru");
  await bersihkan(guru);
  try {
    await masuk("guru");
    await page.goto("/dashboard/karakter");
    const catat = page.locator("[data-catat-karakter]");
    await expect(catat.locator('[data-siswa-karakter="Natan Murib"]')).toBeVisible({ timeout: 90_000 });

    // Apresiasi
    await catat.locator('[data-siswa-karakter="Natan Murib"]').click();
    await catat.locator(`[data-butir-karakter="${BUTIR[0]}"]`).click();
    await catat.locator("#kar-ket").fill("Membantu teman membereskan buku");
    await catat.locator("[data-simpan-karakter]").click();
    await expect(page.locator(".swal2-toast")).toContainText("Apresiasi dicatat untuk 1 siswa");

    // Perlu pembinaan
    await catat.getByRole("button", { name: "Perlu pembinaan" }).click();
    await catat.locator('[data-siswa-karakter="Natan Murib"]').click();
    await catat.locator(`[data-butir-karakter="${BUTIR[1]}"]`).click();
    await catat.locator("[data-simpan-karakter]").click();
    await expect(page.locator(".swal2-toast").last()).toContainText("pembinaan dicatat", { timeout: 15_000 });

    // Rekap kelas: tindak lanjut
    await page.getByRole("tab", { name: "Rekap kelas" }).click();
    const rekap = page.locator("[data-rekap-karakter]");
    await expect(rekap.locator("[data-tabel-karakter]")).toContainText("Natan Murib", { timeout: 60_000 });
    const item = rekap.locator(`[data-catatan-karakter="${BUTIR[1]}"]`).first();
    await expect(item).toContainText("Belum ada tindak lanjut");
    await item.locator("[data-tindak-karakter]").click();
    await page.locator(".swal2-textarea").fill("Dinasihati agar tidur lebih awal");
    await page.locator(".swal2-confirm").click();
    await expect(rekap.locator(`[data-catatan-karakter="${BUTIR[1]}"]`).first()).toContainText("Dinasihati agar tidur lebih awal", { timeout: 30_000 });

    // Portal siswa
    await masuk("siswa");
    await page.goto("/dashboard/portal?tab=karakter");
    const portal = page.locator("[data-portal-karakter]");
    await expect(portal.locator("[data-poin-apresiasi]")).not.toHaveText("0", { timeout: 90_000 });
    await expect(portal).toContainText(BUTIR[0]);
    await expect(portal).toContainText("Dinasihati agar tidur lebih awal");
  } finally {
    await bersihkan(guru);
  }
});
