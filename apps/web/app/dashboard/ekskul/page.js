"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { HARI, panggilEkskul, teksJadwal, teksTingkat } from "@/app/lib/ekskul";
import DetailEkskul from "@/components/ekskul/DetailEkskul";

const KOSONG = { nama: "", jenis: "PILIHAN", tingkat: [], id_guru: "", nama_pembina_luar: "", hari: "", jam_mulai: "", jam_selesai: "", tempat: "", deskripsi: "", aktif: true };

function FormEkskul({ awal, guru, onTutup, onSimpan }) {
  const [f, setF] = useState(() => ({ ...KOSONG, ...(awal || {}), id_guru: awal?.id_guru || "", nama_pembina_luar: awal?.nama_pembina_luar || "", hari: awal?.hari || "",
    jam_mulai: awal?.jam_mulai || "", jam_selesai: awal?.jam_selesai || "", tempat: awal?.tempat || "", deskripsi: awal?.deskripsi || "", tingkat: awal?.tingkat || [] }));
  const [pembinaLuar, setPembinaLuar] = useState(!!awal?.nama_pembina_luar && !awal?.id_guru);
  const [simpan, setSimpan] = useState(false);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const gantiTingkat = (t) => ubah("tingkat", f.tingkat.includes(t) ? f.tingkat.filter((x) => x !== t) : [...f.tingkat, t]);

  const kirim = async (e) => {
    e.preventDefault();
    setSimpan(true);
    try {
      const body = { ...f, hari: f.hari ? Number(f.hari) : null, id_guru: pembinaLuar ? null : f.id_guru || null, nama_pembina_luar: pembinaLuar ? f.nama_pembina_luar : null,
        jam_mulai: f.jam_mulai || null, jam_selesai: f.jam_selesai || null };
      const r = await panggilEkskul(awal?.id ? `/ekskul/${awal.id}` : "/ekskul", { method: awal?.id ? "PUT" : "POST", body: JSON.stringify(body) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2200 });
      onSimpan();
    } catch (err) {
      Swal.fire("Belum tersimpan", err.message, "warning");
    } finally { setSimpan(false); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={awal?.id ? "Ubah ekskul" : "Ekskul baru"} style={{ background: "rgba(15,23,42,.45)" }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <form className="modal-content" onSubmit={kirim} data-form-ekskul>
          <div className="modal-header">
            <h5 className="modal-title">{awal?.id ? "Ubah ekskul" : "Ekskul baru"}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            <div className="row g-3">
              <div className="col-md-7">
                <label className="form-label" htmlFor="ek-nama">Nama kegiatan</label>
                <input id="ek-nama" className="form-control" required maxLength={120} value={f.nama} onChange={(e) => ubah("nama", e.target.value)} placeholder="mis. Pramuka, Tari, Futsal" />
              </div>
              <div className="col-md-5">
                <span className="form-label d-block">Jenis</span>
                <div className="btn-group w-100" role="group" aria-label="Jenis ekskul">
                  {[["WAJIB", "Wajib"], ["PILIHAN", "Pilihan"]].map(([k, l]) => (
                    <button key={k} type="button" className={`btn btn-sm ${f.jenis === k ? "btn-primary" : "btn-outline-primary"}`} aria-pressed={f.jenis === k} onClick={() => ubah("jenis", k)}>{l}</button>
                  ))}
                </div>
                <div className="form-text">{f.jenis === "WAJIB" ? "Semua siswa di kelas sasaran otomatis menjadi anggota." : "Anggota dicentang per semester."}</div>
              </div>
              <div className="col-12">
                <span className="form-label d-block">Kelas sasaran <small className="text-muted">(kosong = semua kelas)</small></span>
                <div className="d-flex flex-wrap gap-1">
                  {[1, 2, 3, 4, 5, 6].map((t) => (
                    <button key={t} type="button" className={`btn btn-sm ${f.tingkat.includes(t) ? "btn-success" : "btn-outline-secondary"}`} aria-pressed={f.tingkat.includes(t)} onClick={() => gantiTingkat(t)}>Kelas {t}</button>
                  ))}
                </div>
              </div>
              <div className="col-12">
                <div className="form-check form-switch">
                  <input id="ek-luar" className="form-check-input" type="checkbox" checked={pembinaLuar} onChange={(e) => setPembinaLuar(e.target.checked)} />
                  <label className="form-check-label" htmlFor="ek-luar">Pembina dari luar sekolah (tanpa akun)</label>
                </div>
                {pembinaLuar ? (
                  <>
                    <input className="form-control mt-2" aria-label="Nama pelatih" maxLength={150} value={f.nama_pembina_luar} onChange={(e) => ubah("nama_pembina_luar", e.target.value)} placeholder="Nama pelatih" />
                    <div className="form-text">Pertemuan dan nilai ekskul ini diisi wali kelas (untuk siswa kelasnya), kepala sekolah, atau admin.</div>
                  </>
                ) : (
                  <select className="form-select mt-2" aria-label="Guru pembina" value={f.id_guru} onChange={(e) => ubah("id_guru", e.target.value)}>
                    <option value="">— Pilih guru pembina —</option>
                    {guru.map((g) => <option key={g.id_guru} value={g.id_guru}>{g.nama_guru}</option>)}
                  </select>
                )}
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="ek-hari">Hari</label>
                <select id="ek-hari" className="form-select" value={f.hari} onChange={(e) => ubah("hari", e.target.value)}>
                  <option value="">—</option>
                  {HARI.slice(1).map((h, i) => <option key={h} value={i + 1}>{h}</option>)}
                </select>
              </div>
              <div className="col-6 col-md-4">
                <label className="form-label" htmlFor="ek-mulai">Jam mulai</label>
                <input id="ek-mulai" type="time" className="form-control" value={f.jam_mulai} onChange={(e) => ubah("jam_mulai", e.target.value)} />
              </div>
              <div className="col-6 col-md-4">
                <label className="form-label" htmlFor="ek-selesai">Jam selesai</label>
                <input id="ek-selesai" type="time" className="form-control" value={f.jam_selesai} onChange={(e) => ubah("jam_selesai", e.target.value)} />
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="ek-tempat">Tempat</label>
                <input id="ek-tempat" className="form-control" maxLength={120} value={f.tempat} onChange={(e) => ubah("tempat", e.target.value)} placeholder="mis. Lapangan sekolah" />
              </div>
              {awal?.id && (
                <div className="col-md-6 d-flex align-items-end">
                  <div className="form-check form-switch">
                    <input id="ek-aktif" className="form-check-input" type="checkbox" checked={!!f.aktif} onChange={(e) => ubah("aktif", e.target.checked)} />
                    <label className="form-check-label" htmlFor="ek-aktif">Aktif</label>
                  </div>
                </div>
              )}
              <div className="col-12">
                <label className="form-label" htmlFor="ek-desk">Deskripsi <small className="text-muted">(opsional)</small></label>
                <textarea id="ek-desk" className="form-control" rows={2} maxLength={2000} value={f.deskripsi} onChange={(e) => ubah("deskripsi", e.target.value)} />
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

function KartuEkskul({ e, bolehKelola, onUbah, onHapus }) {
  const pakaiIsi = e.boleh_isi === true || Array.isArray(e.boleh_isi);
  return (
    <div className={`card h-100 shadow-sm ${e.aktif ? "" : "opacity-75"}`} data-kartu-ekskul={e.nama}>
      <div className="card-body d-flex flex-column">
        <div className="d-flex align-items-start gap-2">
          <a href={`/dashboard/ekskul?id=${e.id}`} className="h5 mb-1 me-auto text-decoration-none stretched-link">{e.nama}</a>
          <span className={`badge ${e.jenis === "WAJIB" ? "bg-primary" : "bg-secondary"}`}>{e.jenis === "WAJIB" ? "Wajib" : "Pilihan"}</span>
          {!e.aktif && <span className="badge bg-light text-dark border">Nonaktif</span>}
        </div>
        <div className="small text-body-secondary mb-2">{teksTingkat(e.tingkat)} · {teksJadwal(e)}</div>
        <div className="small mb-2"><i className="bi bi-person-badge me-1" aria-hidden="true"></i>{e.nama_pembina || <span className="text-muted">Pembina belum diatur</span>}{e.pembina_luar && <span className="text-muted"> (pelatih luar)</span>}</div>
        <div className="d-flex flex-wrap gap-3 small mt-auto">
          <span><strong>{e.jumlah_anggota}</strong> anggota</span>
          <span><strong>{e.jumlah_pertemuan}</strong> pertemuan</span>
          <span className={e.jumlah_anggota && e.jumlah_dinilai >= e.jumlah_anggota ? "text-success" : ""}><strong>{e.jumlah_dinilai}</strong>/{e.jumlah_anggota} dinilai</span>
        </div>
        {(bolehKelola || pakaiIsi) && (
          <div className="d-flex gap-1 mt-2 position-relative" style={{ zIndex: 2 }}>
            {pakaiIsi && <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle me-auto align-self-center">{e.boleh_isi === true ? "Anda bisa mengisi" : "Anda mengisi untuk kelas Anda"}</span>}
            {bolehKelola && <button type="button" className="btn btn-sm btn-outline-secondary ms-auto" onClick={() => onUbah(e)} aria-label={`Ubah ${e.nama}`}><i className="bi bi-pencil"></i></button>}
            {bolehKelola && <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => onHapus(e)} aria-label={`Hapus ${e.nama}`}><i className="bi bi-trash"></i></button>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Ekstrakurikuler: daftar kegiatan per semester (?id= membuka detail anggota, pertemuan & presensi, nilai rapor). */
export default function EkskulPage() {
  const [id, setId] = useState(null);
  const [siap, setSiap] = useState(false);
  const [data, setData] = useState(null);
  const [idPeriode, setIdPeriode] = useState("");
  const [form, setForm] = useState(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setId(p.get("id"));
    if (p.get("periode")) setIdPeriode(p.get("periode"));
    setSiap(true);
  }, []);

  const muat = useCallback(async (periode) => {
    try {
      const d = await panggilEkskul(`/ekskul${periode ? `?id_periode=${encodeURIComponent(periode)}` : ""}`);
      setData(d);
      setIdPeriode(d.id_periode);
    } catch (e) {
      Swal.fire("Gagal memuat", e.message, "error");
    }
  }, []);

  useEffect(() => { if (siap && !id) muat(idPeriode); }, [siap, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hapus = async (e) => {
    const ok = await Swal.fire({ icon: "warning", title: `Hapus ${e.nama}?`, text: "Ekskul yang sudah punya pertemuan atau nilai hanya dinonaktifkan agar riwayat rapor tetap utuh.", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try {
      const r = await panggilEkskul(`/ekskul/${e.id}`, { method: "DELETE" });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 });
      muat(idPeriode);
    } catch (err) { Swal.fire("Gagal", err.message, "error"); }
  };

  if (!siap) return null;
  if (id) return <DetailEkskul id={id} idPeriodeAwal={idPeriode} />;
  if (!data) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat ekstrakurikuler…</div>;

  const aktif = data.data.filter((e) => e.aktif);
  const nonaktif = data.data.filter((e) => !e.aktif);
  const periode = data.periodes.find((p) => p.id_periode === idPeriode);

  return (
    <div className="container-fluid py-3" data-halaman-ekskul>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h1 className="h4 mb-0"><i className="bi bi-trophy me-2" aria-hidden="true"></i>Ekstrakurikuler</h1>
          <div className="small text-body-secondary">Anggota, presensi tiap pertemuan, dan nilai yang tercetak di rapor bagian Ekstrakurikuler.</div>
        </div>
        <label className="visually-hidden" htmlFor="ek-periode">Semester</label>
        <select id="ek-periode" className="form-select form-select-sm w-auto" value={idPeriode} onChange={(e) => { setIdPeriode(e.target.value); muat(e.target.value); }}>
          {data.periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} {p.semester}{p.status_aktif === "AKTIF" ? " (aktif)" : ""}{p.terkunci ? " 🔒" : ""}</option>)}
        </select>
        {data.boleh_kelola && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({})} data-tambah-ekskul><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Ekskul baru</button>}
      </div>
      {periode?.terkunci && <div className="alert alert-secondary py-2 small"><i className="bi bi-lock me-1" aria-hidden="true"></i>Semester ini sudah ditutup; data ekskulnya hanya bisa dibaca.</div>}

      {data.data.length === 0 ? (
        <div className="text-center text-body-secondary py-5 border rounded">
          <i className="bi bi-trophy fs-1 d-block mb-2" aria-hidden="true"></i>
          Belum ada ekstrakurikuler.{data.boleh_kelola ? " Tambahkan kegiatan seperti Pramuka (wajib) atau Tari, Futsal (pilihan)." : " Kepala sekolah atau admin menambahkannya."}
        </div>
      ) : (
        <div className="row g-3">
          {aktif.map((e) => <div key={e.id} className="col-sm-6 col-xl-4"><KartuEkskul e={e} bolehKelola={data.boleh_kelola} onUbah={setForm} onHapus={hapus} /></div>)}
          {nonaktif.length > 0 && <div className="col-12"><h2 className="h6 text-body-secondary mt-2 mb-0">Nonaktif</h2></div>}
          {nonaktif.map((e) => <div key={e.id} className="col-sm-6 col-xl-4"><KartuEkskul e={e} bolehKelola={data.boleh_kelola} onUbah={setForm} onHapus={hapus} /></div>)}
        </div>
      )}

      {form && <FormEkskul awal={form} guru={data.guru} onTutup={() => setForm(null)} onSimpan={() => { setForm(null); muat(idPeriode); }} />}
    </div>
  );
}
