"use client";
// Riwayat Cetak Rapor: kapan rapor tiap siswa dibuka untuk dicetak / disimpan PDF, versi rapor resmi yang dicetak (terbit &
// disahkan oleh siapa), dan siapa yang mencetak. Ringkasan per siswa + daftar lengkap, disaring periode/kelas/siswa/tanggal,
// ekspor PDF & Excel template resmi. Admin & kepala sekolah semua kelas; wali kelas kelas binaannya.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { waktuCetak } from "@/components/rapor/KartuCetakRapor";
import { labelPencetak, labelVersi, eksporRiwayatCetakPdf, eksporRiwayatCetakXlsx } from "@/components/rapor/eksporRiwayatCetak";

const JENIS = { lengkap: "Rapor lengkap", akademik: "Akademik saja", p5: "Kokurikuler" };
const tglPendek = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function RiwayatCetakRapor() {
  const [ref, setRef] = useState({ classes: [], periodes: [] });
  const [saring, setSaring] = useState({ id_periode: "", id_kelas: "", id_siswa: "", dari: "", sampai: "" });
  const [hasil, setHasil] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [cari, setCari] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    minta("GET", "/nilai/filters").then((r) => {
      setRef({ classes: r.classes || [], periodes: r.periodes || [] });
      const aktif = (r.periodes || []).find((p) => p.status_aktif === "AKTIF");
      setSaring((s) => ({ ...s, id_periode: q.get("id_periode") || aktif?.id_periode || r.periodes?.[0]?.id_periode || "", id_kelas: q.get("id_kelas") || "", id_siswa: q.get("id_siswa") || "" }));
    }).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  useEffect(() => {
    if (!saring.id_periode) return;
    let hidup = true;
    setMemuat(true);
    const p = Object.fromEntries(Object.entries(saring).filter(([, v]) => v));
    minta("GET", `/rapor/cetak?${new URLSearchParams(p)}`)
      .then((r) => { if (hidup) setHasil(r); })
      .catch((e) => { if (hidup) { setHasil(null); Swal.fire("Belum bisa", e.message, "warning"); } })
      .finally(() => { if (hidup) setMemuat(false); });
    return () => { hidup = false; };
  }, [saring]);

  const ubah = (k) => (e) => setSaring((s) => ({ ...s, [k]: e.target.value, ...(k === "id_kelas" ? { id_siswa: "" } : {}) }));
  const kata = cari.trim().toLowerCase();
  const ringkasan = useMemo(() => (hasil?.ringkasan || []).filter((s) => !kata || s.nama_siswa.toLowerCase().includes(kata)), [hasil, kata]);
  const daftar = useMemo(() => (hasil?.daftar || []).filter((r) => !kata || `${r.nama_siswa} ${r.nama_user} ${r.kode_verifikasi || ""}`.toLowerCase().includes(kata)), [hasil, kata]);
  const siswaPilihan = (hasil?.ringkasan || []);

  const ekspor = async (jenis) => {
    if (!hasil) return;
    const kelas = ref.classes.find((k) => k.id_kelas === saring.id_kelas);
    const siswa = siswaPilihan.find((s) => s.id_siswa === saring.id_siswa);
    const h = {
      ...hasil, ringkasan, daftar,
      labelKelas: kelas?.nama_kelas || "", labelSiswa: siswa ? siswa.nama_siswa : "",
      labelTanggal: saring.dari || saring.sampai ? `Tanggal ${saring.dari || "…"} s.d. ${saring.sampai || "…"}` : "",
    };
    try { await (jenis === "pdf" ? eksporRiwayatCetakPdf(h) : eksporRiwayatCetakXlsx(h)); }
    catch (e) { Swal.fire("Gagal ekspor", e.message, "error"); }
  };

  return (
    <div className="container-fluid px-0" data-halaman-riwayat-cetak>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h4 className="fw-bold mb-1"><i className="bi bi-printer me-2 text-primary"></i>Riwayat Cetak Rapor</h4>
          <p className="text-muted small mb-0">Tercatat setiap kali rapor dibuka untuk dicetak / disimpan PDF dari Pusat Rapor atau portal. Peramban tidak memberi tahu apakah dokumen benar-benar dicetak.</p>
        </div>
        <Link href="/dashboard/rapor" className="btn btn-outline-secondary btn-sm"><i className="bi bi-arrow-left me-1"></i>Pusat Rapor</Link>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => ekspor("pdf")} disabled={!hasil} data-ekspor-riwayat="pdf"><i className="bi bi-file-earmark-pdf me-1"></i>PDF</button>
        <button type="button" className="btn btn-success btn-sm" onClick={() => ekspor("xlsx")} disabled={!hasil} data-ekspor-riwayat="xlsx"><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
      </div>

      <div className="card shadow-sm mb-3"><div className="card-body row g-2 small">
        <div className="col-6 col-md-3">
          <label className="form-label mb-0" htmlFor="rcPeriode">Periode</label>
          <select id="rcPeriode" className="form-select form-select-sm" value={saring.id_periode} onChange={ubah("id_periode")}>
            {ref.periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester}){p.status_aktif === "AKTIF" ? " • Aktif" : ""}</option>)}
          </select>
        </div>
        <div className="col-6 col-md-2">
          <label className="form-label mb-0" htmlFor="rcKelas">Kelas</label>
          <select id="rcKelas" className="form-select form-select-sm" value={saring.id_kelas} onChange={ubah("id_kelas")}>
            <option value="">Semua kelas</option>
            {ref.classes.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select>
        </div>
        <div className="col-12 col-md-3">
          <label className="form-label mb-0" htmlFor="rcSiswa">Peserta didik</label>
          <select id="rcSiswa" className="form-select form-select-sm" value={saring.id_siswa} onChange={ubah("id_siswa")}>
            <option value="">Semua siswa</option>
            {siswaPilihan.map((s) => <option key={s.id_siswa} value={s.id_siswa}>{s.nama_siswa} · {s.nama_kelas}</option>)}
            {saring.id_siswa && !siswaPilihan.some((s) => s.id_siswa === saring.id_siswa) && <option value={saring.id_siswa}>{saring.id_siswa}</option>}
          </select>
        </div>
        <div className="col-6 col-md-2">
          <label className="form-label mb-0" htmlFor="rcDari">Dari tanggal</label>
          <input id="rcDari" type="date" className="form-control form-control-sm" value={saring.dari} onChange={ubah("dari")} />
        </div>
        <div className="col-6 col-md-2">
          <label className="form-label mb-0" htmlFor="rcSampai">Sampai tanggal</label>
          <input id="rcSampai" type="date" className="form-control form-control-sm" value={saring.sampai} onChange={ubah("sampai")} />
        </div>
        <div className="col-12 col-md-4">
          <input type="search" className="form-control form-control-sm" placeholder="Cari nama siswa, pencetak, atau kode…" aria-label="Cari" value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>
        {hasil && <div className="col-12 col-md-8 d-flex align-items-center gap-2 flex-wrap text-muted" data-total-cetak>
          <span className="badge text-bg-primary">{hasil.total.cetak} kali cetak</span>
          <span className="badge text-bg-light border">{hasil.total.siswa_dicetak} dari {hasil.total.siswa} siswa pernah dicetak</span>
          {memuat && <span className="spinner-border spinner-border-sm" aria-label="Memuat"></span>}
        </div>}
      </div></div>

      <div className="card shadow-sm mb-3">
        <div className="card-header"><h3 className="card-title fs-6 fw-semibold mb-0">Ringkasan per siswa</h3></div>
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0 small" data-tabel-ringkasan-cetak>
            <thead className="table-light"><tr><th>No</th><th>Nama peserta didik</th><th>Kelas</th><th className="text-center">Jumlah cetak</th><th className="text-center">Rapor resmi</th><th className="text-center">Dari portal</th><th>Terakhir dicetak</th><th>Oleh</th><th></th></tr></thead>
            <tbody>
              {ringkasan.length === 0 && <tr><td colSpan="9" className="text-center text-muted py-4">{memuat ? "Memuat…" : "Tidak ada siswa pada saringan ini."}</td></tr>}
              {ringkasan.map((s, i) => (
                <tr key={s.id_siswa} className={s.jumlah ? "" : "text-muted"}>
                  <td>{i + 1}</td>
                  <td className="fw-semibold">{s.nama_siswa}</td>
                  <td>{s.nama_kelas}</td>
                  <td className="text-center fw-bold">{s.jumlah}</td>
                  <td className="text-center">{s.jumlah_resmi}</td>
                  <td className="text-center">{s.jumlah_portal}</td>
                  <td>{s.jumlah ? waktuCetak(s.terakhir) : "Belum dicetak"}</td>
                  <td>{s.jumlah ? s.terakhir_oleh : ""}</td>
                  <td className="text-end">{saring.id_siswa !== s.id_siswa && <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setSaring((x) => ({ ...x, id_siswa: s.id_siswa }))}>Rincian</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card shadow-sm">
        <div className="card-header"><h3 className="card-title fs-6 fw-semibold mb-0">Rincian cetak</h3></div>
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0 small" data-tabel-rincian-cetak>
            <thead className="table-light"><tr><th>No</th><th>Waktu cetak</th><th>Peserta didik</th><th>Kelas</th><th>Dokumen</th><th>Versi rapor</th><th>Diterbitkan</th><th>Disahkan</th><th>Dicetak oleh</th></tr></thead>
            <tbody>
              {daftar.length === 0 && <tr><td colSpan="9" className="text-center text-muted py-4">{memuat ? "Memuat…" : "Belum ada catatan cetak pada saringan ini."}</td></tr>}
              {daftar.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td>
                  <td className="text-nowrap">{waktuCetak(r.dicetak_pada)}</td>
                  <td className="fw-semibold">{r.nama_siswa}</td>
                  <td>{r.nama_kelas}</td>
                  <td>{JENIS[r.jenis_dokumen] || r.jenis_dokumen}</td>
                  <td>{r.resmi ? <span className="badge text-bg-success-subtle text-success-emphasis border">{labelVersi(r)}</span> : <span className="badge text-bg-light border">Rapor sementara</span>}</td>
                  <td>{r.resmi ? <>{tglPendek(r.diterbitkan_pada)}<div className="text-muted">{r.nama_wali}</div></> : "-"}</td>
                  <td>{r.resmi ? (r.disahkan_pada ? <>{tglPendek(r.disahkan_pada)}<div className="text-muted">{r.nama_kepsek}</div></> : <span className="text-muted">Belum disahkan</span>) : "-"}</td>
                  <td>{labelPencetak(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
