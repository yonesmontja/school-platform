"use client";
import { useEffect, useState } from "react";
import { API_URL } from "@/app/lib/config";

const waktu = (t) => (t ? new Date(t).toLocaleString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jayapura" }) + " WIT" : "-");

/** Hasil cek kode tanda tangan elektronik (dibaca di peramban dari API publik). */
export default function HasilTte({ kode }) {
  const [hasil, setHasil] = useState(null);
  useEffect(() => {
    fetch(`${API_URL}/verifikasi-tte/${encodeURIComponent(kode)}`, { headers: { Accept: "application/json" } })
      .then(async (r) => setHasil({ ok: r.ok, ...(await r.json().catch(() => ({}))) }))
      .catch(() => setHasil({ ok: false, message: "Tidak dapat menghubungi server. Periksa sambungan internet lalu muat ulang." }));
  }, [kode]);

  if (!hasil) return <div className="card"><div className="card-body text-muted">Memeriksa kode {kode}…</div></div>;
  if (!hasil.ok) {
    return (
      <div className="card border-danger" data-verifikasi-tte="tidak-ditemukan">
        <div className="card-body">
          <h2 className="h5 text-danger"><i className="bi bi-x-octagon me-2"></i>Tanda tangan tidak terverifikasi</h2>
          <p className="mb-0">{hasil.message || "Kode tidak ditemukan."} Kode yang diperiksa: <b>{kode}</b>.</p>
        </div>
      </div>
    );
  }
  const d = hasil.data;
  const baris = (label, isi) => <><dt className="col-sm-4 fw-normal text-muted">{label}</dt><dd className="col-sm-8 mb-2">{isi || "-"}</dd></>;
  return (
    <div className={`card ${d.dicabut ? "border-danger" : "border-success"}`} data-verifikasi-tte={d.dicabut ? "dicabut" : "sah"}>
      <div className="card-body">
        {d.dicabut
          ? <h2 className="h5 text-danger"><i className="bi bi-exclamation-octagon me-2"></i>Tanda tangan ini sudah dicabut</h2>
          : <h2 className="h5 text-success"><i className="bi bi-patch-check-fill me-2"></i>Tanda tangan elektronik sah dan tercatat</h2>}
        {d.dicabut && <p className="text-danger">Dicabut {waktu(d.dicabut_pada)}{d.alasan_cabut ? `. Alasan: ${d.alasan_cabut}` : ""}. Dokumen dengan kode ini tidak berlaku lagi.</p>}
        <dl className="row mb-0">
          {baris("Ditandatangani oleh", <b>{d.nama}</b>)}
          {baris("Jabatan", d.jabatan)}
          {d.nip && baris("NIP", d.nip)}
          {baris("Dokumen", d.judul)}
          {baris("Waktu", waktu(d.ditandatangani_pada))}
          {baris("Stempel sekolah", d.stempel ? "Dibubuhkan (pengesahan kepala sekolah)" : "Tidak")}
          {baris("Instansi", d.sekolah)}
          {baris("Kode", <span className="font-monospace">{d.kode}</span>)}
          {baris("Sidik dokumen", <span className="font-monospace small">{d.sidik}…</span>)}
        </dl>
        <p className="small text-muted mt-3 mb-0">
          Tanda tangan elektronik tidak tersertifikasi yang dibuat dengan PIN pribadi penanda tangan di sistem sekolah (UU ITE, PP 71/2019).
          Bila isi dokumen yang Anda pegang berbeda dari keterangan di atas, hubungi sekolah.
        </p>
      </div>
    </div>
  );
}
