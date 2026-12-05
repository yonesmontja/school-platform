"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import Pengisi from "@/components/dashboard/Pengisi";
import { WARNA_PREDIKAT, angka, panggilSupervisi, teksTanggal } from "@/app/lib/supervisi";

const toast = (title) => Swal.fire({ toast: true, position: "top", icon: "success", title, showConfirmButton: false, timer: 2400 });
const KOSONG = { jenis: "COACHING", uraian: "", tenggat: "" };
export const kunciUsulanTl = (id) => `sv-usulan-tl-${id}`;

/** Tindak lanjut hasil supervisi: supervisor/kepala sekolah menyusun (boleh dari usulan AI); guru/supervisor menandai selesai + hasil. */
export function TindakLanjut({ d, onUbah }) {
  const bolehSusun = d.peran.menilai && d.status === "SELESAI";
  const bolehTandai = (d.peran.guru || d.peran.menilai) && d.status === "SELESAI";
  const [f, setF] = useState(null);
  const [usulan, setUsulan] = useState([]);
  const [simpan, setSimpan] = useState(false);

  useEffect(() => {
    if (!bolehSusun) return;
    try { setUsulan(JSON.parse(sessionStorage.getItem(kunciUsulanTl(d.id)) || "[]")); } catch { setUsulan([]); }
  }, [d.id, bolehSusun]);

  if (d.status !== "SELESAI") return null;
  const jenis = d.jenis_tindak_lanjut || {};

  const kirim = async (body, idTl) => {
    setSimpan(true);
    try {
      const r = await panggilSupervisi(idTl ? `/supervisi/tindak-lanjut/${idTl}` : `/supervisi/${d.id}/tindak-lanjut`, { method: idTl ? "PUT" : "POST", body: JSON.stringify(body) });
      toast(r.message);
      setF(null);
      onUbah();
      return true;
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); return false; } finally { setSimpan(false); }
  };
  const pakaiUsulan = async (u, i) => {
    if (await kirim(u)) {
      const sisa = usulan.filter((_, j) => j !== i);
      setUsulan(sisa);
      sessionStorage.setItem(kunciUsulanTl(d.id), JSON.stringify(sisa));
    }
  };
  const tandai = async (t) => {
    if (t.status === "SELESAI") {
      try { const r = await panggilSupervisi(`/supervisi/tindak-lanjut/${t.id}/status`, { method: "PUT", body: JSON.stringify({ selesai: false }) }); toast(r.message); onUbah(); }
      catch (e) { Swal.fire("Gagal", e.message, "error"); }
      return;
    }
    const r = await Swal.fire({ title: "Tandai selesai", html: `<p class="small mb-0">${t.label_jenis}: ${t.uraian.replace(/</g, "&lt;")}</p>`, input: "textarea", inputLabel: "Hasil tindak lanjut", inputPlaceholder: "mis. Coaching 12 Maret; guru mencoba pengatur waktu, kegiatan inti lebih runtut.",
      inputAttributes: { maxlength: 2000, "aria-label": "Hasil tindak lanjut" }, inputValidator: (v) => (v?.trim() ? undefined : "Tulis hasilnya."), showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try { const x = await panggilSupervisi(`/supervisi/tindak-lanjut/${t.id}/status`, { method: "PUT", body: JSON.stringify({ selesai: true, hasil: r.value }) }); toast(x.message); onUbah(); }
    catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); }
  };
  const hapus = async (t) => {
    const ok = await Swal.fire({ icon: "warning", title: "Hapus tindak lanjut ini?", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { const r = await panggilSupervisi(`/supervisi/tindak-lanjut/${t.id}`, { method: "DELETE" }); toast(r.message); onUbah(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  return (
    <section className="card shadow-sm mb-3" data-tindak-lanjut>
      <div className="card-header d-flex align-items-center gap-2">
        <strong className="me-auto">5. Tindak lanjut</strong>
        {d.tindak_lanjut.length > 0 && <span className="small text-muted">{d.tindak_lanjut.filter((t) => t.status === "SELESAI").length}/{d.tindak_lanjut.length} selesai</span>}
        {bolehSusun && !f && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setF({ ...KOSONG })} data-tambah-tl><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Tambah</button>}
      </div>
      <div className="card-body">
        {usulan.length > 0 && bolehSusun && (
          <div className="alert alert-light border small py-2" data-usulan-tl>
            <div className="fw-semibold mb-1"><i className="bi bi-stars me-1" aria-hidden="true"></i>Usulan AI</div>
            {usulan.map((u, i) => (
              <div key={i} className="d-flex gap-2 align-items-center mb-1">
                <span className="me-auto"><strong>{jenis[u.jenis] || u.jenis}</strong>: {u.uraian} <span className="text-muted">(tenggat {teksTanggal(u.tenggat)})</span></span>
                <button type="button" className="btn btn-sm btn-outline-success py-0" disabled={simpan} onClick={() => pakaiUsulan(u, i)}>Tambahkan</button>
              </div>
            ))}
          </div>
        )}
        {f && (
          <div className="border rounded p-2 mb-2 bg-body-tertiary" data-form-tl>
            <div className="row g-2">
              <div className="col-md-4">
                <label className="form-label small mb-1" htmlFor="tl-jenis">Jenis</label>
                <select id="tl-jenis" className="form-select form-select-sm" value={f.jenis} onChange={(e) => setF({ ...f, jenis: e.target.value })}>
                  {Object.entries(jenis).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small mb-1" htmlFor="tl-tenggat">Tenggat</label>
                <input id="tl-tenggat" type="date" className="form-control form-control-sm" value={f.tenggat} onChange={(e) => setF({ ...f, tenggat: e.target.value })} />
              </div>
              <div className="col-12">
                <label className="form-label small mb-1" htmlFor="tl-uraian">Uraian</label>
                <textarea id="tl-uraian" className="form-control form-control-sm" rows={2} maxLength={1000} value={f.uraian} onChange={(e) => setF({ ...f, uraian: e.target.value })} placeholder="mis. Coaching penerapan pengatur waktu pada kegiatan inti" />
              </div>
            </div>
            <div className="d-flex gap-2 justify-content-end mt-2">
              <button type="button" className="btn btn-light btn-sm" onClick={() => setF(null)}>Batal</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={simpan || !f.uraian.trim() || !f.tenggat} onClick={() => kirim({ jenis: f.jenis, uraian: f.uraian, tenggat: f.tenggat }, f.id)} data-simpan-tl>Simpan</button>
            </div>
          </div>
        )}
        {d.tindak_lanjut.length === 0 && !f ? (
          <div className="small text-muted">{bolehSusun ? "Belum ada tindak lanjut. Tambahkan coaching, pelatihan, atau observasi ulang beserta tenggatnya." : "Belum ada tindak lanjut."}</div>
        ) : (
          <ul className="list-group list-group-flush">
            {d.tindak_lanjut.map((t) => (
              <li key={t.id} className="list-group-item px-0" data-baris-tl={t.uraian}>
                <div className="d-flex flex-wrap gap-2 align-items-start">
                  <div className="me-auto">
                    <span className="badge bg-body-secondary text-body-secondary border me-1">{t.label_jenis}</span>
                    <span className={t.status === "SELESAI" ? "text-decoration-line-through text-muted" : ""}>{t.uraian}</span>
                    <div className={`small ${t.terlambat ? "text-danger" : "text-muted"}`}>Tenggat {teksTanggal(t.tenggat)}{t.terlambat ? " (terlewat)" : ""}</div>
                    {t.status === "SELESAI" && (
                      <div className="small mt-1 border-start border-success ps-2">
                        <i className="bi bi-check-circle-fill text-success me-1" aria-hidden="true"></i>{t.hasil}
                        {t.selesai_oleh && <span className="ms-1"><Pengisi guru={d.nama_guru} idGuru={d.id_guru} pengisi={t.selesai_oleh.nama} idGuruPengisi={t.selesai_oleh.id_guru} sebaris /></span>}
                      </div>
                    )}
                  </div>
                  {bolehTandai && <button type="button" className={`btn btn-sm ${t.status === "SELESAI" ? "btn-outline-secondary" : "btn-outline-success"}`} onClick={() => tandai(t)} data-tandai-tl>{t.status === "SELESAI" ? "Batalkan selesai" : "Tandai selesai"}</button>}
                  {bolehSusun && t.status !== "SELESAI" && <button type="button" className="btn btn-sm btn-light" onClick={() => setF({ id: t.id, jenis: t.jenis, uraian: t.uraian, tenggat: t.tenggat })} aria-label="Ubah tindak lanjut"><i className="bi bi-pencil"></i></button>}
                  {bolehSusun && <button type="button" className="btn btn-sm btn-light text-danger" onClick={() => hapus(t)} aria-label="Hapus tindak lanjut"><i className="bi bi-trash"></i></button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Riwayat supervisi seorang guru lintas semester (nilai, predikat, perubahan dari supervisi sebelumnya). */
export function RiwayatGuru({ idGuru, idAktif = null, judul = true }) {
  const [r, setR] = useState(null);
  useEffect(() => {
    panggilSupervisi(`/supervisi/riwayat?id_guru=${encodeURIComponent(idGuru)}`).then(setR).catch(() => setR({ data: [], instrumen: {} }));
  }, [idGuru]);
  if (!r) return <div className="small text-muted p-2"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat riwayat…</div>;
  const kode = Object.keys(r.instrumen || {});
  const maks = Math.max(100, ...r.data.map((x) => Number(x.nilai || 0)));
  return (
    <section className={judul ? "card shadow-sm mb-3" : ""} data-riwayat-guru>
      {judul && <div className="card-header"><strong>Riwayat supervisi {r.guru?.nama_guru || ""}</strong></div>}
      <div className={judul ? "card-body" : ""}>
        {r.data.length === 0 ? <div className="small text-muted">Belum ada supervisi yang selesai.</div> : (
          <>
            <div className="d-flex align-items-end gap-2 mb-2" style={{ height: 90 }} aria-hidden="true">
              {r.data.map((x) => (
                <div key={x.id} className="text-center small" style={{ width: 46 }}>
                  <div className="fw-semibold" style={{ fontSize: 11 }}>{angka(x.nilai)}</div>
                  <div className={`bg-${WARNA_PREDIKAT[x.predikat] || "secondary"} rounded-top mx-auto ${x.id === idAktif ? "" : "opacity-75"}`} style={{ width: 26, height: `${Math.max(4, (Number(x.nilai || 0) / maks) * 60)}px` }}></div>
                </div>
              ))}
            </div>
            <div className="table-responsive">
              <table className="table table-sm small align-middle mb-0">
                <thead><tr><th>Semester</th><th>Tanggal</th><th>Supervisor</th>{kode.map((k) => <th key={k} className="text-center">{r.instrumen[k]}</th>)}<th className="text-center">Nilai</th><th className="text-center">Perubahan</th><th className="text-center">Tindak lanjut</th></tr></thead>
                <tbody>
                  {r.data.map((x) => (
                    <tr key={x.id} className={x.id === idAktif ? "table-active" : ""}>
                      <td>{x.periode}</td>
                      <td className="text-nowrap"><a href={`/dashboard/supervisi?id=${x.id}`}>{x.tanggal}</a></td>
                      <td>{x.nama_supervisor}</td>
                      {kode.map((k) => <td key={k} className="text-center">{angka(x.per_instrumen?.[k])}</td>)}
                      <td className="text-center"><strong>{angka(x.nilai)}</strong> <span className={`badge bg-${WARNA_PREDIKAT[x.predikat] || "secondary"}`}>{x.predikat}</span></td>
                      <td className={`text-center ${x.selisih > 0 ? "text-success" : x.selisih < 0 ? "text-danger" : ""}`}>{x.selisih === null ? "-" : `${x.selisih > 0 ? "+" : ""}${angka(x.selisih)}`}</td>
                      <td className="text-center">{x.tl_jumlah ? `${x.tl_selesai}/${x.tl_jumlah}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
