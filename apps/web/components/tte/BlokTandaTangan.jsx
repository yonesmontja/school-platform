"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

// Tampilan tanda tangan elektronik di dokumen: bentuk GORESAN (goresan + QR kecil) atau BLOK ("Ditandatangani secara
// elektronik" dalam kotak dengan QR). Stempel sekolah menimpa sebagian tanda tangan, hanya untuk kepala sekolah.
export const tautanVerifikasiTte = (kode) => (typeof window !== "undefined" ? `${window.location.origin}/verifikasi/tte/${kode}` : `/verifikasi/tte/${kode}`);

const tglPanjang = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "");

export default function BlokTandaTangan({ bentuk = "GORESAN", goresan, stempel, identitas = {}, kode = "CONTOH0000", tanggal = new Date(), labelNip = "NIP" }) {
  const [qr, setQr] = useState(null);
  useEffect(() => {
    QRCode.toDataURL(tautanVerifikasiTte(kode), { margin: 0, width: 160, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(null));
  }, [kode]);

  const cap = stempel ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={stempel} alt="Stempel sekolah" data-tte-stempel style={{ position: "absolute", width: 108, height: 108, left: bentuk === "BLOK" ? -26 : -6, top: bentuk === "BLOK" ? -18 : -22, maxWidth: "none", maxHeight: "none", objectFit: "contain", zIndex: 2, mixBlendMode: "multiply", pointerEvents: "none" }} />
  ) : null;

  if (bentuk === "BLOK") {
    return (
      <div style={{ fontFamily: "'Times New Roman', serif", color: "#111", width: 300 }} data-tte-blok>
        <div style={{ fontSize: 13, marginBottom: 6 }}>{identitas.jabatan || "Jabatan"},</div>
        <div style={{ position: "relative", display: "flex", gap: 10, alignItems: "center", border: "1.5px solid #1e3a8a", borderRadius: 6, padding: "8px 10px", background: "#f8fafc" }}>
          {cap}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt="QR verifikasi" width={62} height={62} style={{ position: "relative" }} /> : <div style={{ width: 62, height: 62 }} />}
          <div style={{ fontFamily: "Arial, sans-serif", fontSize: 10.5, lineHeight: 1.35, position: "relative" }}>
            <div style={{ fontWeight: 700, color: "#1e3a8a" }}>Ditandatangani secara elektronik</div>
            <div>oleh <b>{identitas.nama || "Nama"}</b></div>
            <div>{tglPanjang(tanggal)}</div>
            <div style={{ color: "#475569" }}>Kode {kode}</div>
          </div>
        </div>
        {identitas.nip && <div style={{ fontSize: 12.5, marginTop: 6 }}>{labelNip}. {identitas.nip}</div>}
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "'Times New Roman', serif", color: "#111", width: 260, textAlign: "center" }} data-tte-goresan>
      <div style={{ fontSize: 13 }}>{identitas.jabatan || "Jabatan"},</div>
      <div style={{ position: "relative", height: 76, display: "flex", alignItems: "center", justifyContent: "center", margin: "4px 0" }}>
        {cap}
        {goresan
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={goresan} alt="Goresan tanda tangan" style={{ maxHeight: 72, maxWidth: 190, position: "relative" }} />
          : <span style={{ fontSize: 11, color: "#94a3b8", fontFamily: "Arial, sans-serif" }}>(goresan belum dibuat)</span>}
      </div>
      <div style={{ fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3, fontSize: 13 }}>{identitas.nama || "Nama"}</div>
      {identitas.nip && <div style={{ fontSize: 12.5 }}>{labelNip}. {identitas.nip}</div>}
      <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "center", marginTop: 6, fontFamily: "Arial, sans-serif", fontSize: 9, color: "#475569" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt="QR verifikasi" width={34} height={34} />}
        <span style={{ textAlign: "left" }}>Ditandatangani secara elektronik<br />{tglPanjang(tanggal)} · Kode {kode}</span>
      </div>
    </div>
  );
}
