// Perhitungan dasbor analitik: KPI, EWS, grafik bawaan, dan grafik kustom pengguna.
// Semua fungsi murni (tanpa React) agar mudah diuji dan dipakai ulang untuk ekspor.

export const DIMENSI = [
  { key: "S", label: "Skill", full: "Skill (Keterampilan)", color: "#0d6efd" },
  { key: "T", label: "Teori", full: "Teori (Pengetahuan)", color: "#198754" },
  { key: "N", label: "Nalar", full: "Nalar (Berpikir Kritis)", color: "#0dcaf0" },
  { key: "K", label: "Karakter", full: "Karakter (Sikap & Etika)", color: "#fd7e14" },
  { key: "M", label: "Minat", full: "Minat (Keterlibatan)", color: "#dc3545" },
];
// Garis mapel khusus = rata-rata poin Teori (poin_T) nilai mapel tersebut, seperti di Laporan STNKM
export const MAPEL_KHUSUS = [
  { key: "BIndo", label: "B.Ind", nama: "Teori B. Indonesia", color: "#6f42c1", cocok: (n) => n.includes("indonesia") },
  { key: "Math", label: "Math", nama: "Teori Matematika", color: "#495057", cocok: (n) => n.includes("matematika") || n.includes("math") },
];
// Tujuh seri grafik progres: S-T-N-K-M (garis penuh) + B.Ind & Math (putus-putus)
export const SERI_PROGRES = [
  ...DIMENSI.map((d) => ({ key: d.key, label: d.key, nama: d.full, color: d.color, dash: [] })),
  ...MAPEL_KHUSUS.map((k) => ({ key: k.key, label: k.label, nama: k.nama, color: k.color, dash: [6, 4] })),
];
export const STATUS_HADIR = [
  { key: "HADIR", label: "Hadir", color: "#198754" },
  { key: "SAKIT", label: "Sakit", color: "#ffc107" },
  { key: "IZIN", label: "Izin", color: "#0dcaf0" },
  { key: "ALPA", label: "Alpa", color: "#dc3545" },
];
export const PALET = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b", "#14b8a6", "#a855f7"];
export const MODE_WAKTU = [
  { id: "daily", label: "Per Hari" },
  { id: "weekly", label: "Per Minggu" },
  { id: "monthly", label: "Per Bulan" },
];
export const EWS_DEFAULT = { belowKkmKritis: 2, alpaKritis: 3, absenPantau: 5, jurnalNegKritis: 2 };

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];

export const num = (v) => parseFloat(v) || 0;
// Poin STNKM / skor jurnal: 0 atau kosong = dimensi tidak dinilai (null), sama dengan Laporan STNKM (stnkmHitung.js)
export const poin = (v) => { const x = parseFloat(v); return Number.isFinite(x) && x !== 0 ? x : null; };
// Rata-rata mengabaikan null (dimensi tidak dinilai tidak menarik rata-rata ke 0)
export const rata = (arr) => {
  const isi = arr.filter((v) => v !== null && v !== undefined && !Number.isNaN(v));
  return isi.length ? isi.reduce((a, b) => a + b, 0) / isi.length : null;
};
export const r1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 10) / 10);
export const fmt = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? "–" : Number(v).toFixed(d));

// ================= WAKTU =================
const parseYmd = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const seninDari = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
const geserHari = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// Selisih hari dari tanggal kalender agar tidak terganggu pergantian jam musim panas
const selisihHari = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

// Tanggal mulai semester bawaan (sama dengan Laporan STNKM): Ganjil pertengahan Juli, Genap awal Januari
export const tanggalMulaiSemester = (periode) => {
  const tahun = parseInt(String(periode?.tahun_ajaran || "").split("/")[0], 10) || new Date().getFullYear();
  return /genap/i.test(periode?.semester || "") ? `${tahun + 1}-01-05` : `${tahun}-07-13`;
};

export function kunciWaktu(tanggal, mode) {
  const d = parseYmd(tanggal);
  if (mode === "daily") return { key: ymd(d), label: `${d.getDate()} ${BULAN[d.getMonth()]}` };
  if (mode === "weekly") {
    const s = seninDari(d);
    return { key: ymd(s), label: `Mg ${s.getDate()} ${BULAN[s.getMonth()]}` };
  }
  return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: `${BULAN[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}` };
}

// Deret waktu utuh dari tanggal pertama sampai terakhir, agar sumbu waktu tidak meloncat
export function deretWaktu(tanggalList, mode) {
  const valid = tanggalList.filter(Boolean).map((t) => String(t).slice(0, 10)).sort();
  if (!valid.length) return [];
  const awal = parseYmd(valid[0]);
  const akhir = parseYmd(valid[valid.length - 1]);
  const hasil = [];
  let cur = mode === "weekly" ? seninDari(awal) : mode === "monthly" ? new Date(awal.getFullYear(), awal.getMonth(), 1) : awal;
  while (cur <= akhir && hasil.length < 400) {
    hasil.push(kunciWaktu(ymd(cur), mode));
    cur = mode === "daily" ? new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1)
      : mode === "weekly" ? new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 7)
        : new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return hasil;
}

// ================= KONTEKS REFERENSI =================
export function buatKonteks(data) {
  const siswa = new Map(data.students.map((s) => [s.id_siswa, s]));
  const mapel = new Map(data.subjects.map((m) => [m.id_mapel, m]));
  const kelas = new Map(data.classes.map((k) => [k.id_kelas, k]));
  const mbk = new Map(data.mbk.map((j) => [j.id_jenis, j]));
  return {
    namaSiswa: (id) => siswa.get(id)?.nama_siswa || id,
    siswa: (id) => siswa.get(id),
    namaMapel: (id) => mapel.get(id)?.nama_mapel || id,
    namaKelas: (id) => kelas.get(id)?.nama_kelas || id || "-",
    namaJenis: (id) => mbk.get(id)?.kategori_penilaian || "Tanpa jenis",
    kkm: (idMapel) => mapel.get(idMapel)?.kkm ?? 75,
  };
}

