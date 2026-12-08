"use client";
// Pengumuman publik di beranda: diambil dari peramban (/api/pengumuman-publik) agar pengumuman yang baru ditandai
// kepala sekolah langsung tampil tanpa menunggu HTML beranda dibangun ulang. Tidak tampil apa pun bila kosong/gagal.
import { useEffect, useState } from "react";

const tanggalPanjang = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

export default function PengumumanPublik() {
  const [daftar, setDaftar] = useState([]);

  useEffect(() => {
    let batal = false;
    fetch("/api/pengumuman-publik", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => { if (!batal) setDaftar(Array.isArray(j?.data) ? j.data : []); })
      .catch(() => {});
    return () => { batal = true; };
  }, []);

  if (daftar.length === 0) return null;
  return (
    <section className="b-bagian" aria-labelledby="judul-pengumuman" data-pengumuman-publik>
      <div className="b-wadah">
        <p className="b-alis">Pengumuman</p>
        <h2 id="judul-pengumuman">Kabar terbaru dari sekolah</h2>
        <div className="row g-3 mt-1">
          {daftar.map((p) => (
            <div className="col-md-6" key={p.id}>
              <article className="border rounded p-3 h-100 bg-white">
                <div className="small text-muted">{p.kategori}{p.tayang ? ` · ${tanggalPanjang(p.tayang.slice(0, 10))}` : ""}</div>
                <h3 className="h6 mt-1">{p.judul}</h3>
                {p.ringkas && <p className="small mb-0">{p.ringkas}</p>}
              </article>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
