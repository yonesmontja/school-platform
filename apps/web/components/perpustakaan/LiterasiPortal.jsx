"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { gagal, tgl, toast, yakin } from "@/app/dashboard/administrasi/bantu";

const KOSONG = { tanggal: "", id_buku: null, judul: "", penulis: "", menit: "", halaman: "", selesai: false, kesan: "" };

/** Formulir satu catatan membaca; judul bisa dipilih dari buku yang pernah dipinjam atau dicari di katalog. */
function FormJurnal({ awal, data, idSiswa, onSelesai, onBatal }) {
  const [f, setF] = useState(awal);
  const [saran, setSaran] = useState([]);
  const [kirim, setKirim] = useState(false);
  const jeda = useRef(null);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const ketikJudul = (v) => {
    setF((x) => ({ ...x, judul: v, id_buku: null }));
    clearTimeout(jeda.current);
    if (v.trim().length < 2) { setSaran([]); return; }
    jeda.current = setTimeout(() => minta("GET", `/portal/literasi/buku?q=${encodeURIComponent(v.trim())}`).then((r) => setSaran(r.data)).catch(() => setSaran([])), 350);
  };
  const pilihBuku = (b) => { setF((x) => ({ ...x, id_buku: b.id, judul: b.judul, penulis: b.penulis || "" })); setSaran([]); };

  const simpan = async (e) => {
    e.preventDefault();
    setKirim(true);
    const isi = { ...f, menit: f.menit === "" ? null : Number(f.menit), halaman: f.halaman === "" ? null : Number(f.halaman) };
    try {
      const r = f.id ? await minta("PUT", `/portal/literasi/${f.id}`, isi) : await minta("POST", "/portal/literasi", { ...isi, id_siswa: idSiswa });
      toast(r.message);
      onSelesai();
    } catch (er) { gagal(er); } finally { setKirim(false); }
  };

  return (
    <form className="card shadow-sm border-0 mb-3" onSubmit={simpan} data-form-jurnal>
      <div className="card-body">
        <h2 className="h6 mb-3">{f.id ? "Ubah catatan membaca" : "Catat bacaan"}</h2>
        {data.dipinjam.length > 0 && !f.id && (
          <div className="mb-2 small">
            <span className="text-muted me-1">Buku yang dipinjam dari perpustakaan:</span>
            {data.dipinjam.map((b) => (
              <button key={b.id} type="button" className={`btn btn-sm me-1 mb-1 ${f.id_buku === b.id ? "btn-primary" : "btn-outline-primary"}`} onClick={() => pilihBuku(b)}>{b.judul}</button>
            ))}
          </div>
        )}
        <div className="row g-2">
          <div className="col-md-6 position-relative">
            <label className="form-label small mb-1" htmlFor="lit-judul">Judul buku</label>
            <input id="lit-judul" className="form-control" value={f.judul} onChange={(e) => ketikJudul(e.target.value)} maxLength={200} required autoComplete="off" />
            {saran.length > 0 && (
              <div className="list-group position-absolute w-100 shadow" style={{ zIndex: 5 }}>
                {saran.map((b) => (
                  <button key={b.id} type="button" className="list-group-item list-group-item-action small" onClick={() => pilihBuku(b)}>
                    {b.judul}{b.penulis ? <span className="text-muted"> · {b.penulis}</span> : null}
                  </button>
                ))}
              </div>
            )}
            {f.id_buku && <div className="form-text"><i className="bi bi-book me-1"></i>Buku perpustakaan sekolah</div>}
          </div>
          <div className="col-md-6">
            <label className="form-label small mb-1" htmlFor="lit-penulis">Penulis (bila tahu)</label>
            <input id="lit-penulis" className="form-control" value={f.penulis} onChange={(e) => ubah("penulis", e.target.value)} maxLength={150} />
          </div>
          <div className="col-6 col-md-3">
            <label className="form-label small mb-1" htmlFor="lit-tanggal">Tanggal</label>
            <input id="lit-tanggal" type="date" className="form-control" value={f.tanggal} max={data.hari_ini} onChange={(e) => ubah("tanggal", e.target.value)} required />
          </div>
          <div className="col-6 col-md-3">
            <label className="form-label small mb-1" htmlFor="lit-menit">Lama membaca (menit)</label>
            <input id="lit-menit" type="number" min="1" max="600" className="form-control" value={f.menit} onChange={(e) => ubah("menit", e.target.value)} />
          </div>
          <div className="col-6 col-md-3">
            <label className="form-label small mb-1" htmlFor="lit-halaman">Halaman dibaca</label>
            <input id="lit-halaman" type="number" min="1" max="2000" className="form-control" value={f.halaman} onChange={(e) => ubah("halaman", e.target.value)} />
          </div>
          <div className="col-6 col-md-3 d-flex align-items-end">
            <div className="form-check mb-2">
              <input id="lit-selesai" type="checkbox" className="form-check-input" checked={f.selesai} onChange={(e) => ubah("selesai", e.target.checked)} />
              <label className="form-check-label" htmlFor="lit-selesai">Buku selesai dibaca</label>
            </div>
          </div>
          <div className="col-12">
            <label className="form-label small mb-1" htmlFor="lit-kesan">Cerita singkat atau kesan (boleh kosong)</label>
            <textarea id="lit-kesan" className="form-control" rows={2} maxLength={1000} value={f.kesan} onChange={(e) => ubah("kesan", e.target.value)}
              placeholder="Misalnya: tokoh yang paling disukai, bagian yang lucu, atau pelajaran dari cerita." />
          </div>
        </div>
        <div className="d-flex gap-2 mt-3">
          <button type="submit" className="btn btn-primary" disabled={kirim} data-simpan-jurnal>{kirim ? "Menyimpan…" : "Simpan"}</button>
          {onBatal && <button type="button" className="btn btn-outline-secondary" onClick={onBatal}>Batal</button>}
        </div>
      </div>
    </form>
  );
}

