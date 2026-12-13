"use client";
import { useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { LABEL, LOKASI, WARNA, catatKehadiran, rincianStatus } from "@/app/lib/kehadiranStaf";

/**
 * Kartu kehadiran hari ini: tombol besar Hadir lalu Pulang (lokasi HP dicek terhadap radius sekolah; tanpa sinyal
 * disimpan di HP dengan jam saat ditekan). Untuk kepala sekolah/petugas Kepegawaian ditambah ringkasan sekolah.
 * d = payload kehadiran_staf dari /hari-ini atau hari_ini dari /kehadiran-staf/saya.
 */
export default function KartuKehadiranSaya({ d, onBerubah, ringkasSekolah = true }) {
  const [proses, setProses] = useState(null);
  const [antre, setAntre] = useState(null); // "MASUK" | "PULANG" yang menunggu sinyal
  if (!d) return null;
  const c = d.catatan;
  const st = d.status;
  const sudahMasuk = !!c?.jam_masuk || antre === "MASUK";
  const keterangan = !!c?.keterangan_status;

  const tekan = async (aksi) => {
    if (aksi === "PULANG" && d.jadwal && !d.bukan_hari_kerja) {
      const j = new Date();
      const menit = j.getHours() * 60 + j.getMinutes();
      const [h, m] = d.jadwal.pulang.split(":").map(Number);
      if (menit < h * 60 + m) {
        const ok = await Swal.fire({ icon: "question", title: "Pulang sebelum jam pulang?", text: `Jam pulang ${d.jadwal.pulang}. Presensi pulang sekarang akan tercatat pulang cepat.`,
          showCancelButton: true, confirmButtonText: "Ya, pulang", cancelButtonText: "Batal" });
        if (!ok.isConfirmed) return;
      }
    }
    setProses(aksi);
    try {
      const r = await catatKehadiran(aksi, { pakaiLokasi: d.lokasi_diatur });
      if (r.antre) {
        setAntre(aksi);
        Swal.fire({ icon: "info", title: "Disimpan di HP", text: `Anda sedang offline. ${aksi === "MASUK" ? "Hadir" : "Pulang"} tercatat dengan jam sekarang dan dikirim otomatis saat tersambung lagi.`, confirmButtonText: "Mengerti" });
        return;
      }
      const luar = ["LUAR", "TANPA"].includes(aksi === "MASUK" ? r.catatan?.lokasi_masuk : r.catatan?.lokasi_pulang);
      Swal.fire(luar
        ? { icon: "warning", title: "Tercatat, menunggu tinjauan", text: r.message, confirmButtonText: "Mengerti" }
        : { toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 });
      onBerubah?.();
    } catch (e) {
      Swal.fire("Belum tercatat", e.message, "warning");
    } finally { setProses(null); }
  };

  const tombol = (aksi, label, ikon, warna) => (
    <button type="button" className={`btn btn-lg ${warna} w-100`} disabled={!!proses} onClick={() => tekan(aksi)} data-tombol-kehadiran={aksi}>
      {proses === aksi ? <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span> : <i className={`bi ${ikon} me-2`} aria-hidden="true"></i>}
      {proses === aksi && d.lokasi_diatur ? "Membaca lokasi…" : label}
    </button>
  );

  return (
    <div className={`card mb-3 border-${st ? WARNA[st.kode] === "light" ? "secondary-subtle" : WARNA[st.kode] : "secondary-subtle"}`} data-kartu-kehadiran>
      <div className="card-body">
        {d.wajib && (
          <>
            <div className="d-flex align-items-center gap-2 mb-2">
              <i className={`bi ${c?.jam_pulang ? "bi-house-check-fill text-success" : sudahMasuk ? "bi-person-check-fill text-success" : "bi-person-badge text-primary"} fs-4`} aria-hidden="true"></i>
              <div className="me-auto">
                <div className="fw-bold">Kehadiran saya</div>
                <div className="small text-body-secondary" data-status-kehadiran>
                  {d.bukan_hari_kerja ? `${d.bukan_hari_kerja}.` : d.jadwal ? `Jam kerja ${d.jadwal.masuk}–${d.jadwal.pulang}` : ""}
                  {antre && <span className="text-warning"> · {antre === "MASUK" ? "Hadir" : "Pulang"} menunggu sinyal</span>}
                </div>
              </div>
              {st && st.kode !== "LIBUR" && <span className={`badge text-bg-${WARNA[st.kode]}`} data-badge-kehadiran={st.kode}>{st.label || LABEL[st.kode]}</span>}
            </div>
            {c && (
              <div className="small mb-2" data-rincian-kehadiran>
                {c.jam_masuk && <span className="me-3"><i className="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>Masuk <b>{c.jam_masuk}</b>{c.lokasi_masuk ? ` (${LOKASI[c.lokasi_masuk]}${c.jarak_masuk != null && c.lokasi_masuk === "LUAR" ? `, ± ${c.jarak_masuk} m` : ""})` : ""}</span>}
                {c.jam_pulang && <span className="me-3"><i className="bi bi-box-arrow-right me-1" aria-hidden="true"></i>Pulang <b>{c.jam_pulang}</b></span>}
                {rincianStatus(st) && <span className="text-body-secondary">{rincianStatus(st)}</span>}
                {c.keterangan && <div className="text-body-secondary">Keterangan: {c.keterangan}</div>}
                {c.perlu_tinjau && !c.tinjauan && <div className="text-warning"><i className="bi bi-hourglass-split me-1" aria-hidden="true"></i>Menunggu tinjauan kepala sekolah.</div>}
                {c.tinjauan === "DITOLAK" && <div className="text-danger">Presensi ditolak: {c.catatan_tinjauan}</div>}
              </div>
            )}
            {!keterangan && !c?.jam_pulang && (
              sudahMasuk
                ? tombol("PULANG", "Pulang", "bi-box-arrow-right", "btn-outline-primary")
                : tombol("MASUK", "Hadir", "bi-hand-index-thumb", d.bukan_hari_kerja ? "btn-outline-success" : "btn-success")
            )}
            {!d.lokasi_diatur && !keterangan && !c?.jam_pulang && <div className="small text-body-secondary mt-2">Lokasi sekolah belum diatur, jadi lokasi tidak diperiksa.</div>}
            {d.lokasi_diatur && !keterangan && !c?.jam_pulang && <div className="small text-body-secondary mt-2"><i className="bi bi-shield-lock me-1" aria-hidden="true"></i>Lokasi hanya dipakai untuk mengukur jarak ke sekolah (radius {d.radius_m} m); koordinat Anda tidak disimpan.</div>}
          </>
        )}
        {ringkasSekolah && d.sekolah && (
          <Link href="/dashboard/kehadiran-staf?tab=harian" className={`d-block text-decoration-none text-body ${d.wajib ? "border-top pt-2 mt-3" : ""}`} data-ringkas-kehadiran-sekolah>
            <div className="d-flex align-items-center gap-2">
              <i className="bi bi-people text-primary fs-5" aria-hidden="true"></i>
              <div className="me-auto small">
                <b>Staf hari ini:</b> {(d.sekolah.hitung.HADIR || 0) + (d.sekolah.hitung.TERLAMBAT || 0)} hadir dari {d.sekolah.jumlah_staf}
                {d.sekolah.hitung.TERLAMBAT ? ` · ${d.sekolah.hitung.TERLAMBAT} terlambat` : ""}
                {d.sekolah.perlu_tinjau ? <span className="text-warning"> · {d.sekolah.perlu_tinjau} perlu ditinjau</span> : ""}
                {d.sekolah.belum?.length > 0 && <div className="text-body-secondary text-truncate">Belum: {d.sekolah.belum.join(", ")}</div>}
              </div>
              <i className="bi bi-chevron-right" aria-hidden="true"></i>
            </div>
          </Link>
        )}
      </div>
    </div>
  );
}
