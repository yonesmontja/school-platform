"use client";
// Profil kelas di tab Tren Laporan STNKM (kurikulum PBPM: aset Manusia–Budaya–Alam × STES):
// sebaran rata-rata siswa (histogram + kurva kepadatan kernel + kurva normal), profil per suku (hanya suku ≥ 5 siswa,
// aset budaya-alam dari Atlas Papua), penguasaan STES × Aset per siswa dari ketuntasan IKTP, dan bacaan cepat
// untuk tindak lanjut. Semua angka dihitung server (TrenStnkmService::profil).
import { useEffect, useMemo, useState } from "react";
import { ChartCanvas } from "@/components/dashboard/ChartCard";

const angka = (v, d = 1) => (v === null || v === undefined ? "–" : Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }));
const persen = (v) => (v === null || v === undefined ? "–" : `${angka(v, 0)}%`);
const BATAS_PERHATIAN = 60; // persen IKTP tuntas di bawah ini disorot sebagai prioritas penguatan

export function bacaKemencengan(g) {
  if (g === null || g === undefined) return "belum bisa dihitung (siswa terlalu sedikit)";
  if (g < -0.5) return "ekor kiri: sebagian kecil siswa jauh di bawah teman sekelasnya";
  if (g > 0.5) return "ekor kanan: sebagian kecil siswa jauh di atas teman sekelasnya";
  return "cukup simetris di sekitar rata-rata";
}
export function bacaKeruncingan(k) {
  if (k === null || k === undefined) return "belum bisa dihitung";
  if (k > 1) return "memuncak: banyak siswa mengumpul dekat rata-rata";
  if (k < -1) return "mendatar: nilai menyebar, bisa jadi ada dua kelompok kemampuan";
  return "mendekati bentuk normal";
}

function grafikSebaran(s, jurnal) {
  if (!s?.n) return null;
  // Histogram sebagai garis bertangga (bisa berbagi sumbu x linear dengan kurva kepadatan)
  const tangga = s.kelas.map((k) => ({ x: k.dari, y: k.jumlah }));
  if (s.kelas.length) tangga.push({ x: s.kelas[s.kelas.length - 1].sampai, y: s.kelas[s.kelas.length - 1].jumlah });
  return {
    type: "line",
    data: {
      datasets: [
        { label: "Banyak siswa (histogram)", data: tangga, stepped: "before", borderColor: "#5a8dee", backgroundColor: "rgba(90,141,238,.25)", fill: "origin", borderWidth: 2, pointRadius: 0 },
        { label: "Kurva kepadatan kernel", data: s.kde, borderColor: "#1f3b73", borderWidth: 2, pointRadius: 0, tension: 0.3 },
        { label: "Kurva normal (rata-rata & SD sama)", data: s.normal, borderColor: "#868e96", borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: { xAxisKey: "x", yAxisKey: "y" },
      interaction: { mode: "nearest", intersect: false },
      scales: {
        x: { type: "linear", min: jurnal ? -5 : 0, max: jurnal ? 5 : 100, title: { display: true, text: jurnal ? "Rata-rata skor jurnal" : "Rata-rata poin STNKM" } },
        y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "Siswa" } },
      },
      plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { title: (it) => `Nilai ${angka(it[0]?.parsed?.x)}` } } },
    },
  };
}

function Kotak({ label, nilai, ket }) {
  return (
    <div className="border rounded px-2 py-1">
      <div className="text-muted" style={{ fontSize: ".75rem" }}>{label}</div>
      <div className="fw-semibold">{nilai}</div>
      {ket && <div className="text-muted" style={{ fontSize: ".72rem" }}>{ket}</div>}
    </div>
  );
}

