"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { kecilkanFoto } from "@/app/lib/foto";
import { STATUS_TUGAS, panggilTugas, tanggalNilaiBawaan, teksTenggat, teksWaktu, unggahTugas } from "@/app/lib/tugas";
import Pengisi from "@/components/dashboard/Pengisi";
import BerkasTugas from "@/components/tugas/BerkasTugas";
import FormTugas from "@/components/tugas/FormTugas";

const toast = (title, icon = "success") => Swal.fire({ toast: true, position: "top", icon, title, showConfirmButton: false, timer: 2600 });

function LencanaStatus({ s }) {
  const st = STATUS_TUGAS[s.status] || STATUS_TUGAS.BELUM;
  return (
    <span className="d-inline-flex flex-wrap gap-1">
      <span className={`badge bg-${st.warna}`}>{st.label}</span>
      {s.kiriman?.terlambat && <span className="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle">Terlambat</span>}
      {s.kiriman?.lewat === "KELAS" && <span className="badge bg-light text-dark border">Di kelas</span>}
    </span>
  );
}

/** Panel periksa satu siswa: kiriman, nilai + komentar, kembalikan, catat dikumpulkan di kelas (dengan foto kertas). */
function PanelPeriksa({ t, s, onTutup, onBerubah }) {
  const k = s.kiriman;
  const [nilai, setNilai] = useState(k?.nilai ?? "");
  const [komentar, setKomentar] = useState(k?.komentar || "");
  const [sibuk, setSibuk] = useState(false);
  const kamera = useRef(null);

  const simpan = async (aksi) => {
    setSibuk(true);
    try {
      const r = await panggilTugas(`/tugas/${t.id}/siswa/${encodeURIComponent(s.id_siswa)}`, { method: "PUT",
        body: JSON.stringify({ aksi, nilai: nilai === "" ? null : Number(nilai), komentar: komentar || null }) });
      toast(r.message);
      onBerubah(true);
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSibuk(false); }
  };

  const kumpulKelas = async (files) => {
    setSibuk(true);
    try {
      const fd = new FormData();
      for (const f of files || []) fd.append("berkas[]", await kecilkanFoto(f));
      const r = await unggahTugas(`/tugas/${t.id}/siswa/${encodeURIComponent(s.id_siswa)}/kelas`, fd);
      toast(r.message);
      onBerubah(false);
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSibuk(false); }
  };

  const hapusCatatan = async () => {
    const ok = await Swal.fire({ icon: "warning", title: "Hapus catatan kiriman?", text: "Foto yang dipotret guru ikut terhapus.", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { const r = await panggilTugas(`/tugas/${t.id}/siswa/${encodeURIComponent(s.id_siswa)}`, { method: "DELETE" }); toast(r.message); onBerubah(true); }
    catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Periksa ${s.nama_siswa}`} style={{ background: "rgba(15,23,42,.45)" }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <div className="modal-content" data-periksa-tugas={s.nama_siswa}>
          <div className="modal-header">
            <div>
              <h5 className="modal-title mb-0">{s.nama_siswa}</h5>
              <LencanaStatus s={s} />
            </div>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            {k ? (
              <>
                <div className="small text-muted mb-2">
                  Dikumpulkan {teksWaktu(k.dikumpul_pada)}{k.lewat === "KELAS" ? " (dicatat di kelas)" : ""} oleh <Pengisi pengisi={k.nama_pengirim} sebaris />
                </div>
                {k.jawaban && <div className="border rounded p-2 mb-2 bg-body-tertiary" style={{ whiteSpace: "pre-line" }} data-jawaban-tugas>{k.jawaban}</div>}
                <BerkasTugas daftar={k.berkas} besar label="Kiriman" />
                {!k.jawaban && !k.berkas?.length && <div className="small text-muted">Tanpa jawaban atau foto (dikumpulkan di kelas).</div>}
              </>
            ) : <div className="alert alert-light border small mb-2">Belum mengumpulkan. Bila tugasnya diserahkan di kelas, catat di bawah (boleh dengan foto kertasnya), atau langsung beri nilai.</div>}

            {!t.terkunci && (
              <div className="d-flex flex-wrap gap-2 mt-2">
                <input ref={kamera} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { kumpulKelas(e.target.files); e.target.value = ""; }} data-foto-kelas />
                <button type="button" className="btn btn-sm btn-outline-secondary" disabled={sibuk} onClick={() => kamera.current?.click()}><i className="bi bi-camera me-1" aria-hidden="true"></i>Foto kertas tugas</button>
                {!k && <button type="button" className="btn btn-sm btn-outline-secondary" disabled={sibuk} onClick={() => kumpulKelas([])} data-kumpul-kelas>Dikumpulkan di kelas</button>}
                {k?.lewat === "KELAS" && <button type="button" className="btn btn-sm btn-outline-danger" disabled={sibuk} onClick={hapusCatatan}>Hapus catatan</button>}
              </div>
            )}

            <hr />
            <div className="row g-2">
              <div className="col-4 col-md-3">
                <label className="form-label small mb-0" htmlFor="tg-nilai">Nilai (0–100)</label>
                <input id="tg-nilai" type="number" min={0} max={100} step="any" inputMode="decimal" className="form-control" value={nilai} disabled={t.terkunci}
                  onChange={(e) => setNilai(e.target.value)} />
              </div>
              <div className="col-8 col-md-9">
                <label className="form-label small mb-0" htmlFor="tg-komentar">Komentar untuk siswa/orang tua</label>
                <textarea id="tg-komentar" className="form-control" rows={2} maxLength={1000} value={komentar} disabled={t.terkunci} onChange={(e) => setKomentar(e.target.value)} />
              </div>
            </div>
            {k?.nama_penilai && <div className="small text-muted mt-1">Terakhir diperiksa {teksWaktu(k.dinilai_pada)} oleh <Pengisi pengisi={k.nama_penilai} sebaris /></div>}
          </div>
          <div className="modal-footer">
            {k && !t.terkunci && <button type="button" className="btn btn-outline-warning me-auto" disabled={sibuk} onClick={() => simpan("KEMBALIKAN")} data-kembalikan-tugas>Kembalikan untuk diperbaiki</button>}
            <button type="button" className="btn btn-light" onClick={onTutup}>Tutup</button>
            {!t.terkunci && <button type="button" className="btn btn-primary" disabled={sibuk} onClick={() => simpan("NILAI")} data-simpan-nilai-tugas>Simpan nilai</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Detail satu tugas: petunjuk, lampiran, daftar siswa per status, periksa, kirim ke Input Nilai. */
export default function DetailTugas({ id }) {
  const [t, setT] = useState(null);
  const [saring, setSaring] = useState("SEMUA");
  const [periksa, setPeriksa] = useState(null);
  const [ubah, setUbah] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const lampiran = useRef(null);

  const muat = useCallback(async () => {
    try { const r = await panggilTugas(`/tugas/${id}`); setT(r.data); return r.data; }
    catch (e) { Swal.fire("Gagal memuat", e.message, "error"); return null; }
  }, [id]);
  useEffect(() => { muat(); }, [muat]);

  if (!t) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat tugas…</div>;

  const hitung = t.siswa.reduce((a, s) => ({ ...a, [s.status]: (a[s.status] || 0) + 1 }), {});
  const daftar = t.siswa.filter((s) => saring === "SEMUA" || s.status === saring);
  const dinilai = hitung.DINILAI || 0;

  const unggahLampiran = async (files) => {
    setSibuk(true);
    try {
      for (const f of files) {
        const fd = new FormData();
        fd.append("berkas", await kecilkanFoto(f));
        await unggahTugas(`/tugas/${t.id}/lampiran`, fd);
      }
      toast("Lampiran tersimpan.");
      muat();
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); muat(); } finally { setSibuk(false); }
  };
  const hapusLampiran = async (n) => {
    try { await panggilTugas(`/tugas/${t.id}/lampiran/${n}`, { method: "DELETE" }); muat(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const aturTutup = async () => {
    try { const r = await panggilTugas(`/tugas/${t.id}`, { method: "PUT", body: JSON.stringify({ ditutup: !t.ditutup }) }); toast(t.ditutup ? "Tugas dibuka lagi." : "Tugas ditutup."); setT((x) => ({ ...x, ...r.data })); }
    catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const hapus = async () => {
    const ok = await Swal.fire({ icon: "warning", title: `Hapus "${t.judul}"?`, text: "Kiriman siswa dan berkasnya ikut terhapus. Tugas yang sudah dinilai tidak bisa dihapus.", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { await panggilTugas(`/tugas/${t.id}`, { method: "DELETE" }); window.location.href = "/dashboard/tugas"; } catch (e) { Swal.fire("Tidak bisa dihapus", e.message, "warning"); }
  };
  const bukaUbah = async () => {
    try { const r = await panggilTugas(`/tugas?id_periode=${encodeURIComponent(t.id_periode)}`); setUbah(r.pilihan); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const kirimNilai = async () => {
    if (!t.id_materi || !t.id_jenis) return Swal.fire("Lengkapi dulu", "Pilih materi (TP) dan jenis penilaian lewat Ubah agar nilai bisa masuk ke Input Nilai.", "info");
    const { value: tanggal } = await Swal.fire({
      title: "Kirim ke Input Nilai", input: "date", inputValue: tanggalNilaiBawaan(t.tenggat_lokal), inputLabel: `Tanggal lembar nilai (${t.jenis || "jenis penilaian"} · ${t.materi || ""})`,
      text: `${dinilai} nilai siswa akan dikirim. Siswa yang belum dinilai tidak ikut.`, showCancelButton: true, confirmButtonText: "Kirim", cancelButtonText: "Batal",
      inputValidator: (v) => (!v ? "Pilih tanggal." : new Date(`${v}T00:00:00`).getDay() === 0 ? "Hari Minggu tidak bisa dipakai untuk lembar nilai." : undefined),
    });
    if (!tanggal) return;
    try { const r = await panggilTugas(`/tugas/${t.id}/kirim`, { method: "POST", body: JSON.stringify({ tanggal }) }); Swal.fire("Terkirim", r.message, "success"); muat(); }
    catch (e) { Swal.fire("Belum terkirim", e.message, "warning"); }
  };

  return (
    <div className="container-fluid py-3" data-detail-tugas={t.judul}>
      <a href="/dashboard/tugas" className="small text-decoration-none"><i className="bi bi-arrow-left me-1" aria-hidden="true"></i>Semua tugas</a>
      <div className="d-flex flex-wrap align-items-start gap-2 mt-1 mb-3">
        <div className="me-auto">
          <h1 className="h4 mb-0">{t.judul}</h1>
          <div className="small text-body-secondary">
            {t.nama_kelas} · {t.nama_mapel}{t.materi ? ` · ${t.materi}` : ""} · tenggat <strong className={t.lewat_tenggat ? "text-danger" : ""}>{teksTenggat(t.tenggat_lokal)}</strong>
            {t.cara === "KELAS" ? " · dikumpulkan di kelas" : ""}
          </div>
          <div className="d-flex flex-wrap gap-1 mt-1">
            {t.ditutup && <span className="badge bg-secondary">Ditutup</span>}
            {t.terkirim_pada && <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">Terkirim ke Input Nilai {teksWaktu(t.terkirim_pada)}</span>}
            {t.terkunci && <span className="badge bg-secondary"><i className="bi bi-lock me-1" aria-hidden="true"></i>Semester ditutup</span>}
          </div>
        </div>
        {!t.terkunci && (
          <div className="d-flex flex-wrap gap-1">
            <button type="button" className="btn btn-sm btn-success" onClick={kirimNilai} disabled={!dinilai} data-kirim-nilai-tugas><i className="bi bi-send me-1" aria-hidden="true"></i>Kirim ke Input Nilai</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={bukaUbah} data-ubah-tugas><i className="bi bi-pencil me-1" aria-hidden="true"></i>Ubah</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={aturTutup} data-tutup-tugas>{t.ditutup ? "Buka lagi" : "Tutup"}</button>
            <button type="button" className="btn btn-sm btn-outline-danger" onClick={hapus} aria-label="Hapus tugas"><i className="bi bi-trash"></i></button>
          </div>
        )}
      </div>

      <div className="card shadow-sm mb-3">
        <div className="card-body">
          {t.petunjuk ? <div style={{ whiteSpace: "pre-line" }} data-petunjuk-tugas>{t.petunjuk}</div> : <div className="text-muted small">Tanpa petunjuk tertulis.</div>}
          <div className="mt-2">
            <BerkasTugas daftar={t.lampiran} label="Lampiran" onHapus={t.terkunci ? undefined : hapusLampiran} />
            {!t.terkunci && (t.lampiran?.length || 0) < 5 && (
              <>
                <input ref={lampiran} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { unggahLampiran([...e.target.files]); e.target.value = ""; }} data-input-lampiran />
                <button type="button" className="btn btn-sm btn-outline-primary mt-2" disabled={sibuk} onClick={() => lampiran.current?.click()}>
                  {sibuk ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-paperclip me-1" aria-hidden="true"></i>}Lampirkan foto/PDF
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="card shadow-sm">
        <div className="card-header d-flex flex-wrap gap-1 align-items-center">
          {["SEMUA", "BELUM", "TERKUMPUL", "DIKEMBALIKAN", "DINILAI"].map((k) => (
            <button key={k} type="button" className={`btn btn-sm ${saring === k ? "btn-primary" : "btn-outline-secondary"}`} aria-pressed={saring === k} onClick={() => setSaring(k)} data-saring-tugas={k}>
              {k === "SEMUA" ? "Semua" : STATUS_TUGAS[k].label} <span className="badge bg-light text-dark ms-1">{k === "SEMUA" ? t.siswa.length : hitung[k] || 0}</span>
            </button>
          ))}
        </div>
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0 small">
            <thead className="table-light"><tr><th>Siswa</th><th>Status</th><th className="d-none d-md-table-cell">Dikumpulkan</th><th className="text-center">Nilai</th><th></th></tr></thead>
            <tbody>
              {daftar.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-3">Tidak ada siswa dengan status ini.</td></tr>}
              {daftar.map((s) => (
                <tr key={s.id_siswa} data-siswa-tugas={s.nama_siswa}>
                  <td>{s.nama_siswa}</td>
                  <td><LencanaStatus s={s} /></td>
                  <td className="d-none d-md-table-cell">{s.kiriman ? <>{teksWaktu(s.kiriman.dikumpul_pada)}<div><Pengisi pengisi={s.kiriman.nama_pengirim} /></div></> : "-"}</td>
                  <td className="text-center fw-semibold">{s.kiriman?.nilai ?? "-"}</td>
                  <td className="text-end"><button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setPeriksa(s)} data-buka-periksa>{s.status === "TERKUMPUL" ? "Periksa" : "Buka"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {periksa && <PanelPeriksa key={periksa.id_siswa} t={t} s={periksa} onTutup={() => setPeriksa(null)}
        onBerubah={async (tutup) => { const d = await muat(); if (tutup || !d) setPeriksa(null); else setPeriksa(d.siswa.find((x) => x.id_siswa === periksa.id_siswa) || null); }} />}
      {ubah && <FormTugas awal={t} pilihan={ubah} idPeriode={t.id_periode} onTutup={() => setUbah(null)} onSimpan={() => { setUbah(null); muat(); }} />}
    </div>
  );
}
