"use client";
import { Fragment, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { eksporKeselarasanPdf, eksporKeselarasanXlsx, persen, teksTema } from "./eksporKeselarasan";

/**
 * Keselarasan PBPM ↔ Kurikulum Nasional (UR-44): untuk satu kelas × semester, IKTP mana yang dicapai lewat tema PBPM
 * (cabang spider web & minggu tema), elemen CP yang tersentuh, dan ketuntasannya. Inti kurikulum tetap PBPM; tabel ini
 * menerjemahkannya ke kerangka nasional untuk pelaporan.
 */
export default function KeselarasanNasional({ referensi, onTutup }) {
  const aktif = referensi.periode.find((p) => p.status_aktif === "AKTIF");
  const [f, setF] = useState({ id_periode: aktif?.id_periode || "", id_kelas: referensi.kelas[0]?.id_kelas || "" });
  const [d, setD] = useState(null);
  const [muat, setMuat] = useState(false);
  const [hanyaBelum, setHanyaBelum] = useState(false);

  useEffect(() => {
    if (!f.id_periode || !f.id_kelas) return;
    let batal = false;
    setMuat(true);
    minta("GET", `/perangkat-ajar/tema/keselarasan-nasional?${new URLSearchParams(f)}`)
      .then((r) => { if (!batal) setD(r.data); })
      .catch((err) => { if (!batal) Swal.fire("Gagal memuat", err.message, "error"); })
      .finally(() => { if (!batal) setMuat(false); });
    return () => { batal = true; };
  }, [f]);

  const ekspor = async (fn) => { try { await fn(d); } catch (err) { Swal.fire("Gagal ekspor", err.message, "error"); } };
  const r = d?.ringkasan;

  return (
    <div className="card shadow-sm mb-3" data-keselarasan-nasional>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <div className="fw-semibold me-auto"><i className="bi bi-diagram-3 me-1 text-success"></i>Keselarasan PBPM ↔ Kurikulum Nasional</div>
        <select className="form-select form-select-sm w-auto" aria-label="Semester" value={f.id_periode} onChange={(e) => setF((x) => ({ ...x, id_periode: e.target.value }))}>
          {referensi.periode.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.semester} {p.tahun_ajaran}</option>)}
        </select>
        <select className="form-select form-select-sm w-auto" aria-label="Kelas" value={f.id_kelas} onChange={(e) => setF((x) => ({ ...x, id_kelas: e.target.value }))}>
          {referensi.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
        </select>
        <button className="btn btn-sm btn-outline-danger" disabled={!d} onClick={() => ekspor(eksporKeselarasanPdf)}><i className="bi bi-file-earmark-pdf me-1"></i>PDF</button>
        <button className="btn btn-sm btn-outline-success" disabled={!d} onClick={() => ekspor(eksporKeselarasanXlsx)}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
        <button className="btn btn-sm btn-outline-secondary" onClick={onTutup} aria-label="Tutup laporan keselarasan"><i className="bi bi-x-lg"></i></button>
      </div>
      <div className="card-body">
        <div className="small text-muted mb-2">
          Inti kurikulum Sekolah Anak Papua adalah <b>PBPM</b>. Laporan ini memetakan IKTP yang dicapai lewat tema (TP yang ditautkan ke cabang spider web
          dan ditandai di minggu tema) ke kerangka kurikulum nasional: <b>CP → TP → IKTP</b>, untuk laporan ke dinas dan e-Rapor.
        </div>
        {muat && !d ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div> : d && (
          <>
            <div className="row g-2 mb-3">
              {[["Peta tema", r.jumlah_tema, "bi-bezier2"], ["IKTP dicapai lewat tema", `${r.tertaut_tema}/${r.jumlah_iktp} (${r.persen_tertaut ?? 0}%)`, "bi-link-45deg"],
                ["Elemen CP tersentuh", `${r.elemen_tersentuh}/${r.elemen_cp}`, "bi-diagram-3"], ["Fase", d.fase || "–", "bi-signpost"]].map(([l, v, ik]) => (
                <div key={l} className="col-6 col-md-3"><div className="border rounded p-2 h-100"><div className="small text-muted"><i className={`bi ${ik} me-1`}></i>{l}</div><div className="fw-bold fs-5" data-ringkasan={l}>{v}</div></div></div>
              ))}
            </div>
            {r.jumlah_tema === 0 && <div className="alert alert-warning small py-2">Belum ada peta tema untuk kelas & semester ini. Susun peta tema, tautkan TP ke cabang spider web, lalu tandai TP di tiap minggu tema.</div>}
            <div className="form-check form-switch small mb-2">
              <input className="form-check-input" type="checkbox" id="ksBelum" checked={hanyaBelum} onChange={(e) => setHanyaBelum(e.target.checked)} />
              <label className="form-check-label" htmlFor="ksBelum">Tampilkan hanya IKTP yang belum tertaut tema</label>
            </div>
            {d.mapel.length === 0 ? <div className="text-muted small">Belum ada IKTP aktif untuk kelas & semester ini.</div> : d.mapel.map((m) => (
              <div key={m.id_mapel} className="mb-3">
                <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                  <span className="fw-semibold">{m.nama_mapel}</span>
                  <span className="badge text-bg-light border fw-normal">{m.tertaut_tema}/{m.jumlah_iktp} IKTP lewat tema</span>
                  {m.persen_tuntas_tema !== null && <span className="badge text-bg-light border fw-normal">tuntas {m.persen_tuntas_tema}%</span>}
                  {m.elemen_cp.map((e) => <span key={e.elemen} className={`badge fw-normal ${e.tersentuh ? "text-bg-success" : "text-bg-warning"}`} title={e.tersentuh ? "Elemen CP tersentuh tema" : "Elemen CP belum tersentuh tema"}>{e.elemen}</span>)}
                </div>
                <div className="table-responsive">
                  <table className="table table-sm table-bordered small align-top mb-0">
                    <thead className="table-light"><tr><th style={{ width: 170 }}>Materi / TP</th><th style={{ width: 40 }}>No</th><th>IKTP</th><th style={{ width: 150 }}>Elemen CP</th><th style={{ width: 230 }}>Tema PBPM (minggu)</th><th style={{ width: 80 }}>Tuntas</th></tr></thead>
                    <tbody>
                      {m.iktp.filter((i) => !hanyaBelum || !i.tema.length).map((i) => (
                        <tr key={i.id_indikator}>
                          <td>{i.nama_materi}</td><td className="text-center">{i.nomor ?? "–"}</td><td>{i.deskripsi}</td><td>{i.elemen || <span className="text-muted">–</span>}</td>
                          <td className={i.tema.length ? "table-success" : "table-warning"}>{i.tema.length ? teksTema(i.tema) : "Belum tertaut tema"}</td>
                          <td className="text-center">{i.dinilai ? <>{i.tuntas}/{i.dinilai}<div className="text-muted">{persen(i.tuntas, i.dinilai)}</div></> : "–"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {d.tema.length > 0 && (
              <div className="small text-muted">Tema: {d.tema.map((t, k) => <Fragment key={t.id_peta}>{k > 0 && "; "}<b>{t.judul}</b>{t.status !== "DISETUJUI" && " (draf)"} — {t.minggu.filter((m) => m.jumlah_tp).length}/{t.minggu.length} minggu menandai TP</Fragment>)}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
