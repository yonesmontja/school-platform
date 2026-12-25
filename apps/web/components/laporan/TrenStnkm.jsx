"use client";
// Tab Tren Laporan STNKM: tren per siswa & kelas dari server dengan metode pilihan guru (Theil-Sen + Mann-Kendall
// bawaan, regresi OLS derajat 1/2, LOESS, EWMA, Holt), profil kelas (sebaran, suku, STES × Aset), ringkasan AI atas
// angka metode yang dipilih (siswa disamarkan Siswa-NN di server), dan catatan analisis yang disimpan.
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { ChartCanvas } from "@/components/dashboard/ChartCard";
import Pengisi from "@/components/dashboard/Pengisi";
import { API_URL } from "@/app/lib/config";
import { DIMENSI } from "./stnkmHitung";
import ProfilTren from "./ProfilTren";

export const STATUS_TREN = {
  naik: { label: "Naik nyata", ikon: "bi-arrow-up-right", warna: "success" },
  turun: { label: "Turun nyata", ikon: "bi-arrow-down-right", warna: "danger" },
  stabil: { label: "Tidak ada tren nyata", ikon: "bi-dash-lg", warna: "secondary" },
  kurang: { label: "Data belum cukup", ikon: "bi-hourglass-split", warna: "light" },
};
// Label status menurut metode: hanya Theil-Sen & OLS memakai uji signifikansi ("nyata")
const LABEL_STATUS = {
  THEIL_SEN: { naik: "Naik nyata", turun: "Turun nyata", stabil: "Tidak ada tren nyata" },
  OLS: { naik: "Naik nyata", turun: "Turun nyata", stabil: "Tidak ada tren nyata" },
  LOESS: { naik: "Pola naik", turun: "Pola turun", stabil: "Pola datar" },
  EWMA: { naik: "Bergeser naik", turun: "Bergeser turun", stabil: "Dalam batas kebiasaan" },
  HOLT: { naik: "Diperkirakan naik", turun: "Diperkirakan turun", stabil: "Diperkirakan tetap" },
};
export const labelStatusMetode = (metode) => (status) => LABEL_STATUS[metode]?.[status] || STATUS_TREN[status]?.label || STATUS_TREN.kurang.label;
const METODE_SINGKAT = { THEIL_SEN: "Theil-Sen + MK", OLS: "Regresi OLS", LOESS: "LOESS", EWMA: "EWMA", HOLT: "Holt" };
const MODE_AI = ["GEMINI", "CLAUDE", "QWEN", "DEEPSEEK", "OPENKEY"];
const labelMode = (m) => (m === "OPENKEY" ? "OpenAI" : m.charAt(0) + m.slice(1).toLowerCase());
const angka = (v, d = 1) => (v === null || v === undefined ? "–" : Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }));
const laju = (v) => (v === null || v === undefined ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${angka(Math.abs(v))}`);
const nilaiP = (p) => (p === null || p === undefined ? "–" : p < 0.001 ? "< 0,001" : angka(p, 3));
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

export function LencanaTren({ status, kecil = false, label }) {
  const s = STATUS_TREN[status] || STATUS_TREN.kurang;
  return (
    <span className={`badge text-bg-${s.warna} ${kecil ? "" : "fw-semibold"}`} data-status-tren={status}>
      <i className={`bi ${s.ikon} me-1`} aria-hidden="true"></i>{label || s.label}
    </span>
  );
}

const NAMA_KURVA = { THEIL_SEN: "Garis tren Theil-Sen", OLS: "Garis regresi OLS", LOESS: "Kurva LOESS", EWMA: "Nilai EWMA", HOLT: "Level Holt" };

/** Grafik titik harian + kurva metode (garis/kurva, pita batas kendali EWMA, prakiraan Holt). */
function grafik(seri, judul, skalaJurnal, metode, derajat) {
  if (!seri?.titik?.length) return null;
  const kurva = seri.kurva?.length ? seri.kurva : null;
  const prak = seri.prakiraan || null;
  const labels = [...seri.titik.map((t) => tgl(t.tanggal)), ...(prak ? [`${tgl(prak.tanggal)} (prakiraan)`] : [])];
  const pad = (arr) => (prak ? [...arr, null] : arr);
  const namaKurva = metode === "OLS" && derajat === 2 ? "Kurva regresi kuadratik" : NAMA_KURVA[metode];
  const datasets = [
    { label: judul, data: pad(seri.titik.map((t) => t.nilai)), borderColor: "#0d6efd", backgroundColor: "#0d6efd", borderWidth: metode === "EWMA" ? 1 : 2, pointRadius: 4, tension: 0, order: 1 },
  ];
  if (kurva && metode === "EWMA") {
    datasets.push(
      { label: "Batas bawah", data: kurva.map((k) => k.bawah), borderColor: "#adb5bd", borderWidth: 1, pointRadius: 0, fill: false, order: 3 },
      { label: "Batas kendali (3σ)", data: kurva.map((k) => k.atas), borderColor: "#adb5bd", borderWidth: 1, pointRadius: 0, backgroundColor: "rgba(173,181,189,.18)", fill: "-1", order: 3 },
      { label: namaKurva, data: kurva.map((k) => k.nilai), borderColor: "#d63384", borderWidth: 2, pointRadius: 2, tension: 0, order: 2 },
    );
  } else if (kurva) {
    datasets.push({ label: namaKurva, data: pad(kurva.map((k) => k.nilai)), borderColor: "#495057", borderDash: metode === "THEIL_SEN" || metode === "OLS" ? [6, 4] : [], borderWidth: 2, pointRadius: 0, tension: metode === "LOESS" ? 0.35 : 0, order: 2 });
  }
  if (prak && kurva) {
    const n = seri.titik.length;
    const garis = Array(n + 1).fill(null); garis[n - 1] = kurva[n - 1].nilai; garis[n] = prak.nilai;
    const bawah = Array(n + 1).fill(null); bawah[n - 1] = kurva[n - 1].nilai; bawah[n] = prak.bawah;
    const atas = Array(n + 1).fill(null); atas[n - 1] = kurva[n - 1].nilai; atas[n] = prak.atas;
    datasets.push(
      { label: "Batas bawah prakiraan", data: bawah, borderColor: "rgba(253,126,20,.5)", borderWidth: 1, pointRadius: 0, fill: false, spanGaps: true, order: 3 },
      { label: "Selang prediksi 95%", data: atas, borderColor: "rgba(253,126,20,.5)", borderWidth: 1, pointRadius: 0, backgroundColor: "rgba(253,126,20,.15)", fill: "-1", spanGaps: true, order: 3 },
      { label: "Prakiraan 30 hari", data: garis, borderColor: "#fd7e14", borderDash: [4, 4], borderWidth: 2, pointRadius: [0], pointStyle: "rectRot", spanGaps: true, order: 2 },
    );
  }
  return {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      scales: { y: skalaJurnal ? { min: -5, max: 5, title: { display: true, text: "Skor jurnal" } } : { suggestedMin: 0, suggestedMax: 100, title: { display: true, text: "Poin" } } },
      plugins: { legend: { position: "bottom", labels: { filter: (l) => !String(l.text).startsWith("Batas bawah") } } },
    },
  };
}

/** Angka utama per metode: [label, nilai, keterangan?]. */
function angkaMetode(seri, metode) {
  const r = seri.rinci || {};
  const umum = [["Rata-rata", angka(seri.rata)], ["Hari penilaian", seri.n]];
  if (seri.status === "kurang") return [...umum, ["Butuh minimal", `${r.min_titik ?? "–"} hari`]];
  switch (metode) {
    case "OLS":
      return r.derajat === 2
        ? [["Laju saat ini", laju(seri.laju_bulan), "per bulan, di titik terakhir"], ["Bentuk", r.bentuk], ["R² (disesuaikan)", `${angka(r.r2, 2)} (${angka(r.r2_suai, 2)})`],
          ["p model (uji F)", nilaiP(seri.p)], ["p lengkung", nilaiP(r.p_kuadrat), r.lengkung_bermakna ? "lengkung bermakna" : "lengkung tidak bermakna, cukup derajat 1"], ...umum]
        : [["Laju per bulan", laju(seri.laju_bulan), `selang 95%: ${laju(r.ci_bawah)} s.d. ${laju(r.ci_atas)}`], ["R²", angka(r.r2, 2)], ["Nilai p (uji t)", nilaiP(seri.p)], ...umum];
    case "LOESS":
      return [["Laju saat ini", laju(seri.laju_bulan), "per bulan, di titik terakhir"], ["Bentuk", r.bentuk], ["Perubahan awal→akhir", laju(r.perubahan), `simpangan sisa ${angka(r.sd_sisa)}`], ...umum];
    case "EWMA":
      return [["EWMA terakhir", angka(r.ewma_akhir)], ["Kebiasaan awal", angka(r.target), `${r.fase_awal} hari pertama`], ["Batas kendali", `${angka(r.batas_bawah)} – ${angka(r.batas_atas)}`],
        ["Sinyal", r.sinyal ?? 0, r.sinyal_pertama ? `pertama ${tgl(r.sinyal_pertama)}` : "belum ada"], ...umum];
    case "HOLT":
      return [["Tren terkini", laju(seri.laju_bulan), "per bulan"], ["Prakiraan 30 hari", angka(r.prakiraan), `selang 95%: ${angka(r.prakiraan_bawah)} – ${angka(r.prakiraan_atas)}`],
        ["Galat (RMSE)", angka(r.rmse), `α ${angka(r.alfa)} · β ${angka(r.beta, 2)}`], ...umum];
    default:
      return [["Laju per bulan", laju(seri.laju_bulan)], ["Nilai p (Mann-Kendall)", nilaiP(seri.p)], ["τ Kendall", angka(r.tau, 2)], ...umum];
  }
}

function KartuTren({ seri, judul, skalaJurnal, metode, derajat, labelStatus }) {
  const config = useMemo(() => grafik(seri, judul, skalaJurnal, metode, derajat), [seri, judul, skalaJurnal, metode, derajat]);
  return (
    <div className="card shadow-sm mb-3" data-kartu-tren data-metode-kartu={metode}>
      <div className="card-header bg-white d-flex flex-wrap justify-content-between align-items-center gap-2">
        <span className="fw-semibold small">{judul}</span>
        <LencanaTren status={seri.status} label={seri.status === "kurang" ? null : labelStatus(seri.status)} />
      </div>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-4 small mb-2">
          {angkaMetode(seri, metode).map(([l, v, ket]) => (
            <div key={l}><div className="text-muted">{l}</div><div className="fs-6 fw-semibold">{v ?? "–"}</div>{ket && <div className="text-muted" style={{ fontSize: ".72rem" }}>{ket}</div>}</div>
          ))}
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

const CARA_BACA = {
  THEIL_SEN: "laju per bulan = median kemiringan semua pasangan titik, sehingga satu nilai ekstrem tidak membalik arahnya; naik/turun nyata bila uji Mann-Kendall memberi p < 0,05.",
  OLS: "garis (atau kurva kuadratik) kuadrat terkecil; R² = bagian variasi yang dijelaskan garis; naik/turun nyata bila uji t kemiringan (kuadratik: uji F model) memberi p < 0,05. Peka terhadap nilai ekstrem; bandingkan dengan Theil-Sen bila hasilnya berbeda.",
  LOESS: "kurva halus dari regresi lokal berbobot yang memperlihatkan bentuk perkembangan (mis. naik lalu datar). Statusnya deskriptif, tanpa uji: naik/turun bila perubahan kurva melebihi simpangan sisa.",
  EWMA: "rata-rata bergerak yang memberi bobot lebih pada nilai terbaru (λ = 0,2), dibandingkan dengan batas kendali 3σ dari kebiasaan awal siswa. Keluar batas = perubahan nyata dari kebiasaannya, cocok sebagai peringatan dini.",
  HOLT: "pemulusan eksponensial ganda (level + tren) yang memperkirakan nilai 30 hari ke depan dengan selang prediksi 95%. Diperkirakan naik/turun bila selang itu tidak memuat level saat ini.",
};
const KOLOM_UJI = { THEIL_SEN: "p", OLS: "p", LOESS: "Bentuk", EWMA: "Sinyal", HOLT: "Prakiraan" };
function nilaiUji(s, metode) {
  if (s.status === "kurang") return "–";
  if (metode === "LOESS") return s.rinci?.bentuk || "–";
  if (metode === "EWMA") return s.rinci?.sinyal ?? 0;
  if (metode === "HOLT") return angka(s.rinci?.prakiraan);
  return nilaiP(s.p);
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
  const [metode, setMetode] = useState("THEIL_SEN");
  const [derajat, setDerajat] = useState(1);
  const jurnal = sumber === "JURNAL";
  const q = useMemo(() => new URLSearchParams({ id_kelas: idKelas, id_periode: idPeriode, sumber, metode, ...(metode === "OLS" ? { derajat: String(derajat) } : {}) }).toString(), [idKelas, idPeriode, sumber, metode, derajat]);
  const labelStatus = useMemo(() => labelStatusMetode(metode), [metode]);

  const qCatatan = useMemo(() => new URLSearchParams({ id_kelas: idKelas, id_periode: idPeriode }).toString(), [idKelas, idPeriode]);
  const muatCatatan = useCallback(async () => {
    try { setCatatan((await api(`/laporan/stnkm/tren/catatan?${qCatatan}`)).data || []); } catch { setCatatan([]); }
  }, [qCatatan]);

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
      const r = await api("/laporan/stnkm/tren/analisis", { method: "POST", body: JSON.stringify({ id_kelas: idKelas, id_periode: idPeriode, sumber, metode, derajat, ai_mode: mode, id_siswa: idSiswa }) });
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
          <div>
            <label className="form-label fw-semibold small mb-1 d-block" htmlFor="tren-metode">Metode analisis</label>
            <div className="d-flex gap-2 align-items-center">
              <select id="tren-metode" className="form-select form-select-sm w-auto" value={metode} onChange={(e) => { setMetode(e.target.value); setSaring(""); }} data-metode-tren>
                {(data.daftar_metode || []).map((m) => <option key={m.kode} value={m.kode}>{m.nama}{m.kode === "THEIL_SEN" ? " (bawaan)" : ""}</option>)}
              </select>
              {metode === "OLS" && (
                <div className="btn-group" role="group" aria-label="Derajat regresi" data-derajat-tren>
                  {[[1, "Garis lurus"], [2, "Kuadratik"]].map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={derajat === v} className={`btn btn-sm ${derajat === v ? "btn-secondary" : "btn-outline-secondary"}`} onClick={() => setDerajat(v)}>{l}</button>
                  ))}
                </div>
              )}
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
            <span className="fw-semibold small"><i className="bi bi-stars me-1" aria-hidden="true"></i>Analisis AI · {hasilAi.id_siswa ? data.siswa.find((s) => s.id_siswa === hasilAi.id_siswa)?.nama_siswa : `Kelas ${data.kelas?.nama_kelas || ""}`} · {METODE_SINGKAT[hasilAi.angka?.metode] || data.metode.nama}</span>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={simpan} data-simpan-ai><i className="bi bi-save me-1" aria-hidden="true"></i>Simpan sebagai catatan</button>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setHasilAi(null)}>Tutup</button>
            </div>
          </div>
          <div className="card-body">
            <HasilAi isi={hasilAi.isi} />
            <div className="text-muted small mt-2 border-top pt-2">AI hanya membaca angka metode {data.metode.nama}{hasilAi.id_siswa ? "" : " beserta profil kelas (sebaran, suku ≥ 5 siswa, STES × Aset)"}, dengan nama siswa diganti kode. Periksa sebelum dipakai.</div>
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3" data-ringkas-tren>
        {[["", "Semua", data.siswa.length], ["naik", labelStatus("naik"), r.naik], ["turun", labelStatus("turun"), r.turun], ["stabil", labelStatus("stabil"), r.stabil], ["kurang", STATUS_TREN.kurang.label, r.kurang]].map(([v, l, n]) => (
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
              <KartuTren seri={siswaPilih} judul={`Tren ${siswaPilih.nama_siswa}`} skalaJurnal={jurnal} metode={data.metode.kode} derajat={data.metode.derajat} labelStatus={labelStatus} />
            </>
          ) : (
            <KartuTren seri={data.kelas_tren} judul={`Tren rata-rata kelas ${data.kelas?.nama_kelas || ""}`} skalaJurnal={jurnal} metode={data.metode.kode} derajat={data.metode.derajat} labelStatus={labelStatus} />
          )}
          <div className="card shadow-sm mb-3"><div className="card-body small text-muted" data-cara-baca>
            <div className="fw-semibold text-body mb-1"><i className="bi bi-info-circle me-1" aria-hidden="true"></i>Cara membaca</div>
            Satu titik = rata-rata dimensi S–M yang terisi pada satu hari penilaian. <strong>{data.metode.nama}</strong>: {CARA_BACA[data.metode.kode]}{" "}
            Metode ini butuh minimal {data.metode.min_titik} hari penilaian. Peringatan Dini selalu memakai Theil-Sen + Mann-Kendall.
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
                    <th scope="col" className="text-end">{data.metode.kode === "EWMA" ? "Geser" : "Laju/bln"}</th>
                    <th scope="col" className="text-end">{KOLOM_UJI[data.metode.kode]}</th>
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
                      <td className="text-end">{data.metode.kode === "EWMA" ? laju(s.rinci?.pergeseran) : laju(s.laju_bulan)}</td>
                      <td className="text-end">{nilaiUji(s, data.metode.kode)}</td>
                      <td><LencanaTren status={s.status} kecil label={s.status === "kurang" ? null : labelStatus(s.status)} /></td>
                      <td className="text-nowrap">
                        {DIMENSI.map((d) => {
                          const x = s.dimensi?.[d.key];
                          const st = STATUS_TREN[x?.status] || STATUS_TREN.kurang;
                          return (
                            <span key={d.key} className={`me-1 ${x?.status === "naik" ? "text-success" : x?.status === "turun" ? "text-danger" : "text-muted"}`}
                              title={`${d.label}: ${x?.status && x.status !== "kurang" ? labelStatus(x.status) : st.label}${x?.laju_bulan !== null && x?.laju_bulan !== undefined ? `, ${laju(x.laju_bulan)}/bln, p ${nilaiP(x.p)}` : ""}`}>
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
                    <span className="fw-semibold">{c.siswa?.nama_siswa || "Kelas"} · {c.sumber === "JURNAL" ? "Jurnal" : "Akademik"} · {METODE_SINGKAT[c.angka?.metode] || "Theil-Sen + MK"}</span>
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

      <ProfilTren q={q} tren={data} labelStatus={labelStatus} api={api} />
    </div>
  );
}
