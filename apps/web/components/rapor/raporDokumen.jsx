"use client";
// Mesin kalkulasi & komponen dokumen rapor, dipakai halaman Cetak Rapor dan Portal Siswa/Orang Tua
import { Fragment } from "react";
import { srcFoto } from "@/components/siswa/fotoSiswa";
import TandaTerbit from "./TandaTerbit";
import { nipAktif } from "@/app/lib/nip";
import { nisnAktif } from "@/app/lib/nisn";
import { tingkatKktp, tingkatNilai } from "@/app/lib/kktp";
import { skalaDari, tingkatPredikat, predikatTampil, keteranganSkala, deskripsiKokurikuler, labelBentuk } from "@/app/lib/kokurikuler";


export const DIMENSI = [
  { key: "S", label: "Skill", nama: "keterampilan praktik", color: "primary" },
  { key: "T", label: "Teori", nama: "pemahaman konsep teori", color: "success" },
  { key: "N", label: "Nalar", nama: "penalaran kritis", color: "info" },
  { key: "K", label: "Karakter", nama: "sikap & karakter", color: "warning" },
  { key: "M", label: "Minat", nama: "minat & antusiasme", color: "danger" },
];
export const FRASA_POSITIF = ["Menunjukkan keunggulan dalam", "Sangat kompeten pada", "Memiliki penguasaan yang kuat terkait", "Sangat antusias dan cakap dalam"];
export const FRASA_BIMBINGAN = ["namun perlu pendampingan lebih pada", "dan disarankan untuk lebih fokus melatih", "meski demikian, masih membutuhkan bimbingan dalam"];
export const MODE_KALKULASI = [
  { value: "1", label: "1. Konvensional", info: "Rata-rata nilai mentah per mapel." },
  { value: "2", label: "2. Hibrida (STNKM)", info: "Rata-rata nilai mentah + bonus jurnal (mode BONUS) dibagi rata ke semua mapel." },
  { value: "3", label: "3. Absolut (STNKM)", info: "Rata-rata tertimbang poin S-T-N-K-M sesuai bobot + bonus jurnal." },
];
export const JENIS_DOKUMEN = [
  { value: "lengkap", label: "Buku Lengkap" },
  { value: "akademik", label: "Akademik Saja" },
  { value: "p5", label: "Kokurikuler Saja" },
  { value: "pbpm", label: "Perjalanan Tema PBPM Saja" },
];
// Tampilan halaman kokurikuler di rapor (dipilih saat mencetak)
export const TAMPILAN_KOKURIKULER = [
  { value: "deskripsi", label: "Deskripsi saja (format rapor 2025)" },
  { value: "lengkap", label: "Deskripsi + tabel dimensi & predikat" },
];
export const AI_MODES = [
  { value: "GEMINI", label: "Google Gemini" },
  { value: "CLAUDE", label: "Claude" },
  { value: "QWEN", label: "Qwen" },
  { value: "DEEPSEEK", label: "DeepSeek" },
  { value: "OPENKEY", label: "OpenKey" },
  { value: "LOKAL", label: "Tanpa AI (Lokal)" },
];
export const PREDIKAT = ["BB", "MB", "BSH", "SB"];
export const PREDIKAT_EKSKUL = { SB: "Sangat Baik", B: "Baik", C: "Cukup", K: "Kurang" };
export const CATATAN_DEFAULT = "Peserta didik menunjukkan perkembangan sikap dan karakter yang stabil.";
export const CATATAN_P5_DEFAULT = "Peserta didik mengikuti proses kegiatan dengan antusias.";

export const num = (v) => parseFloat(v) || 0;
export const rata = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
export const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const tanggalPanjang = (ymd) => {
  if (!ymd) return "-";
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
};
export const formatNomorWA = (nomor) => {
  const clean = String(nomor || "").replace(/\D/g, "");
  if (clean.startsWith("08")) return "62" + clean.slice(1);
  if (clean.startsWith("8")) return "62" + clean;
  return clean;
};
// Nama kelas yang sudah diawali "Kelas" tidak diberi awalan lagi
export const labelKelasResmi = (nama) => (/^kelas\b/i.test(nama) ? nama : `Kelas ${nama}`);
// Rapor di portal (profil siswa) tidak pernah memuat gambar tanda tangan kepala sekolah: diganti tanda pengesahan elektronik
// yang bisa dicek lewat QR. Cetak resmi oleh staf memakai gambar yang dimuat dengan akun staf (r.sek.ttdDataUrl).
const tglTte = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "");
// Tanda tangan elektronik ber-PIN (Tanda Tangan Digital): goresan penanda tangan atau blok TTE, stempel sekolah menimpa
// sebagian tanda tangan kepala sekolah. Di portal goresan tidak dikirim, jadi tampil sebagai blok berkode.
export const TteDiRapor = ({ t }) => (
  <span className="rp-tte-ruang" data-tte-rapor={t.kode}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {t.stempelGambar && <img className="rp-tte-cap" data-tte-cap src={t.stempelGambar} alt="Stempel sekolah" />}
    {t.bentuk === "GORESAN" && t.gambar
      // eslint-disable-next-line @next/next/no-img-element
      ? <img className="rp-tte-gores" src={t.gambar} alt="" />
      : (
        <span className="rp-tte rp-tte-ber-pin">
          <span className="rp-tte-judul">✔ Ditandatangani secara elektronik</span>
          <span>{tglTte(t.waktu)} · Kode {t.kode}</span>
        </span>
      )}
  </span>
);

export const TtdKepsek = ({ r }) => {
  if (r.terbit?.tte_kepsek) return <TteDiRapor t={r.terbit.tte_kepsek} />;
  if (!r.elektronik) return r.sek.ttdDataUrl ? <img src={r.sek.ttdDataUrl} alt="" /> : null;
  if (r.terbit?.disahkan_pada) {
    return (
      <span className="rp-tte" data-tte-kepsek="disahkan">
        <span className="rp-tte-judul">✔ Disahkan secara elektronik</span>
        <span>{tglTte(r.terbit.disahkan_pada)} · Kode {r.terbit.kode_verifikasi}</span>
      </span>
    );
  }
  return <span className="rp-tte rp-tte-tunggu" data-tte-kepsek="menunggu">{r.terbit ? "Menunggu pengesahan kepala sekolah" : "Rapor sementara, belum disahkan"}</span>;
};

// Mapel agama hanya ditampilkan sesuai agama siswa; IPA/IPS tidak diajarkan di kelas 1–3 (logika GAS)
export const mapelBerlaku = (namaMapel, agama, tingkat) => {
  const nm = namaMapel.toLowerCase();
  if (nm.includes("agama")) {
    if (!agama || agama === "-") return true;
    if (agama.includes("kristen")) return nm.includes("kristen") && !nm.includes("katolik");
    for (const a of ["katolik", "islam", "hindu", "buddha", "konghucu"]) if (agama.includes(a)) return nm.includes(a);
    return false;
  }
  if ((nm === "ipa" || nm === "ips") && tingkat >= 1 && tingkat <= 3) return false;
  return true;
};

