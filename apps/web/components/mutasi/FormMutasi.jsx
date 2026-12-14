"use client";
import { useState } from "react";

export const KOSONG = { sekolah_tujuan: "", npsn_tujuan: "", kecamatan_tujuan: "", kabupaten_tujuan: "", provinsi_tujuan: "", antar_kabupaten: false,
  alasan: "", rencana_pindah: "", nama_pemohon: "", hubungan_pemohon: "AYAH", alamat_pemohon: "", wa_pemohon: "" };

export const WARNA_STATUS = { DIAJUKAN: "warning", PERLU_PERBAIKAN: "danger", DIVERIFIKASI: "info", DISETUJUI: "primary", SELESAI: "success", DITOLAK: "secondary", DIBATALKAN: "secondary" };
export const WARNA_BERKAS = { MENUNGGU: "warning", SAH: "success", DITOLAK: "danger" };
export const NAMA_BERKAS_STATUS = { MENUNGGU: "Menunggu diperiksa", SAH: "Sah", DITOLAK: "Ditolak" };

/** Isian pengajuan mutasi keluar (dipakai portal orang tua dan menu Mutasi Siswa). */
export default function FormMutasi({ awal, hubungan, onKirim, onBatal, tombol = "Simpan pengajuan", sibuk = false, idAwalan = "mt" }) {
  const [f, setF] = useState({ ...KOSONG, ...Object.fromEntries(Object.entries(awal || {}).map(([k, v]) => [k, v ?? KOSONG[k] ?? ""])) });
  const ubah = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const id = (k) => `${idAwalan}-${k}`;
  const isian = (k, label, { col = "col-sm-6", wajib = false, max = 150, ph, area = false, tipe = "text" } = {}) => (
    <div className={col}>
      <label className="form-label small mb-1" htmlFor={id(k)}>{label}{wajib && <span className="text-danger"> *</span>}</label>
      {area ? <textarea id={id(k)} className="form-control form-control-sm" rows={2} maxLength={max} value={f[k]} placeholder={ph} onChange={ubah(k)} required={wajib} />
        : <input id={id(k)} type={tipe} className="form-control form-control-sm" maxLength={max} value={f[k]} placeholder={ph} onChange={ubah(k)} required={wajib} />}
    </div>
  );
  const kirim = (e) => {
    e.preventDefault();
    onKirim(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === "string" ? v.trim() || null : v])));
  };
  return (
    <form onSubmit={kirim} data-form-mutasi>
      <div className="small fw-semibold text-muted mb-1">Sekolah tujuan</div>
      <div className="row g-2 mb-2">
        {isian("sekolah_tujuan", "Nama sekolah tujuan", { col: "col-sm-8", wajib: true, ph: "mis. SD Negeri 2 Wanggar" })}
        {isian("npsn_tujuan", "NPSN (bila tahu)", { col: "col-sm-4", max: 20 })}
        {isian("kecamatan_tujuan", "Kecamatan", { col: "col-sm-4", max: 100 })}
        {isian("kabupaten_tujuan", "Kabupaten/Kota", { col: "col-sm-4", wajib: true, max: 100 })}
        {isian("provinsi_tujuan", "Provinsi", { col: "col-sm-4", wajib: true, max: 100 })}
        <div className="col-12"><div className="form-check">
          <input className="form-check-input" type="checkbox" id={id("antar")} checked={!!f.antar_kabupaten} onChange={ubah("antar_kabupaten")} />
          <label className="form-check-label small" htmlFor={id("antar")}>Sekolah tujuan di kabupaten/kota lain</label>
        </div></div>
        {isian("alasan", "Alasan pindah", { col: "col-sm-8", wajib: true, max: 500, area: true, ph: "mis. mengikuti orang tua pindah tugas" })}
        {isian("rencana_pindah", "Rencana mulai di sekolah baru", { col: "col-sm-4", tipe: "date" })}
      </div>
      <div className="small fw-semibold text-muted mb-1">Pemohon (yang menandatangani surat)</div>
      <div className="row g-2">
        {isian("nama_pemohon", "Nama orang tua/wali", { col: "col-sm-5", wajib: true })}
        <div className="col-sm-3">
          <label className="form-label small mb-1" htmlFor={id("hubungan")}>Hubungan<span className="text-danger"> *</span></label>
          <select id={id("hubungan")} className="form-select form-select-sm" value={f.hubungan_pemohon} onChange={ubah("hubungan_pemohon")}>
            {(hubungan || []).map((h) => <option key={h.kode} value={h.kode}>{h.nama}</option>)}
          </select>
        </div>
        {isian("wa_pemohon", "No. WhatsApp", { col: "col-sm-4", max: 30 })}
        {isian("alamat_pemohon", "Alamat orang tua/wali (terbaru)", { col: "col-12", max: 300 })}
      </div>
      <div className="d-flex gap-2 mt-3">
        <button type="submit" className="btn btn-sm btn-primary" disabled={sibuk} data-simpan-mutasi>{tombol}</button>
        {onBatal && <button type="button" className="btn btn-sm btn-link" onClick={onBatal}>Batal</button>}
      </div>
    </form>
  );
}

/** Daftar butir berkas wajib beserta tanda lengkap. */
export function Kelengkapan({ daftar }) {
  if (!daftar?.length) return null;
  return (
    <ul className="list-unstyled small mb-2" data-kelengkapan>
      {daftar.map((k) => (
        <li key={k.nama} className={k.sah ? "text-success" : k.ditolak ? "text-danger" : k.ada ? "text-warning-emphasis" : "text-muted"}>
          <i className={`bi ${k.sah ? "bi-check-circle-fill" : k.ditolak ? "bi-x-circle" : k.ada ? "bi-hourglass-split" : "bi-circle"} me-1`}></i>
          {k.nama}{k.sah ? "" : k.ditolak ? " (ditolak, unggah ulang)" : k.ada ? " (menunggu diperiksa)" : " (belum diunggah)"}
        </li>
      ))}
    </ul>
  );
}
