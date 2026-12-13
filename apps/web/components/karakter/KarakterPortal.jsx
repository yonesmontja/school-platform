"use client";
import { useEffect, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { tgl } from "@/app/dashboard/administrasi/bantu";

/** Portal & dashboard pribadi siswa: poin apresiasi per kebiasaan dan catatan pembinaan (tidak sensitif) beserta tindak lanjutnya. */
export default function KarakterPortal({ idSiswa, idPeriode }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);

  useEffect(() => {
    if (!idSiswa) return;
    setData(null);
    const q = new URLSearchParams({ id_siswa: idSiswa, ...(idPeriode ? { id_periode: idPeriode } : {}) });
    minta("GET", `/portal/karakter?${q}`).then((d) => { setData(d); setGalat(null); }).catch((e) => setGalat(e.message));
  }, [idSiswa, idPeriode]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat poin karakter…</div>;
  const r = data.ringkas;
  return (
    <div data-portal-karakter>
      <div className="row g-2 mb-3">
        <div className="col-md-5">
          <div className="card shadow-sm border-0 h-100"><div className="card-body">
            <div className="small text-muted"><i className="bi bi-award text-success me-1"></i>Poin apresiasi semester ini</div>
            <div className="fs-3 fw-bold text-success" data-poin-apresiasi>{r.poin_apresiasi}</div>
            <div className="small text-muted">{r.apresiasi} kebiasaan baik tercatat{r.pembinaan ? ` · ${r.pembinaan} catatan perlu pembinaan` : ""}</div>
          </div></div>
        </div>
        <div className="col-md-7">
          <div className="card shadow-sm border-0 h-100"><div className="card-body">
            <div className="small text-muted mb-1">Kebiasaan baik yang paling sering</div>
            {data.per_kategori.length ? data.per_kategori.slice(0, 6).map((k) => (
              <span key={k.kategori} className="badge rounded-pill text-bg-success-subtle text-success-emphasis border border-success-subtle me-1 mb-1">{k.kategori} · {k.poin}</span>
            )) : <div className="small text-muted">Belum ada apresiasi tercatat semester ini.</div>}
          </div></div>
        </div>
      </div>
      {!data.data.length ? (
        <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4"><i className="bi bi-award fs-2 d-block mb-2" aria-hidden="true"></i>Belum ada catatan karakter semester ini.</div></div>
      ) : (
        <div className="list-group shadow-sm" data-daftar-karakter-portal>
          {data.data.map((c) => (
            <div key={c.id} className="list-group-item">
              <div className="d-flex gap-2 align-items-start">
                <span className={`badge text-bg-${c.jenis === "APRESIASI" ? "success" : "warning"}`}>{c.jenis === "APRESIASI" ? `+${c.poin}` : "Perlu dibina"}</span>
                <div className="me-auto">
                  <div className="fw-semibold">{c.nama_butir}</div>
                  <div className="small text-muted">{tgl(c.tanggal)} · {c.kategori}{c.nama_pencatat ? ` · dicatat ${c.nama_pencatat}` : ""}</div>
                  {c.keterangan && <div className="small">{c.keterangan}</div>}
                  {c.jenis === "PEMBINAAN" && c.tindak_lanjut && <div className="small mt-1 p-2 rounded bg-body-tertiary"><i className="bi bi-chat-quote me-1"></i><b>Tindak lanjut sekolah:</b> {c.tindak_lanjut}</div>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="small text-muted mt-2">Poin karakter untuk mendampingi kebiasaan baik ananda. Tidak masuk nilai rapor dan tidak dibandingkan dengan teman.</div>
    </div>
  );
}
