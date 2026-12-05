"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { WARNA_PREDIKAT, angka, panggilSupervisi, tahap, teksTanggal, tungguSaya } from "@/app/lib/supervisi";
import DetailSupervisi from "@/components/supervisi/DetailSupervisi";
import FormJadwal from "@/components/supervisi/FormJadwal";
import InstrumenSupervisi from "@/components/supervisi/InstrumenSupervisi";
import RekapSupervisi from "@/components/supervisi/RekapSupervisi";

/** Supervisi akademik: program & jadwal per semester, instrumen; ?id= membuka satu supervisi. */
export default function SupervisiPage() {
  const [siap, setSiap] = useState(false);
  const [id, setId] = useState(null);
  const [tab, setTab] = useState("program");
  const [data, setData] = useState(null);
  const [idPeriode, setIdPeriode] = useState("");
  const [form, setForm] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setId(p.get("id"));
    if (p.get("periode")) setIdPeriode(p.get("periode"));
    setSiap(true);
    const kembali = () => setId(new URLSearchParams(window.location.search).get("id"));
    window.addEventListener("popstate", kembali);
    return () => window.removeEventListener("popstate", kembali);
  }, []);

  const muat = useCallback(async (periode) => {
    try {
      const d = await panggilSupervisi(`/supervisi${periode ? `?id_periode=${encodeURIComponent(periode)}` : ""}`);
      setData(d);
      setIdPeriode(d.id_periode);
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);

  useEffect(() => { if (siap && !id) muat(idPeriode); }, [siap, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const buka = (x) => { window.history.pushState(null, "", x ? `/dashboard/supervisi?id=${x}` : "/dashboard/supervisi"); setId(x ? String(x) : null); };

  if (!siap) return null;
  if (id) return <DetailSupervisi id={id} data={data} onKembali={() => buka(null)} />;
  if (!data) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat supervisi…</div>;

  const periode = data.periodes.find((p) => p.id_periode === idPeriode);
  const disupervisi = new Set(data.data.map((s) => s.id_guru));
  const selesai = data.data.filter((s) => s.status === "SELESAI");
  const tunggu = data.data.map((s) => ({ s, t: tungguSaya(s) })).filter((x) => x.t);
  const belum = data.guru.filter((g) => !disupervisi.has(g.id_guru));

  return (
    <div className="container-fluid py-3" data-halaman-supervisi>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h1 className="h4 mb-0"><i className="bi bi-clipboard2-check me-2" aria-hidden="true"></i>Supervisi Akademik</h1>
          <div className="small text-body-secondary">Telaah modul ajar, observasi pembelajaran, pasca-observasi, refleksi guru, dan lembar bertanda tangan.</div>
        </div>
        <label className="visually-hidden" htmlFor="sv-periode">Semester</label>
        <select id="sv-periode" className="form-select form-select-sm w-auto" value={idPeriode} onChange={(e) => { setIdPeriode(e.target.value); muat(e.target.value); }}>
          {data.periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} {p.semester}{p.status_aktif === "AKTIF" ? " (aktif)" : ""}{p.terkunci ? " 🔒" : ""}</option>)}
        </select>
        {data.boleh_kelola && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm(true)} data-jadwalkan-supervisi><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Jadwalkan supervisi</button>}
      </div>
      {periode?.terkunci && <div className="alert alert-secondary py-2 small"><i className="bi bi-lock me-1" aria-hidden="true"></i>Semester ini sudah ditutup; data supervisinya hanya bisa dibaca.</div>}

      <ul className="nav nav-tabs mb-3" role="tablist">
        {[["program", "Program & jadwal"], ...(data.boleh_rekap ? [["rekap", "Rekap sekolah"]] : []), ["instrumen", "Instrumen"]].map(([k, l]) => (
          <li key={k} className="nav-item" role="presentation"><button type="button" role="tab" aria-selected={tab === k} className={`nav-link ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}</button></li>
        ))}
      </ul>

      {tab === "instrumen" ? <InstrumenSupervisi bolehUbah={data.boleh_kelola} /> : tab === "rekap" ? <RekapSupervisi idPeriode={idPeriode} onBuka={buka} /> : (
        <>
          {tunggu.length > 0 && (
            <div className="alert alert-info py-2 small" data-tunggu-supervisi>
              <i className="bi bi-bell me-1" aria-hidden="true"></i>Menunggu Anda:{" "}
              {tunggu.map(({ s, t }, i) => <span key={s.id}>{i > 0 && " · "}<a href={`/dashboard/supervisi?id=${s.id}`} onClick={(e) => { e.preventDefault(); buka(s.id); }}>{t}: {s.nama_guru} ({teksTanggal(s.tanggal)})</a></span>)}
            </div>
          )}
          {data.guru.length > 0 && (
            <div className="row g-2 mb-3">
              <div className="col-6 col-md-3"><div className="border rounded p-2 h-100"><div className="small text-muted">Guru terjadwal</div><div className="fs-5 fw-semibold">{disupervisi.size}<small className="text-muted fs-6">/{data.guru.length}</small></div></div></div>
              <div className="col-6 col-md-3"><div className="border rounded p-2 h-100"><div className="small text-muted">Selesai</div><div className="fs-5 fw-semibold">{selesai.length}<small className="text-muted fs-6">/{data.data.length}</small></div></div></div>
              <div className="col-6 col-md-3"><div className="border rounded p-2 h-100"><div className="small text-muted">Rata-rata nilai</div><div className="fs-5 fw-semibold">{selesai.length ? angka(selesai.reduce((a, s) => a + Number(s.nilai || 0), 0) / selesai.length) : "-"}</div></div></div>
              <div className="col-6 col-md-3"><div className="border rounded p-2 h-100"><div className="small text-muted">Belum dijadwalkan</div><div className="small" title={belum.map((g) => g.nama_guru).join(", ")}>{belum.length ? `${belum.length} guru` : "Semua guru terjadwal"}</div></div></div>
            </div>
          )}
          {data.data.length === 0 ? (
            <div className="text-center text-body-secondary py-5 border rounded">
              <i className="bi bi-clipboard2-check fs-1 d-block mb-2" aria-hidden="true"></i>
              Belum ada supervisi pada semester ini.{data.boleh_kelola ? " Jadwalkan supervisi tiap guru; pilih sesi jadwal mengajarnya dan supervisornya." : " Kepala sekolah yang menjadwalkan."}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle" data-tabel-supervisi>
                <thead className="table-light"><tr><th>Tanggal</th><th>Guru</th><th>Pembelajaran</th><th>Supervisor</th><th>Tahap</th><th className="text-center">Nilai</th></tr></thead>
                <tbody>
                  {data.data.map((s) => {
                    const t = tahap(s);
                    const w = tungguSaya(s);
                    return (
                      <tr key={s.id} role="button" onClick={() => buka(s.id)} data-baris-supervisi={s.nama_guru}>
                        <td className="small text-nowrap">{teksTanggal(s.tanggal)}{s.jam_mulai ? <div className="text-muted">{s.jam_mulai.replace(":", ".")}</div> : null}</td>
                        <td><a href={`/dashboard/supervisi?id=${s.id}`} onClick={(e) => { e.preventDefault(); buka(s.id); }} className="text-decoration-none fw-semibold">{s.nama_guru}</a>{w && <div><span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">{w}</span></div>}</td>
                        <td className="small">{[s.nama_mapel, s.nama_kelas].filter(Boolean).join(" · ") || "-"}{s.judul_modul && <div className="text-muted"><i className="bi bi-journal-text me-1" aria-hidden="true"></i>{s.judul_modul}</div>}</td>
                        <td className="small">{s.nama_supervisor}{s.supervisor_kepsek && <span className="text-muted"> (KS)</span>}</td>
                        <td><span className={`badge bg-${t.warna}`}><i className={`bi ${t.ikon} me-1`} aria-hidden="true"></i>{t.label}</span>{s.status !== "SELESAI" && <div className="small text-muted">{s.pra_diisi ? "Pra-observasi terisi" : "Pra-observasi belum"}</div>}</td>
                        <td className="text-center">{s.nilai !== null ? <><strong>{angka(s.nilai)}</strong><div><span className={`badge bg-${WARNA_PREDIKAT[s.predikat] || "secondary"}`}>{s.predikat}</span></div></> : <span className="text-muted">-</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {form && <FormJadwal guru={data.guru} supervisor={data.supervisor} idPeriode={idPeriode} onTutup={() => setForm(false)} onSimpan={(x) => { setForm(false); if (x) buka(x); else muat(idPeriode); }} />}
    </div>
  );
}
