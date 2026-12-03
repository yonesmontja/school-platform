"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { API_URL } from "@/app/lib/config";
import { galatJaringan, sedangOffline, tambahAntrean } from "@/app/lib/antrean";
import { PREDIKAT, STATUS_HADIR, drafKeterangan, panggilEkskul, persenHadir, teksJadwal, teksTingkat, usulPredikat } from "@/app/lib/ekskul";
import Pengisi from "@/components/dashboard/Pengisi";

const hariIni = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const tanggalTampil = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Siapa yang mengisi: pembina (guru) vs akun penginput, seragam dengan menu lain. */
function PengisiEkskul({ ekskul, akun }) {
  if (!akun) return null;
  return <Pengisi guru={ekskul.pembina_luar ? null : ekskul.nama_pembina} idGuru={ekskul.id_guru} pengisi={akun.name} idGuruPengisi={akun.id_guru} sebaris />;
}

// ============================== ANGGOTA ==============================
function TabAnggota({ d, bolehIsi, onSimpan }) {
  const [atur, setAtur] = useState(false);
  const [pilih, setPilih] = useState(() => new Set(d.anggota.map((s) => s.id_siswa)));
  const [cari, setCari] = useState("");
  const [simpan, setSimpan] = useState(false);
  const pilihan = d.ekskul.jenis === "PILIHAN";
  const kandidat = d.kandidat.filter((s) => !cari || `${s.nama_siswa} ${s.nama_kelas}`.toLowerCase().includes(cari.toLowerCase()));
  const perKelas = useMemo(() => {
    const g = {};
    kandidat.forEach((s) => { (g[s.nama_kelas] ||= []).push(s); });
    return Object.entries(g);
  }, [kandidat]);
  const tukar = (id) => setPilih((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pilihKelas = (daftar, on) => setPilih((x) => { const n = new Set(x); daftar.forEach((s) => (on ? n.add(s.id_siswa) : n.delete(s.id_siswa))); return n; });

  const kirim = async () => {
    setSimpan(true);
    try {
      const r = await panggilEkskul(`/ekskul/${d.ekskul.id}/anggota`, { method: "PUT", body: JSON.stringify({ id_periode: d.periode.id_periode, id_siswa: [...pilih] }) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2500 });
      setAtur(false);
      onSimpan();
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };

  if (atur) {
    return (
      <div data-atur-anggota>
        <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
          <input className="form-control form-control-sm" style={{ maxWidth: 260 }} placeholder="Cari nama atau kelas…" aria-label="Cari siswa" value={cari} onChange={(e) => setCari(e.target.value)} />
          <span className="small text-body-secondary me-auto">{pilih.size} dipilih</span>
          <button type="button" className="btn btn-light btn-sm" onClick={() => setAtur(false)}>Batal</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={kirim} disabled={simpan} data-simpan-anggota>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan anggota</button>
        </div>
        {perKelas.map(([kelas, daftar]) => {
          const semua = daftar.every((s) => pilih.has(s.id_siswa));
          return (
            <fieldset key={kelas} className="border rounded p-2 mb-2">
              <legend className="float-none w-auto px-1 fs-6 mb-0 d-flex align-items-center gap-2">
                <span className="fw-semibold">{kelas}</span>
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => pilihKelas(daftar, !semua)}>{semua ? "Lepas semua" : "Pilih semua"}</button>
              </legend>
              <div className="row g-1">
                {daftar.map((s) => (
                  <div key={s.id_siswa} className="col-sm-6 col-lg-4">
                    <label className="form-check d-flex align-items-center gap-2 py-1 mb-0">
                      <input type="checkbox" className="form-check-input mt-0" checked={pilih.has(s.id_siswa)} onChange={() => tukar(s.id_siswa)} />
                      <span>{s.nama_siswa}</span>
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
          );
        })}
        {perKelas.length === 0 && <div className="text-muted small">Tidak ada siswa yang cocok.</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <span className="small text-body-secondary me-auto">
          {d.ekskul.jenis === "WAJIB" ? `Ekskul wajib: semua siswa ${teksTingkat(d.ekskul.tingkat).toLowerCase()} otomatis menjadi anggota.` : `${d.anggota.length} anggota semester ini.`}
        </span>
        {pilihan && bolehIsi && !d.terkunci && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => { setPilih(new Set(d.anggota.map((s) => s.id_siswa))); setAtur(true); }} data-atur-anggota-buka><i className="bi bi-people me-1" aria-hidden="true"></i>Atur anggota</button>}
      </div>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr><th style={{ width: 40 }}>No</th><th>Nama</th><th>Kelas</th><th className="text-center">Hadir</th><th className="text-center">S · I · A</th><th>Predikat</th></tr></thead>
          <tbody>
            {d.anggota.map((s, i) => {
              const r = d.rekap[s.id_siswa];
              const p = persenHadir(r);
              return (
                <tr key={s.id_siswa}>
                  <td>{i + 1}</td><td>{s.nama_siswa}</td><td>{s.nama_kelas}</td>
                  <td className={`text-center ${p !== null && p < 75 ? "text-danger fw-semibold" : ""}`}>{p === null ? "-" : `${p}%`}</td>
                  <td className="text-center small text-body-secondary">{r ? `${r.S} · ${r.I} · ${r.A}` : "-"}</td>
                  <td>{d.nilai[s.id_siswa] ? PREDIKAT[d.nilai[s.id_siswa].predikat] : <span className="text-muted">-</span>}</td>
                </tr>
              );
            })}
            {d.anggota.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-3">Belum ada anggota.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================== PERTEMUAN ==============================
function FormPertemuan({ d, awal, onTutup, onSimpan }) {
  const [tanggal, setTanggal] = useState(awal?.tanggal || hariIni());
  const [kegiatan, setKegiatan] = useState(awal?.kegiatan || "");
  const [catatan, setCatatan] = useState(awal?.catatan || "");
  const [hadir, setHadir] = useState(() => {
    const m = Object.fromEntries(d.anggota.map((s) => [s.id_siswa, "H"]));
    (awal?.presensi || []).forEach((p) => { m[p.id_siswa] = p.status; });
    return m;
  });
  const [simpan, setSimpan] = useState(false);
  const hitung = STATUS_HADIR.map((s) => ({ ...s, n: Object.values(hadir).filter((v) => v === s.k).length }));

  const kirim = async (e) => {
    e.preventDefault();
    const body = { id_periode: d.periode.id_periode, tanggal, kegiatan, catatan, presensi: hadir };
    const offline = async () => {
      await tambahAntrean({ jenis: "presensi", url: `${API_URL}/ekskul/${d.ekskul.id}/pertemuan`, body, label: `Ekskul ${d.ekskul.nama} ${tanggalTampil(tanggal)} · ${hitung.filter((h) => h.k !== "H").reduce((a, h) => a + h.n, 0)} tidak hadir` });
      Swal.fire({ icon: "info", title: "Disimpan di HP", text: "Anda sedang offline. Pertemuan dikirim otomatis saat tersambung lagi.", confirmButtonText: "Mengerti" });
      onTutup();
    };
    if (sedangOffline()) return offline();
    setSimpan(true);
    try {
      const r = await panggilEkskul(`/ekskul/${d.ekskul.id}/pertemuan`, { method: "POST", body: JSON.stringify(body) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2200 });
      onSimpan();
    } catch (err) {
      if (galatJaringan(err)) return offline();
      Swal.fire("Belum tersimpan", err.message, "warning");
    } finally { setSimpan(false); }
  };

  return (
    <form onSubmit={kirim} className="border rounded p-2 p-md-3 mb-3 bg-body-tertiary" data-form-pertemuan>
      <div className="row g-2 mb-2">
        <div className="col-sm-4">
          <label className="form-label small mb-1" htmlFor="pt-tanggal">Tanggal</label>
          <input id="pt-tanggal" type="date" className="form-control" required value={tanggal} onChange={(e) => setTanggal(e.target.value)} disabled={!!awal} />
        </div>
        <div className="col-sm-8">
          <label className="form-label small mb-1" htmlFor="pt-kegiatan">Kegiatan</label>
          <input id="pt-kegiatan" className="form-control" required maxLength={300} value={kegiatan} onChange={(e) => setKegiatan(e.target.value)} placeholder="mis. Tali temali, latihan gerak dasar" />
        </div>
        <div className="col-12">
          <label className="visually-hidden" htmlFor="pt-catatan">Catatan</label>
          <input id="pt-catatan" className="form-control form-control-sm" maxLength={3000} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" />
        </div>
      </div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2 small">
        <span className="me-auto">{hitung.map((h) => `${h.label} ${h.n}`).join(" · ")}</span>
        <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setHadir(Object.fromEntries(d.anggota.map((s) => [s.id_siswa, "H"])))}>Semua hadir</button>
      </div>
      <ul className="list-group mb-2">
        {d.anggota.map((s) => (
          <li key={s.id_siswa} className="list-group-item d-flex flex-wrap align-items-center gap-2 py-2" data-presensi-ekskul={s.nama_siswa}>
            <div className="me-auto"><div className="fw-semibold">{s.nama_siswa}</div><div className="small text-body-secondary">{s.nama_kelas}</div></div>
            <div className="btn-group" role="group" aria-label={`Kehadiran ${s.nama_siswa}`}>
              {STATUS_HADIR.map((st) => (
                <button key={st.k} type="button" className={`btn ${hadir[s.id_siswa] === st.k ? `btn-${st.warna}` : `btn-outline-${st.warna}`}`} style={{ minWidth: 44 }}
                  aria-pressed={hadir[s.id_siswa] === st.k} title={st.label} onClick={() => setHadir((x) => ({ ...x, [s.id_siswa]: st.k }))}>{st.k}</button>
              ))}
            </div>
          </li>
        ))}
        {d.anggota.length === 0 && <li className="list-group-item text-muted small">Belum ada anggota untuk diabsen.</li>}
      </ul>
      <div className="d-flex gap-2 justify-content-end position-sticky bottom-0 bg-body-tertiary py-2">
        <button type="button" className="btn btn-light" onClick={onTutup}>Batal</button>
        <button type="submit" className="btn btn-primary" disabled={simpan} data-simpan-pertemuan>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan pertemuan</button>
      </div>
    </form>
  );
}

function TabPertemuan({ d, bolehIsi, bolehHapus, onSimpan }) {
  const [form, setForm] = useState(null);
  const hapus = async (p) => {
    const ok = await Swal.fire({ icon: "warning", title: "Hapus pertemuan?", text: `${tanggalTampil(p.tanggal)} · ${p.kegiatan}. Presensinya ikut terhapus.`, showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { await panggilEkskul(`/ekskul/pertemuan/${p.id}`, { method: "DELETE" }); onSimpan(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const bisa = bolehIsi && !d.terkunci;
  return (
    <div>
      {form ? <FormPertemuan d={d} awal={form.id ? form : null} onTutup={() => setForm(null)} onSimpan={() => { setForm(null); onSimpan(); }} />
        : bisa && <button type="button" className="btn btn-primary btn-sm mb-3" onClick={() => setForm({})} data-pertemuan-baru><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Pertemuan & presensi hari ini</button>}
      <div className="list-group">
        {d.pertemuan.map((p) => {
          const n = (k) => p.presensi.filter((x) => x.status === k).length;
          return (
            <div key={p.id} className="list-group-item d-flex flex-wrap align-items-center gap-2" data-pertemuan={p.tanggal}>
              <div className="me-auto">
                <div className="fw-semibold">{tanggalTampil(p.tanggal)} · {p.kegiatan}</div>
                <div className="small text-body-secondary">Hadir {n("H")} · Sakit {n("S")} · Izin {n("I")} · Alpa {n("A")}{p.catatan ? ` · ${p.catatan}` : ""}</div>
                <PengisiEkskul ekskul={d.ekskul} akun={d.akun[p.dibuat_oleh]} />
              </div>
              {bisa && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setForm(p)} aria-label={`Ubah pertemuan ${p.tanggal}`}><i className="bi bi-pencil"></i></button>}
              {bisa && bolehHapus && <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => hapus(p)} aria-label={`Hapus pertemuan ${p.tanggal}`}><i className="bi bi-trash"></i></button>}
            </div>
          );
        })}
        {d.pertemuan.length === 0 && <div className="text-muted small py-3">Belum ada pertemuan tercatat semester ini.</div>}
      </div>
    </div>
  );
}

// ============================== NILAI ==============================
function TabNilai({ d, bolehIsi, onSimpan }) {
  const awal = () => Object.fromEntries(d.anggota.map((s) => [s.id_siswa, { predikat: d.nilai[s.id_siswa]?.predikat || "", keterangan: d.nilai[s.id_siswa]?.keterangan || "" }]));
  const [isi, setIsi] = useState(awal);
  const [simpan, setSimpan] = useState(false);
  useEffect(() => { setIsi(awal()); }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const bisa = bolehIsi && !d.terkunci;
  const ubah = (id, k, v) => setIsi((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const kegiatanSiswa = (id) => d.pertemuan.filter((p) => p.presensi.some((x) => x.id_siswa === id && x.status === "H")).map((p) => p.kegiatan);
  const berubah = d.anggota.filter((s) => (isi[s.id_siswa]?.predikat || "") !== (d.nilai[s.id_siswa]?.predikat || "") || (isi[s.id_siswa]?.keterangan || "") !== (d.nilai[s.id_siswa]?.keterangan || ""));

  const usulkan = () => setIsi((x) => Object.fromEntries(Object.entries(x).map(([id, v]) => [id, v.predikat ? v : { ...v, predikat: usulPredikat(d.rekap[id]) }])));
  const draf = (timpa) => setIsi((x) => Object.fromEntries(Object.entries(x).map(([id, v]) => [id, !v.predikat || (v.keterangan && !timpa) ? v
    : { ...v, keterangan: drafKeterangan({ nama: d.ekskul.nama, predikat: v.predikat, kegiatan: kegiatanSiswa(id), rekap: d.rekap[id] }) }])));

  const keterangan = (s, v, tempat) => (
    <textarea className="form-control form-control-sm" rows={2} maxLength={500} aria-label={`Keterangan ${s.nama_siswa}`} data-tempat={tempat} value={v.keterangan} disabled={!bisa}
      onChange={(e) => ubah(s.id_siswa, "keterangan", e.target.value)} placeholder={v.predikat ? "Keterangan untuk rapor" : ""} />
  );

  const kirim = async () => {
    setSimpan(true);
    try {
      const nilai = berubah.map((s) => ({ id_siswa: s.id_siswa, predikat: isi[s.id_siswa].predikat || null, keterangan: isi[s.id_siswa].keterangan || null }));
      const r = await panggilEkskul(`/ekskul/${d.ekskul.id}/nilai`, { method: "PUT", body: JSON.stringify({ id_periode: d.periode.id_periode, nilai }) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2500 });
      onSimpan();
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };

  return (
    <div data-tab-nilai-ekskul>
      <div className="alert alert-light border small py-2">
        Predikat dan keterangan ini tercetak di rapor bagian <strong>C. Ekstrakurikuler</strong>. Siswa tanpa predikat tidak dicetak barisnya.
      </div>
      {bisa && (
        <div className="d-flex flex-wrap gap-2 mb-2">
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={usulkan} title="≥ 90% Sangat Baik, ≥ 75% Baik, ≥ 60% Cukup, selebihnya Kurang" data-usul-predikat><i className="bi bi-magic me-1" aria-hidden="true"></i>Usulkan predikat dari kehadiran</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => draf(false)} data-draf-keterangan><i className="bi bi-pencil-square me-1" aria-hidden="true"></i>Isi keterangan yang kosong</button>
          <button type="button" className="btn btn-link btn-sm" onClick={() => draf(true)}>Tulis ulang semua keterangan</button>
          <button type="button" className="btn btn-primary btn-sm ms-auto" onClick={kirim} disabled={simpan || !berubah.length} data-simpan-nilai-ekskul>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan{berubah.length ? ` (${berubah.length})` : ""}</button>
        </div>
      )}
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr><th>Nama</th><th className="text-center">Hadir</th><th style={{ width: 150 }}>Predikat</th><th className="d-none d-md-table-cell">Keterangan</th></tr></thead>
          <tbody>
            {d.anggota.map((s) => {
              const v = isi[s.id_siswa] || { predikat: "", keterangan: "" };
              const p = persenHadir(d.rekap[s.id_siswa]);
              return (
                <Fragment key={s.id_siswa}>
                  <tr data-nilai-ekskul={s.nama_siswa} className="baris-nilai-ekskul">
                    <td><div className="fw-semibold">{s.nama_siswa}</div><div className="small text-body-secondary">{s.nama_kelas}</div>
                      {d.nilai[s.id_siswa] && <PengisiEkskul ekskul={d.ekskul} akun={d.akun[d.nilai[s.id_siswa].diisi_oleh]} />}</td>
                    <td className="text-center">{p === null ? "-" : `${p}%`}</td>
                    <td>
                      <select className="form-select form-select-sm" aria-label={`Predikat ${s.nama_siswa}`} value={v.predikat} disabled={!bisa} onChange={(e) => ubah(s.id_siswa, "predikat", e.target.value)}>
                        <option value="">—</option>
                        {Object.entries(PREDIKAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </td>
                    <td className="d-none d-md-table-cell">{keterangan(s, v, "md")}</td>
                  </tr>
                  {/* Di HP keterangan memakai satu baris penuh di bawah nama */}
                  <tr className="d-md-none"><td colSpan={3} className="pt-0">{keterangan(s, v, "hp")}</td></tr>
                </Fragment>
              );
            })}
            {d.anggota.length === 0 && <tr><td colSpan={4} className="text-center text-muted py-3">Belum ada anggota.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================== DETAIL ==============================
const TAB = [["anggota", "Anggota", "bi-people"], ["pertemuan", "Pertemuan & Presensi", "bi-calendar-check"], ["nilai", "Nilai Rapor", "bi-award"]];

export default function DetailEkskul({ id, idPeriodeAwal }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("pertemuan");
  const [galat, setGalat] = useState(null);
  const [mengekspor, setMengekspor] = useState(null);

  const muat = useCallback(async (periode) => {
    try {
      setD(await panggilEkskul(`/ekskul/${id}${periode ? `?id_periode=${encodeURIComponent(periode)}` : ""}`));
    } catch (e) { setGalat(e.message); }
  }, [id]);
  useEffect(() => { muat(idPeriodeAwal); }, [muat]); // eslint-disable-line react-hooks/exhaustive-deps

  if (galat) return <div className="p-4"><div className="alert alert-warning">{galat}</div><a href="/dashboard/ekskul">Kembali ke daftar ekskul</a></div>;
  if (!d) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat ekskul…</div>;

  const ekspor = async (jenis) => {
    setMengekspor(jenis);
    try {
      const m = await import("./eksporEkskul");
      await (jenis === "pdf" ? m.eksporEkskulPdf(d) : m.eksporEkskulXlsx(d));
    } catch (err) { Swal.fire("Gagal mengekspor", err.message, "error"); } finally { setMengekspor(null); }
  };
  const e = d.ekskul;
  const bolehIsi = e.boleh_isi === true || Array.isArray(e.boleh_isi);
  return (
    <div className="container-fluid py-3" data-detail-ekskul={e.nama}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <a href="/dashboard/ekskul" className="btn btn-outline-secondary btn-sm" aria-label="Kembali ke daftar"><i className="bi bi-arrow-left"></i></a>
        <div className="me-auto">
          <h1 className="h4 mb-0">{e.nama} <span className={`badge fs-6 align-middle ${e.jenis === "WAJIB" ? "bg-primary" : "bg-secondary"}`}>{e.jenis === "WAJIB" ? "Wajib" : "Pilihan"}</span></h1>
          <div className="small text-body-secondary">{teksTingkat(e.tingkat)} · {teksJadwal(e)} · Pembina: {e.nama_pembina || "-"}{e.pembina_luar ? " (pelatih luar)" : ""}</div>
        </div>
        <span className="small text-body-secondary">{d.periode?.tahun_ajaran} {d.periode?.semester}</span>
        <div className="btn-group btn-group-sm" role="group" aria-label="Ekspor rekap">
          <button type="button" className="btn btn-outline-danger" onClick={() => ekspor("pdf")} disabled={!!mengekspor} data-ekspor-ekskul="pdf"><i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>PDF</button>
          <button type="button" className="btn btn-outline-success" onClick={() => ekspor("xlsx")} disabled={!!mengekspor} data-ekspor-ekskul="xlsx"><i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>Excel</button>
        </div>
      </div>
      {d.terkunci && <div className="alert alert-secondary py-2 small"><i className="bi bi-lock me-1" aria-hidden="true"></i>Semester ini sudah ditutup; data hanya bisa dibaca.</div>}
      {Array.isArray(e.boleh_isi) && <div className="alert alert-info py-2 small">Ekskul ini dibina pelatih luar. Sebagai wali kelas, Anda mengisi presensi dan nilai untuk siswa kelas Anda.</div>}
      {!bolehIsi && <div className="alert alert-light border py-2 small">Anda melihat data ekskul ini. Pengisian oleh pembina, kepala sekolah, atau admin.</div>}

      <ul className="nav nav-tabs mb-3" role="tablist">
        {TAB.map(([k, l, ikon]) => (
          <li key={k} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={tab === k} className={`nav-link ${tab === k ? "active" : ""}`} onClick={() => setTab(k)} data-tab-ekskul={k}>
              <i className={`bi ${ikon} me-1`} aria-hidden="true"></i>{l}
            </button>
          </li>
        ))}
      </ul>
      {tab === "anggota" && <TabAnggota key={`a-${d.anggota.length}`} d={d} bolehIsi={bolehIsi} onSimpan={() => muat(d.periode.id_periode)} />}
      {tab === "pertemuan" && <TabPertemuan d={d} bolehIsi={bolehIsi} bolehHapus={e.boleh_isi === true} onSimpan={() => muat(d.periode.id_periode)} />}
      {tab === "nilai" && <TabNilai d={d} bolehIsi={bolehIsi} onSimpan={() => muat(d.periode.id_periode)} />}
    </div>
  );
}