const poinGabungan = (n) => rata(DIMENSI.map((d) => poin(n[`poin_${d.key}`])));
const indeksKarakter = (avgValK) => Math.max(0, Math.min(100, (avgValK + 5) * 10)); // skor jurnal -5..5 → 0..100

// ================= KPI =================
export function hitungKPI(data, ctx) {
  const { nilai, presensi, jurnal } = data;
  const avgNilai = rata(nilai.map((n) => num(n.nilai)));
  const mapelDinilai = [...new Set(nilai.map((n) => n.id_mapel))];
  const kkmRata = rata(mapelDinilai.map((id) => ctx.kkm(id))) ?? 75;
  const tuntas = nilai.length ? nilai.filter((n) => num(n.nilai) >= ctx.kkm(n.id_mapel)).length / nilai.length : null;

  const aka = Object.fromEntries(DIMENSI.map((d) => [d.key, rata(nilai.map((n) => poin(n[`poin_${d.key}`])))]));
  const jur = Object.fromEntries(DIMENSI.map((d) => [d.key, rata(jurnal.map((j) => poin(j[`val_${d.key}`])))]));
  const hadir = presensi.filter((p) => p.status_kehadiran === "HADIR").length;

  // Tren bulanan rata-rata nilai untuk sparkline & perubahan dari bulan sebelumnya
  const bulanan = deretWaktu(nilai.map((n) => n.tanggal), "monthly").map((b) => {
    const isi = nilai.filter((n) => kunciWaktu(n.tanggal, "monthly").key === b.key);
    return rata(isi.map((n) => num(n.nilai)));
  });
  const terisi = bulanan.filter((v) => v !== null);
  const delta = terisi.length >= 2 ? terisi[terisi.length - 1] - terisi[terisi.length - 2] : null;

  return {
    avgNilai, kkmRata, tuntas, delta, sparkline: bulanan,
    aka, akaKomposit: nilai.length ? rata(Object.values(aka)) : null,
    jur, jurKomposit: jurnal.length ? rata(Object.values(jur)) : null,
    hadirPct: presensi.length ? (hadir / presensi.length) * 100 : null,
  };
}

// ================= EARLY WARNING SYSTEM =================
/**
 * Indikator (IKTP) yang perlu perhatian: nilai efektif tiap siswa per indikator (nilai remedial terbaru
 * menggantikan nilai reguler, seperti deskripsi rapor), lalu per indikator rata-rata, ketuntasan terhadap
 * KKM mapel, dan siswa yang belum tuntas. Urut dari ketuntasan terendah.
 */
export function hitungIndikator(data, ctx) {
  const peta = new Map();
  (data.nilai_indikator || []).forEach((b) => {
    let ind = peta.get(b.id_indikator);
    if (!ind) peta.set(b.id_indikator, ind = {
      id_indikator: b.id_indikator, deskripsi: b.deskripsi, nama_materi: b.nama_materi, id_mapel: b.id_mapel,
      kelas: new Set(), siswa: new Map(),
    });
    ind.kelas.add(b.id_kelas);
    const s = ind.siswa.get(b.id_siswa) || { reguler: [], remedial: null };
    if (b.tipe_nilai === "REMEDIAL") s.remedial = Number(b.nilai); // baris urut tanggal: yang terakhir menang
    else s.reguler.push(Number(b.nilai));
    ind.siswa.set(b.id_siswa, s);
  });

  return [...peta.values()].map((ind) => {
    const kkm = ctx.kkm(ind.id_mapel);
    const nilai = [...ind.siswa.entries()].map(([id, s]) => ({ id_siswa: id, nama: ctx.namaSiswa(id), nilai: s.remedial ?? rata(s.reguler) }));
    const belum = nilai.filter((n) => n.nilai < kkm).sort((a, b) => a.nilai - b.nilai);
    return {
      id_indikator: ind.id_indikator, deskripsi: ind.deskripsi, nama_materi: ind.nama_materi,
      id_mapel: ind.id_mapel, mapel: ctx.namaMapel(ind.id_mapel), kkm,
      kelas: [...ind.kelas].map(ctx.namaKelas).join(", "),
      rata: rata(nilai.map((n) => n.nilai)), jumlah: nilai.length,
      tuntas: nilai.length - belum.length, persenTuntas: Math.round(((nilai.length - belum.length) / nilai.length) * 100),
      belum,
    };
  }).sort((a, b) => a.persenTuntas - b.persenTuntas || a.rata - b.rata);
}

/**
 * Efektivitas tiap bentuk tindak lanjut remedial: berapa rencana yang sudah dilaksanakan, berapa siswa
 * yang tuntas sesudahnya, dan rata-rata kenaikan nilai. Memakai nilai remedial apa adanya (sebelum dibatasi KKM)
 * karena yang diukur adalah hasil belajarnya. Rencana yang belum dilaksanakan melewati tanggalnya = terlambat.
 */
