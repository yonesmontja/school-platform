"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { KATEGORI, PENGUMUMAN_EVENT, kabariBerubah, panggilPengumuman, teksWaktu } from "@/app/lib/pengumuman";
import BerkasTugas from "@/components/tugas/BerkasTugas";
import KonfirmasiPengumuman from "@/components/pengumuman/KonfirmasiPengumuman";
import Pengisi from "@/components/dashboard/Pengisi";
import RiwayatVersi from "@/components/editor/RiwayatVersi";
import { teksDariHtml } from "@/components/editor/EditorKaya";

const BIDANG_VERSI = [
  { label: "Judul", teks: (isi) => isi?.judul || "" },
  { label: "Isi", teks: (isi) => teksDariHtml(isi?.isi || "") },
];

export function BadgeKategori({ kategori }) {
  const k = KATEGORI[kategori] || KATEGORI.UMUM;
  return <span className={`badge bg-${k.warna}${k.warna === "warning" || k.warna === "info" ? " text-dark" : ""}`}><i className={`bi ${k.ikon} me-1`} aria-hidden="true"></i>{k.label}</span>;
}

/** Jendela baca satu pengumuman (membuka = menandai dibaca). onRekap(p) opsional untuk pembuat/pengelola. */
export function DetailPengumuman({ id, onTutup, onRekap }) {
  const [p, setP] = useState(null);
  const [versi, setVersi] = useState(false);

  const muat = useCallback(() => {
    panggilPengumuman(`/pengumuman/${id}`).then((d) => { setP(d.data); kabariBerubah(); })
      .catch((e) => { Swal.fire("Gagal membuka", e.message, "error"); onTutup(); });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { muat(); }, [muat]);

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={p ? p.judul : "Pengumuman"} style={{ background: "rgba(15,23,42,.45)" }} data-detail-pengumuman>
      <div className="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{p ? p.judul : "Memuat…"}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            {!p ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat pengumuman…</div> : (
              <>
                <div className="d-flex flex-wrap align-items-center gap-2 small text-body-secondary mb-3">
                  <BadgeKategori kategori={p.kategori} />
                  {p.disematkan && <span className="badge bg-light text-dark border"><i className="bi bi-pin-angle-fill me-1" aria-hidden="true"></i>Disematkan</span>}
                  <span><i className="bi bi-clock me-1" aria-hidden="true"></i>{teksWaktu(p.tayang_lokal)}</span>
                  <Pengisi pengisi={p.nama_pembuat} sebaris />
                  <span><i className="bi bi-people me-1" aria-hidden="true"></i>{p.sasaran_teks}</span>
                  {p.diperbarui_pada && <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle" title={new Date(p.diperbarui_pada).toLocaleString("id-ID")}>Diperbarui</span>}
                  {p.status !== "AKTIF" && <span className="badge bg-secondary">{p.status === "ARSIP" ? "Arsip" : "Terjadwal"}</span>}
                </div>
                {p.isi ? <div className="isi-kaya" dangerouslySetInnerHTML={{ __html: p.isi }} /> : <div className="text-muted">Tidak ada isi tambahan.</div>}
                {p.lampiran?.length > 0 && <div className="mt-3"><div className="small fw-semibold mb-1">Lampiran</div><BerkasTugas daftar={p.lampiran} label="Lampiran" /></div>}
                {p.konfirmasi && <KonfirmasiPengumuman id={p.id} konfirmasi={p.konfirmasi} onBerubah={muat} />}
                {p.jawaban_saya?.length > 0 && !p.konfirmasi && (
                  <div className="alert alert-success border mt-3 mb-0 small" data-jawaban-saya>
                    <i className="bi bi-check2-circle me-1" aria-hidden="true"></i>
                    {p.jawaban_saya.map((j) => `${j.jawaban_label}${j.alasan ? ` (${j.alasan})` : ""}`).join(" · ")}
                  </div>
                )}
                {p.kedaluwarsa_lokal && p.status === "AKTIF" && <div className="small text-muted mt-3">Tayang sampai {teksWaktu(p.kedaluwarsa_lokal)}.</div>}
                {p.versi?.length > 1 && (
                  <div className="mt-3">
                    <button type="button" className="btn btn-sm btn-link px-0" onClick={() => setVersi((v) => !v)}><i className="bi bi-clock-history me-1" aria-hidden="true"></i>Riwayat versi ({p.versi.length})</button>
                    {versi && <RiwayatVersi versi={p.versi} bidang={BIDANG_VERSI} />}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="modal-footer">
            {p?.boleh_rekap && onRekap && <button type="button" className="btn btn-sm btn-outline-primary me-auto" onClick={() => onRekap(p)}><i className="bi bi-eye me-1" aria-hidden="true"></i>Siapa yang sudah membaca</button>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onTutup}>Tutup</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Daftar pengumuman yang diterima akun ini (tayang / arsip), dengan saring kategori & cari.
 * portal = tampilan portal orang tua/siswa; idBuka = id dari tautan (Perlu Tindakan/pita) yang langsung dibuka.
 */
export default function DaftarPengumuman({ portal = false, idBuka = null, onRekap, segar = 0 }) {
  const [arsip, setArsip] = useState(false);
  const [data, setData] = useState(null);
  const [kategori, setKategori] = useState("");
  const [cari, setCari] = useState("");
  const [buka, setBuka] = useState(idBuka ? Number(idBuka) : null);

  const muat = useCallback(() => {
    panggilPengumuman(`/pengumuman${arsip ? "?arsip=1" : ""}`).then((d) => setData(d.data)).catch((e) => Swal.fire("Gagal memuat pengumuman", e.message, "error"));
  }, [arsip]);

  useEffect(() => { setData(null); muat(); }, [muat, segar]);
  useEffect(() => { if (idBuka) setBuka(Number(idBuka)); }, [idBuka]);
  useEffect(() => {
    window.addEventListener(PENGUMUMAN_EVENT, muat);
    return () => window.removeEventListener(PENGUMUMAN_EVENT, muat);
  }, [muat]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (data || []).filter((p) => (!kategori || p.kategori === kategori) && (!q || `${p.judul} ${p.nama_pembuat || ""}`.toLowerCase().includes(q)));
  }, [data, kategori, cari]);
  const belum = (data || []).filter((p) => !p.dibaca_pada && !p.milik_saya).length;

  return (
    <div data-daftar-pengumuman>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <div className="btn-group btn-group-sm" role="group" aria-label="Tayang atau arsip">
          <button type="button" className={`btn ${!arsip ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setArsip(false)}>Tayang{!arsip && belum > 0 ? <span className="badge bg-danger ms-1">{belum}</span> : null}</button>
          <button type="button" className={`btn ${arsip ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setArsip(true)}>Arsip</button>
        </div>
        <label className="visually-hidden" htmlFor="pg-kategori">Kategori</label>
        <select id="pg-kategori" className="form-select form-select-sm w-auto" value={kategori} onChange={(e) => setKategori(e.target.value)}>
          <option value="">Semua kategori</option>
          {Object.entries(KATEGORI).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="search" className="form-control form-control-sm" style={{ maxWidth: 240 }} placeholder="Cari judul…" aria-label="Cari pengumuman" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div>

      {!data ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat…</div>
        : tampil.length === 0 ? (
          <div className="text-center text-body-secondary py-5 border rounded">
            <i className="bi bi-megaphone fs-1 d-block mb-2" aria-hidden="true"></i>
            {arsip ? "Belum ada pengumuman di arsip." : portal ? "Belum ada pengumuman dari sekolah." : "Belum ada pengumuman untuk Anda."}
          </div>
        ) : (
          <div className="d-flex flex-column gap-2">
            {tampil.map((p) => {
              const baru = !p.dibaca_pada && !p.milik_saya && p.status === "AKTIF";
              const darurat = p.kategori === "DARURAT";
              return (
                <button type="button" key={p.id} onClick={() => setBuka(p.id)} data-kartu-pengumuman={p.judul}
                  className={`text-start border rounded p-3 bg-body ${darurat && baru ? "border-danger border-2" : baru ? "border-primary" : ""}`}>
                  <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                    {p.disematkan && <i className="bi bi-pin-angle-fill text-danger" title="Disematkan" aria-label="Disematkan"></i>}
                    <BadgeKategori kategori={p.kategori} />
                    {baru && <span className="badge bg-primary">Baru</span>}
                    {p.diperbarui_pada && <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">Diperbarui</span>}
                    <span className="small text-muted ms-auto">{teksWaktu(p.tayang_lokal)}</span>
                  </div>
                  <div className={`fw-semibold ${baru ? "" : "text-body"}`}>{p.judul}</div>
                  <div className="small text-muted d-flex flex-wrap gap-2 align-items-center">
                    <Pengisi pengisi={p.nama_pembuat} sebaris />
                    {!portal && <span>· {p.sasaran_teks}</span>}
                    {p.lampiran?.length > 0 && <span><i className="bi bi-paperclip" aria-hidden="true"></i>{p.lampiran.length}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}

      {buka && <DetailPengumuman id={buka} onTutup={() => { setBuka(null); muat(); }} onRekap={onRekap} />}
    </div>
  );
}
