// Cetak Buku Induk Peserta Didik: dokumen A4 tersendiri (bukan cetakan halaman web) berisi lembar identitas
// (A–E, pas foto, tanda tangan kepala sekolah), perkembangan hasil belajar lintas semester dalam bentuk lajur,
// catatan tiap semester, grafik lintasan, dan lampiran karya portofolio unggulan.
import { API_ORIGIN, API_URL } from "@/app/lib/config";
import { esc, kopHtml, muatSekolah, siapkanJendela, tulisJendela, tanggalPanjang } from "@/app/lib/dokumenResmi";
import { KATEGORI } from "@/components/siswa/Portofolio";
import { nipAktif } from "@/app/lib/nip";
import { nisnAktif } from "@/app/lib/nisn";
import { jendelaBertanda } from "@/components/tte/ekspor";
import { htmlRuangTte } from "@/components/tte/gambarTte";

const KEPUTUSAN = { NAIK: "Naik", TIDAK_NAIK: "Tidak naik", LULUS: "Lulus" };
const STATUS = { aktif: "Aktif", lulus: "Lulus (alumni)", mutasi: "Mutasi (pindah sekolah)", keluar: "Keluar" };
const SEMESTER_PER_LEMBAR = 6;

const token = () => { try { return localStorage.getItem("token"); } catch { return null; } };

const PREDIKAT_EKSKUL = { SB: "Sangat Baik", B: "Baik", C: "Cukup", K: "Kurang" };

