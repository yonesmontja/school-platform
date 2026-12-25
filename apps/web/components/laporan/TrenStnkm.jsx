"use client";
// Tab Tren Laporan STNKM: tren per siswa & kelas dari server (kemiringan Theil-Sen + uji Mann-Kendall),
// ringkasan AI atas angka tren (siswa disamarkan Siswa-NN di server), dan catatan analisis yang disimpan.
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { ChartCanvas } from "@/components/dashboard/ChartCard";
import Pengisi from "@/components/dashboard/Pengisi";
import { API_URL } from "@/app/lib/config";
import { DIMENSI } from "./stnkmHitung";

export const STATUS_TREN = {
  naik: { label: "Naik nyata", ikon: "bi-arrow-up-right", warna: "success" },
  turun: { label: "Turun nyata", ikon: "bi-arrow-down-right", warna: "danger" },
  stabil: { label: "Tidak ada tren nyata", ikon: "bi-dash-lg", warna: "secondary" },
  kurang: { label: "Data belum cukup", ikon: "bi-hourglass-split", warna: "light" },
};
const MODE_AI = ["GEMINI", "CLAUDE", "QWEN", "DEEPSEEK", "OPENKEY"];
const labelMode = (m) => (m === "OPENKEY" ? "OpenAI" : m.charAt(0) + m.slice(1).toLowerCase());
const angka = (v, d = 1) => (v === null || v === undefined ? "–" : Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }));
const laju = (v) => (v === null || v === undefined ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${angka(Math.abs(v))}`);
const nilaiP = (p) => (p === null || p === undefined ? "–" : p < 0.001 ? "< 0,001" : angka(p, 3));
const hari = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000;
const tgl = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

async function api(path, opts = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}`, ...opts.headers },
  });
  if (res.status === 401) { window.location.href = "/login"; throw new Error("Sesi berakhir."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors && Object.values(data.errors)[0]?.[0]) || data.message || "Terjadi kesalahan pada server.");
  return data;
}

export function LencanaTren({ status, kecil = false }) {
  const s = STATUS_TREN[status] || STATUS_TREN.kurang;
  return (
    <span className={`badge text-bg-${s.warna} ${kecil ? "" : "fw-semibold"}`} data-status-tren={status}>
      <i className={`bi ${s.ikon} me-1`} aria-hidden="true"></i>{s.label}
    </span>
  );
}

