"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSitusDemo, sisaWaktu, formatWaktu } from "@/app/lib/situsDemo";

/**
 * Pita "MODE UJI COBA" di situs demo.saprapor.com (dasbor & halaman masuk): hitung mundur sampai data uji coba
 * dihapus, tautan ke perubahan yang dibuat akun ini, dan sisa jatah AI hari ini. Tidak tampil di situs asli.
 */
export default function PitaUjiCoba({ halamanMasuk = false }) {
  const s = useSitusDemo({ segarkanTiap: 5 * 60 * 1000 });
  const [kini, setKini] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setKini(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);
  if (!s?.demo) return null;

  const sisa = s.berakhir_pada ? Math.max(0, (new Date(s.berakhir_pada).getTime() - kini) / 1000) : null;
  const berjalan = s.status === "BERJALAN" && sisa > 0;
  const habis = s.status === "SELESAI" || (s.status === "BERJALAN" && sisa <= 0);
  const warna = habis ? "alert-secondary" : sisa != null && sisa < 24 * 3600 ? "alert-danger" : "alert-warning";

  return (
    <div className={`alert ${warna} d-flex flex-wrap align-items-center gap-2 py-2 px-3 small mb-3 border-0 shadow-sm`} role="status" data-pita-uji-coba={s.status}>
      <span className="badge text-bg-dark text-uppercase" style={{ letterSpacing: ".04em" }}><i className="bi bi-flask me-1"></i>Mode uji coba</span>
      {habis ? (
        <span>Masa uji coba sudah berakhir dan semua data uji coba sudah dihapus. Terima kasih telah mencoba SAPrapor.</span>
      ) : berjalan ? (
        <span>
          Data di sini salinan tersamar (nama siswa, orang tua, dan guru adalah nama rekaan). Semua yang Anda tambah atau ubah
          disimpan terpisah dan <b>dihapus otomatis dalam {sisaWaktu(sisa)}</b>
          <span className="text-body-secondary"> ({formatWaktu(s.berakhir_pada)})</span>. WhatsApp &amp; email tidak dikirim.
        </span>
      ) : (
        <span>
          Data di sini salinan tersamar (nama rekaan). Masa uji coba {s.jam_uji / 24 === 7 ? "7×24 jam" : `${s.jam_uji} jam`} mulai
          dihitung saat akun penguji pertama kali masuk; setelah itu semua perubahan dihapus otomatis.
        </span>
      )}
      {!halamanMasuk && !habis && (
        <span className="ms-auto d-flex align-items-center gap-3">
          <span title="Permintaan AI hari ini (dibatasi di situs uji coba)"><i className="bi bi-stars me-1"></i>AI {s.ai_terpakai}/{s.ai_batas} hari ini</span>
          <Link href="/dashboard/log-aktivitas?saya=1" className="fw-semibold" data-tautan-perubahan-saya>
            <i className="bi bi-clock-history me-1"></i>Perubahan Anda
          </Link>
        </span>
      )}
    </div>
  );
}