async function dataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token()}` } });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((ok) => { const r = new FileReader(); r.onloadend = () => ok(r.result); r.readAsDataURL(blob); });
  } catch { return null; }
}

const tgl = (v) => (v ? tanggalPanjang(`${String(v).slice(0, 10)}T00:00:00`) : "");
/** Nilai isian; kosong ditulis sebagai titik-titik seperti formulir resmi. */
const isi = (v) => (v === null || v === undefined || String(v).trim() === "" ? `<span class="kosong"></span>` : esc(v));
const angka = (v) => (v === null || v === undefined ? `<span class="strip">–</span>` : esc(String(v).replace(".", ",")));

const GAYA = `
  @page { size: A4; margin: 14mm 15mm 16mm; }
  body { font-size: 10pt; }
  .lembar { break-after: page; page-break-after: always; }
  .lembar:last-child { break-after: auto; page-break-after: auto; }
  .judul-induk { text-align: center; margin: 4px 0 10px; }
  .judul-induk h1 { font: 700 15pt Georgia, "Times New Roman", serif; letter-spacing: 2px; margin: 0; color: var(--aksen); }
  .judul-induk .sub { font-size: 9pt; color: var(--abu); letter-spacing: .6px; text-transform: uppercase; margin-top: 2px; }
  .pita { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--aksen); border-radius: 3px; margin-bottom: 12px; overflow: hidden; }
  .pita > div { padding: 5px 10px; border-right: 1px solid var(--garis); }
  .pita > div:last-child { border-right: none; }
  .pita .lbl { font-size: 7.5pt; color: var(--abu); text-transform: uppercase; letter-spacing: .5px; }
  .pita .nil { font-weight: 700; font-size: 10.5pt; }
  .bagian { margin-top: 10px; break-inside: avoid; page-break-inside: avoid; }
  .bagian h2 { font: 700 10pt "Segoe UI", Arial, sans-serif; letter-spacing: .6px; text-transform: uppercase; color: #fff; background: var(--aksen);
    margin: 0 0 4px; padding: 3px 8px; border-radius: 2px; }
  .identitas { position: relative; }
  .foto { position: absolute; top: 26px; right: 0; width: 30mm; height: 40mm; border: 1px solid #94a3b8; display: flex; align-items: center; justify-content: center;
    text-align: center; font-size: 8pt; color: var(--abu); background: #f8fafc; }
  .foto img { width: 100%; height: 100%; object-fit: cover; }
  table.isian { width: 100%; border-collapse: collapse; }
  table.isian td { padding: 2.5px 4px; vertical-align: top; }
  table.isian td.no { width: 26px; color: var(--abu); }
  table.isian td.lbl { width: 42%; }
  table.isian td.tk { width: 10px; }
  table.isian td.sub { padding-left: 18px; }
  .identitas table.isian td.nil { padding-right: 34mm; }
  .kosong { display: inline-block; min-width: 55mm; border-bottom: 1px dotted #94a3b8; height: 1em; vertical-align: bottom; }
  .strip { color: #94a3b8; }
  .ttd-induk { display: flex; justify-content: flex-end; margin-top: 18px; break-inside: avoid; }
  .ttd-induk > div { width: 62mm; text-align: left; }
  .ttd-induk .ruang { height: 22mm; }
  .ttd-induk .nama { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
  .kepala-lanjut { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid var(--aksen); padding-bottom: 4px; margin-bottom: 8px; }
  .kepala-lanjut .nm { font: 700 11pt Georgia, "Times New Roman", serif; color: var(--aksen); }
  .kepala-lanjut .ket { font-size: 8.5pt; color: var(--abu); }
  table.lajur { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 8px; }
  table.lajur th, table.lajur td { border: 1px solid #94a3b8; padding: 3px 4px; }
  table.lajur thead th { background: var(--aksen-muda); font-weight: 700; text-align: center; vertical-align: middle; line-height: 1.25; }
  table.lajur thead .smt { font-weight: 400; font-size: 8pt; color: var(--abu); display: block; }
  table.lajur td.c { text-align: center; }
  table.lajur td.no { width: 22px; text-align: center; color: var(--abu); }
  table.lajur tr.kelompok td { background: #f1f5f9; font-weight: 700; font-size: 8.5pt; }
  table.lajur tr.ringkas td { background: #f8fafc; }
  table.lajur tr.ringkas.awal td { border-top: 2px solid var(--aksen); }
  table.lajur td.bawah { font-style: italic; text-decoration: underline; text-decoration-color: #b91c1c; }
  table.lajur tr { break-inside: avoid; }
  .keterangan { font-size: 8pt; color: var(--abu); margin-top: 2px; }
  table.catatan { width: 100%; border-collapse: collapse; font-size: 9pt; }
  table.catatan th, table.catatan td { border: 1px solid #94a3b8; padding: 4px 5px; vertical-align: top; }
  table.catatan th { background: var(--aksen-muda); text-align: left; }
  table.catatan tr { break-inside: avoid; }
  .grafik svg { width: 100%; height: auto; display: block; }
  .legenda { font-size: 8pt; color: var(--abu); display: flex; gap: 16px; justify-content: center; margin-top: 2px; }
  .legenda i { display: inline-block; width: 18px; border-top: 2px solid; vertical-align: middle; margin-right: 4px; }
  .karya { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .karya > div { border: 1px solid #94a3b8; padding: 6px; break-inside: avoid; }
  .karya img { width: 100%; max-height: 80mm; object-fit: contain; display: block; background: #f8fafc; }
  .karya .video { border: 1px dashed #94a3b8; text-align: center; padding: 24px 0; font-size: 9pt; color: var(--abu); }
  .karya .jdl { font-weight: 700; margin-top: 4px; }
  .karya .mt { font-size: 8.5pt; color: var(--abu); }
  .kaki { margin-top: 10px; font-size: 7.5pt; color: var(--abu); border-top: 1px solid var(--garis); padding-top: 4px; display: flex; justify-content: space-between; }
`;

const baris = (no, label, nilai, kelas = "") => `<tr><td class="no">${no}</td><td class="lbl ${kelas}">${label}</td><td class="tk">:</td><td class="nil">${nilai}</td></tr>`;

function lembarIdentitas(d, sek, foto) {
  const s = d.siswa;
  const idn = d.identitas || {};
  const keluar = s.status_siswa && s.status_siswa !== "aktif";
  const kelamin = s.jenis_kelamin === "P" ? "Perempuan" : s.jenis_kelamin === "L" ? "Laki-laki" : "";
  const asal = idn.sekolah_asal ? `${idn.sekolah_asal.nama}${idn.sekolah_asal.npsn ? ` (NPSN ${idn.sekolah_asal.npsn})` : ""}` : "";
  const diterima = idn.diterima ? `${idn.diterima.kelas || "-"}, semester ${idn.diterima.semester} tahun ajaran ${idn.diterima.tahun_ajaran}` : "";
  return `<section class="lembar">
    ${kopHtml(sek)}
    <div class="judul-induk"><h1>BUKU INDUK PESERTA DIDIK</h1><div class="sub">Lembar identitas</div></div>
    <div class="pita">
      <div><div class="lbl">Nomor induk</div><div class="nil">${esc(s.id_siswa)}</div></div>
      <div><div class="lbl">NISN</div><div class="nil">${isi(nisnAktif(sek) ? s.nisn : "")}</div></div>
      <div><div class="lbl">Kelas sekarang · status</div><div class="nil">${esc(s.kelas?.nama_kelas || "-")} · ${esc(STATUS[s.status_siswa] || s.status_siswa || "-")}</div></div>
    </div>
    <div class="bagian identitas"><h2>A. Keterangan tentang diri peserta didik</h2>
      <div class="foto">${foto ? `<img src="${foto}" alt="Pas foto">` : "Pas foto<br>3 × 4 cm"}</div>
      <table class="isian"><tbody>
        ${baris(1, "Nama lengkap", `<b>${esc(s.nama_siswa)}</b>`)}
        ${baris(2, "Nama panggilan", isi(s.panggilan))}
        ${baris(3, "Jenis kelamin", isi(kelamin))}
        ${baris(4, "Tempat, tanggal lahir", s.tempat_lahir || s.tgl_lahir ? `${esc(s.tempat_lahir || "-")}, ${esc(tgl(s.tgl_lahir) || "-")}` : isi(""))}
        ${baris(5, "Agama", isi(s.agama?.nama_agama))}
        ${baris(6, "Suku", isi(idn.suku))}
        ${baris(7, "Alamat tempat tinggal", isi(idn.alamat_siswa))}
        ${baris(8, "Tinggal bersama", isi(idn.status_tempat_tinggal))}
      </tbody></table>
    </div>
    <div class="bagian"><h2>B. Keterangan orang tua kandung</h2>
      <table class="isian"><tbody>
        ${baris(9, "Nama ayah", isi(idn.ayah?.nama))}
        ${baris("", "Pekerjaan ayah", isi(idn.ayah?.pekerjaan), "sub")}
        ${baris(10, "Nama ibu", isi(idn.ibu?.nama))}
        ${baris("", "Pekerjaan ibu", isi(idn.ibu?.pekerjaan), "sub")}
        ${baris(11, "Alamat orang tua", isi(idn.alamat_ortu))}
      </tbody></table>
    </div>
    <div class="bagian"><h2>C. Keterangan wali</h2>
      <table class="isian"><tbody>
        ${baris(12, "Nama wali", isi(idn.wali?.nama))}
        ${baris(13, "Pekerjaan wali", isi(idn.wali?.pekerjaan))}
        ${baris(14, "Alamat wali", isi(idn.wali?.alamat))}
      </tbody></table>
    </div>
    <div class="bagian"><h2>D. Riwayat pendidikan</h2>
      <table class="isian"><tbody>
        ${baris(15, "Diterima di sekolah ini", isi(diterima))}
        ${baris(16, "Sekolah asal", isi(asal))}
      </tbody></table>
    </div>
    <div class="bagian"><h2>E. Meninggalkan sekolah</h2>
      <table class="isian"><tbody>
        ${baris(17, "Keadaan", keluar ? `<b>${esc(STATUS[s.status_siswa] || s.status_siswa)}</b>` : "Masih bersekolah di sini")}
        ${baris(18, "Tanggal", keluar ? isi(tgl(s.tanggal_status)) : `<span class="strip">–</span>`)}
        ${baris(19, "Keterangan / sekolah tujuan", keluar ? isi(s.keterangan_status) : `<span class="strip">–</span>`)}
      </tbody></table>
    </div>
    <div class="ttd-induk"><div>
      ${esc(sek?.kota || "")}${sek?.kota ? ", " : ""}${esc(tanggalPanjang())}<br>Kepala Sekolah,
      <div class="ruang">${sek?.tteKepsek ? htmlRuangTte(sek.tteKepsek, { qrDataUrl: sek.tteKepsek.qr, tinggi: 70 }) : ""}</div>
      <div class="nama">${esc(sek?.tteKepsek?.nama || sek?.nama_kepsek || "..............................")}</div>${(sek?.tteKepsek ? sek.tteKepsek.nip : sek?.nip_kepsek && nipAktif(sek) && sek.nip_kepsek) ? `<div>NIP. ${esc(sek?.tteKepsek ? sek.tteKepsek.nip : sek.nip_kepsek)}</div>` : ""}
      ${sek?.tteKepsek ? `<div style="font-size:8pt;color:#475569">Ditandatangani secara elektronik · Kode ${esc(sek.tteKepsek.kode)}</div>` : ""}
    </div></div>
  </section>`;
}

/** Lajur hasil belajar: baris mapel × kolom semester (paling lama di kiri), dipotong per 6 semester. */
function lajurHasil(semester) {
  const mapel = new Map();
  semester.forEach((s) => s.mapel.forEach((m) => {
    if (!mapel.has(m.id_mapel)) mapel.set(m.id_mapel, { nama: m.nama_mapel, kelompok: m.kelompok || "", kkm: m.kkm });
  }));
  const urut = [...mapel.entries()].sort(([, a], [, b]) => a.kelompok.localeCompare(b.kelompok) || a.nama.localeCompare(b.nama));
  const adaKelompok = urut.some(([, m]) => m.kelompok);
  const potongan = [];
  for (let i = 0; i < semester.length; i += SEMESTER_PER_LEMBAR) potongan.push(semester.slice(i, i + SEMESTER_PER_LEMBAR));
  return potongan.map((kol) => {
    const kepala = kol.map((s) => `<th>${esc(s.nama_kelas || s.id_kelas || "-")}<span class="smt">${esc(s.tahun_ajaran)} · ${esc(s.semester)}</span></th>`).join("");
    let no = 0;
    let kelompokTerakhir = null;
    const isiMapel = urut.map(([id, m]) => {
      let sela = "";
      if (adaKelompok && m.kelompok !== kelompokTerakhir) {
        kelompokTerakhir = m.kelompok;
        sela = `<tr class="kelompok"><td colspan="${3 + kol.length}">${esc(m.kelompok || "Lainnya")}</td></tr>`;
      }
      no += 1;
      const sel = kol.map((s) => {
        const n = s.mapel.find((x) => x.id_mapel === id);
        return `<td class="c${n && n.rata < n.kkm ? " bawah" : ""}">${n ? angka(n.rata) : `<span class="strip">–</span>`}</td>`;
      }).join("");
      return `${sela}<tr><td class="no">${no}</td><td>${esc(m.nama)}</td><td class="c">${esc(m.kkm)}</td>${sel}</tr>`;
    }).join("");
    const ringkas = (label, f, awal = false) => `<tr class="ringkas${awal ? " awal" : ""}"><td></td><td colspan="2"><b>${label}</b></td>${kol.map((s) => `<td class="c">${f(s)}</td>`).join("")}</tr>`;
    return `<table class="lajur">
      <thead><tr><th rowspan="1">No</th><th style="text-align:left">Mata pelajaran</th><th>KKM</th>${kepala}</tr></thead>
      <tbody>${isiMapel || `<tr><td colspan="${3 + kol.length}" class="c strip">Belum ada nilai.</td></tr>`}
        ${ringkas("Rata-rata", (s) => (s.rata_rata === null ? `<span class="strip">–</span>` : `<b>${angka(s.rata_rata)}</b>`), true)}
        ${ringkas("Hadir (hari)", (s) => angka(s.presensi.hadir))}
        ${ringkas("Sakit · Izin · Alpa", (s) => `${s.presensi.sakit} · ${s.presensi.izin} · ${s.presensi.alpa}`)}
        ${ringkas("Keputusan akhir tahun", (s) => (s.kenaikan ? `<b>${esc(KEPUTUSAN[s.kenaikan.keputusan] || s.kenaikan.keputusan)}</b>` : `<span class="strip">–</span>`))}
      </tbody></table>`;
  }).join("");
}

function tabelCatatan(semester) {
  return `<table class="catatan"><thead><tr><th style="width:22%">Semester · kelas</th><th style="width:22%">Ringkasan</th><th>Catatan wali kelas</th></tr></thead><tbody>
    ${semester.map((s) => `<tr>
      <td><b>${esc(s.tahun_ajaran)} · ${esc(s.semester)}</b><br>${esc(s.nama_kelas || s.id_kelas || "-")}<br><span class="strip">Wali kelas:</span> ${esc(s.wali_kelas || "-")}</td>
      <td>Jurnal sikap: ${s.jurnal.jumlah} (${s.jurnal.positif} positif, ${s.jurnal.perlu_perhatian} perlu perhatian)<br>Pembinaan kehadiran: ${s.pembinaan}<br>Proyek P5: ${s.p5}${s.portofolio ? `<br>Karya portofolio: ${s.portofolio}` : ""}${(s.ekskul || []).length ? `<br>Ekstrakurikuler: ${s.ekskul.map((e) => `${esc(e.nama)} (${esc(PREDIKAT_EKSKUL[e.predikat] || e.predikat)})`).join(", ")}` : ""}</td>
      <td>${s.catatan_wali ? esc(s.catatan_wali) : `<span class="strip">Belum ada catatan.</span>`}</td>
    </tr>`).join("")}
  </tbody></table>`;
}

/** Grafik garis rata-rata nilai & kehadiran (SVG sebaris agar pasti tercetak). */
function grafikLintasan(deret) {
  const titik = (deret || []).filter((x) => x.rata !== null || x.kehadiran !== null);
  if (titik.length < 2) return "";
  const L = 640, T = 190, kiri = 34, kanan = 12, atas = 10, bawah = 34;
  const nilai = deret.flatMap((x) => [x.rata, x.kehadiran]).filter((v) => v !== null);
  const min = Math.max(0, Math.floor(Math.min(50, ...nilai) / 10) * 10);
  const x = (i) => kiri + (deret.length === 1 ? 0 : (i * (L - kiri - kanan)) / (deret.length - 1));
  const y = (v) => atas + ((100 - v) * (T - atas - bawah)) / (100 - min);
  const garis = (k, warna, putus) => {
    const p = deret.map((d, i) => (d[k] === null ? null : [x(i), y(d[k])])).filter(Boolean);
    return `<polyline fill="none" stroke="${warna}" stroke-width="2" ${putus ? 'stroke-dasharray="6 4"' : ""} points="${p.map((q) => q.join(",")).join(" ")}"/>`
      + p.map((q) => `<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="${warna}"/>`).join("");
  };
  const kisi = [];
  for (let v = min; v <= 100; v += 10) kisi.push(`<line x1="${kiri}" x2="${L - kanan}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e8f0"/><text x="${kiri - 6}" y="${y(v) + 3}" font-size="9" text-anchor="end" fill="#64748b">${v}</text>`);
  const label = deret.map((d, i) => `<text x="${x(i)}" y="${T - bawah + 14}" font-size="9" text-anchor="middle" fill="#334155">${esc(d.label)}</text><text x="${x(i)}" y="${T - bawah + 26}" font-size="8.5" text-anchor="middle" fill="#64748b">${esc(d.nama_kelas || "")}</text>`).join("");
  return `<div class="bagian grafik"><h2>H. Lintasan nilai &amp; kehadiran</h2>
    <svg viewBox="0 0 ${L} ${T}" role="img" aria-label="Grafik rata-rata nilai dan kehadiran per semester">${kisi.join("")}${garis("rata", "#1e3a8a", false)}${garis("kehadiran", "#047857", true)}${label}</svg>
    <div class="legenda"><span><i style="border-color:#1e3a8a"></i>Rata-rata nilai</span><span><i style="border-color:#047857;border-top-style:dashed"></i>Kehadiran (%)</span></div></div>`;
}

function lampiranKarya(pilih, gambar) {
  if (!pilih.length) return "";
  return `<div class="bagian" style="break-inside:auto"><h2>Lampiran · Portofolio karya</h2><div class="karya">
    ${pilih.map((k, i) => `<div>
      ${k.jenis === "FOTO" ? (gambar[i] ? `<img src="${gambar[i]}" alt="${esc(k.judul)}">` : `<div class="video">Gambar tidak dapat dimuat</div>`) : `<div class="video">Video (lihat di aplikasi)</div>`}
      <div class="jdl">${esc(k.judul)}</div>
      <div class="mt">${esc(KATEGORI[k.kategori]?.label || k.kategori || "")} · ${esc(tgl(k.tanggal))}</div>
      ${k.deskripsi ? `<div class="mt">${esc(k.deskripsi)}</div>` : ""}
    </div>`).join("")}
  </div></div>`;
}

/**
 * Buka jendela cetak Buku Induk. Panggil langsung dari klik (jendela dibuka sebelum data dimuat agar tidak diblokir).
 * `data` = respons GET /siswa/{id}/rekam-jejak.
 */
export async function cetakBukuInduk(data) {
  const s = data.siswa;
  // Kepala sekolah mengesahkan buku induk dengan PIN (stempel + kode); selain itu ruang tanda tangan kosong
  const { w, sek: sekTtd } = await jendelaBertanda(muatSekolah({ ...(data.sekolah || {}), ttdDataUrl: null }),
    { jenis: "BUKU_INDUK", idDokumen: s.id_siswa, judul: `Buku induk ${s.nama_siswa} (No. induk ${s.id_siswa})`, isi: { siswa: s, semester: data.semester } }, siapkanJendela);
  if (!w) return false;
  const [sek, foto, porto] = await Promise.all([
    sekTtd,
    s.foto_url ? dataUrl(`${API_ORIGIN}${s.foto_url}`) : null,
    fetch(`${API_URL}/siswa/${encodeURIComponent(s.id_siswa)}/portofolio`, { headers: { Authorization: `Bearer ${token()}`, Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] })),
  ]);
  const setuju = (porto?.data || []).filter((x) => x.status === "DISETUJUI");
  const pilih = setuju.some((x) => x.unggulan) ? setuju.filter((x) => x.unggulan) : setuju;
  const gambar = await Promise.all(pilih.map((k) => (k.jenis === "FOTO" && k.url ? dataUrl(`${API_ORIGIN}${k.url}`) : null)));

  const semester = [...(data.semester || [])].reverse(); // paling lama lebih dulu
  const kepalaLanjut = `<div class="kepala-lanjut"><span class="nm">${esc(s.nama_siswa)}</span><span class="ket">Buku Induk · No. induk ${esc(s.id_siswa)}${nisnAktif(sek) && s.nisn ? ` · NISN ${esc(s.nisn)}` : ""}</span></div>`;
  const dicetak = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" });
  const kaki = `<div class="kaki"><span>${esc(sek?.nama_sekolah || "")} · Buku Induk Peserta Didik</span><span>Dicetak ${esc(dicetak)}</span></div>`;

  const lembarHasil = `<section class="lembar">${kepalaLanjut}
    <div class="bagian" style="break-inside:auto"><h2>F. Perkembangan hasil belajar</h2>
      ${semester.length ? lajurHasil(semester) : `<p class="strip">Belum ada riwayat semester.</p>`}
      <div class="keterangan">Angka = rata-rata seluruh penilaian mapel pada semester itu (remedial dibatasi KKM bila diatur sekolah). Angka bergaris bawah merah berada di bawah KKM. Nilai akhir resmi mengikuti rapor tiap semester.</div>
    </div>
    ${semester.length ? `<div class="bagian" style="break-inside:auto"><h2>G. Catatan tiap semester</h2>${tabelCatatan(semester)}</div>` : ""}
    ${grafikLintasan(data.lintasan?.deret)}
    ${kaki}
  </section>`;
  const lembarKarya = pilih.length ? `<section class="lembar">${kepalaLanjut}${lampiranKarya(pilih, gambar)}${kaki}</section>` : "";

  const badan = lembarIdentitas(data, sek, foto) + lembarHasil + lembarKarya;
  return tulisJendela(w, `Buku Induk - ${s.nama_siswa}`, GAYA, badan);
}