/** Portal & dashboard pribadi siswa: jurnal membaca ananda, kemajuan terhadap target kelas, tanggapan wali kelas. */
export default function LiterasiPortal({ idSiswa, idPeriode }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);
  const [form, setForm] = useState(null);

  const muat = useCallback(() => {
    if (!idSiswa) return;
    const q = new URLSearchParams({ id_siswa: idSiswa, ...(idPeriode ? { id_periode: idPeriode } : {}) });
    minta("GET", `/portal/literasi?${q}`).then((d) => { setData(d); setGalat(null); }).catch((e) => setGalat(e.message));
  }, [idSiswa, idPeriode]);
  useEffect(() => { setData(null); setForm(null); muat(); }, [muat]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat jurnal membaca…</div>;

  const k = data.kemajuan;
  const persen = data.target ? Math.min(100, Math.round((k.buku_selesai / data.target) * 100)) : null;
  const hapus = async (j) => {
    if (!(await yakin("Hapus catatan ini?", `"${j.judul}" pada ${tgl(j.tanggal)}.`))) return;
    minta("DELETE", `/portal/literasi/${j.id}`).then((r) => { toast(r.message); muat(); }).catch(gagal);
  };
  const selesaiForm = () => { setForm(null); muat(); };

  return (
    <div data-portal-literasi>
      <div className="card shadow-sm border-0 mb-3">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <div className="me-auto">
              <div className="small text-muted"><i className="bi bi-book-half me-1"></i>Kebiasaan membaca semester ini</div>
              <div className="fs-4 fw-bold" data-buku-selesai>{k.buku_selesai} buku selesai{data.target ? <span className="fs-6 text-muted fw-normal"> dari target {data.target}</span> : null}</div>
              <div className="small text-muted">{k.catatan} catatan · {k.hari_membaca} hari membaca · {k.menit} menit · {k.halaman} halaman</div>
            </div>
            {data.boleh_isi && !form && (
              <button type="button" className="btn btn-primary" onClick={() => setForm({ ...KOSONG, tanggal: data.hari_ini })} data-catat-bacaan>
                <i className="bi bi-plus-lg me-1"></i>Catat bacaan
              </button>
            )}
          </div>
          {persen !== null && (
            <div className="progress mt-2" role="progressbar" aria-label="Kemajuan target membaca" aria-valuenow={persen} aria-valuemin={0} aria-valuemax={100} style={{ height: 10 }}>
              <div className={`progress-bar ${persen >= 100 ? "bg-success" : ""}`} style={{ width: `${persen}%` }}></div>
            </div>
          )}
          {persen >= 100 && <div className="small text-success mt-1"><i className="bi bi-stars me-1"></i>Target semester ini tercapai. Hebat, terus membaca!</div>}
          {!data.target && <div className="small text-muted mt-1">Wali kelas belum menetapkan target membaca semester ini.</div>}
        </div>
      </div>

      {form && <FormJurnal key={form.id || "baru"} awal={form} data={data} idSiswa={idSiswa} onSelesai={selesaiForm} onBatal={() => setForm(null)} />}

      {!data.data.length ? (
        <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4">
          <i className="bi bi-book fs-2 d-block mb-2" aria-hidden="true"></i>
          {data.boleh_isi ? "Belum ada catatan. Setiap kali selesai membaca, catat judul dan lamanya di sini." : "Belum ada catatan membaca pada semester ini."}
        </div></div>
      ) : (
        <div className="list-group shadow-sm" data-daftar-jurnal>
          {data.data.map((j) => (
            <div key={j.id} className="list-group-item">
              <div className="d-flex flex-wrap gap-2 align-items-start">
                <div className="me-auto">
                  <div className="fw-semibold">{j.judul}{j.penulis ? <span className="text-muted fw-normal"> · {j.penulis}</span> : null}</div>
                  <div className="small text-muted">
                    {tgl(j.tanggal)}{j.menit ? ` · ${j.menit} menit` : ""}{j.halaman ? ` · ${j.halaman} halaman` : ""}{j.nama_pencatat ? ` · dicatat ${j.nama_pencatat}` : ""}
                  </div>
                </div>
                {j.selesai && <span className="badge text-bg-success">Selesai dibaca</span>}
                {j.diperiksa ? <span className="badge text-bg-info"><i className="bi bi-check2 me-1"></i>Diperiksa wali kelas</span> : <span className="badge text-bg-light border">Menunggu diperiksa</span>}
              </div>
              {j.kesan && <div className="small mt-1" style={{ whiteSpace: "pre-wrap" }}>{j.kesan}</div>}
              {j.tanggapan && <div className="small mt-1 p-2 rounded bg-body-tertiary"><i className="bi bi-chat-quote me-1"></i><b>{j.nama_pemeriksa || "Wali kelas"}:</b> {j.tanggapan}</div>}
              {data.boleh_isi && !j.diperiksa && (
                <div className="mt-1">
                  <button type="button" className="btn btn-link btn-sm p-0 me-3" onClick={() => setForm({ ...KOSONG, ...j, menit: j.menit ?? "", halaman: j.halaman ?? "", penulis: j.penulis || "", kesan: j.kesan || "" })}>Ubah</button>
                  <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={() => hapus(j)}>Hapus</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="small text-muted mt-2">Jurnal membaca untuk membiasakan membaca di rumah. Catatan ini tidak masuk nilai rapor dan tidak dibandingkan dengan teman.</div>
    </div>
  );
}
