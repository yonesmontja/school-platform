"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { panggilSupervisi } from "@/app/lib/supervisi";

/** Satu instrumen: lihat butir per kelompok; kepala sekolah bisa mengubah, menambah, menghapus, atau kembali ke bawaan. */
function KartuInstrumen({ ins, bolehUbah, onSimpan }) {
  const [ubah, setUbah] = useState(false);
  const [f, setF] = useState(null);
  const [simpan, setSimpan] = useState(false);

  const mulai = () => { setF({ nama: ins.nama, petunjuk: ins.petunjuk || "", butir: ins.butir.map((b) => ({ ...b })) }); setUbah(true); };
  const ubahButir = (i, k, v) => setF((x) => ({ ...x, butir: x.butir.map((b, j) => (j === i ? { ...b, [k]: v } : b)) }));
  const geser = (i, d) => setF((x) => { const b = [...x.butir]; const j = i + d; if (j < 0 || j >= b.length) return x; [b[i], b[j]] = [b[j], b[i]]; return { ...x, butir: b }; });

  const kirim = async (body) => {
    setSimpan(true);
    try {
      const r = await panggilSupervisi(`/supervisi/instrumen/${ins.kode}`, { method: "PUT", body: JSON.stringify(body) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 });
      setUbah(false);
      onSimpan();
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };

  const bawaan = async () => {
    const ok = await Swal.fire({ icon: "question", title: "Kembalikan ke isi bawaan?", text: "Butir instrumen ini diganti dengan isi bawaan aplikasi.", showCancelButton: true, confirmButtonText: "Kembalikan", cancelButtonText: "Batal" });
    if (ok.isConfirmed) kirim({ bawaan: true });
  };

  const kelompok = [];
  for (const b of ins.butir) { const g = kelompok.find((k) => k.nama === b.kelompok); if (g) g.butir.push(b); else kelompok.push({ nama: b.kelompok, butir: [b] }); }

  return (
    <div className="card shadow-sm mb-3" data-instrumen={ins.kode}>
      <div className="card-header d-flex align-items-center gap-2">
        <strong className="me-auto">{ins.nama}</strong>
        <span className="badge bg-body-secondary text-body-secondary border">{ins.butir.length} butir</span>
        {bolehUbah && !ubah && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={mulai} aria-label={`Ubah ${ins.nama}`}><i className="bi bi-pencil"></i></button>}
        {bolehUbah && !ubah && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={bawaan} title="Kembalikan ke isi bawaan" aria-label={`Kembalikan ${ins.nama} ke bawaan`}><i className="bi bi-arrow-counterclockwise"></i></button>}
      </div>
      {!ubah ? (
        <div className="card-body py-2">
          {ins.petunjuk && <p className="small text-body-secondary mb-2">{ins.petunjuk}</p>}
          {kelompok.map((g) => (
            <div key={g.nama} className="mb-2">
              <div className="small fw-semibold text-uppercase text-body-secondary">{g.nama}</div>
              <ol className="small mb-0 ps-3" start={ins.butir.indexOf(g.butir[0]) + 1}>{g.butir.map((b) => <li key={b.kode}>{b.uraian}</li>)}</ol>
            </div>
          ))}
        </div>
      ) : (
        <div className="card-body">
          <div className="row g-2 mb-2">
            <div className="col-md-6"><label className="form-label small" htmlFor={`in-nama-${ins.kode}`}>Nama</label><input id={`in-nama-${ins.kode}`} className="form-control form-control-sm" maxLength={150} value={f.nama} onChange={(e) => setF({ ...f, nama: e.target.value })} /></div>
            <div className="col-md-6"><label className="form-label small" htmlFor={`in-pet-${ins.kode}`}>Petunjuk</label><input id={`in-pet-${ins.kode}`} className="form-control form-control-sm" maxLength={1000} value={f.petunjuk} onChange={(e) => setF({ ...f, petunjuk: e.target.value })} /></div>
          </div>
          {f.butir.map((b, i) => (
            <div key={i} className="d-flex gap-1 mb-1 align-items-start">
              <span className="small text-muted pt-1" style={{ width: 22 }}>{i + 1}.</span>
              <input className="form-control form-control-sm" style={{ maxWidth: 160 }} aria-label={`Kelompok butir ${i + 1}`} maxLength={60} value={b.kelompok} onChange={(e) => ubahButir(i, "kelompok", e.target.value)} placeholder="Kelompok" />
              <textarea className="form-control form-control-sm" rows={1} aria-label={`Uraian butir ${i + 1}`} maxLength={300} value={b.uraian} onChange={(e) => ubahButir(i, "uraian", e.target.value)} placeholder="Uraian butir" />
              <button type="button" className="btn btn-sm btn-light" onClick={() => geser(i, -1)} aria-label="Naikkan"><i className="bi bi-arrow-up"></i></button>
              <button type="button" className="btn btn-sm btn-light" onClick={() => geser(i, 1)} aria-label="Turunkan"><i className="bi bi-arrow-down"></i></button>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setF({ ...f, butir: f.butir.filter((_, j) => j !== i) })} aria-label={`Hapus butir ${i + 1}`}><i className="bi bi-x-lg"></i></button>
            </div>
          ))}
          <button type="button" className="btn btn-sm btn-outline-primary mt-1" onClick={() => setF({ ...f, butir: [...f.butir, { kelompok: f.butir[f.butir.length - 1]?.kelompok || "", uraian: "" }] })}><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Tambah butir</button>
          <div className="d-flex gap-2 justify-content-end mt-3">
            <button type="button" className="btn btn-light btn-sm" onClick={() => setUbah(false)}>Batal</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={simpan} onClick={() => kirim({ nama: f.nama, petunjuk: f.petunjuk, butir: f.butir.filter((b) => b.uraian.trim()) })}>Simpan instrumen</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InstrumenSupervisi({ bolehUbah }) {
  const [data, setData] = useState(null);
  const muat = () => panggilSupervisi("/supervisi/instrumen").then(setData).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  useEffect(() => { muat(); }, []);
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat instrumen…</div>;
  return (
    <div data-tab-instrumen>
      <p className="small text-body-secondary">Setiap butir diberi skor 1 (Kurang), 2 (Cukup), 3 (Baik), atau 4 (Sangat Baik). Nilai tiap instrumen = jumlah skor ÷ skor maksimal × 100; nilai akhir = rata-rata instrumen. Predikat: Amat Baik 91–100, Baik 81–90, Cukup 71–80, Kurang ≤ 70.{bolehUbah ? " Perubahan berlaku untuk supervisi yang dijadwalkan sesudahnya." : ""}</p>
      {data.data.map((ins) => <KartuInstrumen key={ins.kode} ins={ins} bolehUbah={bolehUbah} onSimpan={muat} />)}
    </div>
  );
}
