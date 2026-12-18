// Asisten AI (roadmap baris 43, Tahap A): guru mengobrol dengan Claude (respons ditiru karena API e2e tidak punya key),
// jawaban Markdown tampil sebagai tabel/daftar yang aman, dan kepala sekolah membuka tab Pemakaian & kuota tanpa isi percakapan.
const { test, expect, API } = require("../bantu");

test.describe.configure({ timeout: 120000 });

const JAWABAN = "## Spider web Kebun Mama\n\n| Mapel | Kegiatan |\n|---|---|\n| Matematika | Menghitung hasil panen |\n\n- Realita: kebun keluarga\n- **Produk**: buku cerita kebun\n\n<script>window.diretas = true</script>";

test("guru bercakap dengan Asisten AI dan jawabannya tampil rapi", async ({ page, masuk }) => {
  await masuk("guru");
  let dikirim = null;
  await page.route(/\/api\/asisten$/, (route) => route.fulfill({ json: {
    data: [], kuota: { batas_usd: 5, terpakai_usd: 0, sisa_usd: 5 }, aktif: true, siap: true, maks_percakapan: 30, simpan_hari: 183,
  } }));
  await page.route(/\/api\/asisten\/kirim$/, async (route) => {
    dikirim = route.request().postData() || "";
    const kini = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 600));
    await route.fulfill({ json: {
      success: true, terpotong: false,
      percakapan: { id: 777001, judul: "Bantu spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini },
      pesan: [
        { id: 1, peran: "user", isi: "Bantu spider web Kebun Mama", lampiran: [], created_at: kini },
        { id: 2, peran: "assistant", isi: JAWABAN, model: "claude-sonnet-5-5", biaya_usd: 0.01, lampiran: [], created_at: kini,
          alat: [{ nama: "peta_tema", kelas: "KLS-X", nama_kelas: "4A" }, { nama: "ringkasan_kelas", kelas: "KLS-Y", galat: true }] },
      ],
      kuota: { batas_usd: 5, terpakai_usd: 0.01, sisa_usd: 4.99 },
    } });
  });

  await page.goto("/dashboard/asisten");
  await expect(page.getByRole("heading", { name: "Asisten AI" })).toBeVisible();
  const kotak = page.getByLabel("Pesan untuk Asisten AI");
  await kotak.fill("Bantu spider web Kebun Mama");
  await kotak.press("Enter");
  await expect(page.locator("[data-asisten-menulis]")).toBeVisible();

  const jawab = page.locator("[data-asisten-pesan='assistant']");
  await expect(jawab.getByRole("cell", { name: "Menghitung hasil panen" })).toBeVisible();
  await expect(jawab.locator("strong", { hasText: "Produk" })).toBeVisible();
  await expect(jawab).toContainText("<script>"); // tampil sebagai teks, tidak dijalankan
  // Tahap B: tanda data SAPrapor yang dibaca asisten (nama kelas, bukan ID; yang ditolak ditandai merah)
  await expect(jawab.locator("[data-asisten-alat]")).toContainText("Data SAPrapor: peta tema · 4A");
  await expect(jawab.locator("[data-asisten-alat] .bg-danger-subtle")).toContainText("ringkasan kelas · KLS-Y");
  expect(await page.evaluate(() => window.diretas)).toBeUndefined();
  expect(dikirim).toContain("SONNET");
  await expect(page.locator("[data-judul-percakapan]")).toHaveText("Bantu spider web Kebun Mama");
  await expect(page.locator("[data-kuota]")).toContainText("$0.01 dari $5.00");
  await expect(page.locator("[data-daftar-percakapan]").getByRole("button", { name: "Bantu spider web Kebun Mama", exact: true })).toBeVisible();
  await page.screenshot({ path: "hasil/asisten-guru.png", fullPage: true });
});

