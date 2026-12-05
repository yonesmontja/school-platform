"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PENGUMUMAN_EVENT, panggilPengumuman } from "@/app/lib/pengumuman";

/** Pita merah di atas halaman untuk pengumuman Darurat yang belum dibuka akun ini (hilang setelah dibuka). */
export default function PitaDarurat({ portal = false }) {
  const pathname = usePathname();
  const [darurat, setDarurat] = useState([]);

  useEffect(() => {
    let batal = false;
    const muat = () => {
      if (typeof window === "undefined" || !localStorage.getItem("token")) return;
      panggilPengumuman("/pengumuman/belum").then((d) => { if (!batal) setDarurat(d.darurat || []); }).catch(() => {});
    };
    muat();
    const jeda = setInterval(muat, 5 * 60 * 1000);
    window.addEventListener(PENGUMUMAN_EVENT, muat);
    return () => { batal = true; clearInterval(jeda); window.removeEventListener(PENGUMUMAN_EVENT, muat); };
  }, [pathname]);

  if (!darurat.length) return null;
  const tautan = (id) => (portal ? `/dashboard/portal?tab=pengumuman&id=${id}` : `/dashboard/pengumuman?id=${id}`);
  return (
    <div className="alert alert-danger d-flex flex-wrap align-items-center gap-2 py-2 px-3 mb-3" role="alert" data-pita-darurat>
      <i className="bi bi-exclamation-octagon-fill fs-5" aria-hidden="true"></i>
      <strong>Pengumuman darurat:</strong>
      {darurat.map((p, i) => (
        <span key={p.id}>{i > 0 && " · "}<Link href={tautan(p.id)} className="alert-link">{p.judul}</Link></span>
      ))}
    </div>
  );
}
