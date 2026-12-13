"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { SINGKAT, WARNA, namaBulan } from "@/app/lib/kehadiranStaf";
import { eksporRekapPdf, eksporRekapXlsx } from "@/components/kehadiran/eksporKehadiran";

const bulanIni = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const persen = (v) => (v === null || v === undefined ? "–" : `${String(v).replace(".", ",")}%`);

/** Rekap bulanan per staf (ringkasan atau lembar harian) dengan ekspor PDF resmi & Excel. */
export default function RekapStaf() {
  const [bulan, setBulan] = useState(bulanIni);
  const [data, setData] = useState(null);
  const [lembar, setLembar] = useState(false);
  const [ekspor, setEkspor] = useState(null);

  const muat = useCallback(async (b) => {
    setData(null);
    try { setData(await minta("GET", `/kehadiran-staf/rekap?bulan=${b}`)); } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);
  useEffect(() => { muat(bulan); }, [bulan, muat]);

  const unduh = async (jenis) => {
    setEkspor(jenis);
    try { await (jenis === "pdf" ? eksporRekapPdf(data) : eksporRekapXlsx(data)); } catch (e) { if (e?.message) Swal.fire("Gagal mengekspor", e.message, "error"); } finally { setEkspor(null); }
  };

  return (
    <div data-rekap-staf>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <label className="visually-hidden" htmlFor="ks-bulan">Bulan</label>
        <input id="ks-bulan" type="month" className="form-control form-control-sm w-auto" value={bulan} onChange={(e) => e.target.value && setBulan(e.target.value)} />
        <span className="small text-body-secondary me-auto">{namaBulan(bulan)}{data ? ` · ${data.hari_kerja} hari kerja sampai hari ini` : ""}</span>
        <div className="form-check form-switch mb-0">
          <input className="form-check-input" type="checkbox" id="ks-lembar" checked={lembar} onChange={(e) => setLembar(e.target.checked)} />
          <label className="form-check-label small" htmlFor="ks-lembar">Lembar harian</label>
        </div>
        <button type="button" className="btn btn-outline-danger btn-sm" disabled={!data || !!ekspor} onClick={() => unduh("pdf")} data-ekspor-kehadiran="pdf">
          {ekspor === "pdf" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>}PDF</button>
        <button type="button" className="btn btn-outline-success btn-sm" disabled={!data || !!ekspor} onClick={() => unduh("xlsx")} data-ekspor-kehadiran="xlsx">
          {ekspor === "xlsx" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>}Excel</button>
      </div>
      {!data ? <div className="text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat rekap…</div> : lembar ? (
        <div className="table-responsive">
          <table className="table table-sm table-bordered align-middle small text-center" style={{ fontSize: ".75rem" }}>
            <thead><tr><th className="text-start">Nama</th>{data.hari.map((h) => <th key={h.tanggal} className={h.bukan_hari_kerja ? "bg-body-tertiary" : ""} title={h.bukan_hari_kerja || ""}>{Number(h.tanggal.slice(8))}</th>)}</tr></thead>
            <tbody>
              {data.staf.map((s) => (
                <tr key={s.id_user}>
                  <td className="text-start text-nowrap">{s.nama}</td>
                  {data.hari.map((h) => {
                    const x = s.harian[h.tanggal];
                    const k = x && !(x.kode === "LIBUR" && !h.bukan_hari_kerja) ? SINGKAT[x.kode] : "";
                    return <td key={h.tanggal} className={`${h.bukan_hari_kerja ? "bg-body-tertiary" : ""} ${x && x.kode !== "LIBUR" ? `text-${WARNA[x.kode] === "light" ? "body" : WARNA[x.kode]} fw-semibold` : ""}`}
                      title={x ? [x.jam_masuk && `masuk ${x.jam_masuk}`, x.jam_pulang && `pulang ${x.jam_pulang}`, x.terlambat_menit && `terlambat ${x.terlambat_menit} menit`].filter(Boolean).join(", ") : ""}>{k}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="small text-body-secondary">H hadir · T terlambat · I izin · S sakit · C cuti · D dinas luar · A tanpa keterangan · - bukan hari kerja</div>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle" data-tabel-rekap-kehadiran>
            <thead><tr><th>Nama</th><th className="text-center">Hari kerja</th><th className="text-center">Hadir</th><th className="text-center">Terlambat</th><th className="text-center">Pulang cepat</th>
              <th className="text-center">Izin</th><th className="text-center">Sakit</th><th className="text-center">Cuti</th><th className="text-center">Dinas luar</th><th className="text-center">Tanpa ket.</th><th className="text-center">Kehadiran</th></tr></thead>
            <tbody>
              {data.staf.map((s) => (
                <tr key={s.id_user} data-rekap-baris={s.nama}>
                  <td><div className="fw-semibold">{s.nama}</div><div className="small text-body-secondary">{s.jabatan}{s.hadir_luar_hari_kerja ? ` · hadir ${s.hadir_luar_hari_kerja}× di luar hari kerja` : ""}</div></td>
                  <td className="text-center">{s.hari_kerja}</td>
                  <td className="text-center">{s.hadir}</td>
                  <td className="text-center">{s.jumlah.TERLAMBAT}{s.menit_terlambat ? <div className="small text-body-secondary">{s.menit_terlambat} mnt</div> : null}</td>
                  <td className="text-center">{s.pulang_cepat}</td>
                  <td className="text-center">{s.jumlah.IZIN}</td>
                  <td className="text-center">{s.jumlah.SAKIT}</td>
                  <td className="text-center">{s.jumlah.CUTI}</td>
                  <td className="text-center">{s.jumlah.DINAS_LUAR}</td>
                  <td className={`text-center ${s.jumlah.TANPA_KETERANGAN ? "text-danger fw-semibold" : ""}`}>{s.jumlah.TANPA_KETERANGAN}</td>
                  <td className="text-center fw-semibold">{persen(s.persen_hadir)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="small text-body-secondary">Kehadiran = (hadir + dinas luar) ÷ hari kerja. Hari yang belum lewat jam pulang tidak dihitung.</div>
        </div>
      )}
    </div>
  );
}
