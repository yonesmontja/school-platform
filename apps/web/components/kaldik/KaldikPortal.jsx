"use client";
import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import KalenderKaldik from "./KalenderKaldik";
import { PENGARUH_LABEL, rentang, selisih, tglPanjang } from "./hariKaldik";

// Kalender Akademik untuk orang tua/siswa (dan staf yang membuka dashboard pribadi siswa): hanya versi yang ditetapkan
// kepala sekolah, baca saja. Agenda mendatang, kalender Tahun/Bulan, dan unduhan PDF/PNG resmi.
const WARNA_PENGARUH = { LIBUR: "danger", TIDAK_EFEKTIF: "warning", KEGIATAN: "info" };

export default function KaldikPortal() {
  const [isi, setIsi] = useState(undefined);
  const [galat, setGalat] = useState("");
  const [tampilan, setTampilan] = useState("tahun");

  useEffect(() => {
    minta("GET", "/kaldik/berlaku").then((r) => setIsi(r.data)).catch((e) => setGalat(e.message));
  }, []);

  const k = useMemo(() => (isi ? { ...isi.kaldik, agenda: isi.agenda.map((g, i) => ({ ...g, id: `v${i}` })) } : null), [isi]);

  const unduh = async (format) => {
    Swal.fire({ title: "Menyiapkan berkas…", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const m = await import("./eksporKaldik");
      const e = await m.siapkanEkspor(isi.kaldik.id_kaldik, isi.versi.versi);
      if (format === "pdf") await m.unduhPdfKaldik(e);
      else await m.unduhPngKaldik(e);
      Swal.close();
    } catch (er) { Swal.fire("Gagal mengunduh", er.message, "error"); }
  };

  if (galat) return <div className="alert alert-warning small">{galat}</div>;
  if (isi === undefined) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat Kalender Akademik…</div>;
  if (!isi) return (
    <div className="text-center text-muted py-5 border rounded-3 bg-light" data-kaldik-portal-kosong>
      <i className="bi bi-calendar2-range fs-1 d-block mb-2"></i>
      Kalender Akademik tahun ajaran ini belum ditetapkan kepala sekolah.
    </div>
  );

  const v = isi.versi;
  const hariIni = isi.hari_ini;
  return (
    <div data-kaldik-portal>
      <div className="card border-0 shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap align-items-center gap-2">
          <div className="me-auto">
            <h6 className="fw-bold mb-1"><i className="bi bi-calendar2-range me-2 text-primary"></i>Kalender Akademik {isi.kaldik.tahun_ajaran}</h6>
            <div className="small text-muted">
              Ditetapkan kepala sekolah{v.penetap?.nama ? ` (${v.penetap.nama})` : ""} pada {tglPanjang(v.tanggal_penetapan, false)}{v.versi > 1 ? ` · revisi ke-${v.versi - 1}` : ""}{v.nomor_sk ? ` · SK ${v.nomor_sk}` : ""}.
              Semester Ganjil {rentang(isi.kaldik.ganjil_mulai, isi.kaldik.ganjil_selesai)}, Genap {rentang(isi.kaldik.genap_mulai, isi.kaldik.genap_selesai)}.
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => unduh("pdf")} data-kaldik-portal-pdf><i className="bi bi-file-earmark-pdf me-1"></i>Unduh PDF</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => unduh("png")}><i className="bi bi-image me-1"></i>Gambar</button>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <h6 className="fw-bold mb-2">Agenda mendatang</h6>
              {isi.agenda_mendatang.length === 0 ? <div className="small text-muted">Tidak ada agenda lagi tahun ajaran ini.</div> : (
                <ul className="list-unstyled mb-0" data-kaldik-mendatang>
                  {isi.agenda_mendatang.map((g, i) => {
                    const berlangsung = g.mulai <= hariIni;
                    const lagi = selisih(hariIni, g.mulai);
                    return (
                      <li key={i} className="d-flex gap-2 py-2 border-bottom small">
                        <span className="rounded-circle flex-shrink-0 mt-1" style={{ width: 10, height: 10, background: g.warna || isi.kategori?.[g.kategori]?.warna }}></span>
                        <div className="min-w-0">
                          <div className="fw-semibold">{g.nama}</div>
                          <div className="text-muted">
                            {rentang(g.mulai, g.selesai)}
                            <span className={`badge text-bg-${WARNA_PENGARUH[g.pengaruh]} fw-normal ms-2`}>{PENGARUH_LABEL[g.pengaruh]}</span>
                            <span className="ms-2">{berlangsung ? "sedang berlangsung" : lagi === 0 ? "hari ini" : lagi === 1 ? "besok" : `${lagi} hari lagi`}</span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
        <div className="col-lg-8">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <div className="btn-group btn-group-sm mb-2" role="group" aria-label="Tampilan kalender">
                {[["tahun", "Tahun"], ["bulan", "Bulan"]].map(([id, l]) => (
                  <button key={id} type="button" className={`btn btn-outline-primary ${tampilan === id ? "active" : ""}`} aria-pressed={tampilan === id} onClick={() => setTampilan(id)}>{l}</button>
                ))}
              </div>
              <KalenderKaldik k={k} ringkasan={isi.ringkasan} kategori={isi.kategori || {}} bolehUbah={false} saring="" tampilan={tampilan}
                onTampilan={setTampilan} onUbahAgenda={() => {}} onAgendaBaru={() => {}} onTersimpan={() => {}} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