function SelPenguasaan({ x }) {
  if (!x) return <td className="text-center text-muted">–</td>;
  const rendah = x.persen !== null && x.persen < BATAS_PERHATIAN;
  return (
    <td className={`text-center ${rendah ? "text-danger fw-semibold" : ""}`} title={`${x.tuntas} dari ${x.dinilai} IKTP tuntas · rata-rata ${angka(x.rata)}`}>
      {persen(x.persen)}<div className="text-muted fw-normal" style={{ fontSize: ".7rem" }}>{x.tuntas}/{x.dinilai}</div>
    </td>
  );
}

/** Bacaan cepat (aturan tetap, tanpa AI) untuk tindak lanjut. */
export function bacaanCepat(tren, profil, labelStatus) {
  const butir = [];
  if (!tren || !profil) return butir;
  const turun = tren.siswa.filter((s) => s.status === "turun");
  if (turun.length) butir.push({ ikon: "bi-arrow-down-right", teks: `${turun.length} siswa ${labelStatus("turun").toLowerCase()} menurut ${tren.metode.nama}: ${turun.map((s) => s.nama_siswa).join(", ")}. Periksa dimensi S–M yang turun di tabel, lalu rencanakan pendampingan atau remedial pada IKTP terkait.` });
  const kurang = tren.siswa.filter((s) => s.status === "kurang").length;
  if (kurang) butir.push({ ikon: "bi-hourglass-split", teks: `${kurang} siswa belum punya cukup hari penilaian (minimal ${tren.metode.min_titik}); tambah penilaian formatif rutin agar tren bisa dibaca.` });
  const s = profil.sebaran;
  if (s?.kemencengan !== null && s?.kemencengan < -0.5) butir.push({ ikon: "bi-people", teks: `Sebaran rata-rata kelas berekor kiri (kemencengan ${angka(s.kemencengan, 2)}): kelompokkan siswa di kelas terbawah histogram untuk pembelajaran terdiferensiasi.` });
  if (s?.keruncingan !== null && s?.keruncingan < -1) butir.push({ ikon: "bi-distribute-horizontal", teks: "Sebaran mendatar: kemungkinan ada dua kelompok kemampuan; pertimbangkan tutor sebaya antar kelompok." });
  const kode = { ...(profil.stes.kode?.stes || {}), ...(profil.stes.kode?.aset || {}) };
  const lemah = Object.entries(profil.stes.kelas || {}).filter(([, x]) => x.persen !== null && x.persen < BATAS_PERHATIAN);
  if (lemah.length) butir.push({ ikon: "bi-diagram-3", teks: `Ketuntasan IKTP rendah pada ${lemah.map(([k, x]) => `${kode[k]} (${persen(x.persen)})`).join(", ")}: perkuat lewat materi berikutnya yang bertanda sama di Peta Tema, dengan konteks aset setempat.` });
  const kosong = Object.entries(profil.stes.kelas || {}).filter(([, x]) => x.materi === 0).map(([k]) => kode[k]);
  if (kosong.length && profil.stes.ditandai > 0) butir.push({ ikon: "bi-plus-square-dotted", teks: `Belum ada materi bertanda ${kosong.join(", ")} di semester ini: tandai atau rancang materi di STES × Aset agar keseimbangan aset + STES terjaga.` });
  if (profil.stes.ditandai === 0) butir.push({ ikon: "bi-tags", teks: "Belum ada materi bertanda STES × Aset di kelas ini, sehingga penguasaan STES belum bisa diukur. Tandai materi di menu STES × Aset." });
  for (const g of profil.suku?.kelompok || []) {
    if (g.aset_atlas?.length) butir.push({ ikon: "bi-map", teks: `Kelompok ${g.nama} (${g.jumlah} siswa): pakai aset ${g.aset_atlas.map((a) => a.wilayah).join(", ")} dari Atlas Papua sebagai konteks materi sains dan kewirausahaan.` });
  }
  return butir;
}

