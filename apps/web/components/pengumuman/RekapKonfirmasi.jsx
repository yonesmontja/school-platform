"use client";
import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { panggilPengumuman, teksWaktu } from "@/app/lib/pengumuman";
import { susunRekapKonfirmasi } from "@/components/pengumuman/eksporPengumuman";

const waktu = (s) => (s ? new Date(s).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/**
 * Rekap konfirmasi Setuju/Tidak satu pengumuman: per siswa (jawaban, alasan, penjawab, waktu, terlambat),
 * dengan saringan dan ekspor PDF/Excel.
 */
export default function RekapKonfirmasi({ pengumuman, onTutup }) {
  const [r, setR] = useState(null);
  const [saring, setSaring] = useState("semua");
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    panggilPengumuman(`/pengumuman/${pengumuman.id}/rekap-konfirmasi`).then((d) => setR(d.data))
      .catch((e) => { Swal.fire("Gagal memuat rekap", e.message, "error"); onTutup(); });
  }, [pengumuman.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const baris = useMemo(() => {
    const daftar = r?.siswa || [];
    if (saring === "semua") return daftar;
    if (saring === "belum") return daftar.filter((x) => !x.jawaban);
    return daftar.filter((x) => x.jawaban === saring);
  }, [r, saring]);
  const g = r?.ringkas;

  const ekspor = async (jenis) => {
    setSibuk(true);
    try {
      const { eksporKonfirmasiPdf, eksporKonfirmasiXlsx } = await import("@/components/pengumuman/eksporPengumuman");
      const data = { ...r, judul: pengumuman.judul, kelas: pengumuman.sasaran_teks };
      if (jenis === "pdf") await eksporKonfirmasiPdf(data); else await eksporKonfirmasiXlsx(data);
    } catch (e) { Swal.fire("Gagal mengekspor", e.message, "error"); } finally { setSibuk(false); }
  };

  void susunRekapKonfirmasi;

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label="Rekap konfirmasi" style={{ background: "rgba(15,23,42,.45)", zIndex: 1060 }} data-rekap-konfirmasi>
      <div className="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Konfirmasi: {pengumuman.judul}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            {!r ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat…</div> : (
              <>
                <div className="alert alert-light border small mb-3">
                  <div className="fw-semibold">{r.pertanyaan}</div>
                  <div className="text-muted">
                    {r.tenggat_lokal ? `Tenggat ${teksWaktu(r.tenggat_lokal)}` : "Tanpa tenggat"}
                    {r.tutup && <span className="badge bg-secondary ms-2">Tenggat lewat</span>}
                  </div>
                </div>
                <div className="row g-2 mb-3">
                  {[["Setuju", g.setuju, "success", "setuju"], ["Tidak setuju", g.tidak, "danger", "tidak"], ["Belum menjawab", g.belum, "secondary", "belum"]].map(([label, n, warna, kunci]) => (
                    <div className="col-md-4" key={kunci}>
                      <div className="border rounded p-2">
                        <div className="small text-muted">{label}</div>
                        <div className={`fs-5 fw-semibold text-${warna}`} data-rekap-konfirmasi-angka={kunci}>{n}<small className="fs-6 text-muted">/{g.siswa}</small></div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="d-flex flex-wrap gap-2 mb-2 align-items-center">
                  <select className="form-select form-select-sm w-auto" aria-label="Saring jawaban" value={saring} onChange={(e) => setSaring(e.target.value)}>
                    <option value="semua">Semua siswa</option>
                    <option value="SETUJU">Setuju</option>
                    <option value="TIDAK">Tidak setuju</option>
                    <option value="belum">Belum menjawab</option>
                  </select>
                  {g.terlambat > 0 && <span className="badge bg-warning-subtle text-warning-emphasis border">{g.terlambat} terlambat</span>}
                  {g.tanpa_akun > 0 && <span className="badge bg-light text-dark border">{g.tanpa_akun} siswa tanpa akun</span>}
                  <div className="ms-auto d-flex gap-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary" disabled={sibuk} onClick={() => ekspor("pdf")} data-ekspor-konfirmasi="pdf"><i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>PDF</button>
                    <button type="button" className="btn btn-sm btn-outline-secondary" disabled={sibuk} onClick={() => ekspor("xlsx")} data-ekspor-konfirmasi="xlsx"><i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>Excel</button>
                  </div>
                </div>
                {baris.length === 0 ? <div className="text-muted small py-3 text-center">Tidak ada data untuk saringan ini.</div> : (
                  <div className="table-responsive">
                    <table className="table table-sm align-middle small">
                      <thead className="table-light"><tr><th>Siswa</th><th>Kelas</th><th>Jawaban</th><th>Alasan</th><th>Dijawab oleh</th></tr></thead>
                      <tbody>
                        {baris.map((x) => (
                          <tr key={x.id_siswa} data-konfirmasi-baris={x.nama_siswa}>
                            <td>{x.nama_siswa}</td>
                            <td>{x.nama_kelas}</td>
                            <td>
                              {x.jawaban ? (
                                <><span className={`badge ${x.jawaban === "SETUJU" ? "bg-success" : "bg-danger"}`}>{x.jawaban_label}</span>
                                  {x.terlambat && <span className="badge bg-warning-subtle text-warning-emphasis border ms-1">terlambat</span>}
                                  {x.dijawab_pada && <div className="text-muted">{waktu(x.dijawab_pada)}</div>}</>
                              ) : x.akun === 0 ? <span className="text-warning-emphasis">Belum punya akun</span> : <span className="text-muted">Belum</span>}
                            </td>
                            <td className="text-muted">{x.alasan || "-"}</td>
                            <td>{x.nama_penjawab || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onTutup}>Tutup</button>
          </div>
        </div>
      </div>
    </div>
  );
}