export function hitungEfektivitas(data, ctx, hariIni = new Date().toISOString().slice(0, 10)) {
  const peta = new Map();
  (data.rencana_remedial || []).forEach((r) => {
    let o = peta.get(r.opsi_tindakan);
    if (!o) peta.set(r.opsi_tindakan, o = { opsi: r.opsi_tindakan, rencana: 0, selesai: 0, tuntas: 0, kenaikan: [], menunggu: 0, terlambat: 0 });
    o.rencana++;
    if (r.nilai_remedial != null) {
      o.selesai++;
      if (num(r.nilai_remedial) >= ctx.kkm(r.id_mapel)) o.tuntas++;
      o.kenaikan.push(num(r.nilai_remedial) - num(r.nilai_asal));
    } else {
      o.menunggu++;
      if (String(r.tanggal_rencana).slice(0, 10) < hariIni) o.terlambat++;
    }
  });

  const baris = [...peta.values()].map((o) => ({
    ...o,
    persenTuntas: o.selesai ? Math.round((o.tuntas / o.selesai) * 100) : null,
    kenaikan: o.kenaikan.length ? rata(o.kenaikan) : null,
  })).sort((a, b) => (b.persenTuntas ?? -1) - (a.persenTuntas ?? -1) || b.selesai - a.selesai);

  const total = baris.reduce((t, o) => ({
    rencana: t.rencana + o.rencana, selesai: t.selesai + o.selesai, tuntas: t.tuntas + o.tuntas,
    menunggu: t.menunggu + o.menunggu, terlambat: t.terlambat + o.terlambat,
  }), { rencana: 0, selesai: 0, tuntas: 0, menunggu: 0, terlambat: 0 });
  total.persenTuntas = total.selesai ? Math.round((total.tuntas / total.selesai) * 100) : null;
  return { baris, total };
}

export function hitungEWS(data, ctx, ambang = EWS_DEFAULT) {
  const a = { ...EWS_DEFAULT, ...ambang };
  const hasil = [];
  data.students.forEach((s) => {
    const issues = [];
    let skor = 0;

    // A. Akademik: nilai di bawah KKM mapel
    const bawah = data.nilai.filter((n) => n.id_siswa === s.id_siswa && num(n.nilai) < ctx.kkm(n.id_mapel))
      .map((n) => `${ctx.namaMapel(n.id_mapel)} (${num(n.nilai)})`);
    if (bawah.length >= a.belowKkmKritis) {
      skor = Math.max(skor, 3);
      issues.push({ kategori: "AKADEMIK", deskripsi: `Mendapat ${bawah.length} nilai di bawah KKM: ${bawah.slice(0, 3).join(", ")}${bawah.length > 3 ? ", …" : ""}.` });
    } else if (bawah.length) {
      skor = Math.max(skor, 1);
      issues.push({ kategori: "AKADEMIK", deskripsi: `${bawah.length} nilai di bawah KKM: ${bawah.join(", ")}.` });
    }

    // B. Presensi
    const pres = data.presensi.filter((p) => p.id_siswa === s.id_siswa);
    const alpa = pres.filter((p) => p.status_kehadiran === "ALPA").length;
    const sakitIzin = pres.filter((p) => p.status_kehadiran === "SAKIT" || p.status_kehadiran === "IZIN").length;
    if (alpa >= a.alpaKritis) {
      skor = Math.max(skor, 3);
      issues.push({ kategori: "PRESENSI", deskripsi: `Ketidakhadiran kritis: ${alpa} kali Alpa (tanpa keterangan).` });
    } else if (alpa >= 1 || alpa + sakitIzin >= a.absenPantau) {
      skor = Math.max(skor, 2);
      issues.push({ kategori: "PRESENSI", deskripsi: `Kehadiran perlu dipantau: ${alpa} Alpa, ${sakitIzin} Sakit/Izin.` });
    }

    // C. Karakter: jurnal dengan skor Karakter/Skill negatif
    const neg = data.jurnal.filter((j) => j.id_siswa === s.id_siswa && (num(j.val_K) < 0 || num(j.val_S) < 0));
    if (neg.length >= a.jurnalNegKritis) {
      skor = Math.max(skor, 3);
      issues.push({ kategori: "KARAKTER", deskripsi: `Tercatat ${neg.length} kejadian negatif pada jurnal perilaku; perlu pembinaan/konseling.` });
    } else if (neg.length === 1) {
      skor = Math.max(skor, 2);
      const narasi = neg[0].narasi_kejadian || "";
      issues.push({ kategori: "KARAKTER", deskripsi: `1 catatan perilaku negatif: "${narasi.slice(0, 60)}${narasi.length > 60 ? "…" : ""}".` });
    }

    if (issues.length) {
      hasil.push({
        id_siswa: s.id_siswa, nisn: s.nisn, nama_siswa: s.nama_siswa, kelas: ctx.namaKelas(s.id_kelas),
        skor, tingkatan: skor === 3 ? "Bahaya (Tinggi)" : skor === 2 ? "Perhatian (Sedang)" : "Waspada",
        warna: skor === 3 ? "danger" : skor === 2 ? "warning" : "info",
        kategori: [...new Set(issues.map((i) => i.kategori))], issues,
      });
    }
  });
  return hasil.sort((x, y) => y.skor - x.skor || x.nama_siswa.localeCompare(y.nama_siswa));
}

// ================= KONFIG CHART.JS =================
const opsiDasar = (extra = {}) => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8, padding: 12 } }, ...extra.plugins },
  ...extra.root,
});
const gayaGaris = (color, extra = {}) => ({
  borderColor: color, backgroundColor: `${color}22`, pointBackgroundColor: color,
  borderWidth: 2.5, tension: 0.35, pointRadius: 3, pointHoverRadius: 6, spanGaps: true, ...extra,
});
const kosong = (pesan) => ({ kosong: pesan });

