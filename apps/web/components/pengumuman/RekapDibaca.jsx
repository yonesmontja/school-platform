"use client";
import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { panggilPengumuman } from "@/app/lib/pengumuman";
import { ROLE_LABEL } from "@/app/lib/akses";

const waktu = (s) => (s ? new Date(s).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/** Siapa yang sudah/belum membaca satu pengumuman: orang tua & siswa per siswa, guru & staf per akun. */
export default function RekapDibaca({ pengumuman, onTutup }) {
  const [r, setR] = useState(null);
  const [tab, setTab] = useState("siswa");
  const [saring, setSaring] = useState("belum");

  useEffect(() => {
    panggilPengumuman(`/pengumuman/${pengumuman.id}/rekap`).then((d) => {
      setR(d.data);
      if (!d.data.siswa.length && d.data.staf.length) setTab("staf");
    }).catch((e) => { Swal.fire("Gagal memuat rekap", e.message, "error"); onTutup(); });
  }, [pengumuman.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const baris = useMemo(() => {
    const daftar = r ? r[tab] : [];
    return daftar.filter((x) => saring === "semua" || (saring === "belum" ? !x.dibaca_pada : x.dibaca_pada));
  }, [r, tab, saring]);
  const g = r?.ringkas;
  const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label="Rekap dibaca" style={{ background: "rgba(15,23,42,.45)", zIndex: 1060 }} data-rekap-dibaca>
      <div className="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Siapa yang sudah membaca: {pengumuman.judul}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            {!r ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat…</div> : (
              <>
                <div className="row g-2 mb-3">
                  {g.siswa > 0 && (
                    <div className="col-md-6"><div className="border rounded p-2">
                      <div className="small text-muted">Orang tua & siswa (per siswa)</div>
                      <div className="fs-5 fw-semibold" data-rekap-siswa>{g.siswa_dibaca}<small className="fs-6 text-muted">/{g.siswa} siswa · {persen(g.siswa_dibaca, g.siswa)}%</small></div>
                      <div className="progress" style={{ height: 6 }} role="img" aria-label={`${persen(g.siswa_dibaca, g.siswa)} persen`}><div className="progress-bar bg-success" style={{ width: `${persen(g.siswa_dibaca, g.siswa)}%` }}></div></div>
                      {g.siswa_tanpa_akun > 0 && <div className="small text-warning-emphasis mt-1"><i className="bi bi-exclamation-circle me-1" aria-hidden="true"></i>{g.siswa_tanpa_akun} siswa belum punya akun siswa maupun orang tua.</div>}
                    </div></div>
                  )}
                  {g.staf > 0 && (
                    <div className="col-md-6"><div className="border rounded p-2">
                      <div className="small text-muted">Guru & staf</div>
                      <div className="fs-5 fw-semibold" data-rekap-staf>{g.staf_dibaca}<small className="fs-6 text-muted">/{g.staf} akun · {persen(g.staf_dibaca, g.staf)}%</small></div>
                      <div className="progress" style={{ height: 6 }} role="img" aria-label={`${persen(g.staf_dibaca, g.staf)} persen`}><div className="progress-bar bg-success" style={{ width: `${persen(g.staf_dibaca, g.staf)}%` }}></div></div>
                    </div></div>
                  )}
                </div>
                <div className="d-flex flex-wrap gap-2 mb-2">
                  {g.siswa > 0 && g.staf > 0 && (
                    <div className="btn-group btn-group-sm">
                      <button type="button" className={`btn ${tab === "siswa" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTab("siswa")}>Orang tua & siswa</button>
                      <button type="button" className={`btn ${tab === "staf" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTab("staf")}>Guru & staf</button>
                    </div>
                  )}
                  <select className="form-select form-select-sm w-auto" aria-label="Saring" value={saring} onChange={(e) => setSaring(e.target.value)}>
                    <option value="belum">Belum membaca</option>
                    <option value="sudah">Sudah membaca</option>
                    <option value="semua">Semua</option>
                  </select>
                </div>
                {baris.length === 0 ? <div className="text-muted small py-3 text-center">{saring === "belum" ? "Semua sudah membaca." : "Tidak ada data."}</div> : (
                  <div className="table-responsive">
                    <table className="table table-sm align-middle small">
                      <thead className="table-light">{tab === "siswa"
                        ? <tr><th>Siswa</th><th>Kelas</th><th>Dibaca</th></tr>
                        : <tr><th>Nama</th><th>Peran</th><th>Dibaca</th></tr>}</thead>
                      <tbody>
                        {baris.map((x) => tab === "siswa" ? (
                          <tr key={x.id_siswa}>
                            <td>{x.nama_siswa}</td><td>{x.nama_kelas}</td>
                            <td>{x.dibaca_pada ? <><i className="bi bi-check2-all text-success me-1" aria-hidden="true"></i>{waktu(x.dibaca_pada)}<div className="text-muted">{x.dibaca_oleh}</div></>
                              : x.akun === 0 ? <span className="text-warning-emphasis">Belum punya akun</span> : <span className="text-muted">Belum</span>}</td>
                          </tr>
                        ) : (
                          <tr key={x.user_id}>
                            <td>{x.nama}</td><td>{ROLE_LABEL[x.role] || x.role}</td>
                            <td>{x.dibaca_pada ? <><i className="bi bi-check2-all text-success me-1" aria-hidden="true"></i>{waktu(x.dibaca_pada)}</> : <span className="text-muted">Belum</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