export default function ProfilTren({ q, tren, labelStatus, api }) {
  const [profil, setProfil] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState("");
  const jurnal = tren?.sumber === "JURNAL";

  useEffect(() => {
    let batal = false;
    setMemuat(true); setGalat("");
    api(`/laporan/stnkm/tren/profil?${q}`)
      .then((r) => { if (!batal) setProfil(r.data); })
      .catch((e) => { if (!batal) setGalat(e.message); })
      .finally(() => { if (!batal) setMemuat(false); });
    return () => { batal = true; };
  }, [q, api]);

  const config = useMemo(() => grafikSebaran(profil?.sebaran, jurnal), [profil, jurnal]);
  const butir = useMemo(() => bacaanCepat(tren, profil, labelStatus), [tren, profil, labelStatus]);

  if (memuat && !profil) return <div className="card shadow-sm mb-3"><div className="card-body text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyusun profil kelas...</div></div>;
  if (galat) return <div className="alert alert-warning small">{galat}</div>;
  if (!profil) return null;
  const s = profil.sebaran;
  const kodeStes = Object.entries(profil.stes.kode.stes);
  const kodeAset = Object.entries(profil.stes.kode.aset);
  const semua = [...kodeStes, ...kodeAset];

  return (
    <div data-profil-tren>
      <h2 className="h6 fw-semibold mt-2 mb-2"><i className="bi bi-person-lines-fill me-1" aria-hidden="true"></i>Profil kelas: sebaran, suku, dan penguasaan STES × Aset</h2>

      {butir.length > 0 && (
        <div className="card shadow-sm mb-3 border-start border-4 border-primary" data-bacaan-cepat>
          <div className="card-body py-2 small">
            <div className="fw-semibold mb-1">Bacaan cepat untuk tindak lanjut</div>
            <ul className="list-unstyled mb-0">
              {butir.map((b, i) => <li key={i} className="mb-1"><i className={`bi ${b.ikon} me-2 text-primary`} aria-hidden="true"></i>{b.teks}</li>)}
            </ul>
          </div>
        </div>
      )}

      <div className="row g-3">
        <div className="col-xl-6">
          <div className="card shadow-sm h-100" data-sebaran>
            <div className="card-header bg-white fw-semibold small">Sebaran nilai kelas <span className="text-muted fw-normal">· {s.dasar}</span></div>
            <div className="card-body">
              {s.n ? (
                <>
                  <ChartCanvas config={config} height={240} />
                  <div className="d-flex flex-wrap gap-2 small mt-2">
                    <Kotak label="Siswa" nilai={s.n} />
                    <Kotak label="Rata-rata" nilai={angka(s.rata)} />
                    <Kotak label="Simpangan baku" nilai={angka(s.sd)} />
                    <Kotak label="Median (Q1–Q3)" nilai={`${angka(s.median)} (${angka(s.q1)}–${angka(s.q3)})`} />
                    <Kotak label="Kemencengan" nilai={angka(s.kemencengan, 2)} />
                    <Kotak label="Keruncingan" nilai={angka(s.keruncingan, 2)} />
                    <Kotak label="Jarque-Bera p" nilai={angka(s.p_jb, 3)} ket={s.n < 30 ? "lemah untuk n < 30" : null} />
                  </div>
                  <div className="text-muted small mt-2">Bentuk sebaran: {bacaKemencengan(s.kemencengan)}; {bacaKeruncingan(s.keruncingan)}.</div>
                </>
              ) : <div className="text-muted small">Belum ada nilai di kelas ini.</div>}
            </div>
          </div>
        </div>

        <div className="col-xl-6">
          <div className="card shadow-sm h-100" data-profil-suku>
            <div className="card-header bg-white fw-semibold small">Profil per suku <span className="text-muted fw-normal">· aset manusia–budaya–alam</span></div>
            <div className="card-body small">
              {profil.suku.kelompok.length ? profil.suku.kelompok.map((g) => (
                <div key={g.nama} className="border rounded p-2 mb-2" data-kelompok-suku>
                  <div className="d-flex flex-wrap justify-content-between gap-2">
                    <span className="fw-semibold">{g.nama}</span>
                    <span className="text-muted">{g.jumlah} siswa</span>
                  </div>
                  <div className="d-flex flex-wrap gap-3 mt-1">
                    <span>Rata-rata <strong>{angka(g.rata)}</strong></span>
                    <span>Laju median <strong>{g.laju_median === null ? "–" : `${g.laju_median > 0 ? "+" : ""}${angka(g.laju_median)}/bln`}</strong></span>
                    <span className="text-muted">naik {g.naik} · turun {g.turun} · stabil {g.stabil} · kurang {g.kurang}</span>
                  </div>
                  <div className="d-flex flex-wrap gap-2 mt-1 text-muted">
                    {semua.map(([k, l]) => <span key={k}>{l} {persen(g.penguasaan[k])}</span>)}
                  </div>
                  {g.aset_atlas?.length > 0 && (
                    <div className="mt-1">
                      {g.aset_atlas.map((a) => (
                        <div key={a.kode}><i className="bi bi-geo-alt me-1 text-primary" aria-hidden="true"></i><a href={`/dashboard/atlas-papua?kode=${encodeURIComponent(a.kode)}`}>{a.wilayah}</a>{a.potensi_alam ? `: ${a.potensi_alam}` : ""}</div>
                      ))}
                    </div>
                  )}
                </div>
              )) : <div className="text-muted">Belum ada suku dengan minimal {profil.suku.min_siswa} siswa di kelas ini.</div>}
              <div className="text-muted mt-2">Hanya suku dengan minimal {profil.suku.min_siswa} siswa yang ditampilkan agar tidak menunjuk anak tertentu{profil.suku.disembunyikan ? `; ${profil.suku.disembunyikan} siswa lain tidak dikelompokkan` : ""}. Profil dipakai untuk merancang dukungan berbasis aset, bukan untuk membandingkan suku.</div>
            </div>
          </div>
        </div>
      </div>

      <div className="card shadow-sm my-3" data-penguasaan-stes>
        <div className="card-header bg-white fw-semibold small d-flex flex-wrap justify-content-between gap-2">
          <span>Penguasaan STES × Aset per siswa <span className="text-muted fw-normal">· persen IKTP tuntas (≥ KKM) pada materi bertanda</span></span>
          <span className="text-muted fw-normal">{profil.stes.ditandai} dari {profil.stes.materi} materi bertanda</span>
        </div>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0 small">
            <thead className="table-light">
              <tr>
                <th scope="col" rowSpan={2}>Siswa</th>
                <th scope="colgroup" colSpan={kodeStes.length} className="text-center">STES</th>
                <th scope="colgroup" colSpan={kodeAset.length} className="text-center">Aset</th>
              </tr>
              <tr>{semua.map(([k, l]) => <th key={k} scope="col" className="text-center">{l}</th>)}</tr>
            </thead>
            <tbody>
              <tr className="table-light fw-semibold">
                <th scope="row">Kelas</th>
                {semua.map(([k]) => <SelPenguasaan key={k} x={profil.stes.kelas[k]?.dinilai ? profil.stes.kelas[k] : null} />)}
              </tr>
              {tren.siswa.map((sw) => (
                <tr key={sw.id_siswa}>
                  <th scope="row" className="fw-normal">{sw.nama_siswa}</th>
                  {semua.map(([k]) => <SelPenguasaan key={k} x={profil.stes.siswa[sw.id_siswa]?.[k]} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-footer bg-white small text-muted">Merah = di bawah {BATAS_PERHATIAN}% IKTP tuntas. Penanda materi mengikuti STES × Aset (penanda materi sendiri, atau warisan cabang Peta Tema). Arahkan kursor ke sel untuk melihat rata-rata nilai IKTP.</div>
      </div>
    </div>
  );
}