// Ruang di bawah label minggu untuk pita bulan, seperti di Laporan STNKM
const PITA_BULAN_H = 20;
const pitaBulanPlugin = {
  id: "pitaBulan",
  afterDraw(chart, _args, opts) {
    const labels = opts?.labels;
    const x = chart.scales.x;
    if (!labels?.length || !x) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillStyle = "#6c757d";
    ctx.strokeStyle = "rgba(108,117,125,.25)";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const y = x.bottom - PITA_BULAN_H;
    const half = labels.length > 1 ? (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 : 20;
    let start = 0;
    for (let i = 1; i <= labels.length; i++) {
      if (i === labels.length || labels[i] !== labels[start]) {
        const kiri = x.getPixelForValue(start) - half;
        const kanan = x.getPixelForValue(i - 1) + half;
        ctx.fillText(labels[start], (kiri + kanan) / 2, y + 4);
        if (i < labels.length) { ctx.beginPath(); ctx.moveTo(kanan, x.top); ctx.lineTo(kanan, y + PITA_BULAN_H); ctx.stroke(); }
        start = i;
      }
    }
    ctx.restore();
  },
};

// Ember waktu grafik progres. Minggu & bulan dihitung dari tanggal mulai semester (Wk.1 = minggu pertama),
// label bulan diambil dari hari Kamis tiap minggu (acuan ISO 8601) — sama dengan Laporan STNKM.
function emberProgres(tanggalList, mode, tanggalMulai) {
  if (mode === "daily") {
    const deret = deretWaktu(tanggalList.filter((t) => t >= tanggalMulai), "daily");
    return { ember: deret.map((b) => ({ ...b, title: b.label })), indeks: (t) => deret.findIndex((b) => b.key === kunciWaktu(t, "daily").key) };
  }
  const senin = seninDari(parseYmd(tanggalMulai));
  const mingguKe = (t) => Math.floor(selisihHari(senin, parseYmd(t)) / 7) + 1;
  const maxWk = Math.max(0, ...tanggalList.map(mingguKe));
  const ember = [], petaWk = new Map();
  for (let wk = 1; wk <= maxWk; wk++) {
    const awal = geserHari(senin, (wk - 1) * 7);
    const kamis = geserHari(awal, 3);
    const bulan = `${BULAN[kamis.getMonth()]}-${String(kamis.getFullYear()).slice(-2)}`;
    if (mode === "weekly") {
      const f = (d) => `${d.getDate()} ${BULAN[d.getMonth()]}`;
      ember.push({ key: wk, label: `Wk.${wk}`, bulan, title: `${f(awal)} – ${f(geserHari(awal, 6))}` });
    } else if (ember[ember.length - 1]?.key !== bulan) {
      ember.push({ key: bulan, label: bulan, bulan, title: bulan });
    }
    petaWk.set(wk, ember.length - 1);
  }
  // Entri sebelum tanggal mulai semester tidak masuk hitungan (indeks -1)
  return { ember, indeks: (t) => petaWk.get(mingguKe(t)) ?? -1 };
}

// 1. Progres STNKM-B.Ind-Math (tujuh garis, sama dengan Laporan STNKM)
export function grafikProgres(data, ctx, { sumber = "AKADEMIK", siswa = "ALL", mode = "monthly", tanggalMulai }) {
  const aka = sumber === "AKADEMIK";
  const cocokSiswa = (r) => siswa === "ALL" || r.id_siswa === siswa;
  const mapelKhusus = Object.fromEntries(MAPEL_KHUSUS.map((k) => [k.key, new Set(
    data.subjects.filter((m) => k.cocok(String(m.nama_mapel || "").toLowerCase())).map((m) => m.id_mapel),
  )]));
  const khususDari = (n) => MAPEL_KHUSUS.find((k) => mapelKhusus[k.key].has(n.id_mapel));

  // Entri: S-M dari sumber terpilih (nilai hanya yang ber-poin STNKM); B.Ind & Math selalu dari poin Teori nilai mapelnya
  const entri = [];
  // Hanya dimensi yang dinilai (tidak 0/kosong) yang menyumbang, sama dengan sumbanganEntri() Laporan STNKM
  const isiDimensi = (r, awalan) => Object.fromEntries(DIMENSI.map((d) => [d.key, poin(r[`${awalan}${d.key}`])]).filter(([, v]) => v !== null));
  data.nilai.filter(cocokSiswa).forEach((n) => {
    const p = aka ? isiDimensi(n, "poin_") : {};
    const k = khususDari(n);
    const teori = poin(n.poin_T);
    if (k && teori !== null) p[k.key] = teori;
    if (Object.keys(p).length) entri.push({ id_siswa: n.id_siswa, tanggal: String(n.tanggal).slice(0, 10), poin: p });
  });
  if (!aka) data.jurnal.filter(cocokSiswa).forEach((j) => {
    const p = isiDimensi(j, "val_");
    if (Object.keys(p).length) entri.push({ id_siswa: j.id_siswa, tanggal: String(j.tanggal).slice(0, 10), poin: p });
  });
  if (!entri.length) return kosong(aka ? "Belum ada nilai pada konteks ini." : "Belum ada jurnal atau nilai B.Ind/Math pada konteks ini.");

  const { ember, indeks } = emberProgres(entri.map((e) => e.tanggal), mode, tanggalMulai || tanggalMulaiSemester());
  if (!ember.length) return kosong("Belum ada data sejak tanggal mulai semester.");

  // Rata-rata berjenjang seperti Laporan STNKM: record harian per siswa → rata-rata siswa per ember → rata-rata kelas
  const harian = new Map();
  entri.forEach((e) => {
    const i = indeks(e.tanggal);
    if (i < 0) return;
    const kunci = `${e.id_siswa}|${e.tanggal}`;
    if (!harian.has(kunci)) harian.set(kunci, { id_siswa: e.id_siswa, i, jumlah: {}, cacah: {} });
    const h = harian.get(kunci);
    Object.entries(e.poin).forEach(([k, v]) => { h.jumlah[k] = (h.jumlah[k] || 0) + v; h.cacah[k] = (h.cacah[k] || 0) + 1; });
  });
  const perSiswa = new Map(); // `${id_siswa}|${i}` → { key: [nilai harian] }
  harian.forEach((h) => {
    const kunci = `${h.id_siswa}|${h.i}`;
    if (!perSiswa.has(kunci)) perSiswa.set(kunci, { i: h.i, nilai: {} });
    const s = perSiswa.get(kunci);
    Object.keys(h.jumlah).forEach((k) => (s.nilai[k] ||= []).push(h.jumlah[k] / h.cacah[k]));
  });
  const perEmber = ember.map(() => ({ siswa: 0, nilai: {} }));
  perSiswa.forEach((s) => {
    perEmber[s.i].siswa++;
    Object.entries(s.nilai).forEach(([k, arr]) => (perEmber[s.i].nilai[k] ||= []).push(rata(arr)));
  });

  // Skor jurnal (-5..5) beda skala dengan poin Teori (0..100): B.Ind & Math pindah ke sumbu kanan
  const sumbuKanan = !aka;
  const datasets = SERI_PROGRES.map((s) => {
    const khusus = s.dash.length > 0;
    return {
      label: s.label, nama: s.nama,
      data: perEmber.map((e) => r1(rata(e.nilai[s.key] || []))),
      ...gayaGaris(s.color, { borderDash: s.dash, tension: 0.3, borderWidth: 2 }),
      ...(sumbuKanan && khusus ? { yAxisID: "y1" } : {}),
    };
  });
  const mingguan = mode === "weekly";
  return {
    config: {
      type: "line",
      data: { labels: ember.map((e) => e.label), datasets },
      options: opsiDasar({
        plugins: {
          tooltip: {
            callbacks: {
              title: (items) => `${items[0].label}${mingguan ? ` (${ember[items[0].dataIndex]?.title || ""})` : ""}`,
              label: (item) => ` ${item.dataset.label} · ${item.dataset.nama}: ${fmt(item.raw)}`,
            },
          },
          pitaBulan: { labels: mingguan ? ember.map((e) => e.bulan) : [] },
        },
        root: {
          scales: {
            y: { beginAtZero: aka },
            ...(sumbuKanan ? { y1: { position: "right", min: 0, max: 100, grid: { drawOnChartArea: false }, title: { display: true, text: "Teori B.Ind / Math" } } } : {}),
            x: {
              grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: mingguan ? 30 : 16 },
              afterFit: (scale) => { if (mingguan) scale.height += PITA_BULAN_H; },
            },
          },
        },
      }),
      plugins: [pitaBulanPlugin],
    },
    table: {
      headers: ["Periode", ...SERI_PROGRES.map((s) => s.label), "Jumlah Siswa"],
      rows: ember.map((e, i) => [mingguan ? `${e.label} (${e.title})` : e.label, ...datasets.map((ds) => ds.data[i] ?? "-"), perEmber[i].siswa]),
    },
  };
}

