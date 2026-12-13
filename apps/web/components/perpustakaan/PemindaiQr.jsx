"use client";
// Pemindai QR untuk sirkulasi perpustakaan: kamera belakang HP (BarcodeDetector bawaan Chrome Android, jsQR sebagai
// cadangan di peramban lain) dan kolom ketik yang juga menerima pemindai barcode USB (mengetik kode lalu Enter).
import { useCallback, useEffect, useRef, useState } from "react";
import { bukaKamera, pesanKamera } from "@/components/omr/kamera";

function bunyi() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 1200; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.09); setTimeout(() => ctx.close(), 300);
  } catch { /* tanpa suara */ }
}

/** onKode(teks) dipanggil sekali per kode (kode yang sama diabaikan 2,5 detik). */
export default function PemindaiQr({ onKode, petunjuk = "Arahkan kamera ke QR kartu pelajar atau label buku", sibuk = false }) {
  const video = useRef(null);
  const kanvas = useRef(null);
  const aliran = useRef(null);
  const terakhir = useRef({ teks: "", waktu: 0 });
  const panggil = useRef(onKode);
  const [kamera, setKamera] = useState(false);
  const [galat, setGalat] = useState("");
  const [ketik, setKetik] = useState("");
  panggil.current = onKode;

  const tangkap = useCallback((teks) => {
    const t = String(teks || "").trim();
    if (!t) return;
    const kini = Date.now();
    if (t === terakhir.current.teks && kini - terakhir.current.waktu < 2500) return;
    terakhir.current = { teks: t, waktu: kini };
    bunyi();
    panggil.current?.(t);
  }, []);

  const tutup = useCallback(() => {
    aliran.current?.getTracks().forEach((x) => x.stop());
    aliran.current = null;
    setKamera(false);
  }, []);

  const buka = async () => {
    setGalat("");
    try {
      aliran.current = await bukaKamera([1280]);
      setKamera(true);
    } catch (e) { setGalat(await pesanKamera(e)); }
  };

  useEffect(() => {
    if (!kamera || !video.current || !aliran.current) return undefined;
    const v = video.current;
    v.srcObject = aliran.current;
    v.play().catch(() => {});
    let henti = false;
    let detektor = null;
    let jsQR = null;
    (async () => {
      try {
        if ("BarcodeDetector" in window && (await window.BarcodeDetector.getSupportedFormats()).includes("qr_code")) detektor = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch { detektor = null; }
      if (!detektor) jsQR = (await import("jsqr")).default;
      const langkah = async () => {
        if (henti) return;
        if (v.readyState >= 2 && v.videoWidth) {
          try {
            if (detektor) {
              const hasil = await detektor.detect(v);
              if (hasil[0]?.rawValue) tangkap(hasil[0].rawValue);
            } else if (jsQR && kanvas.current) {
              const skala = Math.min(1, 720 / v.videoWidth);
              const w = Math.round(v.videoWidth * skala); const h = Math.round(v.videoHeight * skala);
              const c = kanvas.current; c.width = w; c.height = h;
              const ctx = c.getContext("2d", { willReadFrequently: true });
              ctx.drawImage(v, 0, 0, w, h);
              const kode = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
              if (kode?.data) tangkap(kode.data);
            }
          } catch { /* bingkai gagal dibaca: coba lagi */ }
        }
        setTimeout(langkah, 220);
      };
      langkah();
    })();
    return () => { henti = true; };
  }, [kamera, tangkap]);

  useEffect(() => tutup, [tutup]);

  const kirim = (e) => { e.preventDefault(); const t = ketik; setKetik(""); terakhir.current = { teks: "", waktu: 0 }; tangkap(t); };

  return (
    <div data-pemindai-qr>
      {kamera ? (
        <div className="position-relative mb-2 bg-dark rounded overflow-hidden" style={{ maxWidth: 420 }}>
          <video ref={video} playsInline muted className="w-100 d-block" style={{ maxHeight: 300, objectFit: "cover" }} />
          <div className="position-absolute top-50 start-50 translate-middle border border-3 border-warning rounded" style={{ width: 170, height: 170, opacity: 0.8 }} />
          <button type="button" className="btn btn-sm btn-light position-absolute top-0 end-0 m-2" onClick={tutup}><i className="bi bi-x-lg me-1"></i>Tutup kamera</button>
          {sibuk && <div className="position-absolute bottom-0 start-0 m-2 badge text-bg-light">Memproses…</div>}
        </div>
      ) : (
        <button type="button" className="btn btn-primary mb-2" onClick={buka}><i className="bi bi-qr-code-scan me-1"></i>Pindai dengan kamera</button>
      )}
      <canvas ref={kanvas} className="d-none" />
      {galat && <div className="alert alert-warning small py-2">{galat}</div>}
      <form className="input-group input-group-sm" style={{ maxWidth: 420 }} onSubmit={kirim}>
        <span className="input-group-text"><i className="bi bi-upc-scan"></i></span>
        <input className="form-control" value={ketik} onChange={(e) => setKetik(e.target.value)} placeholder="Ketik kode (BK-000123) atau pakai pemindai USB" aria-label="Kode buku atau kartu" data-kode-ketik />
        <button className="btn btn-outline-primary" type="submit" disabled={!ketik.trim()}>Cari</button>
      </form>
      <div className="small text-muted mt-1">{petunjuk}</div>
    </div>
  );
}
