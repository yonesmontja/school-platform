// Aturan tanggal Kalender Akademik yang dipakai bersama oleh kalender di layar dan ekspor PDF/XLSX/PNG,
// supaya warna setiap tanggal di berkas sama persis dengan yang dilihat kepala sekolah.
// Tanggal selalu string "YYYY-MM-DD" dan dihitung dalam UTC (bebas dari zona waktu peramban).

export const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
export const NAMA_HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
export const HARI_PENDEK = ["Sn", "Sl", "Rb", "Km", "Jm", "Sb", "Mg"];
export const PENGARUH_LABEL = { LIBUR: "Libur", TIDAK_EFEKTIF: "Tidak efektif", KEGIATAN: "Kegiatan" };

/** Warna status hari (layar, PDF, XLSX). */
export const WARNA_HARI = {
  sekolah: { bg: "#ffffff", fg: "#111827", label: "Hari efektif" },
  te: { bg: "#fff3cd", fg: "#664d03", label: "Minggu tidak efektif" },
  libur: { bg: "#f8d7da", fg: "#842029", label: "Libur" },
  pekan: { bg: "#e9ecef", fg: "#6c757d", label: "Bukan hari sekolah" },
  luar: { bg: "#f8f9fa", fg: "#adb5bd", label: "Di luar semester" },
};

export const keD = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
export const iso = (d) => d.toISOString().slice(0, 10);
export const geserHari = (s, n) => { const d = keD(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const selisih = (a, b) => Math.round((keD(b) - keD(a)) / 864e5);
export const hariIso = (s) => keD(s).getUTCDay() || 7;
export const senin = (s) => geserHari(s, 1 - hariIso(s));
export const t10 = (s) => String(s || "").slice(0, 10);
export const tglPanjang = (s, hari = true) => keD(s).toLocaleDateString("id-ID", { ...(hari ? { weekday: "long" } : {}), day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const tglPendek = (s) => keD(s).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
export const rentang = (a, b) => (a === b ? tglPendek(a) : `${tglPendek(a)} – ${tglPendek(b)}`);
export const namaBulan = (b) => `${NAMA_BULAN[Number(b.slice(5)) - 1]} ${b.slice(0, 4)}`;

/** Bulan "YYYY-MM" dari Juni tahun pertama sampai Juli tahun kedua (rentang tanggal agenda yang sah). */
export function daftarBulan(tahunAjaran) {
  const a = Number(String(tahunAjaran).slice(0, 4));
  const hasil = [];
  for (let i = 0; i < 14; i++) {
    const m = 5 + i; // Juni = indeks 5
    hasil.push(`${a + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`);
  }
  return hasil;
}
/** Dua belas bulan tahun ajaran: Juli–Juni. */
export const bulanTahunAjaran = (ta) => daftarBulan(ta).slice(1, 13);

/** Tanggal kisi satu bulan: dari Senin pertama sampai Minggu terakhir (kelipatan 7). */
export function hariBulan(b) {
  const awal = `${b}-01`;
  const akhirBulan = iso(new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5)), 0)));
  const hasil = [];
  for (let t = senin(awal); t <= geserHari(senin(akhirBulan), 6); t = geserHari(t, 1)) hasil.push(t);
  return hasil;
}

/**
 * Peta tanggal satu Kaldik: keadaan(t) → { jenis: sekolah|te|libur|pekan|luar, ag, libur, te, kegiatan },
 * mingguPada(senin) → minggu ringkasan (efektif, ke_efektif, ditandai, hari_kbm, semester), semesterPada(t).
 */
export function petaKaldik(k, agenda, ringkasan) {
  const hari = (k.hari_sekolah || [1, 2, 3, 4, 5]).map(Number);
  const sem = [["Ganjil", t10(k.ganjil_mulai), t10(k.ganjil_selesai)], ["Genap", t10(k.genap_mulai), t10(k.genap_selesai)]];
  const semesterPada = (t) => sem.find(([, a, b]) => a && t >= a && t <= b)?.[0] || null;
  const perTanggal = new Map();
  for (const g of agenda) {
    const a = t10(g.mulai), z = t10(g.selesai);
    for (let t = a, i = 0; t <= z && i < 400; t = geserHari(t, 1), i++) {
      if (!perTanggal.has(t)) perTanggal.set(t, []);
      perTanggal.get(t).push(g);
    }
  }
  const minggu = new Map();
  for (const s of ["Ganjil", "Genap"]) for (const w of ringkasan?.[s]?.minggu || []) minggu.set(w.mulai, { ...w, semester: s });
  const mingguPada = (s) => minggu.get(s) || null;
  const keadaan = (t) => {
    const ag = perTanggal.get(t) || [];
    const h = hariIso(t);
    const libur = ag.find((g) => g.pengaruh === "LIBUR");
    const te = ag.find((g) => g.pengaruh === "TIDAK_EFEKTIF");
    const kegiatan = ag.filter((g) => g.pengaruh === "KEGIATAN");
    let jenis = "sekolah";
    if (h === 7 || !hari.includes(h)) jenis = "pekan";
    else if (libur) jenis = "libur";
    else if (!semesterPada(t)) jenis = "luar";
    // Minggu yang tidak efektif (aturan Promes) diwarnai utuh, bukan hanya tanggal agendanya
    else if (te || minggu.get(senin(t))?.ditandai) jenis = "te";
    return { ag, jenis, libur, te, kegiatan };
  };
  return { keadaan, mingguPada, semesterPada };
}

/** Rekap per bulan dari ringkasan (gabungan dua semester bila satu bulan terbagi). */
export function rekapBulan(ringkasan, b) {
  const nama = namaBulan(b);
  const r = ["Ganjil", "Genap"].flatMap((s) => ringkasan?.[s]?.per_bulan || []).filter((x) => x.bulan === nama);
  if (!r.length) return null;
  return { minggu: r.reduce((a, x) => a + x.minggu, 0), efektif: r.reduce((a, x) => a + x.efektif, 0), hari_efektif: r.reduce((a, x) => a + x.hari_efektif, 0) };
}
