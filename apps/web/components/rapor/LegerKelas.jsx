"use client";
// Tab Leger di halaman Rapor: tabel nilai rapor satu kelas (siswa × mapel) dengan ekspor PDF dan XLSX berformat resmi.
import { useMemo, useState } from "react";
import Swal from "sweetalert2";
import { MODE_KALKULASI } from "@/components/rapor/raporDokumen";
import { susunLeger, angkaLeger } from "@/components/rapor/leger";
import { UKURAN_KERTAS, eksporLegerPdf, eksporLegerXlsx } from "@/components/rapor/eksporLeger";

const STATUS = (t) => (!t ? { teks: "Belum terbit", kelas: "text-bg-light border" } : t.disahkan_pada ? { teks: "Disahkan", kelas: "text-bg-success" } : { teks: "Terbit", kelas: "text-bg-primary" });

export default function LegerKelas({ data, modeKalkulasi, bobot, statusTerbit, onPilihSiswa, ambilRapor = null }) {
  const [peringkat, setPeringkat] = useState(false);
  const [kertas, setKertas] = useState("a4");
  const [sibuk, setSibuk] = useState("");
  const lg = useMemo(() => susunLeger(data, modeKalkulasi, bobot, statusTerbit, ambilRapor), [data, modeKalkulasi, bobot, statusTerbit, ambilRapor]);

  const ekspor = async (jenis) => {
    setSibuk(jenis);
    try {
      await (jenis === "pdf" ? eksporLegerPdf : eksporLegerXlsx)(lg, { peringkat, kertas });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `Leger ${jenis.toUpperCase()} diunduh`, showConfirmButton: false, timer: 2200 });
    } catch (e) {
      Swal.fire("Gagal mengekspor", e.message, "error");
    } finally {
      setSibuk("");
    }
  };

  if (!lg.baris.length) return <div className="card shadow-sm"><div className="card-body text-center text-muted py-5">Belum ada siswa di rombel ini pada semester tersebut.</div></div>;
  const bawahKkm = lg.baris.filter((b) => b.bawahKkm > 0).length;

  return (
    <div className="card shadow-sm" data-leger>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <h3 className="card-title fw-semibold mb-0 me-auto"><i className="bi bi-table me-2"></i>Leger nilai rapor · {lg.kelas.nama_kelas}</h3>
        <div className="form-check form-switch mb-0 small" title="Kurikulum Merdeka tidak menganjurkan peringkat; tampilkan hanya untuk keperluan internal">
          <input className="form-check-input" type="checkbox" role="switch" id="legerPeringkat" checked={peringkat} onChange={(e) => setPeringkat(e.target.checked)} />
          <label className="form-check-label" htmlFor="legerPeringkat">Peringkat</label>
        </div>
        <select className="form-select form-select-sm w-auto" aria-label="Ukuran kertas" value={kertas} onChange={(e) => setKertas(e.target.value)}>
          {Object.entries(UKURAN_KERTAS).map(([k, v]) => <option key={k} value={k}>{v.label} mendatar</option>)}
        </select>
        <button type="button" className="btn btn-sm btn-danger fw-semibold" data-leger-pdf disabled={!!sibuk} onClick={() => ekspor("pdf")}>
          {sibuk === "pdf" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>}PDF
        </button>
        <button type="button" className="btn btn-sm btn-success fw-semibold" data-leger-xlsx disabled={!!sibuk} onClick={() => ekspor("xlsx")}>
          {sibuk === "xlsx" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>}Excel
        </button>
      </div>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-2 small mb-2">
          <span className="badge text-bg-light border">{lg.baris.length} siswa</span>
          <span className="badge text-bg-light border">{lg.kolom.length} mapel</span>
          <span className="badge text-bg-light border">Rata-rata kelas {angkaLeger(lg.rataKelas)}</span>
          {bawahKkm > 0 && <span className="badge text-bg-warning">{bawahKkm} siswa punya nilai di bawah KKM</span>}
          <span className="text-muted ms-auto">Kalkulasi: {MODE_KALKULASI.find((m) => m.value === modeKalkulasi)?.label}. Angka sama dengan pratinjau rapor.</span>
        </div>
        <div className="table-responsive border rounded" style={{ maxHeight: "70vh" }}>
          <table className="table table-sm table-bordered table-hover align-middle mb-0 small text-center" style={{ whiteSpace: "nowrap" }}>
            <thead className="table-primary" style={{ position: "sticky", top: 0, zIndex: 2 }}>
              <tr>
                <th>No</th><th>NISN</th><th className="text-start">Nama</th><th>L/P</th>
                {lg.kolom.map((k) => <th key={k.kunci} title={`${k.keterangan} · KKM ${k.kkm}`} className={k.mulok ? "table-info" : ""} data-kolom-mulok={k.mulok ? "1" : undefined}>{k.singkat}<div className="fw-normal text-muted" style={{ fontSize: ".7rem" }}>{k.mulok ? "Mulok · " : ""}KKM {k.kkm}</div></th>)}
                <th>Jumlah</th><th>Rata-rata</th><th title="Jumlah mapel di bawah KKM">&lt; KKM</th><th>S</th><th>I</th><th>A</th>
                {peringkat && <th>Peringkat</th>}
                <th>Rapor</th>
              </tr>
            </thead>
            <tbody>
              {lg.baris.map((b, i) => {
                const st = STATUS(b.terbit);
                return (
                  <tr key={b.id_siswa}>
                    <td>{i + 1}</td>
                    <td>{b.nisn || "–"}</td>
                    <td className="text-start">
                      {onPilihSiswa ? <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={() => onPilihSiswa(b.id_siswa)} title="Buka pratinjau rapor siswa ini">{b.nama}</button> : b.nama}
                    </td>
                    <td>{b.jk || "–"}</td>
                    {lg.kolom.map((k) => {
                      const v = b.nilai[k.kunci];
                      const bawah = v && v.nilai !== null && v.nilai < v.kkm;
                      return <td key={k.kunci} className={bawah ? "text-danger fw-bold" : ""} title={v?.nama !== k.nama ? v?.nama : undefined}>{v ? angkaLeger(v.nilai) : <span className="text-body-tertiary">·</span>}</td>;
                    })}
                    <td>{angkaLeger(b.jumlah)}</td>
                    <td className="fw-bold">{angkaLeger(b.rata)}</td>
                    <td className={b.bawahKkm ? "text-danger fw-bold" : ""}>{b.bawahKkm}</td>
                    <td>{b.presensi.sakit}</td><td>{b.presensi.izin}</td><td>{b.presensi.alpa}</td>
                    {peringkat && <td>{b.peringkat ?? "–"}</td>}
                    <td><span className={`badge ${st.kelas}`}>{st.teks}</span></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="table-light fw-semibold">
              {[["Rata-rata kelas", (s) => angkaLeger(s.rata), angkaLeger(lg.rataKelas)], ["Tertinggi", (s) => angkaLeger(s.maks)], ["Terendah", (s) => angkaLeger(s.min)], ["Tuntas", (s) => (s.dinilai ? `${s.tuntas}/${s.dinilai}` : "–")]].map(([label, f, rata]) => (
                <tr key={label}>
                  <td colSpan={4} className="text-end">{label}</td>
                  {lg.kolom.map((k) => <td key={k.kunci}>{f(lg.statistik[k.kunci])}</td>)}
                  <td></td><td>{rata || ""}</td><td colSpan={4 + (peringkat ? 1 : 0)}></td><td></td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        <div className="small text-muted mt-2">
          {lg.kolom.map((k) => `${k.singkat} = ${k.keterangan}`).join(" · ")}. Merah tebal = di bawah KKM. S/I/A = sakit, izin, alpa (hari).
          Klik nama siswa untuk membuka pratinjau rapornya.
        </div>
      </div>
    </div>
  );
}
