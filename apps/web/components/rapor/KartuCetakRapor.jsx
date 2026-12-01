"use client";
// Kartu riwayat cetak rapor satu siswa di Pusat Rapor: berapa kali dibuka untuk dicetak / disimpan PDF, kapan terakhir,
// oleh siapa. Klik membuka halaman Riwayat Cetak Rapor yang tersaring ke siswa itu.
import { useEffect, useState } from "react";
import Link from "next/link";
import { minta } from "@/components/banksoal/api";

export const waktuCetak = (v) => (v ? new Date(v).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** Catat satu kali cetak rapor (tidak menghalangi cetak bila gagal). portal: dari portal siswa/orang tua. */
export function catatCetakRapor({ portal = false, idSiswa, idPeriode, idTerbit = null, jenis = "lengkap" }) {
  if (!idSiswa || !idPeriode) return Promise.resolve(null);
  return minta("POST", portal ? "/portal/rapor/cetak" : "/rapor/cetak", { id_siswa: idSiswa, id_periode: idPeriode, id_terbit: idTerbit || null, jenis_dokumen: jenis })
    .then((r) => r.data).catch(() => null);
}

export default function KartuCetakRapor({ idSiswa, idPeriode, idKelas, segar }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!idSiswa || !idPeriode) return;
    let hidup = true;
    minta("GET", `/rapor/cetak/ringkas?${new URLSearchParams({ id_siswa: idSiswa, id_periode: idPeriode })}`)
      .then((r) => { if (hidup) setD(r.data); }).catch(() => { if (hidup) setD(null); });
    return () => { hidup = false; };
  }, [idSiswa, idPeriode, segar]);
  const tautan = `/dashboard/rapor/riwayat-cetak?${new URLSearchParams({ id_periode: idPeriode || "", id_kelas: idKelas || "", id_siswa: idSiswa || "" })}`;
  return (
    <Link href={tautan} className="info-box shadow-sm mb-0 h-100 text-decoration-none text-reset" data-kartu-cetak-rapor title="Lihat riwayat cetak rapor">
      <span className={`info-box-icon shadow-sm ${d?.jumlah ? "text-bg-danger" : "text-bg-secondary"}`}><i className="bi bi-printer"></i></span>
      <div className="info-box-content" style={{ minWidth: 0 }}>
        <span className="info-box-text small">Riwayat Cetak</span>
        <span className="info-box-number fs-6" data-jumlah-cetak>{d ? (d.jumlah ? `${d.jumlah} kali dicetak` : "Belum dicetak") : "…"}</span>
        <small className="text-muted text-truncate">
          {d?.jumlah ? <>Terakhir {waktuCetak(d.terakhir)} · {d.terakhir_oleh}</> : "Tercatat sejak fitur ini aktif"}
        </small>
      </div>
    </Link>
  );
}
