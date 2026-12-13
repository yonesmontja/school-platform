"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import KartuKehadiranSaya from "@/components/kehadiran/KartuKehadiranSaya";
import HarianStaf from "@/components/kehadiran/HarianStaf";
import RekapStaf from "@/components/kehadiran/RekapStaf";
import AturanKehadiran from "@/components/kehadiran/AturanKehadiran";
import IzinStaf from "@/components/kehadiran/IzinStaf";
import { LABEL, LOKASI, WARNA, namaBulan, rincianStatus, tanggalPendek } from "@/app/lib/kehadiranStaf";

/** Kehadiran guru & staf: presensi saya + riwayat; pantauan harian, rekap bulanan, aturan (sesuai hak akun). */
export default function KehadiranStafPage() {
  const [tab, setTab] = useState(null);
  const [data, setData] = useState(null);
  const [bulan, setBulan] = useState("");

  const muat = useCallback(async (b) => {
    try {
      const d = await minta("GET", `/kehadiran-staf/saya${b ? `?bulan=${b}` : ""}`);
      setData(d);
      setBulan(d.bulan);
      return d;
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); return null; }
  }, []);

  useEffect(() => {
    muat().then((d) => {
      if (!d) return;
      const diminta = new URLSearchParams(window.location.search).get("tab");
      const boleh = { saya: d.hari_ini?.wajib, izin: d.hari_ini?.wajib || d.boleh.lihat, harian: d.boleh.lihat, rekap: d.boleh.lihat, aturan: d.boleh.aturan || d.boleh.lihat };
      setTab(diminta && boleh[diminta] ? diminta : d.hari_ini?.wajib ? "saya" : "harian");
    });
  }, [muat]);

  const pilihTab = (k) => {
    setTab(k);
    window.history.replaceState(null, "", k === "saya" ? "/dashboard/kehadiran-staf" : `/dashboard/kehadiran-staf?tab=${k}`);
  };

  if (!data || !tab) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat kehadiran…</div>;
  const tabs = [
    ...(data.hari_ini?.wajib ? [["saya", "Kehadiran saya"]] : []),
    ...(data.hari_ini?.wajib || data.boleh.lihat ? [["izin", "Izin & pengganti"]] : []),
    ...(data.boleh.lihat ? [["harian", "Pantauan harian"], ["rekap", "Rekap bulanan"]] : []),
    ...(data.boleh.aturan || data.boleh.lihat ? [["aturan", "Aturan"]] : []),
  ];

  return (
    <div className="container-fluid py-3" data-halaman-kehadiran-staf>
      <div className="mb-3">
        <h1 className="h4 mb-0"><i className="bi bi-person-badge me-2" aria-hidden="true"></i>Kehadiran Guru &amp; Staf</h1>
        <div className="small text-body-secondary">Presensi Hadir dan Pulang dari HP, status otomatis menurut jam kerja dan Kalender Akademik, rekap bulanan.</div>
      </div>
      {tabs.length > 1 && (
        <ul className="nav nav-tabs mb-3" role="tablist">
          {tabs.map(([k, l]) => (
            <li key={k} className="nav-item" role="presentation"><button type="button" role="tab" aria-selected={tab === k} className={`nav-link ${tab === k ? "active" : ""}`} onClick={() => pilihTab(k)} data-tab-kehadiran={k}>{l}</button></li>
          ))}
        </ul>
      )}

      {tab === "saya" && (
        <div style={{ maxWidth: 680 }}>
          <KartuKehadiranSaya d={data.hari_ini} onBerubah={() => muat(bulan)} ringkasSekolah={false} />
          <div className="d-flex align-items-center gap-2 mb-2">
            <h2 className="h6 fw-bold mb-0 me-auto">Riwayat {namaBulan(bulan)}</h2>
            <label className="visually-hidden" htmlFor="ks-bulan-saya">Bulan</label>
            <input id="ks-bulan-saya" type="month" className="form-control form-control-sm w-auto" value={bulan} onChange={(e) => e.target.value && muat(e.target.value)} />
          </div>
          {data.riwayat.length === 0 && <div className="card card-body small text-body-secondary">Belum ada hari kerja pada bulan ini.</div>}
          <div className="list-group" data-riwayat-kehadiran>
            {data.riwayat.map((r) => (
              <div key={r.tanggal} className="list-group-item d-flex align-items-center gap-2">
                <div className="me-auto">
                  <div className="fw-semibold small">{tanggalPendek(r.tanggal)}</div>
                  <div className="small text-body-secondary">
                    {[r.catatan?.jam_masuk && `Masuk ${r.catatan.jam_masuk}`, r.catatan?.jam_pulang && `Pulang ${r.catatan.jam_pulang}`,
                      r.catatan?.lokasi_masuk && r.catatan.lokasi_masuk !== "DALAM" && LOKASI[r.catatan.lokasi_masuk], rincianStatus(r.status), r.catatan?.keterangan].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>
                {r.status && <span className={`badge text-bg-${WARNA[r.status.kode]}`}>{r.status.label || LABEL[r.status.kode]}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      {tab === "izin" && <IzinStaf />}
      {tab === "harian" && <HarianStaf />}
      {tab === "rekap" && <RekapStaf />}
      {tab === "aturan" && <AturanKehadiran bolehUbah={data.boleh.aturan} onSimpan={() => muat(bulan)} />}
    </div>
  );
}