// 2. Radar profil STNKM kelas (dan siswa terpilih)
export function grafikRadar(data, ctx, { siswa = "ALL" }) {
  if (!data.nilai.length) return kosong("Belum ada nilai untuk membentuk profil STNKM.");
  const profil = (rows) => DIMENSI.map((d) => r1(rata(rows.map((n) => poin(n[`poin_${d.key}`])))));
  const datasets = [{ label: "Rata-rata kelas", data: profil(data.nilai), borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.22)", pointBackgroundColor: "#3b82f6", borderWidth: 2 }];
  const milikSiswa = siswa !== "ALL" ? data.nilai.filter((n) => n.id_siswa === siswa) : [];
  if (milikSiswa.length) {
    datasets.push({ label: ctx.namaSiswa(siswa), data: profil(milikSiswa), borderColor: "#f59e0b", backgroundColor: "rgba(245,158,11,.18)", pointBackgroundColor: "#f59e0b", borderWidth: 2, borderDash: [5, 4] });
  }
  return {
    config: {
      type: "radar",
      data: { labels: DIMENSI.map((d) => d.full), datasets },
      options: opsiDasar({ root: { interaction: { mode: "nearest", intersect: false }, scales: { r: { beginAtZero: true, ticks: { backdropColor: "transparent" } } } } }),
    },
    table: { headers: ["Dimensi", ...datasets.map((d) => d.label)], rows: DIMENSI.map((d, i) => [d.full, ...datasets.map((ds) => ds.data[i] ?? "-")]) },
  };
}

// 3. Rata-rata per mapel vs KKM
export function grafikMapel(data, ctx) {
  const grup = new Map();
  data.nilai.forEach((n) => {
    const nama = ctx.namaMapel(n.id_mapel).trim();
    if (!grup.has(nama)) grup.set(nama, { nama, kkm: ctx.kkm(n.id_mapel), nilai: [] });
    grup.get(nama).nilai.push(num(n.nilai));
  });
  if (!grup.size) return kosong("Belum ada nilai mapel pada konteks ini.");
  const list = [...grup.values()].map((g) => ({ ...g, avg: r1(rata(g.nilai)) })).sort((a, b) => a.nama.localeCompare(b.nama));
  return {
    config: {
      type: "bar",
      data: {
        labels: list.map((g) => g.nama),
        datasets: [
          { label: "Rata-rata nilai", data: list.map((g) => g.avg), backgroundColor: list.map((g) => (g.avg >= g.kkm ? "rgba(16,185,129,.75)" : "rgba(239,68,68,.75)")), borderRadius: 8, order: 2 },
          { type: "line", label: "KKM", data: list.map((g) => g.kkm), borderColor: "#ef4444", borderDash: [6, 4], borderWidth: 2, pointRadius: 0, fill: false, order: 1 },
        ],
      },
      options: opsiDasar({ root: { scales: { y: { beginAtZero: true, suggestedMax: 100 }, x: { grid: { display: false } } } } }),
    },
    table: {
      headers: ["Mata Pelajaran", "Rata-rata", "KKM", "Status", "Jumlah Entri"],
      rows: list.map((g) => [g.nama, g.avg, g.kkm, g.avg >= g.kkm ? "Tuntas" : "Perlu Bimbingan", g.nilai.length]),
    },
  };
}

// 4. Proporsi jenis penilaian
export function grafikJenis(data, ctx) {
  const hitung = new Map();
  data.nilai.forEach((n) => { const k = ctx.namaJenis(n.id_jenis); hitung.set(k, (hitung.get(k) || 0) + 1); });
  if (!hitung.size) return kosong("Belum ada entri nilai.");
  const list = [...hitung.entries()].sort((a, b) => b[1] - a[1]);
  const total = data.nilai.length;
  return {
    config: {
      type: "doughnut",
      data: { labels: list.map((x) => x[0]), datasets: [{ data: list.map((x) => x[1]), backgroundColor: list.map((_, i) => PALET[i % PALET.length]), borderWidth: 2 }] },
      options: opsiDasar({ root: { cutout: "62%", interaction: { mode: "nearest", intersect: true } } }),
    },
    table: { headers: ["Jenis Penilaian", "Jumlah Entri", "Persentase"], rows: list.map(([k, v]) => [k, v, `${((v / total) * 100).toFixed(1)}%`]) },
  };
}

// 5. Distribusi nilai (histogram rentang)
export function grafikDistribusi(data) {
  if (!data.nilai.length) return kosong("Belum ada nilai.");
  const rentang = [
    { label: "< 60", min: -Infinity, max: 60, color: "#ef4444" },
    { label: "60–69", min: 60, max: 70, color: "#f97316" },
    { label: "70–79", min: 70, max: 80, color: "#f59e0b" },
    { label: "80–89", min: 80, max: 90, color: "#10b981" },
    { label: "90–100", min: 90, max: Infinity, color: "#3b82f6" },
  ];
  const jumlah = rentang.map((r) => data.nilai.filter((n) => num(n.nilai) >= r.min && num(n.nilai) < r.max).length);
  return {
    config: {
      type: "bar",
      data: { labels: rentang.map((r) => r.label), datasets: [{ label: "Jumlah nilai", data: jumlah, backgroundColor: rentang.map((r) => r.color), borderRadius: 8 }] },
      options: opsiDasar({ plugins: { legend: { display: false } }, root: { scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } } }),
    },
    table: { headers: ["Rentang Nilai", "Jumlah", "Persentase"], rows: rentang.map((r, i) => [r.label, jumlah[i], `${((jumlah[i] / data.nilai.length) * 100).toFixed(1)}%`]) },
  };
}

