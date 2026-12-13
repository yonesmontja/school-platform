"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { NAMA_HARI, ambilLokasi } from "@/app/lib/kehadiranStaf";

/** Aturan kehadiran: titik lokasi & radius sekolah, jam masuk/pulang per hari, toleransi terlambat (admin & kepala sekolah). */
export default function AturanKehadiran({ bolehUbah, onSimpan }) {
  const [f, setF] = useState(null);
  const [simpan, setSimpan] = useState(false);
  const [baca, setBaca] = useState(false);

  useEffect(() => {
    minta("GET", "/kehadiran-staf/aturan").then((a) => setF({
      lintang: a.lintang ?? "", bujur: a.bujur ?? "", radius_m: a.radius_m, toleransi_menit: a.toleransi_menit,
      jam: Object.fromEntries(Object.keys(NAMA_HARI).map((h) => [h, { aktif: !!a.jam?.[h], masuk: a.jam?.[h]?.masuk || "07:00", pulang: a.jam?.[h]?.pulang || "13:00" }])),
    })).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  if (!f) return <div className="text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat aturan…</div>;
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const ubahJam = (h, k, v) => setF((x) => ({ ...x, jam: { ...x.jam, [h]: { ...x.jam[h], [k]: v } } }));

  const pakaiLokasi = async () => {
    setBaca(true);
    const p = await ambilLokasi(20000);
    setBaca(false);
    if (!p) return Swal.fire("Lokasi tidak terbaca", "Izinkan akses lokasi di peramban dan nyalakan GPS, lalu coba lagi di halaman sekolah.", "warning");
    setF((x) => ({ ...x, lintang: p.lintang.toFixed(7), bujur: p.bujur.toFixed(7) }));
    Swal.fire({ toast: true, position: "top", icon: "success", title: `Lokasi terbaca (akurasi ± ${p.akurasi} m). Simpan untuk memakainya.`, showConfirmButton: false, timer: 3500 });
  };

  const kirim = async (e) => {
    e.preventDefault();
    setSimpan(true);
    try {
      const body = {
        lintang: f.lintang === "" ? null : Number(f.lintang), bujur: f.bujur === "" ? null : Number(f.bujur),
        radius_m: Number(f.radius_m), toleransi_menit: Number(f.toleransi_menit),
        jam: Object.fromEntries(Object.entries(f.jam).filter(([, j]) => j.aktif).map(([h, j]) => [h, { masuk: j.masuk, pulang: j.pulang }])),
      };
      const r = await minta("PUT", "/kehadiran-staf/aturan", body);
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 });
      onSimpan?.();
    } catch (err) { Swal.fire("Belum tersimpan", err.message, "warning"); } finally { setSimpan(false); }
  };

  const peta = f.lintang !== "" && f.bujur !== "" ? `https://www.openstreetmap.org/?mlat=${f.lintang}&mlon=${f.bujur}#map=18/${f.lintang}/${f.bujur}` : null;
  return (
    <form onSubmit={kirim} style={{ maxWidth: 720 }} data-aturan-kehadiran>
      {!bolehUbah && <div className="alert alert-secondary py-2 small">Aturan diatur admin atau kepala sekolah. Anda hanya dapat melihatnya.</div>}
      <fieldset disabled={!bolehUbah} className="border-0 p-0 m-0">
        <div className="card mb-3"><div className="card-body">
          <h2 className="h6 fw-bold">Lokasi sekolah</h2>
          <p className="small text-body-secondary">Presensi dari HP dibandingkan dengan titik ini. Di luar radius tetap tercatat, tetapi ditandai untuk ditinjau kepala sekolah. Kosongkan untuk tidak memeriksa lokasi.</p>
          <div className="row g-2 align-items-end">
            <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="ak-lat">Lintang</label><input id="ak-lat" className="form-control form-control-sm" inputMode="decimal" value={f.lintang} onChange={(e) => ubah("lintang", e.target.value)} placeholder="-2.5330000" /></div>
            <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="ak-lng">Bujur</label><input id="ak-lng" className="form-control form-control-sm" inputMode="decimal" value={f.bujur} onChange={(e) => ubah("bujur", e.target.value)} placeholder="140.7170000" /></div>
            <div className="col-6 col-md-2"><label className="form-label small mb-1" htmlFor="ak-radius">Radius (m)</label><input id="ak-radius" type="number" min="20" max="5000" className="form-control form-control-sm" value={f.radius_m} onChange={(e) => ubah("radius_m", e.target.value)} required /></div>
            <div className="col-12 col-md-4"><button type="button" className="btn btn-outline-primary btn-sm w-100" onClick={pakaiLokasi} disabled={baca}>
              {baca ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-crosshair me-1" aria-hidden="true"></i>}Pakai lokasi saya sekarang</button></div>
          </div>
          {peta && <a className="small d-inline-block mt-2" href={peta} target="_blank" rel="noopener noreferrer"><i className="bi bi-map me-1" aria-hidden="true"></i>Periksa titik di peta</a>}
        </div></div>

        <div className="card mb-3"><div className="card-body">
          <h2 className="h6 fw-bold">Jam kerja</h2>
          <p className="small text-body-secondary">Hari libur dan hari yang bukan hari sekolah di Kalender Akademik otomatis tidak dihitung. Perubahan berlaku untuk presensi berikutnya.</p>
          {Object.entries(NAMA_HARI).map(([h, nama]) => (
            <div key={h} className="row g-2 align-items-center mb-2" data-jam-hari={nama}>
              <div className="col-4 col-md-3"><div className="form-check mb-0">
                <input className="form-check-input" type="checkbox" id={`ak-h${h}`} checked={f.jam[h].aktif} onChange={(e) => ubahJam(h, "aktif", e.target.checked)} />
                <label className="form-check-label small" htmlFor={`ak-h${h}`}>{nama}</label></div></div>
              <div className="col-4 col-md-3"><input type="time" aria-label={`Jam masuk ${nama}`} className="form-control form-control-sm" value={f.jam[h].masuk} disabled={!f.jam[h].aktif} onChange={(e) => ubahJam(h, "masuk", e.target.value)} /></div>
              <div className="col-4 col-md-3"><input type="time" aria-label={`Jam pulang ${nama}`} className="form-control form-control-sm" value={f.jam[h].pulang} disabled={!f.jam[h].aktif} onChange={(e) => ubahJam(h, "pulang", e.target.value)} /></div>
            </div>
          ))}
          <div className="row g-2 align-items-center mt-2">
            <div className="col-auto"><label className="form-label small mb-0" htmlFor="ak-tol">Toleransi terlambat</label></div>
            <div className="col-auto"><div className="input-group input-group-sm"><input id="ak-tol" type="number" min="0" max="180" className="form-control" style={{ width: 80 }} value={f.toleransi_menit} onChange={(e) => ubah("toleransi_menit", e.target.value)} required /><span className="input-group-text">menit</span></div></div>
          </div>
        </div></div>
        {bolehUbah && <button type="submit" className="btn btn-primary" disabled={simpan} data-simpan-aturan-kehadiran>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan aturan</button>}
      </fieldset>
    </form>
  );
}
