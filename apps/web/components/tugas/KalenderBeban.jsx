"use client";
import { useEffect, useMemo, useState } from "react";
import { panggilTugas } from "@/app/lib/tugas";

const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const BATAS_PADAT = 3; // tugas bertenggat sama di satu kelas dianggap padat

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const senin = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

/**
 * Kalender beban tugas: baris = kelas, kolom = Senin–Sabtu satu pekan, isi = tugas bertenggat hari itu (semua mapel),
 * agar tugas dari beberapa guru tidak menumpuk. Sel dengan ≥ 3 tugas ditandai padat.
 */
export default function KalenderBeban({ kelas, idKelas }) {
  const [awal, setAwal] = useState(() => senin(new Date()));
  const [data, setData] = useState(null);
  const hari = useMemo(() => HARI.map((_, i) => { const d = new Date(awal); d.setDate(d.getDate() + i); return d; }), [awal]);

  useEffect(() => {
    setData(null);
    const q = new URLSearchParams({ dari: ymd(hari[0]), sampai: ymd(hari[5]), ...(idKelas ? { id_kelas: idKelas } : {}) });
    panggilTugas(`/tugas/beban?${q}`).then((r) => setData(r.data)).catch(() => setData([]));
  }, [hari, idKelas]);

  const baris = (kelas || []).filter((k) => !idKelas || k.id_kelas === idKelas);
  const geser = (n) => setAwal((a) => { const d = new Date(a); d.setDate(d.getDate() + 7 * n); return d; });
  const label = `${hari[0].toLocaleDateString("id-ID", { day: "numeric", month: "short" })} – ${hari[5].toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="card shadow-sm" data-kalender-beban>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <span className="fw-semibold me-auto">Beban tugas per kelas</span>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => geser(-1)} aria-label="Pekan sebelumnya"><i className="bi bi-chevron-left"></i></button>
        <span className="small" data-pekan-beban>{label}</span>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => geser(1)} aria-label="Pekan berikutnya"><i className="bi bi-chevron-right"></i></button>
        <button type="button" className="btn btn-sm btn-light border" onClick={() => setAwal(senin(new Date()))}>Pekan ini</button>
      </div>
      <div className="table-responsive">
        <table className="table table-sm table-bordered align-top mb-0 small" style={{ minWidth: 720 }}>
          <thead className="table-light">
            <tr><th style={{ width: 70 }}>Kelas</th>{hari.map((d, i) => <th key={i} className="text-center">{HARI[i]}<div className="fw-normal text-muted">{d.getDate()}/{d.getMonth() + 1}</div></th>)}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="text-center text-muted py-3"><span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Memuat…</td></tr>}
            {data && baris.map((k) => (
              <tr key={k.id_kelas}>
                <th className="fw-semibold">{k.nama_kelas}</th>
                {hari.map((d, i) => {
                  const isi = data.filter((t) => t.id_kelas === k.id_kelas && t.tenggat_lokal?.slice(0, 10) === ymd(d));
                  const padat = isi.length >= BATAS_PADAT;
                  return (
                    <td key={i} className={padat ? "bg-danger-subtle" : ""} data-sel-beban={`${k.nama_kelas} ${ymd(d)}`}>
                      {padat && <div className="text-danger fw-semibold mb-1"><i className="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>{isi.length} tugas</div>}
                      {isi.map((t) => (
                        <div key={t.id} className="mb-1">
                          {t.boleh ? <a href={`/dashboard/tugas?id=${t.id}`} className="text-decoration-none">{t.nama_mapel}</a> : <span>{t.nama_mapel}</span>}
                          <div className="text-muted text-truncate" style={{ maxWidth: 140 }} title={t.judul}>{t.judul}</div>
                        </div>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
            {data && !baris.length && <tr><td colSpan={7} className="text-center text-muted py-3">Tidak ada kelas.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card-footer small text-muted">Berisi semua tugas bertenggat di kelas itu (termasuk dari guru lain). Merah = {BATAS_PADAT} tugas atau lebih di hari yang sama.</div>
    </div>
  );
}