// 6. Komposisi kehadiran
export function grafikKehadiran(data) {
  if (!data.presensi.length) return kosong("Belum ada data presensi pada periode ini.");
  const jumlah = STATUS_HADIR.map((s) => data.presensi.filter((p) => p.status_kehadiran === s.key).length);
  return {
    config: {
      type: "doughnut",
      data: { labels: STATUS_HADIR.map((s) => s.label), datasets: [{ data: jumlah, backgroundColor: STATUS_HADIR.map((s) => s.color), borderWidth: 2 }] },
      options: opsiDasar({ root: { cutout: "62%", interaction: { mode: "nearest", intersect: true } } }),
    },
    table: { headers: ["Status", "Jumlah", "Persentase"], rows: STATUS_HADIR.map((s, i) => [s.label, jumlah[i], `${((jumlah[i] / data.presensi.length) * 100).toFixed(1)}%`]) },
  };
}

// 7. Korelasi nilai, kehadiran, dan karakter per siswa
export function grafikKorelasi(data, ctx, { batas = 15 } = {}) {
  const baris = data.students.map((s) => {
    const nil = data.nilai.filter((n) => n.id_siswa === s.id_siswa);
    const pres = data.presensi.filter((p) => p.id_siswa === s.id_siswa);
    const jur = data.jurnal.filter((j) => j.id_siswa === s.id_siswa);
    return {
      nama: s.nama_siswa,
      nilai: nil.length ? r1(rata(nil.map((n) => num(n.nilai)))) : null,
      hadir: pres.length ? r1((pres.filter((p) => p.status_kehadiran === "HADIR").length / pres.length) * 100) : null,
      karakter: (() => { const k = rata(jur.map((j) => poin(j.val_K))); return k === null ? null : r1(indeksKarakter(k)); })(),
    };
  }).filter((b) => b.nilai !== null || b.hadir !== null || b.karakter !== null).slice(0, batas);
  if (!baris.length) return kosong("Belum ada data nilai, presensi, atau jurnal siswa.");
  const ds = [
    { key: "nilai", label: "Rata-rata nilai", color: "rgba(59,130,246,.8)" },
    { key: "hadir", label: "% Kehadiran", color: "rgba(16,185,129,.8)" },
    { key: "karakter", label: "Indeks karakter", color: "rgba(245,158,11,.85)" },
  ];
  return {
    config: {
      type: "bar",
      data: { labels: baris.map((b) => b.nama.split(" ")[0]), datasets: ds.map((d) => ({ label: d.label, data: baris.map((b) => b[d.key]), backgroundColor: d.color, borderRadius: 5 })) },
      options: opsiDasar({ root: { scales: { y: { beginAtZero: true, max: 100 }, x: { grid: { display: false } } } } }),
    },
    table: { headers: ["Siswa", ...ds.map((d) => d.label)], rows: baris.map((b) => [b.nama, b.nilai ?? "-", b.hadir ?? "-", b.karakter ?? "-"]) },
  };
}

