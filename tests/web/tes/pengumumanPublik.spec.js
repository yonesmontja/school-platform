// Pengumuman Tahap B2: kepala sekolah menandai pengumuman untuk beranda publik. Endpoint publik (tanpa login) hanya
// memuat pengumuman yang ditandai, sudah tayang, dan belum lewat; sasaran lain tidak ikut. Beranda sendiri di-cache
// 5 menit (revalidate), sehingga yang diuji di sini adalah data yang dibaca beranda. Data dibersihkan lewat API.
const { test, expect, masukApi, API } = require("../bantu");

const kirim = async (sesi, metode, p, isi) => {
  const res = await fetch(`${API}/api${p}`, { method: metode, headers: { Authorization: `Bearer ${sesi.access_token}`, Accept: "application/json", "Content-Type": "application/json" }, body: isi === undefined ? undefined : JSON.stringify(isi) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test("Beranda publik: pengumuman yang ditandai kepala sekolah terbaca tanpa login", async () => {
  const kepsek = await masukApi("kepsek");
  const stamp = Date.now();
  const JUDUL = `E2E Beranda publik ${stamp}`;
  const SEMBUNYI = `E2E Rahasia kelas ${stamp}`;
  const ids = [];
  try {
    const tampil = await kirim(kepsek, "POST", "/pengumuman", { judul: JUDUL, isi: "<p>Hari <b>Jumat</b> libur rapat guru.</p>", kategori: "LIBUR", sasaran: "SEMUA", publik: true });
    expect(tampil.status).toBe(201);
    ids.push(tampil.data.data.id);
    // Sasaran kelas tidak boleh ikut tampil di beranda walau kepala sekolah pernah mencentangnya
    const kelas = await kirim(kepsek, "POST", "/pengumuman", { judul: SEMBUNYI, isi: "<p>Khusus kelas 4A.</p>", kategori: "UMUM", sasaran: "KELAS", target: ["KLS-E4A"] });
    expect(kelas.status).toBe(201);
    ids.push(kelas.data.data.id);

    // Publik: tanpa token
    const res = await fetch(`${API}/api/pengumuman-publik`, { headers: { Accept: "application/json" } });
    expect(res.status).toBe(200);
    const { data } = await res.json();
    const saya = data.find((p) => p.judul === JUDUL);
    expect(saya).toBeTruthy();
    expect(saya.ringkas).toBe("Hari Jumat libur rapat guru.");
    expect(saya.kategori).toBe("Libur");
    expect(data.some((p) => p.judul === SEMBUNYI)).toBe(false);
    // Tanpa kolom pribadi
    expect(saya).not.toHaveProperty("lampiran");
    expect(saya).not.toHaveProperty("target");
    expect(saya).not.toHaveProperty("perlu_konfirmasi");
  } finally {
    for (const id of ids) await kirim(kepsek, "DELETE", `/pengumuman/${id}`);
  }
});
