"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { WARNA_PREDIKAT, angka, panggilSupervisi } from "@/app/lib/supervisi";
import { RiwayatGuru } from "./TindakLanjut";

/** Rekap sekolah satu semester: ringkasan, sebaran predikat, rata-rata per instrumen, butir terlemah, tabel, guru belum disupervisi. */
export default function RekapSupervisi({ idPeriode, onBuka }) {
  const [r, setR] = useState(null);
  const [riwayat, setRiwayat] = useState(null);
  const [ekspor, setEkspor] = useState(false);

  useEffect(() => {
    setR(null);
    panggilSupervisi(`/supervisi/rekap?id_periode=${encodeURIComponent(idPeriode)}`).then(setR).catch((e) => Swal.fire("Gagal memuat rekap", e.message, "error"));
  }, [idPeriode]);

  if (!r) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat rekap…</div>;
  const g = r.ringkas;
  const kode = Object.keys(r.instrumen || {});
  const totalPredikat = Object.values(g.predikat).reduce((a, b) => a + b, 0);
  const unduh = async (jenis) => {
    setEkspor(true);
    try { const m = await import("./eksporSupervisi"); await (jenis === "pdf" ? m.eksporRekapPdf(r) : m.eksporRekapXlsx(r)); }
    catch (e) { Swal.fire("Ekspor gagal", e.message, "error"); } finally { setEkspor(false); }
  };

  return (
    <div data-tab-rekap>
      <div className="d-flex flex-wrap gap-2 mb-3">
        <div className="me-auto small text-body-secondary align-self-center">Rekap {r.periode?.tahun_ajaran} {r.periode?.semester}, untuk laporan ke pengawas.</div>
        <button type="button" className="btn btn-sm btn-outline-danger" disabled={ekspor} onClick={() => unduh("pdf")} data-rekap-pdf><i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>PDF</button>
        <button type="button" className="btn btn-sm btn-outline-success" disabled={ekspor} onClick={() => unduh("xlsx")} data-rekap-xlsx><i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>Excel</button>
      </div>
      <div className="row g-3 mb-3">
        <div className="col-md-4">
          <div className="border rounded p-3 h-100">
            <div className="small text-muted">Cakupan</div>
            <div className="fs-4 fw-semibold" data-rekap-cakupan>{g.terjadwal}<small className="fs-6 text-muted">/{g.jumlah_guru} guru</small></div>
            <div className="small">{g.selesai} dari {g.supervisi} supervisi selesai · rata-rata <strong>{angka(g.rata)}</strong></div>
            <div className="small">Tindak lanjut selesai {g.tl_selesai}/{g.tl_jumlah}{g.tl_terlambat ? <span className="text-danger"> · {g.tl_terlambat} terlewat</span> : null}</div>
          </div>
        </div>
        <div className="col-md-4">
          <div className="border rounded p-3 h-100" data-rekap-predikat>
            <div className="small text-muted mb-1">Sebaran predikat</div>
            {Object.entries(g.predikat).map(([k, v]) => (
              <div key={k} className="d-flex align-items-center gap-2 small mb-1">
                <span style={{ width: 70 }}>{k}</span>
                <div className="progress flex-grow-1" style={{ height: 10 }} role="img" aria-label={`${k} ${v}`}><div className={`progress-bar bg-${WARNA_PREDIKAT[k]}`} style={{ width: `${totalPredikat ? (v / totalPredikat) * 100 : 0}%` }}></div></div>
                <strong style={{ width: 20 }} className="text-end">{v}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="col-md-4">
          <div className="border rounded p-3 h-100">
            <div className="small text-muted mb-1">Rata-rata per instrumen</div>
            {kode.map((k) => <div key={k} className="d-flex small mb-1"><span className="me-auto">{r.instrumen[k]}</span><strong>{angka(g.rata_instrumen?.[k])}</strong></div>)}
          </div>
        </div>
      </div>

      {r.butir_lemah.length > 0 && (
        <div className="card shadow-sm mb-3" data-butir-lemah>
          <div className="card-header small fw-semibold">Butir dengan rata-rata skor terendah (prioritas pengembangan guru)</div>
          <ul className="list-group list-group-flush small">
            {r.butir_lemah.map((b) => (
              <li key={`${b.instrumen}-${b.kode}`} className="list-group-item d-flex gap-2">
                <span className={`badge ${b.rata < 2.5 ? "bg-danger" : b.rata < 3 ? "bg-warning text-dark" : "bg-success"} align-self-start`}>{angka(b.rata)}</span>
                <span className="me-auto">{b.uraian} <span className="text-muted">({b.instrumen} · {b.kelompok})</span></span>
                <span className="text-muted text-nowrap">{b.n} guru</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="table-responsive">
        <table className="table table-sm table-hover align-middle small" data-tabel-rekap>
          <thead className="table-light"><tr><th>Tanggal</th><th>Guru</th><th>Supervisor</th>{kode.map((k) => <th key={k} className="text-center">{r.instrumen[k]}</th>)}<th className="text-center">Nilai</th><th className="text-center">TTD</th><th className="text-center">Tindak lanjut</th><th></th></tr></thead>
          <tbody>
            {r.data.map((x) => (
              <tr key={x.id}>
                <td className="text-nowrap">{x.tanggal}</td>
                <td><a href={`/dashboard/supervisi?id=${x.id}`} onClick={(e) => { e.preventDefault(); onBuka(x.id); }}>{x.nama_guru}</a><div className="text-muted">{[x.nama_mapel, x.nama_kelas].filter(Boolean).join(" · ")}</div></td>
                <td>{x.nama_supervisor}</td>
                {kode.map((k) => <td key={k} className="text-center">{angka(x.per_instrumen?.[k])}</td>)}
                <td className="text-center">{x.nilai !== null ? <><strong>{angka(x.nilai)}</strong> <span className={`badge bg-${WARNA_PREDIKAT[x.predikat]}`}>{x.predikat}</span></> : <span className="text-muted">Belum selesai</span>}</td>
                <td className="text-center">{x.status !== "SELESAI" ? "-" : x.ttd_guru && x.ttd_supervisor ? <i className="bi bi-patch-check-fill text-success" title="Lengkap"></i> : <span className="text-warning">{Number(x.ttd_guru) + Number(x.ttd_supervisor)}/2</span>}</td>
                <td className={`text-center ${x.tl_terlambat ? "text-danger" : ""}`}>{x.tl_jumlah ? `${x.tl_selesai}/${x.tl_jumlah}` : "-"}</td>
                <td><button type="button" className="btn btn-sm btn-link py-0" onClick={() => setRiwayat({ id: x.id_guru, nama: x.nama_guru })} data-buka-riwayat={x.nama_guru}>Riwayat</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.belum.length > 0 && <div className="small text-body-secondary" data-belum-supervisi><i className="bi bi-exclamation-circle me-1" aria-hidden="true"></i>Belum dijadwalkan ({r.belum.length}): {r.belum.map((x) => x.nama_guru).join(", ")}.</div>}

      {riwayat && (
        <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Riwayat supervisi ${riwayat.nama}`} style={{ background: "rgba(15,23,42,.45)" }}>
          <div className="modal-dialog modal-xl modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header"><h5 className="modal-title">Riwayat supervisi {riwayat.nama}</h5><button type="button" className="btn-close" onClick={() => setRiwayat(null)} aria-label="Tutup"></button></div>
              <div className="modal-body"><RiwayatGuru idGuru={riwayat.id} judul={false} /></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