test("jawaban asisten diunduh sebagai Word & Excel dan dijadikan peta tema lewat Notebook", async ({ page, masuk }) => {
  await masuk("guru");
  const kini = new Date().toISOString();
  await page.route(/\/api\/asisten$/, (route) => route.fulfill({ json: {
    data: [{ id: 777002, judul: "Spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini }],
    kuota: { batas_usd: 5, terpakai_usd: 0, sisa_usd: 5 }, aktif: true, siap: true, maks_percakapan: 30, simpan_hari: 183,
  } }));
  await page.route(/\/api\/asisten\/777002$/, (route) => route.fulfill({ json: { data: {
    id: 777002, judul: "Spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini,
    pesan: [
      { id: 11, peran: "user", isi: "Bantu spider web Kebun Mama", lampiran: [], alat: [], created_at: kini },
      { id: 12, peran: "assistant", isi: JAWABAN, model: "claude-sonnet-5-5", biaya_usd: 0.01, lampiran: [], alat: [], id_catatan_notebook: null, created_at: kini },
    ],
  } } }));
  let disimpan = 0;
  await page.route(/\/api\/asisten\/pesan\/12\/notebook$/, (route) => { disimpan++; return route.fulfill({ json: { data: { id: 990011, judul: "Bantu spider web Kebun Mama", id_notebook: 5 } } }); });

  await page.goto("/dashboard/asisten");
  await page.locator("[data-daftar-percakapan]").getByRole("button", { name: "Spider web Kebun Mama", exact: true }).click();
  const jawab = page.locator("[data-asisten-pesan='assistant']");
  await expect(jawab.getByRole("cell", { name: "Menghitung hasil panen" })).toBeVisible();

  // Word: .docx (ZIP tanpa kompresi) berisi tabel dan teks jawaban tanpa tanda Markdown
  await jawab.locator("[data-asisten-unduh]").click();
  const [word] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Word (.docx)" }).click()]);
  expect(word.suggestedFilename()).toBe("Spider web Kebun Mama.docx");
  const isiWord = (await require("fs").promises.readFile(await word.path())).toString("utf8");
  expect(isiWord.startsWith("PK")).toBe(true);
  expect(isiWord).toContain("<w:tbl>");
  expect(isiWord).toContain("Menghitung hasil panen");
  expect(isiWord).toContain("Produk: buku cerita kebun");
  expect(isiWord).not.toContain("**Produk**");

  // Excel: satu sheet per tabel Markdown
  await jawab.locator("[data-asisten-unduh]").click();
  const [excel] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /Excel \(\.xlsx\) · 1 tabel/ }).click()]);
  expect(excel.suggestedFilename()).toBe("Spider web Kebun Mama.xlsx");
  expect((await require("fs").promises.readFile(await excel.path())).subarray(0, 2).toString()).toBe("PK");

  // Jadikan… soal: jawaban disimpan sekali ke Notebook. Peta tema hanya untuk kepala sekolah/admin (yang menyusun peta tema).
  await jawab.locator("[data-asisten-jadikan]").click();
  await expect(page.getByRole("menuitem", { name: /Peta tema/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Soal di Bank Soal" }).click();
  await expect(page.getByRole("dialog", { name: "Jadikan soal" })).toContainText("Catatan Notebook");
  expect(disimpan).toBe(1);
});

test("kepala sekolah: Jadikan peta tema membuka dialog peta tema baru yang terisi dari catatan Asisten", async ({ page, masuk }) => {
  await masuk("kepsek");
  const kini = new Date().toISOString();
  await page.route(/\/api\/asisten$/, (route) => route.fulfill({ json: {
    data: [{ id: 777003, judul: "Spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini }],
    kuota: { batas_usd: 5, terpakai_usd: 0, sisa_usd: 5 }, aktif: true, siap: true, maks_percakapan: 30, simpan_hari: 183,
  } }));
  await page.route(/\/api\/asisten\/777003$/, (route) => route.fulfill({ json: { data: {
    id: 777003, judul: "Spider web Kebun Mama", model: "SONNET", disematkan: false, updated_at: kini,
    pesan: [{ id: 13, peran: "assistant", isi: JAWABAN, model: "claude-sonnet-5-5", biaya_usd: 0.01, lampiran: [], alat: [], id_catatan_notebook: null, created_at: kini }],
  } } }));
  let disimpan = 0;
  await page.route(/\/api\/asisten\/pesan\/13\/notebook$/, (route) => { disimpan++; return route.fulfill({ json: { data: { id: 990012, judul: "Spider web Kebun Mama", id_notebook: 5 } } }); });
  // Saran dari catatan ditiru agar tidak bergantung pada catatan Notebook asli
  await page.route(/\/perangkat-ajar\/tema\/dari-catatan\/990012(\?|$)/, (route) => route.fulfill({ json: { data: {
    id_catatan: 990012, judul_catatan: "Spider web Kebun Mama", jenis: "ASISTEN", judul: "Kebun Mama", jumlah_minggu: 3, id_kelas: "KLS-E4A",
  } } }));

  await page.goto("/dashboard/asisten");
  await page.locator("[data-daftar-percakapan]").getByRole("button", { name: "Spider web Kebun Mama", exact: true }).click();
  const jawab = page.locator("[data-asisten-pesan='assistant']");
  await jawab.locator("[data-asisten-jadikan]").click();
  const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("menuitem", { name: "Peta tema (langsung jadi)" }).click()]);
  await expect.poll(() => tab.url()).toContain("/dashboard/perangkat-ajar?tab=tema&notebook=990012");
  await tab.close();
  await jawab.locator("[data-asisten-jadikan]").click();
  await expect(page.getByRole("menuitem", { name: "Sudah tersimpan di Notebook" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(disimpan).toBe(1);

  // Sesi tes tersimpan per tab, jadi alamat tujuan dibuka di tab ini
  await page.goto("/dashboard/perangkat-ajar?tab=tema&notebook=990012");
  const dialog = page.getByRole("dialog", { name: "Peta tema baru dari Asisten AI" });
  await expect(dialog.locator("[data-dari-catatan='990012']")).toContainText("apa adanya", { timeout: 60_000 });
  await expect(dialog.locator("#ptJudul")).toHaveValue("Kebun Mama");
  await expect(dialog.locator("#ptMinggu")).toHaveValue("3");
  await expect(dialog.getByRole("button", { name: "Buat dari catatan" })).toBeEnabled();
  // Parameter ?notebook= dibersihkan dari alamat agar muat ulang tidak membuka dialog lagi
  await expect.poll(() => page.url()).not.toContain("notebook=");
  await dialog.getByRole("button", { name: "Batal" }).click();
  await expect(dialog).toHaveCount(0);
});

test("kepala sekolah melihat pemakaian & kuota, tanpa isi percakapan", async ({ page, masuk }) => {
  await masuk("kepsek");
  await page.goto("/dashboard/asisten");
  await page.getByRole("button", { name: "Pemakaian & kuota" }).click();
  await expect(page.getByLabel("Kuota per akun per bulan (USD)")).toBeVisible();
  await expect(page.getByText("Isi percakapan bersifat pribadi")).toBeVisible();
});

test("kepala sekolah menunjuk pengguna MCP, tokennya bisa dipakai lalu dicabut", async ({ page, masuk }) => {
  await masuk("kepsek");
  await page.goto("/dashboard/asisten");
  await page.getByRole("button", { name: "Pemakaian & kuota" }).click();
  const kartu = page.locator("[data-akses-mcp]");
  await expect(kartu).toContainText("Akses MCP");
  await kartu.getByLabel("Pengguna MCP").selectOption({ label: await kartu.getByLabel("Pengguna MCP").locator("option", { hasText: "(guru)" }).first().textContent() });
  await kartu.getByRole("button", { name: /buat token/i }).click();
  await page.locator(".swal2-confirm").click(); // konfirmasi
  await expect(page.getByRole("heading", { name: "Token MCP dibuat" })).toBeVisible();
  const token = await page.locator("#mcpToken").inputValue();
  expect(token).toMatch(/^smcp_[A-Za-z0-9]{40}$/);
  await expect(page.locator("#mcpPerintah")).toHaveValue(new RegExp(`claude mcp add --transport http saprapor https?://.+/api/mcp --header "Authorization: Bearer ${token}"`));
  await expect(page.locator("#mcpUrl")).toHaveValue(new RegExp(`/api/mcp/${token}$`));

  // Klien MCP (seperti Claude Code) memakai token itu: daftar alat & panggil alat baca-saja
  // Langsung ke API tes (page.request tidak melewati pengalihan /api milik halaman)
  const rpc = (body, url = "/api/mcp") => page.request.post(API + url, { data: { jsonrpc: "2.0", ...body }, headers: url === "/api/mcp" ? { Authorization: `Bearer ${token}` } : {} });
  const resInit = await rpc({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } } });
  const init = await resInit.json().catch(async () => ({ mentah: resInit.status() + " " + (await resInit.text()).slice(0, 300) }));
  expect(resInit.status() + " " + JSON.stringify(init)).toContain("serverInfo");
  expect(init.result.serverInfo.name).toBe("saprapor");
  const alat = await (await rpc({ id: 2, method: "tools/list" })).json();
  expect(alat.result.tools.map((t) => t.name)).toEqual(["daftar_akses", "ringkasan_kelas", "ketuntasan_iktp", "peta_tema"]);
  const akses = await (await rpc({ id: 3, method: "tools/call", params: { name: "daftar_akses", arguments: {} } }, `/api/mcp/${token}`)).json();
  expect(akses.result.isError).toBe(false);
  expect(JSON.parse(akses.result.content[0].text).kelas.length).toBeGreaterThan(0);

  await page.locator(".swal2-confirm").click();
  await expect(kartu.locator("[data-mcp-status]")).toContainText("1 panggilan");
  await kartu.getByRole("button", { name: "Cabut akses" }).click();
  await page.locator(".swal2-confirm").click();
  await expect(kartu).toContainText("Belum ada pengguna MCP.");
  expect((await rpc({ id: 4, method: "tools/list" })).status()).toBe(401);
});
