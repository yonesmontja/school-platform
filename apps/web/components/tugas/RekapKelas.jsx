"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { panggilTugas, teksTenggat } from "@/app/lib/tugas";
import { eksporKelasPdf, eksporKelasXlsx, susunRekapKelas } from "@/components/tugas/eksporTugas";

/** Rekap satu kelas dalam satu semester: siswa × tugas (nilai/status), terkumpul, rata-rata; unduh PDF/Excel. */
export default function RekapKelas({ kelas, idKelasAwal, idPeriode }) {
  const [idKelas, setIdKelas] = useState(idKelasAwal || kelas?.[0]?.id_kelas || "");
  const [r, setR] = useState(null);
  const [galat, setGalat] = useState(null);

  useEffect(() => {
    if (!idKelas) return;
    setR(null); setGalat(null);
    panggilTugas(`/tugas/rekap?${new URLSearchParams({ id_kelas: idKelas, ...(idPeriode ? { id_periode: idPeriode } : {}) })}`).then(setR).catch((e) => setGalat(e.message));
  }, [idKelas, idPeriode]);

  const unduh = async (fn) => { try { await fn(r); } catch (e) { Swal.fire("Gagal mengunduh", e.message, "error"); } };
  const t = r ? susunRekapKelas(r) : null;

  return (
    <div className="card shadow-sm" data-rekap-kelas>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <span className="fw-semibold me-auto">Rekap tugas kelas</span>
        <label className="visually-hidden" htmlFor="rk-kelas">Kelas rekap</label>
        <select id="rk-kelas" className="form-select form-select-sm w-auto" value={idKelas} onChange={(e) => setIdKelas(e.target.value)}>
          {(kelas || []).map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
        </select>
        <button type="button" className="btn btn-sm btn-outline-danger" disabled={!r?.tugas?.length} onClick={() => unduh(eksporKelasPdf)} data-ekspor-rekap="pdf"><i className="bi bi-filetype-pdf me-1" aria-hidden="true"></i>PDF</button>
        <button type="button" className="btn btn-sm btn-outline-success" disabled={!r?.tugas?.length} onClick={() => unduh(eksporKelasXlsx)} data-ekspor-rekap="xlsx"><i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>Excel</button>
      </div>
      {galat && <div className="card-body"><div className="alert alert-warning mb-0">{galat}</div></div>}
      {!r && !galat && <div className="card-body text-muted small"><span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Memuat…</div>}
      {r && !r.tugas.length && <div className="card-body text-muted small">Belum ada tugas di kelas ini pada semester ini.</div>}
      {r && r.tugas.length > 0 && (
        <>
          <div className="table-responsive">
            <table className="table table-sm table-bordered align-middle mb-0 small text-center">
              <thead className="table-light">
                <tr>
                  <th>No</th><th className="text-start">Nama</th>
                  {r.tugas.map((x, i) => <th key={x.id} title={`${x.judul} · ${x.nama_mapel} · ${teksTenggat(x.tenggat_lokal)}`}>T{i + 1}</th>)}
                  <th>Terkumpul</th><th>Rata-rata</th>
                </tr>
              </thead>
              <tbody>
                {t.isi.map((b, i) => (
                  <tr key={r.siswa[i].id_siswa} data-rekap-siswa={r.siswa[i].nama_siswa}>
                    {b.map((v, j) => <td key={j} className={j === 1 ? "text-start text-nowrap" : ""}>{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-footer small text-muted">
            <div className="mb-1">Angka = nilai, K = terkumpul belum dinilai, D = dikembalikan, - = belum, * = terlambat.</div>
            {r.tugas.map((x, i) => <span key={x.id} className="me-3 d-inline-block">T{i + 1}: {x.nama_mapel}, {x.judul}</span>)}
          </div>
        </>
      )}
    </div>
  );
}
