"use client";
// IKTP & Ketuntasan (Perencanaan Ajar → Materi): semua IKTP per materi untuk satu semester & kelas, bisa diedit admin atau
// guru pengampu, ditambah peta ketuntasan siswa × IKTP. Nilai terikat ke ID indikator, jadi mengubah teks tidak mengubah nilai.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { frasaIndikator } from "@/components/rapor/raporDokumen";
import { singkatMapel } from "@/components/rapor/leger";
import { UKURAN_KERTAS } from "@/components/rapor/eksporLeger";
import { barisDaftar, eksporDaftarPdf, eksporDaftarXlsx, eksporPetaPdf, eksporPetaXlsx, susunPeta } from "@/components/iktp/eksporIktp";

const angka = (v) => (v === null || v === undefined ? "–" : String(Math.round(v * 10) / 10).replace(".", ","));
const persen = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const escHtml = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default function IktpPage() {
  const [ref, setRef] = useState({ periodes: [], kelas: [], mapel: [], sekolah: {} });
  const [f, setF] = useState({ id_periode: "", id_kelas: "", id_mapel: "" });
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [tab, setTab] = useState("daftar");
  const [edit, setEdit] = useState(null); // { id, teks }
  const [simpan, setSimpan] = useState(false);
  const [semuaIktp, setSemuaIktp] = useState(false); // peta: tampilkan juga IKTP yang belum dinilai
  const [kertas, setKertas] = useState("a4");
  const [sibuk, setSibuk] = useState("");

  useEffect(() => {
    Promise.all([minta("GET", "/periodes"), minta("GET", "/classes"), minta("GET", "/subjects"), minta("GET", "/settings").catch(() => ({}))])
      .then(([p, k, m, s]) => {
        const periodes = p.data || [];
        const kelas = k.data || [];
        setRef({ periodes, kelas, mapel: m.data || [], sekolah: s || {} });
        const q = new URLSearchParams(window.location.search);
        setF({
          id_periode: q.get("id_periode") || periodes.find((x) => x.status_aktif === "AKTIF")?.id_periode || periodes[0]?.id_periode || "",
          id_kelas: q.get("id_kelas") || kelas[0]?.id_kelas || "",
          id_mapel: q.get("id_mapel") || "",
        });
      })
      .catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  const muat = useCallback(async () => {
    if (!f.id_periode || !f.id_kelas) return;
    setMemuat(true);
    try {
      const r = await minta("GET", `/iktp/peta?${new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))}`);
      r.materi.forEach((m) => { m.singkat = singkatMapel(m.nama_mapel); });
      setData(r);
    } catch (e) {
      Swal.fire("Gagal memuat IKTP", e.message, "error");
    } finally {
      setMemuat(false);
    }
  }, [f]);
  useEffect(() => { muat(); }, [muat]);

  const p = useMemo(() => (data ? { ...data, sekolah: ref.sekolah, namaMapel: ref.mapel.find((m) => m.id_mapel === f.id_mapel)?.nama_mapel || "" } : null), [data, ref, f.id_mapel]);
  const semua = useMemo(() => (data ? data.materi.flatMap((m) => m.indikator.map((i) => ({ m, i }))) : []), [data]);
  // alasan_kunci dari server: null = boleh diubah (admin tetap boleh di semester yang sudah tetap, dengan alasan)
  const bisaRapikan = semua.filter(({ i }) => i.rapi && !i.hanya_nomor && !i.alasan_kunci).length;
  const kolomPeta = useMemo(() => semua.filter(({ i }) => i.aktif || i.dinilai).filter(({ i }) => semuaIktp || i.dinilai > 0), [semua, semuaIktp]);

  const bolehUbah = (i) => !i.alasan_kunci;
  const mintaAlasan = async () => {
    if (!data.tertutup) return "";
    const r = await Swal.fire({ title: "Semester sudah tetap", text: `${data.tertutup} Tulis alasan perubahan (tercatat di Log Aktivitas).`, input: "text", inputAttributes: { "aria-label": "Alasan perubahan" }, showCancelButton: true, confirmButtonText: "Lanjutkan", inputValidator: (v) => (String(v || "").trim().length < 5 ? "Minimal 5 karakter." : undefined) });
    return r.isConfirmed ? r.value : null;
  };

  const simpanEdit = async () => {
    const teks = edit.teks.trim();
    if (!teks) return Swal.fire("Deskripsi kosong", "Isi deskripsi IKTP.", "warning");
    const alasan = await mintaAlasan();
    if (alasan === null) return;
    setSimpan(true);
    try {
      await minta("PUT", `/indikator/${edit.id}`, { deskripsi: teks, ...(alasan ? { alasan } : {}) });
      setEdit(null);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "IKTP disimpan", text: "Rapor terbit yang memakai IKTP ini perlu diterbitkan ulang.", showConfirmButton: false, timer: 3000 });
      await muat();
    } catch (e) {
      Swal.fire("Gagal menyimpan", e.message, "error");
    } finally {
      setSimpan(false);
    }
  };

  const rapikan = async () => {
    const lingkup = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    try {
      const pra = await minta("POST", "/iktp/rapikan", lingkup);
      if (!pra.ubah.length) {
        return Swal.fire("Tidak ada yang dirapikan", pra.hanya_nomor.length ? `${pra.hanya_nomor.length} IKTP hanya berisi nomor (mis. "${pra.hanya_nomor[0].lama}"); isi deskripsinya secara manual.` : "Semua deskripsi IKTP yang bisa Anda ubah sudah tanpa awalan nomor.", "info");
      }
      const tabel = `<div class="text-start small" style="max-height:50vh;overflow:auto"><table class="table table-sm table-bordered"><thead><tr><th>Materi</th><th>Sebelum</th><th>Sesudah</th></tr></thead><tbody>${pra.ubah.map((u) => `<tr><td>${escHtml(u.materi)}</td><td class="text-muted">${escHtml(u.lama)}</td><td>${escHtml(u.baru)}</td></tr>`).join("")}</tbody></table>${pra.hanya_nomor.length ? `<div class="alert alert-warning py-1 mb-0">${pra.hanya_nomor.length} IKTP hanya berisi nomor dan perlu diisi manual: ${pra.hanya_nomor.map((h) => `${escHtml(h.materi)} (“${escHtml(h.lama)}”)`).join(", ")}.</div>` : ""}</div>`;
      const ok = await Swal.fire({ title: `Rapikan ${pra.ubah.length} deskripsi IKTP?`, html: tabel, width: 900, showCancelButton: true, confirmButtonText: "Ya, rapikan", cancelButtonText: "Batal" });
      if (!ok.isConfirmed) return;
      const alasan = await mintaAlasan();
      if (alasan === null) return;
      const r = await minta("POST", "/iktp/rapikan", { ...lingkup, terapkan: true, ...(alasan ? { alasan } : {}) });
      Swal.fire("Selesai", `${r.message} Nilai tidak berubah; rapor terbit yang memakai IKTP ini bertanda berubah dan perlu diterbitkan ulang.`, "success");
      await muat();
    } catch (e) {
      Swal.fire("Gagal merapikan", e.message, "error");
    }
  };

  const ekspor = async (jenis) => {
    setSibuk(jenis);
    try {
      if (tab === "daftar") await (jenis === "pdf" ? eksporDaftarPdf : eksporDaftarXlsx)(p, { kertas });
      else await (jenis === "pdf" ? eksporPetaPdf : eksporPetaXlsx)(p, kolomPeta, { kertas });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${jenis.toUpperCase()} diunduh`, showConfirmButton: false, timer: 2000 });
    } catch (e) {
      Swal.fire("Gagal mengekspor", e.message, "error");
    } finally {
      setSibuk("");
    }
  };

  const peta = useMemo(() => (p ? susunPeta(p, kolomPeta) : null), [p, kolomPeta]);
  const daftarBaris = useMemo(() => (p ? barisDaftar(p) : []), [p]);
  const grupPeta = useMemo(() => {
    const g = [];
    kolomPeta.forEach((c) => { const x = g[g.length - 1]; if (x && x.m === c.m) x.n++; else g.push({ m: c.m, n: 1 }); });
    return g;
  }, [kolomPeta]);

  return (
    <div className="container-fluid mt-4 mb-5" data-halaman-iktp>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h3 className="fw-bold text-primary m-0 me-auto"><i className="bi bi-list-check me-2"></i>IKTP & Ketuntasan</h3>
        <Link href="/dashboard/master-materi" className="btn btn-outline-secondary btn-sm"><i className="bi bi-arrow-left me-1"></i>Materi</Link>
      </div>

      <div className="card border-0 shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap gap-2 align-items-end">
          <div><label className="form-label small fw-semibold mb-1" htmlFor="iktpPeriode">Semester</label>
            <select id="iktpPeriode" className="form-select form-select-sm" value={f.id_periode} onChange={(e) => setF((x) => ({ ...x, id_periode: e.target.value }))}>
              {ref.periodes.map((x) => <option key={x.id_periode} value={x.id_periode}>{x.tahun_ajaran} {x.semester}{x.status_aktif === "AKTIF" ? " (aktif)" : ""}</option>)}
            </select></div>
          <div><label className="form-label small fw-semibold mb-1" htmlFor="iktpKelas">Kelas</label>
            <select id="iktpKelas" className="form-select form-select-sm" value={f.id_kelas} onChange={(e) => setF((x) => ({ ...x, id_kelas: e.target.value }))}>
              {ref.kelas.map((x) => <option key={x.id_kelas} value={x.id_kelas}>{x.nama_kelas}</option>)}
            </select></div>
          <div><label className="form-label small fw-semibold mb-1" htmlFor="iktpMapel">Mapel</label>
            <select id="iktpMapel" className="form-select form-select-sm" value={f.id_mapel} onChange={(e) => setF((x) => ({ ...x, id_mapel: e.target.value }))}>
              <option value="">Semua mapel</option>
              {ref.mapel.map((x) => <option key={x.id_mapel} value={x.id_mapel}>{x.nama_mapel}</option>)}
            </select></div>
          <div className="ms-auto d-flex flex-wrap gap-2 align-items-center">
            {tab === "daftar" && bisaRapikan > 0 && (
              <button type="button" className="btn btn-sm btn-outline-warning fw-semibold" data-rapikan-iktp onClick={rapikan} title='Buang awalan "Indikator N -" dari deskripsi'>
                <i className="bi bi-magic me-1"></i>Rapikan nomor ({bisaRapikan})
              </button>
            )}
            <select className="form-select form-select-sm w-auto" aria-label="Ukuran kertas" value={kertas} onChange={(e) => setKertas(e.target.value)}>
              {Object.entries(UKURAN_KERTAS).map(([k, v]) => <option key={k} value={k}>{v.label} mendatar</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-danger fw-semibold" data-iktp-pdf disabled={!data || !!sibuk} onClick={() => ekspor("pdf")}><i className="bi bi-file-earmark-pdf me-1"></i>PDF</button>
            <button type="button" className="btn btn-sm btn-success fw-semibold" data-iktp-xlsx disabled={!data || !!sibuk} onClick={() => ekspor("xlsx")}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
          </div>
        </div>
      </div>

      {data?.tertutup && (
        <div className="alert alert-secondary small" data-iktp-tertutup><i className="bi bi-lock me-1"></i>{data.tertutup} IKTP semester ini hanya bisa diubah admin dengan alasan; rapor semester ini tetap memakai arsip rapor resmi.</div>
      )}

      <ul className="nav nav-tabs mb-3" role="tablist">
        <li className="nav-item"><button type="button" role="tab" aria-selected={tab === "daftar"} data-tab-daftar-iktp className={`nav-link ${tab === "daftar" ? "active" : ""}`} onClick={() => setTab("daftar")}><i className="bi bi-list-ol me-1"></i>Daftar IKTP</button></li>
        <li className="nav-item"><button type="button" role="tab" aria-selected={tab === "peta"} data-tab-peta-iktp className={`nav-link ${tab === "peta" ? "active" : ""}`} onClick={() => setTab("peta")}><i className="bi bi-grid-3x3-gap me-1"></i>Peta ketuntasan</button></li>
      </ul>

      {memuat && !data && <div className="text-center text-muted py-5"><span className="spinner-border spinner-border-sm me-2"></span>Memuat IKTP…</div>}
      {data && !semua.length && <div className="card shadow-sm"><div className="card-body text-center text-muted py-5">Belum ada materi ber-IKTP untuk pilihan ini.</div></div>}

      {data && semua.length > 0 && tab === "daftar" && (
        <div className="card shadow-sm" data-daftar-iktp>
          <div className="card-body">
            <div className="d-flex flex-wrap gap-2 small mb-2">
              <span className="badge text-bg-light border">{data.materi.length} materi</span>
              <span className="badge text-bg-light border">{semua.length} IKTP</span>
              <span className="badge text-bg-light border">{semua.filter(({ i }) => i.dinilai).length} sudah dinilai</span>
              <span className="badge text-bg-light border">{data.siswa.length} siswa</span>
              <span className="text-muted ms-auto">Tuntas = nilai ≥ KKM mapel. Nilai IKTP = remedial terbaru bila ada, selain itu rata-rata reguler (sama dengan rapor).</span>
            </div>
            <div className="table-responsive border rounded" style={{ maxHeight: "72vh" }}>
              <table className="table table-sm table-bordered align-middle mb-0 small">
                <thead className="table-primary" style={{ position: "sticky", top: 0, zIndex: 2 }}>
                  <tr><th>Materi</th><th className="text-center">No</th><th style={{ minWidth: 320 }}>Deskripsi IKTP</th><th style={{ minWidth: 220 }}>Tampil di rapor</th><th className="text-center">Dinilai</th><th className="text-center">Rata-rata</th><th className="text-center">Tuntas</th><th></th></tr>
                </thead>
                <tbody>
                  {data.materi.filter((m) => m.indikator.length).map((m) => (
                    <Fragment key={m.id_materi}>
                      {m.indikator.map((i, k) => {
                        const sedang = edit?.id === i.id_indikator;
                        const lemah = i.dinilai > 0 && i.tuntas / i.dinilai < 0.5;
                        return (
                          <tr key={i.id_indikator} className={i.aktif ? "" : "text-body-tertiary"} data-iktp={i.id_indikator}>
                            {k === 0 && (
                              <td rowSpan={m.indikator.length} className="align-top">
                                <div className="fw-semibold">{m.nama_materi}</div>
                                <div className="text-muted">{m.nama_mapel} · KKM {m.kkm}</div>
                              </td>
                            )}
                            <td className="text-center">{i.nomor ?? "–"}</td>
                            <td>
                              {sedang ? (
                                <div>
                                  <textarea className="form-control form-control-sm" rows={3} aria-label="Deskripsi IKTP" value={edit.teks} onChange={(e) => setEdit({ ...edit, teks: e.target.value })} autoFocus />
                                  <div className="d-flex gap-1 mt-1">
                                    <button type="button" className="btn btn-sm btn-primary" disabled={simpan} onClick={simpanEdit} data-simpan-iktp>Simpan</button>
                                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setEdit(null)}>Batal</button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <span data-deskripsi-iktp>{i.deskripsi}</span>
                                  {!i.aktif && <span className="badge text-bg-light border ms-1">Nonaktif</span>}
                                  {i.salinan_dari && <span className="badge text-bg-info-subtle text-info-emphasis border ms-1" title="Deskripsi mengikuti IKTP mapel asal">dari {i.salinan_dari}</span>}
                                  {i.hanya_nomor && <div className="text-danger-emphasis" data-iktp-hanya-nomor><i className="bi bi-exclamation-triangle me-1"></i>Hanya berisi nomor; isi deskripsinya.</div>}
                                  {!i.hanya_nomor && i.rapi && <div className="text-warning-emphasis" data-iktp-bernomor><i className="bi bi-hash me-1"></i>Diawali nomor; bisa dirapikan.</div>}
                                </>
                              )}
                            </td>
                            <td className="text-muted">… dalam <strong className="text-body">{frasaIndikator(sedang ? edit.teks : i.deskripsi)}</strong>.</td>
                            <td className="text-center">{i.dinilai}/{data.siswa.length}</td>
                            <td className="text-center">{angka(i.rata)}</td>
                            <td className={`text-center ${lemah ? "text-danger fw-semibold" : i.dinilai && i.tuntas === i.dinilai ? "text-success fw-semibold" : ""}`}>{i.dinilai ? `${i.tuntas}/${i.dinilai} (${persen(i.tuntas, i.dinilai)})` : "–"}</td>
                            <td className="text-center">
                              {!sedang && (bolehUbah(i)
                                ? <button type="button" className="btn btn-sm btn-outline-primary" data-ubah-iktp={i.id_indikator} onClick={() => setEdit({ id: i.id_indikator, teks: i.deskripsi })} title="Ubah deskripsi"><i className="bi bi-pencil"></i></button>
                                : <i className="bi bi-lock text-body-tertiary" title={i.alasan_kunci}></i>)}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="small text-muted mt-2">{daftarBaris.length} baris. Mengubah deskripsi tidak mengubah nilai (nilai terikat ke IKTP-nya, bukan ke teks); rapor terbit yang memakai IKTP itu bertanda berubah dan perlu diterbitkan ulang. IKTP salinan (mis. PJOK) mengikuti mapel asalnya.</div>
          </div>
        </div>
      )}

      {data && semua.length > 0 && tab === "peta" && (
        <div className="card shadow-sm" data-peta-iktp>
          <div className="card-body">
            <div className="d-flex flex-wrap gap-2 small mb-2 align-items-center">
              <span className="badge text-bg-light border">{data.siswa.length} siswa</span>
              <span className="badge text-bg-light border">{kolomPeta.length} IKTP tampil</span>
              <div className="form-check form-switch mb-0">
                <input className="form-check-input" type="checkbox" role="switch" id="petaSemua" checked={semuaIktp} onChange={(e) => setSemuaIktp(e.target.checked)} />
                <label className="form-check-label" htmlFor="petaSemua">Tampilkan juga IKTP yang belum dinilai</label>
              </div>
              <span className="text-muted ms-auto">Hijau = tuntas (≥ KKM), merah = belum tuntas, · = belum dinilai.</span>
            </div>
            {!kolomPeta.length ? <div className="text-center text-muted py-4">Belum ada IKTP yang dinilai. Nyalakan sakelar di atas untuk melihat semua IKTP.</div> : (
              <div className="table-responsive border rounded" style={{ maxHeight: "72vh" }}>
                <table className="table table-sm table-bordered align-middle mb-0 small text-center" style={{ whiteSpace: "nowrap" }}>
                  <thead className="table-primary" style={{ position: "sticky", top: 0, zIndex: 2 }}>
                    <tr>
                      <th rowSpan={2}>No</th><th rowSpan={2} className="text-start">Nama</th>
                      {grupPeta.map((g, k) => <th key={k} colSpan={g.n} title={`${g.m.nama_mapel} · ${g.m.nama_materi}`} style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis" }}>{g.m.singkat} · {g.m.nama_materi}</th>)}
                      <th rowSpan={2}>Tuntas</th><th rowSpan={2}>%</th>
                    </tr>
                    <tr>{kolomPeta.map(({ m, i }) => <th key={i.id_indikator} className="fw-normal" title={i.deskripsi}>{i.nomor ?? "–"}</th>)}</tr>
                  </thead>
                  <tbody>
                    {peta.isi.map((r) => (
                      <tr key={r.s.id_siswa}>
                        <td>{r.no}</td>
                        <td className="text-start">{r.s.nama_siswa}</td>
                        {r.nilai.map((v, j) => {
                          const { m, i } = kolomPeta[j];
                          const kelas = v === null ? "text-body-tertiary" : v >= m.kkm ? "table-success" : "table-danger";
                          return <td key={i.id_indikator} className={kelas} data-peta-sel={`${r.s.id_siswa}|${i.id_indikator}`} title={`${i.deskripsi}${v === null ? " · belum dinilai" : ""}`}>{v === null ? "·" : angka(v)}</td>;
                        })}
                        <td className="fw-semibold">{r.tuntas}/{r.dinilai}</td>
                        <td className="fw-bold">{persen(r.tuntas, r.dinilai)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="table-light fw-semibold">
                    <tr><td colSpan={2} className="text-end">% tuntas per IKTP</td>{peta.kaki.map((k, j) => <td key={j} className={k.dinilai && k.tuntas / k.dinilai < 0.5 ? "text-danger" : ""} data-peta-persen>{persen(k.tuntas, k.dinilai)}</td>)}<td colSpan={2}></td></tr>
                    <tr><td colSpan={2} className="text-end">Rata-rata</td>{peta.kaki.map((k, j) => <td key={j}>{angka(k.rata)}</td>)}<td colSpan={2}></td></tr>
                  </tfoot>
                </table>
              </div>
            )}
            <div className="small text-muted mt-2">Arahkan kursor ke nomor IKTP untuk membaca deskripsinya. IKTP dengan % tuntas di bawah 50% berwarna merah: kandidat pembelajaran ulang atau remedial kelas.</div>
          </div>
        </div>
      )}
    </div>
  );
}