/** Grafik titik harian + garis Theil-Sen. */
function grafik(seri, judul, skalaJurnal) {
  if (!seri?.titik?.length) return null;
  const garis = seri.laju_bulan !== null && seri.dari
    ? seri.titik.map((t) => Math.round((seri.awal + (seri.laju_bulan / 30) * hari(seri.dari, t.tanggal)) * 100) / 100)
    : null;
  return {
    type: "line",
    data: {
      labels: seri.titik.map((t) => tgl(t.tanggal)),
      datasets: [
        { label: judul, data: seri.titik.map((t) => t.nilai), borderColor: "#0d6efd", backgroundColor: "#0d6efd", borderWidth: 2, pointRadius: 4, tension: 0 },
        ...(garis ? [{ label: "Garis tren (Theil-Sen)", data: garis, borderColor: "#6c757d", borderDash: [6, 4], borderWidth: 2, pointRadius: 0 }] : []),
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      scales: { y: skalaJurnal ? { min: -5, max: 5, title: { display: true, text: "Skor jurnal" } } : { suggestedMin: 0, suggestedMax: 100, title: { display: true, text: "Poin" } } },
      plugins: { legend: { position: "bottom" } },
    },
  };
}

function KartuTren({ seri, judul, skalaJurnal }) {
  const config = useMemo(() => grafik(seri, judul, skalaJurnal), [seri, judul, skalaJurnal]);
  return (
    <div className="card shadow-sm mb-3" data-kartu-tren>
      <div className="card-header bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
        <span className="fw-semibold small">{judul}</span>
        <LencanaTren status={seri.status} />
      </div>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-4 small mb-2">
          <div><div className="text-muted">Laju per bulan</div><div className="fs-5 fw-semibold">{laju(seri.laju_bulan)}</div></div>
          <div><div className="text-muted">Rata-rata</div><div className="fs-5 fw-semibold">{angka(seri.rata)}</div></div>
          <div><div className="text-muted">Hari penilaian</div><div className="fs-5 fw-semibold">{seri.n}</div></div>
          <div><div className="text-muted">Nilai p (Mann-Kendall)</div><div className="fs-5 fw-semibold">{nilaiP(seri.p)}</div></div>
        </div>
        {config ? <ChartCanvas config={config} height={260} /> : <div className="text-muted small">Belum ada titik data.</div>}
      </div>
    </div>
  );
}

function HasilAi({ isi }) {
  return (
    <div className="small" data-hasil-ai>
      <p className="mb-2">{isi.ringkasan}</p>
      {isi.sorotan?.length > 0 && (<><div className="fw-semibold">Sorotan</div><ul className="mb-2">{isi.sorotan.map((s, i) => <li key={i}>{s}</li>)}</ul></>)}
      {isi.saran?.length > 0 && (<><div className="fw-semibold">Saran tindak lanjut</div><ul className="mb-2">{isi.saran.map((s, i) => <li key={i}>{s}</li>)}</ul></>)}
      {isi.keterbatasan && <div className="text-muted fst-italic">{isi.keterbatasan}</div>}
    </div>
  );
}

export default function TrenStnkm({ idKelas, idPeriode }) {
  const [sumber, setSumber] = useState("AKADEMIK");
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [pilih, setPilih] = useState(null); // id_siswa yang grafiknya ditampilkan
  const [mode, setMode] = useState("GEMINI");
  const [sibukAi, setSibukAi] = useState(false);
  const [hasilAi, setHasilAi] = useState(null); // {isi, angka, id_siswa}
  const [catatan, setCatatan] = useState([]);
  const [saring, setSaring] = useState("");
  const jurnal = sumber === "JURNAL";
  const q = useMemo(() => new URLSearchParams({ id_kelas: idKelas, id_periode: idPeriode, sumber }).toString(), [idKelas, idPeriode, sumber]);

  const muatCatatan = useCallback(async () => {
    try { setCatatan((await api(`/laporan/stnkm/tren/catatan?${q}`)).data || []); } catch { setCatatan([]); }
  }, [q]);

  useEffect(() => {
    let batal = false;
    setMemuat(true); setHasilAi(null);
    api(`/laporan/stnkm/tren?${q}`)
      .then((r) => { if (!batal) setData(r.data); })
      .catch((e) => { if (!batal) Swal.fire("Gagal", e.message, "error"); })
      .finally(() => { if (!batal) setMemuat(false); });
    muatCatatan();
    return () => { batal = true; };
  }, [q, muatCatatan]);

  const siswaPilih = data?.siswa.find((s) => s.id_siswa === pilih) || null;
  const daftar = (data?.siswa || []).filter((s) => !saring || s.status === saring);

  const analisis = async (idSiswa = null) => {
    setSibukAi(true);
    try {
      const r = await api("/laporan/stnkm/tren/analisis", { method: "POST", body: JSON.stringify({ id_kelas: idKelas, id_periode: idPeriode, sumber, ai_mode: mode, id_siswa: idSiswa }) });
      setHasilAi({ ...r.data, id_siswa: idSiswa });
    } catch (e) { Swal.fire("Analisis AI", e.message, "warning"); }
    finally { setSibukAi(false); }
  };

  const simpan = async () => {
    try {
      await api("/laporan/stnkm/tren/catatan", { method: "POST", body: JSON.stringify({ id_kelas: idKelas, id_periode: idPeriode, sumber, ai_mode: mode, id_siswa: hasilAi.id_siswa, isi: hasilAi.isi, angka: hasilAi.angka }) });
      setHasilAi(null);
      Swal.fire({ icon: "success", title: "Catatan disimpan", timer: 1400, showConfirmButton: false });
      muatCatatan();
    } catch (e) { Swal.fire("Gagal menyimpan", e.message, "error"); }
  };

  const hapus = async (c) => {
    const ok = await Swal.fire({ icon: "warning", title: "Hapus catatan ini?", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { await api(`/laporan/stnkm/tren/catatan/${c.id}`, { method: "DELETE" }); muatCatatan(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  if (memuat || !data) {
    return <div className="card shadow-sm"><div className="card-body text-center py-5 text-muted"><div className="spinner-border text-primary mb-2"></div><div>Menghitung tren...</div></div></div>;
  }
  const r = data.ringkas;

  return (
    <div data-tab-tren>
      <div className="card shadow-sm mb-3">
        <div className="card-body py-3 d-flex flex-wrap gap-3 align-items-end">
          <div>
            <label className="form-label fw-semibold small mb-1 d-block">Sumber</label>
            <div className="btn-group" role="group" aria-label="Sumber tren" data-sumber-tren>
              {[["AKADEMIK", "Akademik (0–100)", "bi-mortarboard"], ["JURNAL", "Jurnal (−5..+5)", "bi-journal-text"]].map(([v, l, ik]) => (
                <button key={v} type="button" aria-pressed={sumber === v} className={`btn btn-sm ${sumber === v ? "btn-primary" : "btn-outline-primary"}`} onClick={() => { setSumber(v); setPilih(null); }}>
                  <i className={`bi ${ik} me-1`} aria-hidden="true"></i>{l}
                </button>
              ))}
            </div>
          </div>
          <div className="d-flex flex-wrap gap-2 align-items-center ms-lg-auto" data-ai-tren>
            <label className="visually-hidden" htmlFor="tren-ai-mode">Penyedia AI</label>
            <select id="tren-ai-mode" className="form-select form-select-sm w-auto" value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODE_AI.map((m) => <option key={m} value={m}>{labelMode(m)}</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-outline-primary" disabled={sibukAi} onClick={() => analisis(siswaPilih?.id_siswa || null)} data-analisis-ai>
              {sibukAi ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-stars me-1" aria-hidden="true"></i>}
              Analisis AI {siswaPilih ? siswaPilih.nama_siswa : "kelas"}
            </button>
          </div>
        </div>
      </div>

      {hasilAi && (
        <div className="card border-primary shadow-sm mb-3" data-panel-ai>
          <div className="card-header bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span className="fw-semibold small"><i className="bi bi-stars me-1" aria-hidden="true"></i>Analisis AI · {hasilAi.id_siswa ? data.siswa.find((s) => s.id_siswa === hasilAi.id_siswa)?.nama_siswa : `Kelas ${data.kelas?.nama_kelas || ""}`}</span>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={simpan} data-simpan-ai><i className="bi bi-save me-1" aria-hidden="true"></i>Simpan sebagai catatan</button>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setHasilAi(null)}>Tutup</button>
            </div>
          </div>
          <div className="card-body">
            <HasilAi isi={hasilAi.isi} />
            <div className="text-muted small mt-2 border-top pt-2">AI hanya membaca angka tren di bawah, dengan nama siswa diganti kode. Periksa sebelum dipakai.</div>
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3" data-ringkas-tren>
        {[["", "Semua", data.siswa.length], ["naik", STATUS_TREN.naik.label, r.naik], ["turun", STATUS_TREN.turun.label, r.turun], ["stabil", STATUS_TREN.stabil.label, r.stabil], ["kurang", STATUS_TREN.kurang.label, r.kurang]].map(([v, l, n]) => (
          <button key={v || "semua"} type="button" aria-pressed={saring === v} onClick={() => setSaring(v)}
            className={`btn btn-sm ${saring === v ? "btn-dark" : "btn-outline-secondary"}`} data-saring-tren={v || "semua"}>
            {v && <i className={`bi ${STATUS_TREN[v].ikon} me-1`} aria-hidden="true"></i>}{l} <span className="badge text-bg-light ms-1">{n}</span>
          </button>
        ))}
      </div>

      <div className="row g-3">
        <div className="col-xl-5">
          {siswaPilih ? (
            <>
              <button type="button" className="btn btn-link btn-sm px-0 mb-1" onClick={() => setPilih(null)}><i className="bi bi-arrow-left me-1" aria-hidden="true"></i>Kembali ke tren kelas</button>
              <KartuTren seri={siswaPilih} judul={`Tren ${siswaPilih.nama_siswa}`} skalaJurnal={jurnal} />
            </>
          ) : (
            <KartuTren seri={data.kelas_tren} judul={`Tren rata-rata kelas ${data.kelas?.nama_kelas || ""}`} skalaJurnal={jurnal} />
          )}
          <div className="card shadow-sm mb-3"><div className="card-body small text-muted" data-cara-baca>
            <div className="fw-semibold text-body mb-1"><i className="bi bi-info-circle me-1" aria-hidden="true"></i>Cara membaca</div>
            Satu titik = rata-rata dimensi S–M yang terisi pada satu hari penilaian. <strong>Laju per bulan</strong> memakai kemiringan Theil-Sen
            (median kemiringan semua pasangan titik), sehingga satu nilai ekstrem tidak membalik arahnya. <strong>Naik/turun nyata</strong> bila uji
            Mann-Kendall memberi p &lt; {angka(data.metode.alfa, 2)}; tren dihitung bila ada minimal {data.metode.min_titik} hari penilaian.
            Tren yang turun nyata juga muncul di Peringatan Dini.
          </div></div>
        </div>
        <div className="col-xl-7">
          <div className="card shadow-sm mb-3">
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" data-tabel-tren>
                <thead className="table-light">
                  <tr>
                    <th scope="col">Siswa</th>
                    <th scope="col" className="text-end">Hari</th>
                    <th scope="col" className="text-end">Rata</th>
                    <th scope="col" className="text-end">Laju/bln</th>
                    <th scope="col" className="text-end">p</th>
                    <th scope="col">Status</th>
                    <th scope="col" title="Arah tren per dimensi">S T N K M</th>
                  </tr>
                </thead>
                <tbody>
                  {daftar.map((s) => (
                    <tr key={s.id_siswa} className={pilih === s.id_siswa ? "table-primary" : ""}>
                      <td>
                        <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={() => setPilih(s.id_siswa)} data-pilih-siswa={s.id_siswa}>{s.nama_siswa}</button>
                      </td>
                      <td className="text-end">{s.n}</td>
                      <td className="text-end">{angka(s.rata)}</td>
                      <td className="text-end">{laju(s.laju_bulan)}</td>
                      <td className="text-end">{nilaiP(s.p)}</td>
                      <td><LencanaTren status={s.status} kecil /></td>
                      <td className="text-nowrap">
                        {DIMENSI.map((d) => {
                          const x = s.dimensi?.[d.key];
                          const st = STATUS_TREN[x?.status] || STATUS_TREN.kurang;
                          return (
                            <span key={d.key} className={`me-1 ${x?.status === "naik" ? "text-success" : x?.status === "turun" ? "text-danger" : "text-muted"}`}
                              title={`${d.label}: ${st.label}${x?.laju_bulan !== null && x?.laju_bulan !== undefined ? `, ${laju(x.laju_bulan)}/bln, p ${nilaiP(x.p)}` : ""}`}>
                              {d.key}<i className={`bi ${st.ikon}`} aria-hidden="true"></i>
                            </span>
                          );
                        })}
                      </td>
                    </tr>
                  ))}
                  {!daftar.length && <tr><td colSpan={7} className="text-center text-muted py-3">Tidak ada siswa dengan status ini.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card shadow-sm" data-catatan-tren>
            <div className="card-header bg-white fw-semibold small"><i className="bi bi-journal-bookmark me-1" aria-hidden="true"></i>Catatan analisis tersimpan</div>
            <div className="list-group list-group-flush">
              {catatan.map((c) => (
                <div key={c.id} className="list-group-item">
                  <div className="d-flex flex-wrap justify-content-between gap-2 mb-1 small">
                    <span className="fw-semibold">{c.siswa?.nama_siswa || "Kelas"} · {c.sumber === "JURNAL" ? "Jurnal" : "Akademik"}</span>
                    <span className="text-muted d-flex align-items-center gap-2">
                      {new Date(c.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
                      <Pengisi pengisi={c.pembuat?.name} sebaris />
                      <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => hapus(c)} aria-label="Hapus catatan"><i className="bi bi-trash" aria-hidden="true"></i></button>
                    </span>
                  </div>
                  <HasilAi isi={c.isi} />
                </div>
              ))}
              {!catatan.length && <div className="list-group-item small text-muted">Belum ada catatan. Tekan Analisis AI, lalu Simpan sebagai catatan.</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