// ================= GRAFIK KUSTOM =================
export const METRIK = [
  { id: "nilai_avg", label: "Rata-rata nilai", sumber: "nilai", agg: "avg", nilaiDari: (r) => num(r.nilai) },
  { id: "stnkm_avg", label: "Rata-rata poin STNKM (gabungan)", sumber: "nilai", agg: "avg", nilaiDari: poinGabungan },
  ...DIMENSI.map((d) => ({ id: `poin_${d.key}`, label: `Poin ${d.label} (akademik)`, sumber: "nilai", agg: "avg", nilaiDari: (r) => poin(r[`poin_${d.key}`]) })),
  { id: "tuntas_pct", label: "% Ketuntasan (nilai ≥ KKM)", sumber: "nilai", agg: "pct", cocok: (r, ctx) => num(r.nilai) >= ctx.kkm(r.id_mapel) },
  { id: "nilai_count", label: "Jumlah entri nilai", sumber: "nilai", agg: "count" },
  ...DIMENSI.map((d) => ({ id: `jurnal_${d.key}`, label: `Skor jurnal ${d.label}`, sumber: "jurnal", agg: "avg", nilaiDari: (r) => poin(r[`val_${d.key}`]) })),
  { id: "jurnal_count", label: "Jumlah entri jurnal", sumber: "jurnal", agg: "count" },
  { id: "hadir_pct", label: "% Kehadiran", sumber: "presensi", agg: "pct", cocok: (r) => r.status_kehadiran === "HADIR" },
  { id: "alpa_count", label: "Jumlah alpa", sumber: "presensi", agg: "count", saring: (r) => r.status_kehadiran === "ALPA" },
  { id: "absen_count", label: "Jumlah tidak hadir (S/I/A)", sumber: "presensi", agg: "count", saring: (r) => r.status_kehadiran !== "HADIR" },
];
export const KELOMPOK = [
  { id: "mapel", label: "Mata pelajaran", sumber: ["nilai"], kunci: (r) => r.id_mapel, nama: (k, ctx) => ctx.namaMapel(k) },
  { id: "jenis", label: "Jenis penilaian", sumber: ["nilai"], kunci: (r) => r.id_jenis || "-", nama: (k, ctx) => ctx.namaJenis(k) },
  { id: "siswa", label: "Siswa", sumber: ["nilai", "jurnal", "presensi"], kunci: (r) => r.id_siswa, nama: (k, ctx) => ctx.namaSiswa(k) },
  { id: "kelas", label: "Kelas", sumber: ["nilai", "jurnal", "presensi"], kunci: (r) => r.id_kelas, nama: (k, ctx) => ctx.namaKelas(k) },
  { id: "bulan", label: "Bulan", waktu: "monthly", sumber: ["nilai", "jurnal", "presensi"] },
  { id: "minggu", label: "Minggu", waktu: "weekly", sumber: ["nilai", "jurnal", "presensi"] },
  { id: "hari", label: "Hari", waktu: "daily", sumber: ["nilai", "jurnal", "presensi"] },
];
export const TIPE_GRAFIK = [
  { id: "bar", label: "Batang", icon: "bi-bar-chart" },
  { id: "barH", label: "Batang horizontal", icon: "bi-bar-chart-steps" },
  { id: "line", label: "Garis", icon: "bi-graph-up" },
  { id: "area", label: "Area", icon: "bi-graph-up-arrow" },
  { id: "doughnut", label: "Donat", icon: "bi-pie-chart" },
  { id: "pie", label: "Pai", icon: "bi-pie-chart-fill" },
  { id: "polarArea", label: "Polar", icon: "bi-bullseye" },
  { id: "radar", label: "Radar", icon: "bi-hexagon" },
];
export const PRESET_KUSTOM = [
  { judul: "10 siswa dengan rata-rata nilai tertinggi", tipe: "barH", metrik: ["nilai_avg"], kelompok: "siswa", urut: "desc", batas: 10 },
  { judul: "% ketuntasan per mata pelajaran", tipe: "bar", metrik: ["tuntas_pct"], kelompok: "mapel", urut: "desc", batas: 15 },
  { judul: "Tren jumlah entri nilai per minggu", tipe: "area", metrik: ["nilai_count"], kelompok: "minggu", urut: "label", batas: 52 },
  { judul: "Kehadiran per kelas", tipe: "bar", metrik: ["hadir_pct"], kelompok: "kelas", urut: "desc", batas: 20 },
  { judul: "Skor karakter & minat jurnal per siswa", tipe: "bar", metrik: ["jurnal_K", "jurnal_M"], kelompok: "siswa", urut: "desc", batas: 12 },
  { judul: "Poin Skill vs Teori per mapel", tipe: "radar", metrik: ["poin_S", "poin_T"], kelompok: "mapel", urut: "label", batas: 12 },
];