// =========================================================================
// DESKRIPSI CAPAIAN DARI INDIKATOR (IKTP)
// =========================================================================
// "Peserta didik dapat membandingkan pecahan" → "membandingkan pecahan", agar enak dibaca di dalam kalimat
// Awalan nomor yang ditulis guru ("Indikator 18 - ...") dibuang agar tidak terbaca "dalam indikator 18" di rapor
export const frasaIndikator = (teks) => {
  const asli = String(teks || "").trim();
  const tanpaNomor = asli.replace(/^(indikator|iktp)\s*(ke\s*-?\s*)?\d+\s*[-–—:.)]*\s*/i, "");
  const t = (tanpaNomor || asli).replace(/[.;]+$/, "").replace(/^(peserta didik|siswa|murid|ananda)\s+(dapat|mampu|bisa)\s+/i, "");
  return t.charAt(0).toLowerCase() + t.slice(1);
};
// "serta", bukan "dan": deskripsi indikator sendiri sering memuat kata "dan"
const gabungFrasa = (list) => (list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} serta ${list[list.length - 1]}`);

/**
 * Nilai per indikator satu siswa pada satu mapel: nilai remedial terbaru menggantikan nilai reguler,
 * selain itu rata-rata nilai reguler. Kalimat: indikator terkuat (≥ KKM) dan yang perlu bimbingan (< KKM).
 */
export function deskripsiIndikator(baris, kkm, tingkat) {
  const per = new Map();
  baris.forEach((b) => {
    const p = per.get(b.id_indikator) || { deskripsi: b.deskripsi, urutan: b.urutan, reguler: [], remedial: null };
    if (b.tipe_nilai === "REMEDIAL") p.remedial = num(b.nilai); // baris sudah urut tanggal: yang terakhir menang
    else p.reguler.push(num(b.nilai));
    per.set(b.id_indikator, p);
  });
  const items = [...per.values()].map((p) => ({ ...p, nilai: p.remedial ?? rata(p.reguler) }));
  if (!items.length) return null;

  const perlu = items.filter((i) => i.nilai < kkm).sort((a, b) => a.nilai - b.nilai).slice(0, 2);
  // Semua tuntas: indikator terendah disebut "perlu peningkatan" bila belum mencapai tingkat tertinggi
  const terendah = [...items].sort((a, b) => a.nilai - b.nilai)[0];
  const tingkatkan = !perlu.length && items.length > 1 && terendah.nilai < tingkat[0].min ? terendah : null;
  const kuat = items.filter((i) => i.nilai >= kkm && i !== tingkatkan).sort((a, b) => b.nilai - a.nilai).slice(0, 2);

  const seg = [];
  if (kuat.length) {
    const level = tingkatNilai(rata(kuat.map((i) => i.nilai)), tingkat).label.toLowerCase();
    seg.push({ t: `Menunjukkan penguasaan yang ${level} dalam ` }, { t: gabungFrasa(kuat.map((i) => frasaIndikator(i.deskripsi))), b: true });
  }
  if (perlu.length) {
    seg.push({ t: kuat.length ? ". Perlu bimbingan dalam " : "Perlu bimbingan dalam " }, { t: gabungFrasa(perlu.map((i) => frasaIndikator(i.deskripsi))), b: true });
  } else if (tingkatkan) {
    seg.push({ t: ". Perlu peningkatan dalam " }, { t: frasaIndikator(tingkatkan.deskripsi), b: true });
  }
  seg.push({ t: "." });
  return seg;
}

// =========================================================================
// MESIN KALKULASI RAPOR (port dari rapor.html GAS)
// =========================================================================
// Kelompok mata pelajaran di rapor: mapel umum, lalu muatan lokal (mis. Komunitas Sosial, Bahasa Inggris kelas 1-2)
export const KELOMPOK_UMUM = "Mata Pelajaran Umum";
export const KELOMPOK_MULOK = "Muatan Lokal";
const URUT_KELOMPOK = [KELOMPOK_UMUM, KELOMPOK_MULOK];
export const kelompokMapel = (v) => (/mulok|muatan\s*lokal/i.test(String(v || "")) ? KELOMPOK_MULOK : KELOMPOK_UMUM);

/** Baris mapel dikelompokkan (umum lalu muatan lokal) beserta jumlah & rata-rata nilai per kelompok dan seluruhnya. */
export function kelompokkanMapel(rows) {
  const grup = URUT_KELOMPOK.map((k) => ({ kelompok: k, rows: (rows || []).filter((m) => kelompokMapel(m.kelompok) === k) })).filter((g) => g.rows.length);
  const rekap = (rs) => {
    const ada = rs.filter((m) => m.nilai !== null && m.nilai !== undefined && m.nilai !== "");
    const jumlah = ada.reduce((s, m) => s + Number(m.nilai), 0);
    return { jumlah: ada.length ? jumlah : null, rata: ada.length ? Math.round((jumlah / ada.length) * 10) / 10 : null, dinilai: ada.length };
  };
  return { grup: grup.map((g) => ({ ...g, ...rekap(g.rows) })), total: rekap(rows || []) };
}
const angkaRapor = (v) => (v === null || v === undefined ? "-" : Number(v).toLocaleString("id-ID", { maximumFractionDigits: 1 }));

export function hitungRapor(data, idSiswa, modeKalkulasi, bobot) {
  const siswa = data.students.find((s) => s.id_siswa === idSiswa);
  if (!siswa) return null;
  const kelas = data.kelas || {};
  const periode = data.periode || {};
  const agama = String(siswa.agama?.nama_agama || "").toLowerCase();
  const tingkat = parseInt(String(kelas.nama_kelas || "").match(/\d+/)?.[0] || "0", 10);

  // Mapel paralel dengan nama sama digabung jadi satu baris
  const grupMapel = [];
  data.subjects.filter((m) => mapelBerlaku(String(m.nama_mapel || "").trim(), agama, tingkat)).forEach((m) => {
    const nama = String(m.nama_mapel).trim();
    const ada = grupMapel.find((g) => g.kunci === nama.toLowerCase());
    if (ada) ada.ids.push(m.id_mapel);
    else grupMapel.push({ kunci: nama.toLowerCase(), nama, namaRapor: String(m.nama_rapor || "").trim() || null, kelompok: kelompokMapel(m.kelompok), kkm: m.kkm ?? 75, ids: [m.id_mapel] });
  });
  // Pilihan frasa deskripsi mengikuti urutan nama mapel (seperti sebelum ada kelompok), agar teks rapor lama tidak bergeser
  const urutNama = [...grupMapel].sort((a, b) => (a.nama < b.nama ? -1 : a.nama > b.nama ? 1 : 0));

  // Jurnal: mode BONUS menambah nilai akhir, mode PISAH menjadi bahan catatan karakter
  const jurnal = data.jurnal.filter((j) => j.id_siswa === idSiswa);
  let bonusJurnal = 0;
  const narasiPisah = [];
  jurnal.forEach((j) => {
    if (j.mode_dampak === "BONUS") bonusJurnal += DIMENSI.reduce((s, d) => s + num(j[`val_${d.key}`]), 0);
    else if (j.mode_dampak === "PISAH" && j.narasi_kejadian) narasiPisah.push(j.narasi_kejadian);
  });
  const bonusPerMapel = bonusJurnal / (grupMapel.length || 1);
  const tingkatCapaian = tingkatKktp(data.settings);
  const nilaiIndikatorSiswa = (data.nilai_indikator || []).filter((n) => n.id_siswa === idSiswa);
  const totalBobot = DIMENSI.reduce((s, d) => s + bobot[d.key], 0) || 1;

  const poinGlobal = Object.fromEntries(DIMENSI.map((d) => [d.key, []]));
  const mapelRows = grupMapel.map((g) => {
    const i = urutNama.indexOf(g);
    const nilaiSiswa = data.nilai.filter((n) => n.id_siswa === idSiswa && g.ids.includes(n.id_mapel) && num(n.nilai) > 0);
    const row = { no: i + 1, nama: g.nama, namaRapor: g.namaRapor, kelompok: g.kelompok, kkm: g.kkm, nilai: null, deskripsi: null };
    if (nilaiSiswa.length === 0) return row;

    const avg = Object.fromEntries(DIMENSI.map((d) => [d.key, rata(nilaiSiswa.map((n) => num(n[`poin_${d.key}`])))]));
    nilaiSiswa.forEach((n) => DIMENSI.forEach((d) => poinGlobal[d.key].push(num(n[`poin_${d.key}`]))));
    const kuat = [], bimbingan = [];
    nilaiSiswa.forEach((n) => {
      const materi = n.materi?.nama_materi;
      if (!materi) return;
      const target = num(n.nilai) >= g.kkm ? kuat : bimbingan;
      if (!target.includes(materi)) target.push(materi);
    });

    let akhir;
    if (modeKalkulasi === "3") {
      akhir = DIMENSI.reduce((s, d) => s + avg[d.key] * bobot[d.key], 0) / totalBobot + bonusPerMapel;
    } else {
      akhir = rata(nilaiSiswa.map((n) => num(n.nilai))) + (modeKalkulasi === "2" ? bonusPerMapel : 0);
    }
    row.nilai = Math.round(Math.min(Math.max(akhir, 0), 100));

    if (modeKalkulasi === "1") {
      row.deskripsi = [{ t: row.nilai >= 90 ? "Sangat baik dalam memahami materi dan kompetensi dasar."
        : row.nilai >= g.kkm ? "Baik dalam memahami sebagian besar kompetensi dasar."
          : "Membutuhkan bimbingan lebih lanjut untuk menguasai kompetensi dasar." }];
    } else {
      const urut = [...DIMENSI].sort((a, b) => avg[b.key] - avg[a.key]);
      const tertinggi = urut[0], terendah = urut[urut.length - 1];
      row.deskripsi = [
        { t: `${FRASA_POSITIF[i % FRASA_POSITIF.length]} aspek ` }, { t: tertinggi.nama, b: true },
        ...(kuat.length ? [{ t: " khususnya pada materi " }, { t: kuat.slice(0, 2).join(", "), b: true }] : []),
        { t: `, ${FRASA_BIMBINGAN[i % FRASA_BIMBINGAN.length]} aspek ` }, { t: terendah.nama, b: true },
        ...(bimbingan.length ? [{ t: " terkait materi " }, { t: bimbingan.slice(0, 2).join(", "), b: true }] : []),
        { t: "." },
      ];
    }
    // Mapel yang dinilai per indikator memakai deskripsi capaian dari indikatornya (selaras KKTP)
    const dariIndikator = deskripsiIndikator(nilaiIndikatorSiswa.filter((n) => g.ids.includes(n.id_mapel)), g.kkm, tingkatCapaian);
    if (dariIndikator) row.deskripsi = dariIndikator;
    return row;
  }).sort((a, b) => URUT_KELOMPOK.indexOf(a.kelompok) - URUT_KELOMPOK.indexOf(b.kelompok)).map((row, i) => ({ ...row, no: i + 1 }));

  const catatanWali = data.catatan_wali.find((c) => c.id_siswa === idSiswa);
  const presensi = { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
  data.presensi.filter((p) => p.id_siswa === idSiswa).forEach((p) => {
    const st = String(p.status_kehadiran || "").toLowerCase();
    presensi[st in presensi ? st : "hadir"]++;
  });

  const skalaKokurikuler = skalaDari(data.settings);
  const proyek = data.proyek.map((p) => {
    const dimensi = [];
    p.targets.forEach((t) => {
      let grup = dimensi.find((d) => d.nama === t.dimensi);
      if (!grup) dimensi.push(grup = { nama: t.dimensi, targets: [] });
      const nilai = data.nilai_p5.find((n) => n.id_proyek === p.id_proyek && n.id_siswa === idSiswa && n.id_target === t.id_target);
      grup.targets.push({ ...t, predikat: nilai?.predikat || null });
    });
    const catatan = data.catatan_p5.find((c) => c.id_proyek === p.id_proyek && c.id_siswa === idSiswa);
    return {
      ...p, dimensi, skala: skalaKokurikuler,
      catatan: catatan?.catatan_proses || CATATAN_P5_DEFAULT,
      deskripsi: deskripsiKokurikuler(dimensi, skalaKokurikuler) || "Predikat dimensi profil lulusan belum diisi.",
    };
  });

  const terisi = mapelRows.filter((r) => r.nilai !== null);
  return {
    siswa, kelas, periode,
    sek: data.settings || {},
    waliKelas: data.wali_kelas,
    isGenap: /genap/i.test(String(periode.semester || "")) || String(periode.semester) === "2",
    agamaTeks: siswa.agama?.nama_agama || "-",
    mapelRows,
    rataUmum: terisi.length ? (terisi.reduce((s, r) => s + r.nilai, 0) / terisi.length).toFixed(1) : "-",
    poinSTNKM: Object.fromEntries(DIMENSI.map((d) => [d.key, Math.round(rata(poinGlobal[d.key]))])),
    bonusJurnal,
    catatan: catatanWali?.catatan_final || (narasiPisah.length ? narasiPisah.join(" | ") : CATATAN_DEFAULT),
    catatanTersimpan: !!catatanWali,
    presensi,
    // Ekskul bernilai (C. Ekstrakurikuler); tidak ada di data lama → bagian tidak ditampilkan dan huruf bagian tetap
    ...(Array.isArray(data.ekskul) ? { ekskul: data.ekskul.filter((e) => e.id_siswa === idSiswa).map((e) => ({ nama: e.nama, jenis: e.jenis, predikat: PREDIKAT_EKSKUL[e.predikat] || e.predikat, keterangan: e.keterangan || "" })) } : {}),
    proyek,
    // Perjalanan tema PBPM (inti kurikulum sekolah): tema ditetapkan + produk anak ini per tema, tanpa angka/peringkat
    ...(data.pbpm ? { pbpm: (data.pbpm.tema || []).map((t) => ({ ...t, produk: (data.pbpm.produk || []).filter((p) => p.id_peta === t.id_peta && p.id_siswa === idSiswa).map(({ id_siswa, id_peta, ...p }) => p) })) } : {}), // eslint-disable-line no-unused-vars
    // Keputusan kenaikan kelas yang sudah disahkan kepala sekolah (hanya semester Genap)
    kenaikan: (data.kenaikan || []).find((k) => k.id_siswa === idSiswa) || null,
    // Rapor resmi yang berlaku (QR keaslian & tanda tangan elektronik); halaman bisa mengosongkannya bila pengaturan cetak berbeda
    terbit: (data.terbit || []).find((t) => t.id_siswa === idSiswa) || null,
    tingkat,
  };
}

// =========================================================================
// ARSIP RAPOR FINAL
// =========================================================================
// Isi rapor resmi seperti tercetak disimpan saat terbit; rapor semester yang pengaturannya sudah tetap ditampilkan dari
// arsip ini (bukan dihitung ulang), sehingga perubahan KKM, nama kepala sekolah, rumus, atau data lain kemudian hari tidak
// mengubah rapor lama. Tidak menyimpan gambar tanda tangan, tautan foto bertanda tangan, maupun cap waktu basis data.
const SEK_ARSIP = ["nama_sekolah", "alamat_sekolah", "kota", "npsn", "logo_sekolah_url", "nama_kepsek", "nip_kepsek", "tampilkan_nip"];
const KUNCI_TANPA_ARSIP = new Set(["foto_url", "created_at", "updated_at", "ttdDataUrl", "ttd_kepsek_url"]);
export function arsipRapor(r, meta) {
  if (!r) return null;
  const { terbit, sek, elektronik, ...isi } = r; // eslint-disable-line no-unused-vars
  const salinan = { ...isi, sek: Object.fromEntries(SEK_ARSIP.map((k) => [k, sek?.[k] ?? null])), meta };
  return JSON.parse(JSON.stringify(salinan, (k, v) => (KUNCI_TANPA_ARSIP.has(k) ? undefined : v)));
}
/**
 * Rapor dari arsip rapor resmi t (null bila belum ada arsip). fotoUrl: foto siswa terkini; nama kepala sekolah = yang mengesahkan.
 * sekKini: pengaturan sekolah saat ini, untuk sakelar NISN (tidak diarsipkan: NISN mengikuti sakelar terkini).
 */
export function raporDariArsip(t, fotoUrl = null, sekKini = null) {
  if (!t?.arsip) return null;
  const a = t.arsip;
  return {
    ...a, siswa: { ...a.siswa, foto_url: fotoUrl }, sek: { ...a.sek, nama_kepsek: t.nama_kepsek || a.sek?.nama_kepsek, tampilkan_nisn: nisnAktif(sekKini) },
    terbit: t, elektronik: true, dariArsip: true,
  };
}

const ROMAWI = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const TERBILANG = ["", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas", "Dua Belas"];
const kelasTeks = (t) => (t >= 1 && t <= 12 ? `${ROMAWI[t]} (${TERBILANG[t]})` : "........");

/** Kalimat keputusan akhir tahun di rapor Genap; null bila belum disahkan. */
export function teksKenaikan(r) {
  const k = r?.kenaikan;
  if (!k) return null;
  if (k.keputusan === "LULUS") return "LULUS";
  if (k.keputusan === "NAIK") return `Naik ke kelas ${kelasTeks(k.ke_tingkat || r.tingkat + 1)}`;
  return `Tinggal di kelas ${kelasTeks(k.ke_tingkat || r.tingkat)}`;
}

// Pesan WhatsApp ringkasan rapor untuk orang tua dan untuk kepsek/grup guru
export function susunPesanWA(r) {
  const s = r.siswa;
  const kontak = s.no_wa || s.ortu?.no_wa || s.wali?.no_wa || "";
  const namaOrtu = s.ortu?.nama_ayah || s.ortu?.nama_ibu || s.wali?.nama_wali || "";
  const sapaan = namaOrtu ? `Bapak/Ibu ${namaOrtu}` : `Bapak/Ibu Orang Tua/Wali dari ${s.nama_siswa}`;
  const namaSekolah = r.sek.nama_sekolah || "Sekolah";
  const namaKelas = r.kelas.nama_kelas || "-";
  const labelKelas = labelKelasResmi(namaKelas);
  const periodeStr = `${r.periode.tahun_ajaran || "-"} (Semester ${r.periode.semester || "-"})`;
  const waliNama = r.waliKelas?.nama_guru || "Wali Kelas";
  const terisi = r.mapelRows.filter((m) => m.nilai !== null);
  const barisMapel = terisi.length ? terisi.map((m, i) => `${i + 1}. ${m.nama}: *${m.nilai}*`).join("\n") : "- Belum ada nilai akademik terinput -";
  const p = r.poinSTNKM;
  const pr = r.presensi;

  const pesanOrtu = `Selamat pagi/siang ${sapaan},\n\n`
    + `Salam kasih dari *${namaSekolah}*. Berikut kami sampaikan *Ringkasan Laporan Hasil Belajar (Rapor)* ananda:\n\n`
    + `👦 Nama Siswa: *${s.nama_siswa}*\n🏫 Kelas: *${namaKelas}*\n📅 Periode: ${periodeStr}\n\n`
    + `*📚 CAPAIAN NILAI AKADEMIK:*\n${barisMapel}\n📈 *Rata-Rata Umum: ${r.rataUmum}*\n\n`
    + `*🎯 PROFIL DIMENSI STNKM (RATA-RATA):*\n• Skill (S): ${p.S} | Teori (T): ${p.T} | Nalar (N): ${p.N}\n• Karakter (K): ${p.K} | Minat (M): ${p.M}\n\n`
    + (r.ekskul?.length ? `*🏅 EKSTRAKURIKULER:*\n${r.ekskul.map((e) => `• ${e.nama}: *${e.predikat}*`).join("\n")}\n\n` : "")
    + `*🗓️ REKAP KEHADIRAN:*\n🤒 Sakit: ${pr.sakit} hr | 📝 Izin: ${pr.izin} hr | ❌ Alpa: ${pr.alpa} hr\n\n`
    + `*💬 CATATAN EVALUASI WALI KELAS:*\n_"${r.catatan}"_\n\n`
    + `Terima kasih atas kerja sama dan dukungan Bapak/Ibu dalam mendampingi pendidikan ananda bersama kami.\n\n`
    + `Hormat kami,\n*${waliNama}*\n(Wali ${labelKelas})`;

  const pesanGrup = `*📊 RINGKASAN RAPOR SISWA - ${namaSekolah.toUpperCase()}*\n`
    + `👦 Siswa: *${s.nama_siswa}* (${labelKelas})\n📅 Periode: ${periodeStr}\n📈 Rata-Rata Akademik: *${r.rataUmum}*\n`
    + `🎯 Indeks STNKM: [S:${p.S} | T:${p.T} | N:${p.N} | K:${p.K} | M:${p.M}]\n`
    + `🗓️ Ketidakhadiran: S:${pr.sakit} | I:${pr.izin} | A:${pr.alpa}\n\n`
    + `*Catatan Wali Kelas (${waliNama}):*\n"${r.catatan}"`;

  return {
    nomorOrtu: formatNomorWA(kontak), sapaan, pesanOrtu, pesanGrup,
    nomorKepsek: formatNomorWA(r.sek.no_wa_kepsek), idGrup: r.sek.id_wa_group_guru || "",
  };
}

// CSS dokumen dipakai bersama oleh pratinjau dan jendela cetak
export const RAPOR_CSS = `
  .rp-foto { width: 30mm; height: 40mm; border: 1px solid #000; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .rp-foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .rp-foto span { font-size: 10px; color: #555; text-align: center; line-height: 1.4; }
.rp-page { font-family: "Times New Roman", Times, serif; color: #000; font-size: 12px; line-height: 1.35; }
.rp-break { page-break-after: always; break-after: page; }
.rp-main { width: 100%; border-collapse: collapse; }
.rp-main > thead { display: table-header-group; }
.rp-main > tfoot { display: table-footer-group; }
.rp-main > thead > tr > td, .rp-main > tbody > tr > td, .rp-main > tfoot > tr > td { border: none; padding: 0 2px; }
.rp-head { width: 100%; border-collapse: collapse; border-bottom: 3px double #000; margin-bottom: 12px; font-size: 13px; }
.rp-head td { padding: 2px 0 6px; vertical-align: top; }
.rp-title { font-weight: bold; font-size: 13px; margin: 14px 0 6px; }
.rp-table { width: 100%; border-collapse: collapse; margin-top: 5px; font-size: 12px; }
.rp-table th, .rp-table td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
.rp-table th { background: #f0f0f0; text-align: center; font-weight: bold; }
.rp-table .rp-c { text-align: center; }
.rp-table .rp-dim { background: #fafafa; font-weight: bold; }
.rp-box { border: 1px solid #000; padding: 10px; min-height: 50px; font-style: italic; background: #fafafa; margin-bottom: 12px; }
.rp-proyek { border: 1px solid #000; padding: 8px 10px; margin-bottom: 10px; background: #f9f9f9; }
.rp-ttd { width: 100%; border-collapse: collapse; text-align: center; font-size: 13px; margin-top: 18px; page-break-inside: avoid; }
.rp-ttd td { padding: 0; vertical-align: top; }
.rp-ttd-space { height: 70px; display: flex; align-items: center; justify-content: center; }
.rp-ttd-space img { max-height: 64px; max-width: 160px; }
.rp-terbit { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 9.5px; line-height: 1.35; color: #333; page-break-inside: avoid; border-top: 1px dashed #999; }
.rp-terbit td { padding: 6px 4px 0; vertical-align: top; text-align: left; }
.rp-terbit-qr svg { width: 58px; height: 58px; display: block; }
.rp-terbit-url { word-break: break-all; }
.rp-tte { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 1px; font-size: 9.5px; line-height: 1.3; color: #14532d; border: 1.5px solid #15803d; border-radius: 5px; padding: 4px 8px; background: #f0fdf4; text-align: left; }
.rp-tte-judul { font-weight: 700; font-size: 10.5px; }
.rp-tte-tunggu { color: #6b7280; border-color: #c7cbd1; background: #f9fafb; font-style: italic; }
.rp-tte-ruang { position: relative; display: inline-flex; align-items: center; justify-content: center; min-width: 120px; height: 66px; }
.rp-tte-gores { max-height: 62px; max-width: 160px; position: relative; z-index: 1; }
/* Cap bulat utuh: dikecualikan dari batas tinggi gambar ruang tanda tangan, di atas tanda tangan, tinta menembus (multiply) */
.rp-ttd-space img.rp-tte-cap, .rp-tte-cap { position: absolute; left: -26px; top: -9px; width: 84px; height: 84px; max-width: none; max-height: none; object-fit: contain; pointer-events: none; z-index: 2; mix-blend-mode: multiply; }
.rp-tte-ber-pin { position: relative; z-index: 1; }
.rp-ttd-el { font-size: 10px; font-style: italic; color: #555; border: 1px solid #bbb; border-radius: 4px; padding: 2px 6px; }
.rp-kelompok td { background: #eef2f7; font-weight: bold; text-transform: uppercase; letter-spacing: .3px; font-size: 11.5px; }
.rp-rekap td { background: #fafafa; font-size: 11.5px; }
.rp-rekap-label { text-align: right; font-weight: 600; padding-right: 10px !important; }
.rp-rekap-total td { background: #f1f5f9; font-weight: bold; }
.rp-kaki { margin-top: 10px; padding-top: 4px; border-top: 1px solid #d1d5db; font: 7.5pt Arial, sans-serif; color: #4b5563; }
.rp-cover { text-align: center; padding: 30mm 15mm; border: 4px double #000; min-height: 255mm; box-sizing: border-box; }
.rp-cover-box { border: 2px solid #000; padding: 15px; width: 75%; margin: 25mm auto; border-radius: 6px; }
.rp-bio { width: 100%; font-size: 13px; line-height: 1.9; border-collapse: collapse; }
.rp-bio td { vertical-align: top; }
.rp-table tr, .rp-bio tr { page-break-inside: avoid; }
`;
export const PREVIEW_CSS = `
.rapor-preview { overflow-x: auto; padding-bottom: 8px; }
.rapor-preview .rp-page { background: #fff; width: 210mm; min-height: 297mm; padding: 15mm; margin: 0 auto 20px; box-sizing: border-box; box-shadow: 0 4px 12px rgba(0,0,0,.15); }
/* Pratinjau layar meniru cetakan: kaki di dasar setiap halaman (kecuali sampul), "Halaman x dari y" di kanan */
.rapor-preview { counter-reset: hal-rapor; }
.rapor-preview .rp-page { display: flex; flex-direction: column; counter-increment: hal-rapor; }
.rapor-preview .rp-kaki { margin-top: auto; display: flex; justify-content: space-between; gap: 16px; }
.rapor-preview .rp-kaki::after { content: "Halaman " counter(hal-rapor) " dari " var(--hal-total, "-"); white-space: nowrap; }
`;

// =========================================================================
// KOMPONEN DOKUMEN
// =========================================================================
// NISN tercetak hanya bila sakelar NISN menyala (pengaturan sekolah saat ini, juga untuk rapor dari arsip)
const nisnRapor = (r) => (nisnAktif(r.sek) ? String(r.siswa?.nisn || "") : "");

export const KopIdentitas = ({ r }) => (
  <table className="rp-head"><tbody>
    <tr><td width="20%">Nama Sekolah</td><td width="2%">:</td><td width="48%"><strong>{r.sek.nama_sekolah || "-"}</strong></td><td width="12%">Kelas</td><td width="2%">:</td><td width="16%">{r.kelas.nama_kelas || "-"}</td></tr>
    <tr><td>Alamat</td><td>:</td><td>{r.sek.alamat_sekolah || "-"}</td><td>Semester</td><td>:</td><td>{r.periode.semester || "-"}</td></tr>
    <tr><td>Nama Peserta Didik</td><td>:</td><td><strong>{r.siswa.nama_siswa}</strong></td><td>Tahun Ajaran</td><td>:</td><td>{r.periode.tahun_ajaran || "-"}</td></tr>
    <tr><td>NISN / NPSN</td><td>:</td><td>{nisnRapor(r) || "–"} / {r.sek.npsn || "-"}</td><td></td><td></td><td></td></tr>
  </tbody></table>
);

export const TandaTangan = ({ r, tanggal }) => {
  const lebar = r.isGenap ? "33.3%" : "50%";
  return (
    <>
    <table className="rp-ttd"><tbody><tr>
      <td width={lebar}>Mengetahui,<br />Orang Tua/Wali,<div className="rp-ttd-space"></div>( ............................................ )</td>
      {r.isGenap && (
        <td width={lebar}>
          Mengetahui,<br />Kepala Sekolah,
          <div className="rp-ttd-space"><TtdKepsek r={r} /></div>
          <strong>{r.sek.nama_kepsek || "-"}</strong>{nipAktif(r.sek) && <><br />NIP. {r.sek.nip_kepsek || "-"}</>}
        </td>
      )}
      <td width={lebar}>
        {r.sek.kota || "-"}, {tanggalPanjang(tanggal)}<br />Wali Kelas,<div className="rp-ttd-space">{r.terbit?.tte_wali ? <TteDiRapor t={r.terbit.tte_wali} /> : r.terbit && <span className="rp-ttd-el">Ditandatangani secara elektronik</span>}</div>
        <strong>{r.waliKelas?.nama_guru || "...................................."}</strong>
        {nipAktif(r.sek) && r.waliKelas?.nip_nik && <><br />NIP. {r.waliKelas.nip_nik}</>}
      </td>
    </tr></tbody></table>
    <TandaTerbit terbit={r.terbit} />
    </>
  );
};

// Kop identitas & tanda tangan diulang otomatis bila isi halaman meluber ke kertas berikutnya
export const HalamanBerkop = ({ r, tanggal, pecah, children, footer }) => (
  <div className={`rp-page${pecah ? " rp-break" : ""}`}>
    <table className="rp-main">
      <thead><tr><td><KopIdentitas r={r} /></td></tr></thead>
      <tbody><tr><td>{children}</td></tr></tbody>
      <tfoot><tr><td style={{ paddingTop: 12 }}>{footer}<TandaTangan r={r} tanggal={tanggal} /></td></tr></tfoot>
    </table>
    <KakiRapor r={r} />
  </div>
);

// Kaki setiap halaman rapor kecuali sampul: nomor SK kepala sekolah, kode verifikasi, tanggal terbit & sah, dan
// "Halaman x dari y". Saat dicetak dipasang di margin kertas (@page, Chrome/Edge) sehingga lembar luberan ikut bernomor;
// di layar tampil sebagai baris di bawah setiap halaman (tanpa nomor).
const tglKaki = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "");
export function teksKakiRapor(r) {
  const t = r?.terbit;
  if (!t) return "Rapor sementara, belum diterbitkan";
  return [
    "Rapor resmi",
    t.nomor_sk ? `SK Kepala Sekolah No. ${t.nomor_sk}` : null,
    t.kode_verifikasi ? `Kode ${t.kode_verifikasi}${t.versi > 1 ? ` (versi ${t.versi})` : ""}` : null,
    t.diterbitkan_pada ? `Diterbitkan ${tglKaki(t.diterbitkan_pada)}` : null,
    t.disahkan_pada ? `Disahkan ${tglKaki(t.disahkan_pada)}` : "Menunggu pengesahan kepala sekolah",
  ].filter(Boolean).join(" · ");
}
const cssTeks = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
/** CSS cetak kaki halaman rapor: teks legalitas di kiri, "Halaman x dari y" di kanan; sampul tanpa kaki. */
export function cssKakiRapor(r) {
  const gaya = "font-family: Arial, sans-serif; font-size: 7.5pt; color: #4b5563; vertical-align: top; padding-top: 3mm;";
  return `@page { size: A4 portrait; margin: 15mm 15mm 17mm 15mm;
    @bottom-left { content: ${cssTeks(teksKakiRapor(r))}; ${gaya} width: 78%; }
    @bottom-right { content: "Halaman " counter(page) " dari " counter(pages); ${gaya} white-space: nowrap; } }
  @page sampul { @bottom-left { content: none; } @bottom-right { content: none; } }
  .rp-sampul { page: sampul; }
  .rp-kaki { display: none !important; }`;
}
export const KakiRapor = ({ r }) => <div className="rp-kaki" data-kaki-rapor>{teksKakiRapor(r)}</div>;

export const Sampul = ({ r, pecah }) => (
  <div className={`rp-page rp-sampul${pecah ? " rp-break" : ""}`}>
    <div className="rp-cover">
      <div style={{ fontSize: 22, fontWeight: "bold", marginBottom: 8, textAlign: "center", lineHeight: 1.35 }} data-judul-sampul>LAPORAN<br />HASIL CAPAIAN KOMPETENSI<br />PESERTA DIDIK</div>
      <div style={{ fontSize: 17, fontWeight: "bold" }}>{String(r.sek.nama_sekolah || "").toUpperCase()}</div>
      <div className="rp-cover-box">
        <div style={{ fontSize: 13, marginBottom: 6 }}>NAMA PESERTA DIDIK:</div>
        <div style={{ fontSize: 18, fontWeight: "bold", textTransform: "uppercase" }}>{r.siswa.nama_siswa}</div>
        <hr style={{ borderTop: "1px solid #000", margin: "10px 0" }} />
        <div style={{ fontSize: 13 }}>NISN: <strong data-nisn-rapor>{nisnRapor(r)}</strong></div>
      </div>
      <div style={{ fontSize: 14, fontWeight: "bold" }}>
        NPSN: {r.sek.npsn || "-"}<br />{r.sek.alamat_sekolah || ""}<br />{String(r.sek.kota || "").toUpperCase()}
      </div>
    </div>
  </div>
);

export const Biodata = ({ r, tanggal, pecah }) => {
  const s = r.siswa;
  const baris = [
    ["Nama Lengkap Peserta Didik", <strong key="n">{s.nama_siswa}</strong>],
    ["Nomor Induk / NISN", `${s.id_siswa} / ${nisnRapor(r) || "-"}`],
    ["Tempat, Tanggal Lahir", `${s.tempat_lahir || "-"}, ${s.tgl_lahir ? tanggalPanjang(s.tgl_lahir) : "-"}`],
    ["Jenis Kelamin", s.jenis_kelamin === "P" ? "Perempuan" : s.jenis_kelamin === "L" ? "Laki-laki" : "-"],
    ["Agama", r.agamaTeks],
    ["Alamat Peserta Didik", s.jalan_siswa || s.ortu?.jalan_ortu || "-"],
    ["Nama Orang Tua (Ayah / Ibu)", `${s.ortu?.nama_ayah || "-"} / ${s.ortu?.nama_ibu || "-"}`],
    ["Nama Wali Peserta Didik", s.wali?.nama_wali || "-"],
  ];
  return (
    <div className={`rp-page${pecah ? " rp-break" : ""}`} style={{ paddingTop: "25mm" }}>
      <h3 style={{ textAlign: "center", fontWeight: "bold", marginBottom: 20, textDecoration: "underline", fontSize: 16 }}>KETERANGAN TENTANG DIRI PESERTA DIDIK</h3>
      <table className="rp-bio"><tbody>
        {baris.map(([label, nilai], i) => (
          <tr key={label}><td width="5%">{i + 1}.</td><td width="38%">{label}</td><td width="2%">:</td><td>{nilai}</td></tr>
        ))}
      </tbody></table>
      <table className="rp-ttd" style={{ marginTop: "30mm" }}><tbody><tr>
        <td width="55%" style={{ verticalAlign: "top", paddingLeft: "12mm" }}>
          {/* Pas foto 3 × 4 cm; kotak kosong bila belum ada (bisa ditempel foto cetak) */}
          <div className="rp-foto" data-foto-rapor={s.foto_url ? "ada" : "kosong"}>
            {s.foto_url ? <img src={srcFoto(s.foto_url)} alt={`Pas foto ${s.nama_siswa}`} /> : <span>Pas foto<br />3 × 4</span>}
          </div>
        </td>
        <td style={{ textAlign: "left", paddingLeft: 20 }}>
          {r.sek.kota || "-"}, {tanggalPanjang(tanggal)}<br />Kepala Sekolah,
          <div className="rp-ttd-space" style={{ justifyContent: "flex-start" }}><TtdKepsek r={r} /></div>
          <strong>{r.sek.nama_kepsek || "-"}</strong>{nipAktif(r.sek) && <><br />NIP. {r.sek.nip_kepsek || "-"}</>}
        </td>
      </tr></tbody></table>
      <KakiRapor r={r} />
    </div>
  );
};

export const Akademik = ({ r, tanggal, pecah }) => (
  <HalamanBerkop r={r} tanggal={tanggal} pecah={pecah} footer={(
    <>
      <div className="rp-title">B. CATATAN EVALUASI WALI KELAS</div>
      <div className="rp-box">{r.catatan}</div>
      {Array.isArray(r.ekskul) && (
        <>
          <div className="rp-title">C. EKSTRAKURIKULER</div>
          <table className="rp-table" data-rapor-ekskul><thead><tr><th width="6%">No</th><th width="28%">Kegiatan Ekstrakurikuler</th><th width="16%">Predikat</th><th>Keterangan</th></tr></thead>
            <tbody>
              {r.ekskul.length === 0 && <tr><td className="rp-c">-</td><td>-</td><td className="rp-c">-</td><td>-</td></tr>}
              {r.ekskul.map((e, i) => (
                <tr key={`${e.nama}-${i}`}><td className="rp-c">{i + 1}</td><td><strong>{e.nama}</strong></td><td className="rp-c">{e.predikat}</td><td style={{ fontSize: 11, lineHeight: 1.4 }}>{e.keterangan || "-"}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div className="rp-title">{Array.isArray(r.ekskul) ? "D" : "C"}. KETIDAKHADIRAN</div>
      <table className="rp-table" style={{ width: "45%" }}><tbody>
        <tr><td width="65%">Sakit</td><td className="rp-c">{r.presensi.sakit} hari</td></tr>
        <tr><td>Izin</td><td className="rp-c">{r.presensi.izin} hari</td></tr>
        <tr><td>Tanpa Keterangan (Alpa)</td><td className="rp-c">{r.presensi.alpa} hari</td></tr>
      </tbody></table>
      {r.isGenap && (
        <>
          <div className="rp-title">{Array.isArray(r.ekskul) ? "E" : "D"}. KEPUTUSAN</div>
          <div className="rp-box">
            Berdasarkan pencapaian seluruh kompetensi, peserta didik ditetapkan:{" "}
            <strong>{teksKenaikan(r) || "........................................"}</strong>
          </div>
        </>
      )}
    </>
  )}>
    <div className="rp-title" style={{ marginTop: 0 }}>A. CAPAIAN KOMPETENSI AKADEMIK (INTRAKURIKULER)</div>
    <table className="rp-table">
      <thead><tr><th width="6%">No</th><th width="28%">Mata Pelajaran</th><th width="8%">KKM</th><th width="10%">Nilai Akhir</th><th width="48%">Deskripsi Capaian Kompetensi (STNKM)</th></tr></thead>
      <tbody>
        {r.mapelRows.length === 0 && <tr><td colSpan="5" className="rp-c">Belum ada mata pelajaran.</td></tr>}
        <BarisKelompokMapel rows={r.mapelRows} />
      </tbody>
    </table>
  </HalamanBerkop>
);

// Baris tabel A: mapel per kelompok (nomor diulang per kelompok), subjudul Muatan Lokal, jumlah & rata-rata per kelompok,
// lalu jumlah & rata-rata seluruh mata pelajaran (hanya bila ada lebih dari satu kelompok)
const BarisKelompokMapel = ({ rows }) => {
  const { grup, total } = kelompokkanMapel(rows);
  const banyak = grup.length > 1;
  const baris = (label, nilai, kelas) => (
    <tr className={kelas}><td colSpan="3" className="rp-rekap-label">{label}</td><td className="rp-c" style={{ fontWeight: "bold" }}>{angkaRapor(nilai)}</td><td></td></tr>
  );
  return grup.map((g) => (
    <Fragment key={g.kelompok}>
      {banyak && <tr className="rp-kelompok" data-kelompok-mapel={g.kelompok}><td colSpan="5">{g.kelompok}</td></tr>}
      {g.rows.map((m, i) => (
        <tr key={`${g.kelompok}-${m.nama}`}>
          <td className="rp-c">{i + 1}</td>
          <td><strong>{m.namaRapor || m.nama}</strong></td>
          <td className="rp-c">{m.kkm}</td>
          <td className="rp-c" style={{ fontWeight: "bold", fontSize: 13 }}>{m.nilai ?? "-"}</td>
          <td style={{ fontSize: 11, lineHeight: 1.4 }}>
            {m.deskripsi ? m.deskripsi.map((seg, j) => (seg.b ? <strong key={j}>{seg.t}</strong> : <Fragment key={j}>{seg.t}</Fragment>)) : "-"}
          </td>
        </tr>
      ))}
      {baris(`Jumlah nilai${banyak ? ` ${g.kelompok}` : ""}`, g.jumlah, "rp-rekap")}
      {baris(`Rata-rata nilai${banyak ? ` ${g.kelompok}` : ""}`, g.rata, "rp-rekap")}
    </Fragment>
  )).concat(banyak ? [
    <Fragment key="total">
      {baris("Jumlah nilai seluruh mata pelajaran", total.jumlah, "rp-rekap rp-rekap-total")}
      {baris("Rata-rata nilai seluruh mata pelajaran", total.rata, "rp-rekap rp-rekap-total")}
    </Fragment>,
  ] : []);
};

const tglPendek = (d) => (d ? new Date(`${d}T00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");

/**
 * Halaman rapor sekolah "Perjalanan Tema PBPM" (UR-43): satu tema kurikulum PBPM (Pengkajian Budaya Papua dan Modernisasi)
 * per halaman — realita, imajinasi, makna tiap minggu — dan produk anak ini tanpa angka atau peringkat. Melengkapi format
 * rapor kurikulum nasional; isi ikut diarsipkan saat rapor terbit.
 */
export const RaporPbpm = ({ r, tema, tanggal, pecah }) => (
  <HalamanBerkop r={r} tanggal={tanggal} pecah={pecah} footer={(
    <>
      <div className="rp-title">PRODUK ANAK (TANPA PERINGKAT)</div>
      <table className="rp-table" data-rapor-pbpm-produk>
        <thead><tr><th width="6%">No</th><th width="30%">Produk / Karya</th><th width="16%">Tanggal</th><th>Catatan Guru</th></tr></thead>
        <tbody>
          {tema.produk.length === 0 && <tr><td className="rp-c">-</td><td colSpan="3">Belum ada produk yang tercatat untuk tema ini.</td></tr>}
          {tema.produk.map((p, i) => (
            <tr key={`${p.judul}-${i}`}>
              <td className="rp-c">{i + 1}</td>
              <td><strong>{p.judul}</strong>{p.minggu_ke ? <span style={{ fontSize: 10 }}> · minggu {p.minggu_ke}</span> : null}{p.unggulan ? <span style={{ fontSize: 10 }}> · karya unggulan</span> : null}</td>
              <td className="rp-c">{tglPendek(p.tanggal)}</td>
              <td style={{ fontSize: 11, lineHeight: 1.4 }}>{p.catatan || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )}>
    <div className="rp-title" style={{ marginTop: 0 }}>PERJALANAN TEMA PBPM (PENGKAJIAN BUDAYA PAPUA DAN MODERNISASI)</div>
    <div className="rp-proyek" data-rapor-pbpm={tema.id_peta}>
      {tema.kategori ? <span style={{ fontSize: 11 }}>{tema.kategori} · </span> : null}<strong>{tema.judul}</strong>
      <span style={{ fontSize: 11 }}> · {tema.jumlah_minggu} minggu{tema.tanggal_mulai ? `, mulai ${tglPendek(tema.tanggal_mulai)}` : ""}</span>
      {tema.mapel?.length > 0 && <><br /><span style={{ fontSize: 11 }}>Mata pelajaran yang terhubung: {tema.mapel.join(", ")}</span></>}
    </div>
    <table className="rp-table">
      <thead><tr><th width="16%">Minggu</th><th width="28%">Realita<br /><span style={{ fontWeight: "normal", fontSize: 10 }}>yang dialami anak</span></th><th width="28%">Imajinasi<br /><span style={{ fontWeight: "normal", fontSize: 10 }}>yang dibuat anak</span></th><th>Makna<br /><span style={{ fontWeight: "normal", fontSize: 10 }}>nilai yang ditemukan</span></th></tr></thead>
      <tbody>
        {tema.minggu.map((m) => (
          <tr key={m.ke}>
            <td><strong>Minggu {m.ke}</strong>{m.judul ? <><br />{m.judul}</> : null}</td>
            <td style={{ fontSize: 11, lineHeight: 1.4 }}>{m.realita || "-"}</td>
            <td style={{ fontSize: 11, lineHeight: 1.4 }}>{m.imajinasi || "-"}</td>
            <td style={{ fontSize: 11, lineHeight: 1.4 }}>{m.makna || "-"}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div style={{ fontSize: 10, marginTop: 6, fontStyle: "italic" }}>
      PBPM adalah kurikulum inti Sekolah Anak Papua: belajar berangkat dari realita anak, diolah menjadi imajinasi dan makna, lalu diwujudkan
      sebagai produk anak yang dihargai tanpa peringkat. Capaian kurikulum nasional dilaporkan di bagian A (intrakurikuler).
    </div>
  </HalamanBerkop>
);

// tampilan: "deskripsi" (format rapor 2025) atau "lengkap" (deskripsi + tabel dimensi & predikat)
export const RaporP5 = ({ r, proyek, urutan, tanggal, pecah, tampilan = "deskripsi" }) => {
  const tingkat = tingkatPredikat(proyek.skala);
  const kolom = tingkat.length;
  return (
    <HalamanBerkop r={r} tanggal={tanggal} pecah={pecah} footer={(
      <>
        <div className="rp-title">CATATAN PROSES KEGIATAN:</div>
        <div className="rp-box">{proyek.catatan}</div>
      </>
    )}>
      <div className="rp-title" style={{ marginTop: 0 }}>KOKURIKULER (KEGIATAN {urutan})</div>
      <div className="rp-proyek">
        <strong>{proyek.judul_proyek}</strong>{proyek.fase ? ` (Fase ${proyek.fase})` : ""}
        <span style={{ fontSize: 11 }}> · {labelBentuk(proyek.bentuk)}</span><br />
        <span style={{ fontSize: 11 }}>{proyek.deskripsi_proyek || "-"}</span>
      </div>
      <div className="rp-title">CAPAIAN DIMENSI PROFIL LULUSAN:</div>
      <div className="rp-box">{proyek.deskripsi}</div>
      {tampilan === "lengkap" && (
        <>
          <div style={{ fontSize: 11, margin: "8px 0 6px" }}>
            <strong>Keterangan Predikat:</strong> {keteranganSkala(proyek.skala)}
          </div>
          <table className="rp-table">
            <thead>
              <tr><th rowSpan="2" width="56%">Dimensi, Elemen, &amp; Sub-Elemen</th><th colSpan={kolom} width="44%">Pencapaian</th></tr>
              <tr>{tingkat.slice().reverse().map((p) => <th key={p.kode} width={`${Math.floor(44 / kolom)}%`}>{p.singkat}</th>)}</tr>
            </thead>
            <tbody>
              {proyek.dimensi.length === 0 && <tr><td colSpan={kolom + 1} className="rp-c">Belum ada target kegiatan.</td></tr>}
              {proyek.dimensi.map((d) => (
                <Fragment key={d.nama}>
                  <tr><td colSpan={kolom + 1} className="rp-dim">{d.nama}</td></tr>
                  {d.targets.map((t) => (
                    <tr key={t.id_target}>
                      <td><strong>{t.elemen || "-"}</strong><br />{t.sub_elemen || "-"}<br /><em style={{ fontSize: 10 }}>Capaian: {t.capaian_akhir_fase || "-"}</em></td>
                      {tingkat.slice().reverse().map((p) => (
                        <td key={p.kode} className="rp-c" style={{ fontWeight: "bold" }}>{predikatTampil(t.predikat, proyek.skala)?.kode === p.kode ? "✓" : ""}</td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </>
      )}
    </HalamanBerkop>
  );
};
