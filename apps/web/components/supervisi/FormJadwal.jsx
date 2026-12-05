"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { NAMA_INSTRUMEN, panggilSupervisi } from "@/app/lib/supervisi";

const SEMUA = ["TELAAH_MODUL", "OBSERVASI", "PASCA"];

/** Jadwalkan / ubah jadwal supervisi (kepala sekolah): guru, tanggal, sesi jadwal yang diobservasi, modul, supervisor, instrumen. */
export default function FormJadwal({ awal, guru, supervisor, idPeriode, onTutup, onSimpan }) {
  const [f, setF] = useState(() => ({
    id_guru: awal?.id_guru || "", tanggal: awal?.tanggal || new Date().toLocaleDateString("sv-SE"), jam_mulai: awal?.jam_mulai || "",
    id_jadwal: awal?.id_jadwal || "", id_modul: awal?.id_modul || "", id_mapel: awal?.id_mapel || "",
    id_supervisor: awal?.id_supervisor ? String(awal.id_supervisor) : String(supervisor.find((s) => s.role === "kepsek")?.id || ""),
    instrumen: awal?.instrumen?.map((i) => i.kode) || SEMUA,
  }));
  const [sesi, setSesi] = useState(null);
  const [modul, setModul] = useState([]);
  const [simpan, setSimpan] = useState(false);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!f.id_guru || !f.tanggal) { setSesi(null); return; }
    let batal = false;
    panggilSupervisi(`/supervisi/sesi?id_guru=${encodeURIComponent(f.id_guru)}&tanggal=${f.tanggal}`)
      .then((r) => { if (!batal) setSesi(r.data); }).catch(() => { if (!batal) setSesi([]); });
    return () => { batal = true; };
  }, [f.id_guru, f.tanggal]);

  useEffect(() => {
    if (!f.id_guru) { setModul([]); return; }
    panggilSupervisi(`/supervisi/modul?id_guru=${encodeURIComponent(f.id_guru)}`).then((r) => setModul(r.data)).catch(() => setModul([]));
  }, [f.id_guru]);

  const pilihSesi = (j) => setF((x) => ({ ...x, id_jadwal: j?.id_jadwal || "", jam_mulai: j?.jam_mulai || x.jam_mulai, id_modul: j?.id_modul || x.id_modul, id_mapel: j?.id_mapel || "" }));
  const gantiInstrumen = (k) => ubah("instrumen", f.instrumen.includes(k) ? f.instrumen.filter((x) => x !== k) : SEMUA.filter((x) => x === k || f.instrumen.includes(x)));
  const calonSupervisor = supervisor.filter((s) => s.id_guru !== f.id_guru || !f.id_guru);

  const kirim = async (e) => {
    e.preventDefault();
    if (!f.instrumen.length) { Swal.fire("Pilih instrumen", "Pilih minimal satu instrumen supervisi.", "info"); return; }
    setSimpan(true);
    try {
      const pilihModul = modul.find((m) => m.id_modul === f.id_modul);
      const body = { id_periode: idPeriode, id_guru: f.id_guru, id_supervisor: Number(f.id_supervisor), tanggal: f.tanggal, jam_mulai: f.jam_mulai || null,
        id_jadwal: f.id_jadwal || null, id_modul: f.id_modul || null, id_mapel: f.id_jadwal ? null : (pilihModul?.id_mapel || f.id_mapel || null),
        id_kelas: f.id_jadwal ? null : (pilihModul?.id_kelas || null), instrumen: f.instrumen };
      const r = await panggilSupervisi(awal?.id ? `/supervisi/${awal.id}` : "/supervisi", { method: awal?.id ? "PUT" : "POST", body: JSON.stringify(body) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2200 });
      onSimpan(r.data?.id || awal?.id);
    } catch (err) {
      Swal.fire("Belum tersimpan", err.message, "warning");
    } finally { setSimpan(false); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={awal?.id ? "Ubah jadwal supervisi" : "Jadwalkan supervisi"} style={{ background: "rgba(15,23,42,.45)" }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <form className="modal-content" onSubmit={kirim} data-form-supervisi>
          <div className="modal-header">
            <h5 className="modal-title">{awal?.id ? "Ubah jadwal supervisi" : "Jadwalkan supervisi"}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            <div className="row g-3">
              <div className="col-md-7">
                <label className="form-label" htmlFor="sv-guru">Guru yang disupervisi</label>
                <select id="sv-guru" className="form-select" required value={f.id_guru} onChange={(e) => setF((x) => ({ ...x, id_guru: e.target.value, id_jadwal: "", id_modul: "" }))}>
                  <option value="">— Pilih guru —</option>
                  {guru.map((g) => <option key={g.id_guru} value={g.id_guru}>{g.nama_guru}</option>)}
                </select>
              </div>
              <div className="col-md-5">
                <label className="form-label" htmlFor="sv-tanggal">Tanggal</label>
                <input id="sv-tanggal" type="date" className="form-control" required value={f.tanggal} onChange={(e) => setF((x) => ({ ...x, tanggal: e.target.value, id_jadwal: "" }))} />
              </div>
              <div className="col-12">
                <span className="form-label d-block">Pembelajaran yang diobservasi</span>
                {!f.id_guru ? <div className="small text-muted">Pilih guru dulu.</div> : sesi === null ? <div className="small text-muted">Memuat jadwal…</div> : (
                  <div className="list-group" data-sesi-supervisi>
                    {sesi.map((j) => (
                      <label key={j.id_jadwal} className={`list-group-item list-group-item-action d-flex gap-2 align-items-center ${f.id_jadwal === j.id_jadwal ? "active" : ""}`}>
                        <input type="radio" className="form-check-input mt-0" name="sv-sesi" checked={f.id_jadwal === j.id_jadwal} onChange={() => pilihSesi(j)} />
                        <span className="fw-semibold">{j.jam_mulai}–{j.jam_selesai}</span>
                        <span>{j.nama_mapel} · {j.nama_kelas}</span>
                        {j.judul_modul && <small className="ms-auto"><i className="bi bi-journal-text me-1" aria-hidden="true"></i>{j.judul_modul}</small>}
                      </label>
                    ))}
                    <label className={`list-group-item list-group-item-action d-flex gap-2 align-items-center ${!f.id_jadwal ? "active" : ""}`}>
                      <input type="radio" className="form-check-input mt-0" name="sv-sesi" checked={!f.id_jadwal} onChange={() => pilihSesi(null)} />
                      <span>{sesi.length ? "Tanpa sesi jadwal" : "Tidak ada sesi jadwal pada tanggal ini"}</span>
                      {!f.id_jadwal && <input type="time" className="form-control form-control-sm w-auto ms-auto" aria-label="Jam mulai" value={f.jam_mulai} onChange={(e) => ubah("jam_mulai", e.target.value)} />}
                    </label>
                  </div>
                )}
              </div>
              <div className="col-md-7">
                <label className="form-label" htmlFor="sv-modul">Modul ajar yang ditelaah <small className="text-muted">(opsional)</small></label>
                <select id="sv-modul" className="form-select" value={f.id_modul} onChange={(e) => ubah("id_modul", e.target.value)} disabled={!f.id_guru}>
                  <option value="">— Tanpa modul —</option>
                  {modul.map((m) => <option key={m.id_modul} value={m.id_modul}>{m.judul}{m.status ? ` (${m.status})` : ""}</option>)}
                </select>
              </div>
              <div className="col-md-5">
                <label className="form-label" htmlFor="sv-supervisor">Supervisor</label>
                <select id="sv-supervisor" className="form-select" required value={f.id_supervisor} onChange={(e) => ubah("id_supervisor", e.target.value)}>
                  <option value="">— Pilih supervisor —</option>
                  {calonSupervisor.map((s) => <option key={s.id} value={s.id}>{s.nama}{s.role === "kepsek" ? " (Kepala Sekolah)" : " (guru senior)"}</option>)}
                </select>
              </div>
              <div className="col-12">
                <span className="form-label d-block">Instrumen</span>
                <div className="d-flex flex-wrap gap-1">
                  {SEMUA.map((k) => (
                    <button key={k} type="button" className={`btn btn-sm ${f.instrumen.includes(k) ? "btn-success" : "btn-outline-secondary"}`} aria-pressed={f.instrumen.includes(k)} onClick={() => gantiInstrumen(k)} disabled={awal?.ada_skor}>{NAMA_INSTRUMEN[k]}</button>
                  ))}
                </div>
                <div className="form-text">Butir instrumen dibekukan saat dijadwalkan; perubahan instrumen sekolah kemudian tidak mengubah supervisi ini.</div>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-light" onClick={onTutup}>Batal</button>
            <button type="submit" className="btn btn-primary" disabled={simpan}>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan</button>
          </div>
        </form>
      </div>
    </div>
  );
}