const agregasi = (metrik, rows, ctx) => {
  const isi = metrik.saring ? rows.filter(metrik.saring) : rows;
  if (metrik.agg === "count") return isi.length;
  if (!isi.length) return null;
  if (metrik.agg === "pct") return r1((isi.filter((r) => metrik.cocok(r, ctx)).length / isi.length) * 100);
  return r1(rata(isi.map(metrik.nilaiDari)));
};

export function hitungKustom(data, ctx, spec) {
  const kelompok = KELOMPOK.find((k) => k.id === spec.kelompok);
  const daftarMetrik = (spec.metrik || []).map((id) => METRIK.find((m) => m.id === id)).filter(Boolean);
  if (!kelompok || !daftarMetrik.length) return kosong("Pilih metrik dan pengelompokan.");
  const tidakCocok = daftarMetrik.filter((m) => !kelompok.sumber.includes(m.sumber));
  if (tidakCocok.length) {
    return kosong(`Metrik "${tidakCocok[0].label}" tidak bisa dikelompokkan per ${kelompok.label.toLowerCase()} (data ${tidakCocok[0].sumber} tidak memiliki atribut itu).`);
  }

  const sumberData = { nilai: data.nilai, jurnal: data.jurnal, presensi: data.presensi };
  const melingkar = ["doughnut", "pie", "polarArea"].includes(spec.tipe);
  const metrikAktif = melingkar ? daftarMetrik.slice(0, 1) : daftarMetrik;

  // Tentukan grup (kunci + label) dari semua sumber yang dipakai
  let grup;
  if (kelompok.waktu) {
    const semuaTanggal = metrikAktif.flatMap((m) => sumberData[m.sumber].map((r) => r.tanggal));
    grup = deretWaktu(semuaTanggal, kelompok.waktu);
  } else {
    const kunciSet = new Set(metrikAktif.flatMap((m) => sumberData[m.sumber].map(kelompok.kunci)).filter((k) => k !== null && k !== undefined));
    grup = [...kunciSet].map((k) => ({ key: k, label: kelompok.nama(k, ctx) }));
  }
  if (!grup.length) return kosong("Belum ada data untuk kombinasi ini.");

  const kunciDari = (r) => (kelompok.waktu ? kunciWaktu(r.tanggal, kelompok.waktu).key : kelompok.kunci(r));
  const nilaiSeri = metrikAktif.map((m) => {
    const per = new Map(grup.map((g) => [g.key, []]));
    sumberData[m.sumber].forEach((r) => per.get(kunciDari(r))?.push(r));
    return grup.map((g) => agregasi(m, per.get(g.key), ctx));
  });

  // Urutkan grup non-waktu berdasarkan metrik pertama, lalu batasi jumlahnya
  let urutan = grup.map((_, i) => i);
  if (!kelompok.waktu && spec.urut !== "label") {
    urutan.sort((a, b) => ((nilaiSeri[0][b] ?? -Infinity) - (nilaiSeri[0][a] ?? -Infinity)) * (spec.urut === "asc" ? -1 : 1));
  } else if (!kelompok.waktu) {
    urutan.sort((a, b) => String(grup[a].label).localeCompare(String(grup[b].label)));
  }
  const batas = Math.max(1, Math.min(Number(spec.batas) || 12, 100));
  if (!kelompok.waktu) urutan = urutan.slice(0, batas);

  const labels = urutan.map((i) => grup[i].label);
  const warnaDasar = spec.warna && spec.warna !== "palet" ? spec.warna : null;
  const datasets = metrikAktif.map((m, mi) => {
    const data2 = urutan.map((i) => nilaiSeri[mi][i]);
    const color = mi === 0 && warnaDasar ? warnaDasar : PALET[mi % PALET.length];
    if (melingkar) return { label: m.label, data: data2, backgroundColor: labels.map((_, i) => PALET[i % PALET.length]), borderWidth: 2 };
    if (spec.tipe === "line" || spec.tipe === "area") return { label: m.label, data: data2, ...gayaGaris(color, { fill: spec.tipe === "area" ? "origin" : false, backgroundColor: `${color}33` }) };
    if (spec.tipe === "radar") return { label: m.label, data: data2, borderColor: color, backgroundColor: `${color}33`, pointBackgroundColor: color, borderWidth: 2 };
    return { label: m.label, data: data2, backgroundColor: `${color}cc`, borderColor: color, borderWidth: 1, borderRadius: 6 };
  });

  const tipeChart = spec.tipe === "barH" ? "bar" : spec.tipe === "area" ? "line" : spec.tipe;
  const sumbu = ["bar", "barH", "line", "area"].includes(spec.tipe);
  return {
    config: {
      type: tipeChart,
      data: { labels, datasets },
      options: opsiDasar({
        plugins: { legend: { display: melingkar || datasets.length > 1 } },
        root: {
          ...(spec.tipe === "barH" ? { indexAxis: "y" } : {}),
          ...(melingkar ? { interaction: { mode: "nearest", intersect: true } } : {}),
          ...(sumbu ? { scales: { [spec.tipe === "barH" ? "x" : "y"]: { beginAtZero: true }, [spec.tipe === "barH" ? "y" : "x"]: { grid: { display: false } } } } : {}),
          ...(spec.tipe === "radar" ? { scales: { r: { beginAtZero: true, ticks: { backdropColor: "transparent" } } } } : {}),
        },
      }),
    },
    table: { headers: [kelompok.label, ...metrikAktif.map((m) => m.label)], rows: labels.map((l, i) => [l, ...datasets.map((d) => d.data[i] ?? "-")]) },
  };
}
