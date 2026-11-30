"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Papan gores tanda tangan: digores dengan jari, pena, atau tetikus. Garis dihaluskan dan menipis saat digores cepat
// seperti tinta pulpen. Hasilnya PNG transparan yang dipangkas rapat ke goresan.
const TINTA = [["#0f172a", "Hitam"], ["#1d3fa8", "Biru"]];

export default function PapanGores({ onSimpan, menyimpan = false }) {
  const kanvasRef = useRef(null);
  const goresan = useRef([]); // [{ warna, titik: [{x,y,w}] }]
  const aktif = useRef(null);
  const [jumlah, setJumlah] = useState(0);
  const [tinta, setTinta] = useState(TINTA[0][0]);

  const ukur = useCallback(() => {
    const k = kanvasRef.current;
    if (!k) return null;
    const r = k.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (k.width !== Math.round(r.width * dpr) || k.height !== Math.round(r.height * dpr)) {
      k.width = Math.round(r.width * dpr);
      k.height = Math.round(r.height * dpr);
    }
    return { k, r, dpr };
  }, []);

  const gambarGores = (ctx, g) => {
    const t = g.titik;
    ctx.strokeStyle = ctx.fillStyle = g.warna;
    ctx.lineCap = ctx.lineJoin = "round";
    if (t.length === 1) { ctx.beginPath(); ctx.arc(t[0].x, t[0].y, t[0].w / 2, 0, Math.PI * 2); ctx.fill(); return; }
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1], b = t[i];
      const m1 = i > 1 ? { x: (t[i - 2].x + a.x) / 2, y: (t[i - 2].y + a.y) / 2 } : a;
      const m2 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      ctx.lineWidth = (a.w + b.w) / 2;
      ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.quadraticCurveTo(a.x, a.y, m2.x, m2.y); ctx.stroke();
    }
  };

  const gambarUlang = useCallback(() => {
    const u = ukur();
    if (!u) return;
    const ctx = u.k.getContext("2d");
    ctx.setTransform(u.dpr, 0, 0, u.dpr, 0, 0);
    ctx.clearRect(0, 0, u.r.width, u.r.height);
    for (const g of goresan.current) gambarGores(ctx, g);
    if (aktif.current) gambarGores(ctx, aktif.current);
  }, [ukur]);

  useEffect(() => {
    gambarUlang();
    const ro = new ResizeObserver(() => gambarUlang());
    if (kanvasRef.current) ro.observe(kanvasRef.current);
    return () => ro.disconnect();
  }, [gambarUlang]);

  const titikDari = (e) => {
    const r = kanvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now(), tekan: e.pressure };
  };

  const mulai = (e) => {
    e.preventDefault();
    kanvasRef.current.setPointerCapture?.(e.pointerId);
    const p = titikDari(e);
    aktif.current = { warna: tinta, titik: [{ ...p, w: 2.6 }] };
    gambarUlang();
  };
  const gerak = (e) => {
    if (!aktif.current) return;
    e.preventDefault();
    const daftar = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of daftar.length ? daftar : [e]) {
      const p = titikDari(ev);
      const t = aktif.current.titik;
      const akhir = t[t.length - 1];
      const jarak = Math.hypot(p.x - akhir.x, p.y - akhir.y);
      if (jarak < 1.2) continue;
      const laju = jarak / Math.max(1, p.t - akhir.t);
      // Pena bertekanan memakai tekanan; jari/tetikus memakai kecepatan (cepat = tipis)
      const target = ev.pointerType === "pen" && p.tekan > 0 ? 1.2 + p.tekan * 3.4 : Math.max(1.1, Math.min(3.6, 3.8 - laju * 1.1));
      t.push({ ...p, w: akhir.w * 0.6 + target * 0.4 });
    }
    gambarUlang();
  };
  const selesai = () => {
    if (!aktif.current) return;
    goresan.current.push(aktif.current);
    aktif.current = null;
    setJumlah(goresan.current.length);
    gambarUlang();
  };

  const urungkan = () => { goresan.current.pop(); setJumlah(goresan.current.length); gambarUlang(); };
  const bersihkan = () => { goresan.current = []; setJumlah(0); gambarUlang(); };

  // Ekspor: digambar ulang 3× lebih tajam lalu dipangkas ke kotak goresan + sedikit tepi
  const simpan = () => {
    const semua = goresan.current.flatMap((g) => g.titik);
    if (!semua.length) return;
    const tepi = 6;
    const x0 = Math.min(...semua.map((p) => p.x - p.w)) - tepi, y0 = Math.min(...semua.map((p) => p.y - p.w)) - tepi;
    const x1 = Math.max(...semua.map((p) => p.x + p.w)) + tepi, y1 = Math.max(...semua.map((p) => p.y + p.w)) + tepi;
    const skala = 3;
    const k = document.createElement("canvas");
    k.width = Math.max(1, Math.round((x1 - x0) * skala));
    k.height = Math.max(1, Math.round((y1 - y0) * skala));
    const ctx = k.getContext("2d");
    ctx.setTransform(skala, 0, 0, skala, -x0 * skala, -y0 * skala);
    for (const g of goresan.current) gambarGores(ctx, g);
    onSimpan?.(k.toDataURL("image/png"));
  };

  return (
    <div data-papan-gores>
      <div className="position-relative border rounded-3 bg-white" style={{ height: 210 }}>
        <canvas
          ref={kanvasRef}
          className="w-100 h-100 d-block rounded-3"
          style={{ touchAction: "none", cursor: "crosshair" }}
          aria-label="Papan gores tanda tangan. Goreskan tanda tangan dengan jari, pena, atau tetikus."
          onPointerDown={mulai} onPointerMove={gerak} onPointerUp={selesai} onPointerCancel={selesai} onPointerLeave={selesai}
        />
        <div className="position-absolute start-0 end-0 mx-4 border-bottom border-secondary-subtle" style={{ bottom: 52, pointerEvents: "none" }}></div>
        {jumlah === 0 && (
          <div className="position-absolute top-50 start-50 translate-middle text-muted small text-center" style={{ pointerEvents: "none" }}>
            <i className="bi bi-pen d-block fs-4 mb-1"></i>Goreskan tanda tangan Anda di sini
          </div>
        )}
      </div>
      <div className="d-flex flex-wrap align-items-center gap-2 mt-2">
        <div className="btn-group btn-group-sm" role="group" aria-label="Warna tinta">
          {TINTA.map(([w, l]) => (
            <button key={w} type="button" className={`btn btn-outline-secondary ${tinta === w ? "active" : ""}`} aria-pressed={tinta === w} onClick={() => setTinta(w)}>
              <span className="d-inline-block rounded-circle me-1 align-middle" style={{ width: 10, height: 10, background: w }}></span>{l}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={urungkan} disabled={!jumlah}><i className="bi bi-arrow-counterclockwise me-1"></i>Urungkan</button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={bersihkan} disabled={!jumlah}><i className="bi bi-eraser me-1"></i>Bersihkan</button>
        <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={simpan} disabled={!jumlah || menyimpan} data-gores-simpan>
          {menyimpan ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-check2 me-1"></i>}Simpan goresan
        </button>
      </div>
    </div>
  );
}
