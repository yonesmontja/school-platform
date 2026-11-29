"use client";
// Tab Penilaian di halaman Rapor: kelengkapan penilaian tiap siswa per mapel dan jenis penilaian (Latihan, UAS/PAS, ...),
// dengan saring mapel, hanya siswa belum lengkap, tampilan lembar dinilai atau rata-rata nilai, serta ekspor PDF/XLSX.
import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { UKURAN_KERTAS } from "@/components/rapor/eksporLeger";
import { eksporRekapPdf, eksporRekapXlsx } from "@/components/rapor/eksporRekapPenilaian";
import { susunRekap, teksSel, tingkatSel, tglPendek } from "@/components/rapor/rekapPenilaian";

const KELAS_SEL = { lengkap: "", sebagian: "table-warning", kosong: "table-danger" };

export default function RekapPenilaian({ data, onPilihSiswa }) {
  const idKelas = data?.kelas?.id_kelas;
  const idPeriode = data?.periode?.id_periode;
  const [rekap, setRekap] = useState(null);
  const [gagal, setGagal] = useState("");
  const [tampil, setTampil] = useState("lengkap");
  const [mapel, setMapel] = useState("");
  const [belumSaja, setBelumSaja] = useState(false);
  const [kertas, setKertas] = useState("a4");
  const [sibuk, setSibuk] = useState("");

  useEffect(() => {
    if (!idKelas || !idPeriode) return;
    let batal = false;
    setRekap(null);
    setGagal("");
    minta("GET", `/rapor/rekap-penilaian?${new URLSearchParams({ id_kelas: idKelas, id_periode: idPeriode })}`)
      .then((r) => { if (!batal) setRekap(r); })
      .catch((e) => { if (!batal) setGagal(e.message); });
    return () => { batal = true; };
  }, [idKelas, idPeriode]);

  const penuh = useMemo(() => (rekap ? susunRekap(data, rekap) : null), [data, rekap]);
  // Tampilan tersaring (mapel tertentu, hanya siswa yang belum lengkap) juga dipakai untuk ekspor
  const rk = useMemo(() => {
    if (!penuh) return null;
    const grup = mapel ? penuh.grup.filter((g) => g.kunci === mapel) : penuh.grup;
    const kolom = grup.flatMap((g) => g.kolom.map((k) => ({ ...k, grup: g })));
    const baris = penuh.baris.map((b) => {
      const isi = kolom.map((k) => b.sel[k.kunci]).filter(Boolean);
      const punya = isi.reduce((a, v) => a + v.punya, 0), total = isi.reduce((a, v) => a + v.total, 0);
      return { ...b, punya, total, persen: total ? Math.round((punya / total) * 100) : null };
    }).filter((b) => !belumSaja || b.punya < b.total);
    return { ...penuh, grup, kolom, baris, lengkapKelas: baris.filter((b) => b.total && b.punya === b.total).length };
  }, [penuh, mapel, belumSaja]);

  const ekspor = async (jenis) => {
    setSibuk(jenis);
    try {
      await (jenis === "pdf" ? eksporRekapPdf : eksporRekapXlsx)(rk, { tampil, kertas });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `Rekap ${jenis.toUpperCase()} diunduh`, showConfirmButton: false, timer: 2200 });
    } catch (e) {
      Swal.fire("Gagal mengekspor", e.message, "error");
    } finally {
      setSibuk("");
    }
  };

  if (gagal) return <div className="alert alert-danger">Rekap penilaian gagal dimuat: {gagal}</div>;
  if (!rk) return <div className="card shadow-sm"><div className="card-body text-center text-muted py-5"><span className="spinner-border spinner-border-sm me-2"></span>Memuat rekap penilaian…</div></div>;
  if (!penuh.baris.length) return <div className="card shadow-sm"><div className="card-body text-center text-muted py-5">Belum ada siswa di rombel ini pada semester tersebut.</div></div>;
  if (!penuh.kolom.length) return <div className="card shadow-sm"><div className="card-body text-center text-muted py-5">Belum ada penilaian di kelas ini pada semester tersebut.</div></div>;

  const belumLengkap = penuh.baris.filter((b) => b.total && b.punya < b.total).length;

  return (
    <div className="card shadow-sm" data-rekap-penilaian>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <h3 className="card-title fw-semibold mb-0 me-auto"><i className="bi bi-ui-checks-grid me-2"></i>Kelengkapan penilaian · {penuh.kelas.nama_kelas}</h3>
        <select className="form-select form-select-sm w-auto" aria-label="Saring mapel" data-rekap-mapel value={mapel} onChange={(e) => setMapel(e.target.value)}>
          <option value="">Semua mapel</option>
          {penuh.grup.map((g) => <option key={g.kunci} value={g.kunci}>{g.nama}</option>)}
        </select>
        <div className="btn-group btn-group-sm" role="group" aria-label="Isi sel">
          <button type="button" className={`btn ${tampil === "lengkap" ? "btn-primary" : "btn-outline-primary"}`} data-rekap-tampil="lengkap" onClick={() => setTampil("lengkap")} title="Lembar yang sudah dinilai / lembar yang diadakan di kelas">Kelengkapan</button>
          <button type="button" className={`btn ${tampil === "rata" ? "btn-primary" : "btn-outline-primary"}`} data-rekap-tampil="rata" onClick={() => setTampil("rata")} title="Rata-rata nilai siswa pada jenis penilaian itu">Rata-rata</button>
        </div>
        <div className="form-check form-switch mb-0 small">
          <input className="form-check-input" type="checkbox" role="switch" id="rekapBelum" data-rekap-belum checked={belumSaja} onChange={(e) => setBelumSaja(e.target.checked)} />
          <label className="form-check-label" htmlFor="rekapBelum">Hanya yang belum lengkap</label>
        </div>
        <select className="form-select form-select-sm w-auto" aria-label="Ukuran kertas" value={kertas} onChange={(e) => setKertas(e.target.value)}>
          {Object.entries(UKURAN_KERTAS).map(([k, v]) => <option key={k} value={k}>{v.label} mendatar</option>)}
        </select>
        <button type="button" className="btn btn-sm btn-danger fw-semibold" data-rekap-pdf disabled={!!sibuk || !rk.baris.length} onClick={() => ekspor("pdf")}>
          {sibuk === "pdf" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>}PDF
        </button>
        <button type="button" className="btn btn-sm btn-success fw-semibold" data-rekap-xlsx disabled={!!sibuk || !rk.baris.length} onClick={() => ekspor("xlsx")}>
          {sibuk === "xlsx" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>}Excel
        </button>
      </div>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-2 small mb-2">
          <span className="badge text-bg-light border">{penuh.baris.length} siswa</span>
          <span className="badge text-bg-light border">{penuh.grup.length} mapel · {penuh.kolom.length} kolom penilaian</span>
          <span className="badge text-bg-light border">{penuh.lengkapKelas} siswa lengkap</span>
          {belumLengkap > 0 && <span className="badge text-bg-warning" data-rekap-belum-lengkap>{belumLengkap} siswa belum lengkap</span>}
          <span className="text-muted ms-auto">Nilai reguler (tanpa remedial). Lembar = mapel + jenis + materi + tanggal.</span>
        </div>
        <div className="table-responsive border rounded" style={{ maxHeight: "70vh" }}>
          <table className="table table-sm table-bordered table-hover align-middle mb-0 small text-center" style={{ whiteSpace: "nowrap" }}>
            <thead className="table-primary" style={{ position: "sticky", top: 0, zIndex: 2 }}>
              <tr>
                <th rowSpan={2}>No</th><th rowSpan={2} className="text-start">Nama</th><th rowSpan={2}>L/P</th>
                {rk.grup.map((g) => <th key={g.kunci} colSpan={g.kolom.length} title={g.nama}>{g.singkat}</th>)}
                <th rowSpan={2} title="Lembar dinilai / lembar diadakan, semua kolom yang tampil">Total</th><th rowSpan={2}>%</th>
              </tr>
              <tr>
                {rk.kolom.map((k) => (
                  <th key={k.kunci} className="fw-normal" style={{ fontSize: ".72rem" }} title={`${k.grup.nama} · ${k.jenis}: ${k.lembar.length} lembar\n${k.lembar.map((l) => `${tglPendek(l.tanggal)} · ${l.nama_materi || "-"}`).join("\n")}`}>
                    {k.jenis}<div className="text-muted">{k.lembar.length} lbr</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rk.baris.map((b, i) => (
                <tr key={b.id_siswa}>
                  <td>{i + 1}</td>
                  <td className="text-start">
                    {onPilihSiswa ? <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={() => onPilihSiswa(b.id_siswa)} title="Buka pratinjau rapor siswa ini">{b.nama}</button> : b.nama}
                    {b.remedial > 0 && <span className="badge text-bg-light border ms-1" title="Jumlah nilai remedial semester ini">{b.remedial} remed</span>}
                  </td>
                  <td>{b.jk || "–"}</td>
                  {rk.kolom.map((k) => {
                    const v = b.sel[k.kunci];
                    const tk = tingkatSel(v);
                    const judul = v ? (v.kurang.length ? `Belum dinilai:\n${v.kurang.map((l) => `${tglPendek(l.tanggal)} · ${l.nama_materi || "-"}`).join("\n")}` : "Lengkap") : "Tidak berlaku bagi siswa ini";
                    return <td key={k.kunci} className={tk ? KELAS_SEL[tk] : "text-body-tertiary"} data-rekap-sel={`${b.id_siswa}|${k.kunci}`} data-tingkat={tk || "na"} title={judul}>{teksSel(v, tampil)}</td>;
                  })}
                  <td className={b.total && b.punya < b.total ? "fw-semibold text-warning-emphasis" : "fw-semibold"}>{b.total ? `${b.punya}/${b.total}` : "–"}</td>
                  <td className="fw-bold">{b.persen === null ? "–" : `${b.persen}%`}</td>
                </tr>
              ))}
              {!rk.baris.length && <tr><td colSpan={5 + rk.kolom.length} className="text-muted py-4">Semua siswa sudah lengkap untuk pilihan ini.</td></tr>}
            </tbody>
            <tfoot className="table-light fw-semibold">
              <tr>
                <td colSpan={3} className="text-end">Siswa lengkap</td>
                {rk.kolom.map((k) => { const s = penuh.statistik[k.kunci]; return <td key={k.kunci} className={s.lengkap < s.wajib ? "text-warning-emphasis" : ""}>{s.wajib ? `${s.lengkap}/${s.wajib}` : "–"}</td>; })}
                <td colSpan={2}>{penuh.lengkapKelas}/{penuh.baris.length}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="small text-muted mt-2">
          {rk.grup.map((g) => `${g.singkat} = ${g.nama}`).join(" · ")}. Isi sel n/m = siswa sudah dinilai di n dari m lembar yang diadakan di kelas;
          kuning = sebagian, merah = belum sama sekali, – = tidak berlaku (mis. mapel agama lain). Arahkan kursor ke sel untuk melihat lembar yang belum dinilai.
        </div>
      </div>
    </div>
  );
}
