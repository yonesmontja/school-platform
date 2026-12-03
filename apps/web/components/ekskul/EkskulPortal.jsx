"use client";
import { useEffect, useState } from "react";
import { API_URL, authHeaders } from "@/app/lib/akses";
import { PREDIKAT, persenHadir, teksJadwal } from "@/app/lib/ekskul";

/** Portal & dashboard pribadi siswa: ekskul yang diikuti, jadwal, kehadiran, dan nilai rapor semester itu. */
export default function EkskulPortal({ idSiswa, idPeriode }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);

  useEffect(() => {
    if (!idSiswa) return;
    setData(null); setGalat(null);
    const q = new URLSearchParams({ id_siswa: idSiswa, ...(idPeriode ? { id_periode: idPeriode } : {}) });
    fetch(`${API_URL}/portal/ekskul?${q}`, { headers: authHeaders() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "Gagal memuat ekskul."); return d; })
      .then((d) => setData(d.data || []))
      .catch((e) => setGalat(e.message));
  }, [idSiswa, idPeriode]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat ekstrakurikuler…</div>;
  if (!data.length) return <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4"><i className="bi bi-trophy fs-2 d-block mb-2" aria-hidden="true"></i>Ananda belum terdaftar di kegiatan ekstrakurikuler semester ini.</div></div>;

  return (
    <div className="row g-3" data-portal-ekskul>
      {data.map((e) => {
        const p = persenHadir(e.hadir);
        return (
          <div key={e.id} className="col-md-6">
            <div className="card shadow-sm border-0 h-100">
              <div className="card-body">
                <div className="d-flex align-items-start gap-2 mb-1">
                  <h3 className="h6 mb-0 me-auto"><i className="bi bi-trophy text-warning me-1" aria-hidden="true"></i>{e.nama}</h3>
                  <span className={`badge ${e.jenis === "WAJIB" ? "bg-primary" : "bg-secondary"}`}>{e.jenis === "WAJIB" ? "Wajib" : "Pilihan"}</span>
                </div>
                <div className="small text-body-secondary mb-2">{teksJadwal(e)}{e.pembina ? ` · Pembina: ${e.pembina}` : ""}</div>
                <div className="d-flex flex-wrap gap-3 small mb-2">
                  <span>Kehadiran: <strong className={p !== null && p < 75 ? "text-danger" : ""}>{p === null ? "-" : `${p}%`}</strong>{e.hadir ? ` (${e.hadir.H} dari ${e.hadir.total} pertemuan)` : ""}</span>
                  <span>Predikat: <strong>{e.predikat ? PREDIKAT[e.predikat] : "belum diisi"}</strong></span>
                </div>
                {e.keterangan && <div className="small border-start border-3 ps-2">{e.keterangan}</div>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
