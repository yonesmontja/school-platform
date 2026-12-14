"use client";
import { useCallback, useEffect, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { eksporSkriningPdf, eksporSkriningXlsx } from "@/components/uks/cetakUks";
import { gagal, toast, useTerbaru, yakin } from "@/app/dashboard/administrasi/bantu";

export const WARNA_GIZI = { BURUK: "danger", KURANG: "warning", BAIK: "success", LEBIH: "warning", OBESITAS: "danger" };
const SKR = [["mata", "Mata"], ["telinga", "Telinga"], ["gigi", "Gigi"], ["kebersihan", "Kuku & rambut"]];
const namaPeriode = (p) => (p ? `${p.tahun_ajaran} ${p.semester}` : "");
const angka = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

/** Pemeriksaan berkala UKS: lembar isian per kelas per semester dan rekap skrining. */
export default function PemeriksaanUks({ pil }) {
  const [mode, setMode] = useState("lembar");
  return (
    <div data-pemeriksaan-uks>
      <div className="btn-group btn-group-sm mb-3" role="group" aria-label="Tampilan pemeriksaan">
        <button type="button" className={`btn ${mode === "lembar" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setMode("lembar")}>Lembar pemeriksaan</button>
        <button type="button" className={`btn ${mode === "rekap" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setMode("rekap")} data-rekap-skrining-tab>Rekap skrining</button>
      </div>
      {mode === "lembar" ? <Lembar pil={pil} /> : <RekapSkrining pil={pil} />}
    </div>
  );
}

function Lembar({ pil }) {
  const [kelas, setKelas] = useState(pil.kelas_profil[0]?.id_kelas || "");
  const [periode, setPeriode] = useState(pil.id_periode || pil.periode[0]?.id_periode || "");
  const [tanggal, setTanggal] = useState(pil.hari_ini);
  const [d, setD] = useState(null);
  const [isi, setIsi] = useState({});
  const [simpan, setSimpan] = useState(false);
  const terbaru = useTerbaru();
  const awalIsi = (siswa) => Object.fromEntries(siswa.map((s) => [s.id_siswa, {
    tinggi_cm: s.hasil?.tinggi_cm ?? "", berat_kg: s.hasil?.berat_kg ?? "", mata: s.hasil?.mata || "", telinga: s.hasil?.telinga || "", gigi: s.hasil?.gigi || "",
    kebersihan: s.hasil?.kebersihan || "", tindak_lanjut: s.hasil?.tindak_lanjut || "", catatan: s.hasil?.catatan || "",
  }]));
  const muat = useCallback(() => {
    setD(null);
    if (!kelas || !periode) return;
    terbaru(minta("GET", `/uks/pemeriksaan?${new URLSearchParams({ id_kelas: kelas, id_periode: periode })}`)).then((r) => {
      setD(r.data); setIsi(awalIsi(r.data.siswa));
      const t = r.data.siswa.map((s) => s.hasil?.tanggal).filter(Boolean).sort().pop();
      if (t) setTanggal(t);
    }).catch(gagal);
  }, [kelas, periode, terbaru]);
  useEffect(() => { muat(); }, [muat]);
  const ubah = (id, k, v) => setIsi((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));

  const kirim = () => {
    const baris = d.siswa.map((s) => {
      const x = isi[s.id_siswa] || {};
      return { id_siswa: s.id_siswa, tinggi_cm: angka(x.tinggi_cm), berat_kg: angka(x.berat_kg), mata: x.mata || null, telinga: x.telinga || null, gigi: x.gigi || null,
        kebersihan: x.kebersihan || null, tindak_lanjut: x.tindak_lanjut?.trim() || null, catatan: x.catatan?.trim() || null };
    }).filter((b) => d.siswa.find((s) => s.id_siswa === b.id_siswa)?.hasil || Object.entries(b).some(([k, v]) => k !== "id_siswa" && v !== null));
    if (!baris.length) { toast("Belum ada isian.", "info"); return; }
    setSimpan(true);
    minta("POST", "/uks/pemeriksaan", { id_kelas: kelas, id_periode: periode, tanggal, baris })
      .then((r) => { toast(r.message); setD((x) => ({ ...x, siswa: r.data.siswa })); setIsi(awalIsi(r.data.siswa)); }).catch(gagal).finally(() => setSimpan(false));
  };
  const hapus = async (s) => {
    if (!(await yakin(`Hapus hasil pemeriksaan ${s.nama_siswa}?`, "Hanya semester ini."))) return;
    minta("DELETE", `/uks/pemeriksaan/${s.hasil.id}`).then((r) => { toast(r.message); muat(); }).catch(gagal);
  };

  if (!pil.kelas_profil.length) return <div className="text-muted small">Lembar pemeriksaan untuk petugas UKS dan wali kelas.</div>;
  return (
    <>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-2">
        <div><label className="form-label small mb-1" htmlFor="pm-kelas">Kelas</label>
          <select id="pm-kelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            {pil.kelas_profil.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}</select></div>
        <div><label className="form-label small mb-1" htmlFor="pm-periode">Semester</label>
          <select id="pm-periode" className="form-select form-select-sm" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {pil.periode.map((p) => <option key={p.id_periode} value={p.id_periode}>{namaPeriode(p)}{p.id_periode === pil.id_periode ? " (aktif)" : ""}</option>)}</select></div>
        <div><label className="form-label small mb-1" htmlFor="pm-tgl">Tanggal pemeriksaan</label>
          <input id="pm-tgl" type="date" className="form-control form-control-sm" max={pil.hari_ini} value={tanggal} onChange={(e) => setTanggal(e.target.value || pil.hari_ini)} /></div>
        <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={kirim} disabled={!d || simpan} data-simpan-pemeriksaan><i className="bi bi-save me-1"></i>Simpan lembar</button>
      </div>
      <div className="small text-muted mb-2">Status gizi dihitung otomatis dari IMT menurut umur (WHO 2007, 5–19 tahun; kategori Permenkes 2/2020) setelah disimpan. Perlu tanggal lahir dan jenis kelamin siswa. Tindak lanjut tampil di portal orang tua; catatan hanya untuk petugas.</div>
      {!d ? <div className="text-muted small">Memuat…</div> : (
        <div className="table-responsive"><table className="table table-sm align-middle" data-tabel-pemeriksaan>
          <thead><tr><th>Siswa</th><th style={{ width: 80 }}>TB (cm)</th><th style={{ width: 80 }}>BB (kg)</th><th>Status gizi</th>{SKR.map(([k, n]) => <th key={k}>{n}</th>)}<th>Tindak lanjut</th><th>Catatan</th><th></th></tr></thead>
          <tbody>{d.siswa.map((s) => {
            const x = isi[s.id_siswa] || {};
            const h = s.hasil;
            return (
              <tr key={s.id_siswa} data-baris-pemeriksaan={s.nama_siswa}>
                <td><div className="fw-semibold small">{s.nama_siswa} <span className="text-muted">{s.jenis_kelamin || ""}</span></div>
                  {s.sebelumnya && <div className="small text-muted">Sebelumnya: {s.sebelumnya.tinggi_cm ?? "-"} cm, {s.sebelumnya.berat_kg ?? "-"} kg</div>}
                  {!s.ada_lahir && <div className="small text-warning">Tanggal lahir belum diisi</div>}</td>
                <td><input type="number" step="0.1" min="60" max="200" className="form-control form-control-sm" aria-label={`Tinggi ${s.nama_siswa}`} value={x.tinggi_cm} onChange={(e) => ubah(s.id_siswa, "tinggi_cm", e.target.value)} /></td>
                <td><input type="number" step="0.1" min="8" max="150" className="form-control form-control-sm" aria-label={`Berat ${s.nama_siswa}`} value={x.berat_kg} onChange={(e) => ubah(s.id_siswa, "berat_kg", e.target.value)} /></td>
                <td className="small" data-status-gizi>{h?.status_gizi ? <span className={`badge text-bg-${WARNA_GIZI[h.status_gizi]}`}>{d.status[h.status_gizi]}</span> : h?.imt ? "–" : ""}
                  {h?.imt && <div className="text-muted">IMT {h.imt}{h.z_imt !== null ? ` · z ${h.z_imt}` : ""}</div>}</td>
                {SKR.map(([k, n]) => (
                  <td key={k}><select className={`form-select form-select-sm ${x[k] === "PERLU" ? "border-warning" : ""}`} aria-label={`${n} ${s.nama_siswa}`} value={x[k]} onChange={(e) => ubah(s.id_siswa, k, e.target.value)}>
                    <option value="">–</option><option value="BAIK">Baik</option><option value="PERLU">Perlu</option></select></td>
                ))}
                <td><input className="form-control form-control-sm" maxLength={300} aria-label={`Tindak lanjut ${s.nama_siswa}`} value={x.tindak_lanjut} onChange={(e) => ubah(s.id_siswa, "tindak_lanjut", e.target.value)} placeholder={h?.perlu ? "Perlu diisi" : ""} /></td>
                <td><input className="form-control form-control-sm" maxLength={500} aria-label={`Catatan ${s.nama_siswa}`} value={x.catatan} onChange={(e) => ubah(s.id_siswa, "catatan", e.target.value)} /></td>
                <td>{h && <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => hapus(s)} aria-label={`Hapus pemeriksaan ${s.nama_siswa}`}><i className="bi bi-trash"></i></button>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}

function RekapSkrining({ pil }) {
  const daftarKelas = pil.boleh.semua ? pil.kelas : pil.kelas_profil;
  const [kelas, setKelas] = useState(pil.boleh.semua ? "" : daftarKelas[0]?.id_kelas || "");
  const [periode, setPeriode] = useState(pil.id_periode || pil.periode[0]?.id_periode || "");
  const [d, setD] = useState(null);
  const terbaru = useTerbaru();
  useEffect(() => {
    setD(null);
    if (!periode) return;
    terbaru(minta("GET", `/uks/skrining?${new URLSearchParams({ id_periode: periode, ...(kelas ? { id_kelas: kelas } : {}) })}`)).then((r) => { setD(r.data); }).catch(gagal);
  }, [kelas, periode, terbaru]);
  const namaKelas = daftarKelas.find((k) => k.id_kelas === kelas)?.nama_kelas || "";
  return (
    <div data-rekap-skrining>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label className="form-label small mb-1" htmlFor="sk-periode">Semester</label>
          <select id="sk-periode" className="form-select form-select-sm" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {pil.periode.map((p) => <option key={p.id_periode} value={p.id_periode}>{namaPeriode(p)}</option>)}</select></div>
        <div><label className="form-label small mb-1" htmlFor="sk-kelas">Kelas</label>
          <select id="sk-kelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            {pil.boleh.semua && <option value="">Semua kelas</option>}{daftarKelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}</select></div>
        {d && <div className="ms-auto d-flex gap-2">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => eksporSkriningPdf(d, namaKelas).catch(gagal)}><i className="bi bi-filetype-pdf me-1"></i>PDF</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => eksporSkriningXlsx(d, namaKelas).catch(gagal)}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
        </div>}
      </div>
      {!d ? <div className="text-muted">Memuat rekap…</div> : (
        <>
          <p className="mb-2"><b>{d.diperiksa}</b> dari <b>{d.siswa}</b> siswa sudah diperiksa pada {d.nama_periode}.</p>
          <div className="row g-2 mb-3">
            <div className="col-md-6"><div className="card h-100"><div className="card-header small fw-semibold">Status gizi (IMT/U)</div>
              <ul className="list-group list-group-flush">{d.gizi.map((x) => <li key={x.kode} className="list-group-item d-flex small py-1"><span className="me-auto">{x.nama}</span><b>{x.jumlah}</b></li>)}</ul></div></div>
            <div className="col-md-6"><div className="card h-100"><div className="card-header small fw-semibold">Skrining perlu perhatian</div>
              <ul className="list-group list-group-flush">{d.skrining.map((x) => <li key={x.kode} className="list-group-item d-flex small py-1"><span className="me-auto">{x.nama}</span><b>{x.perlu}</b><span className="text-muted ms-1">/ {x.diperiksa}</span></li>)}</ul></div></div>
          </div>
          <div className="card mb-3"><div className="card-header small fw-semibold">Per kelas</div>
            <div className="table-responsive"><table className="table table-sm mb-0"><thead><tr><th>Kelas</th><th className="text-end">Diperiksa</th>{d.gizi.map((g) => <th key={g.kode} className="text-end">{g.nama}</th>)}<th className="text-end">Skrining perlu</th></tr></thead>
              <tbody>{d.per_kelas.map((k) => <tr key={k.id_kelas}><td>{k.kelas}</td><td className="text-end">{k.diperiksa}/{k.siswa}</td>{k.gizi.map((g) => <td key={g.kode} className="text-end">{g.jumlah || ""}</td>)}
                <td className="text-end">{k.skrining.reduce((a, x) => a + x.perlu, 0) || ""}</td></tr>)}</tbody></table></div></div>
          {d.perlu && (
            <div className="card"><div className="card-header small fw-semibold">Perlu tindak lanjut ({d.perlu.length})</div>
              <ul className="list-group list-group-flush" data-daftar-perlu-skrining>{d.perlu.length ? d.perlu.map((p) => (
                <li key={p.id_siswa} className="list-group-item small"><b>{p.nama_siswa}</b> · {p.kelas}
                  {p.status_gizi && p.status_gizi !== "BAIK" && <span className={`badge text-bg-${WARNA_GIZI[p.status_gizi]} ms-2`}>{d.gizi.find((g) => g.kode === p.status_gizi)?.nama}</span>}
                  {SKR.filter(([k]) => p[k] === "PERLU").map(([k, n]) => <span key={k} className="badge text-bg-warning-subtle text-warning-emphasis border ms-1">{n}</span>)}
                  <div className={p.tindak_lanjut ? "text-success" : "text-muted"}>{p.tindak_lanjut || "Belum ada tindak lanjut"}</div></li>
              )) : <li className="list-group-item small text-muted">Tidak ada.</li>}</ul></div>
          )}
          <div className="small text-muted mt-2">Bukan peringkat dan tidak masuk nilai rapor.</div>
        </>
      )}
    </div>
  );
}
