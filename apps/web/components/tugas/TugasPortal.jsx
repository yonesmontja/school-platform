"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { API_URL, authHeaders } from "@/app/lib/akses";
import { kecilkanFoto } from "@/app/lib/foto";
import { STATUS_TUGAS, teksTenggat, teksWaktu, unggahTugas, ukuranBerkas } from "@/app/lib/tugas";
import BerkasTugas from "@/components/tugas/BerkasTugas";

/** Formulir mengumpulkan / mengganti kiriman: jawaban teks + foto (kamera) / PDF; berkas lama bisa dilepas. */
function FormKirim({ t, idSiswa, onTutup, onTerkirim }) {
  const k = t.kiriman;
  const [jawaban, setJawaban] = useState(k?.jawaban || "");
  const [lama, setLama] = useState(k?.berkas || []);
  const [baru, setBaru] = useState([]);
  const [sibuk, setSibuk] = useState(false);
  const kamera = useRef(null);
  const pilih = useRef(null);
  const sisa = 5 - lama.length - baru.length;

  const tambah = async (files) => {
    const kecil = [];
    for (const f of [...files].slice(0, Math.max(0, sisa))) kecil.push(await kecilkanFoto(f));
    setBaru((b) => [...b, ...kecil]);
  };

  const kirim = async () => {
    if (!jawaban.trim() && !lama.length && !baru.length) return Swal.fire("Belum ada isi", "Tulis jawaban atau ambil foto hasil kerja dulu.", "info");
    setSibuk(true);
    try {
      const fd = new FormData();
      fd.append("id_siswa", idSiswa);
      fd.append("jawaban", jawaban);
      lama.forEach((b) => fd.append("pertahankan[]", b.n));
      baru.forEach((f) => fd.append("berkas[]", f));
      const r = await unggahTugas(`/portal/tugas/${t.id}/kirim`, fd);
      Swal.fire({ icon: "success", title: "Terkirim", text: r.message, timer: 2500, showConfirmButton: false });
      onTerkirim();
    } catch (e) { Swal.fire("Belum terkirim", e.message, "warning"); } finally { setSibuk(false); }
  };

  return (
    <div className="border-top pt-3 mt-3" data-form-kirim-tugas>
      <label className="form-label small fw-semibold" htmlFor={`jw-${t.id}`}>Jawaban <span className="text-muted fw-normal">(boleh kosong bila mengirim foto)</span></label>
      <textarea id={`jw-${t.id}`} className="form-control mb-2" rows={3} maxLength={5000} value={jawaban} onChange={(e) => setJawaban(e.target.value)} />
      {lama.length > 0 && <BerkasTugas daftar={lama} label="Kiriman" onHapus={(n) => setLama((l) => l.filter((b) => b.n !== n))} />}
      {baru.length > 0 && (
        <ul className="list-unstyled small my-2">
          {baru.map((f, i) => (
            <li key={i} className="d-flex align-items-center gap-2">
              <i className={`bi ${f.type === "application/pdf" ? "bi-file-earmark-pdf text-danger" : "bi-image text-primary"}`} aria-hidden="true"></i>
              <span className="text-truncate">{f.name}</span><span className="text-muted">{ukuranBerkas(f.size)}</span>
              <button type="button" className="btn btn-sm btn-link text-danger p-0 ms-auto" onClick={() => setBaru((b) => b.filter((_, j) => j !== i))} aria-label={`Lepas ${f.name}`}><i className="bi bi-x-lg"></i></button>
            </li>
          ))}
        </ul>
      )}
      <input ref={kamera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { tambah(e.target.files); e.target.value = ""; }} />
      <input ref={pilih} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { tambah(e.target.files); e.target.value = ""; }} data-pilih-berkas-tugas />
      <div className="d-flex flex-wrap gap-2 mt-2">
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={sisa <= 0} onClick={() => kamera.current?.click()}><i className="bi bi-camera me-1" aria-hidden="true"></i>Ambil foto</button>
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={sisa <= 0} onClick={() => pilih.current?.click()}><i className="bi bi-paperclip me-1" aria-hidden="true"></i>Pilih foto/PDF</button>
        <span className="small text-muted align-self-center">maks. 5 berkas</span>
        <button type="button" className="btn btn-sm btn-light ms-auto" onClick={onTutup}>Batal</button>
        <button type="button" className="btn btn-sm btn-primary" disabled={sibuk} onClick={kirim} data-kirim-tugas>
          {sibuk && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Kirim
        </button>
      </div>
    </div>
  );
}

function KartuTugas({ t, idSiswa, bolehKirim, onBerubah }) {
  const [buka, setBuka] = useState(false);
  const k = t.kiriman;
  const st = STATUS_TUGAS[t.status] || STATUS_TUGAS.BELUM;
  const bisaKirim = bolehKirim && !t.ditutup && t.cara !== "KELAS" && t.status !== "DINILAI";
  return (
    <div className="card shadow-sm border-0 mb-3" data-kartu-tugas={t.judul}>
      <div className="card-body">
        <div className="d-flex flex-wrap align-items-start gap-2 mb-1">
          <div className="me-auto">
            <div className="small text-body-secondary">{t.nama_mapel}{t.nama_guru ? ` · ${t.nama_guru}` : ""}</div>
            <h3 className="h6 mb-0">{t.judul}</h3>
          </div>
          <span className={`badge bg-${st.warna}`}>{st.label}</span>
          {k?.terlambat && <span className="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle">Terlambat</span>}
        </div>
        <div className={`small mb-2 ${t.lewat_tenggat && t.status === "BELUM" ? "text-danger fw-semibold" : "text-body-secondary"}`}>
          <i className="bi bi-alarm me-1" aria-hidden="true"></i>Tenggat {teksTenggat(t.tenggat_lokal)}{t.ditutup ? " · ditutup" : ""}{t.cara === "KELAS" ? " · dikumpulkan di kelas" : ""}
        </div>
        {t.petunjuk && <div className="small mb-2" style={{ whiteSpace: "pre-line" }}>{t.petunjuk}</div>}
        <BerkasTugas daftar={t.lampiran} label="Lampiran" />

        {t.status === "DIKEMBALIKAN" && k?.komentar && (
          <div className="alert alert-warning py-2 small mt-2 mb-0"><strong>Perlu diperbaiki:</strong> {k.komentar}</div>
        )}
        {t.status === "DINILAI" && (
          <div className="alert alert-success py-2 small mt-2 mb-0" data-nilai-tugas>
            <strong>Nilai: {k.nilai}</strong>{k.komentar ? ` · ${k.komentar}` : ""}
          </div>
        )}
        {k && !buka && (k.jawaban || k.berkas?.length > 0) && (
          <details className="small mt-2">
            <summary>Kiriman ananda ({teksWaktu(k.dikumpul_pada)}{k.nama_pengirim ? `, dikirim ${k.nama_pengirim}` : ""})</summary>
            {k.jawaban && <div className="border rounded p-2 my-2 bg-body-tertiary" style={{ whiteSpace: "pre-line" }}>{k.jawaban}</div>}
            <BerkasTugas daftar={k.berkas} label="Kiriman" />
          </details>
        )}
        {bisaKirim && !buka && (
          <button type="button" className={`btn btn-sm mt-2 ${t.status === "BELUM" || t.status === "DIKEMBALIKAN" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setBuka(true)} data-kumpulkan-tugas>
            {t.status === "BELUM" ? "Kumpulkan" : t.status === "DIKEMBALIKAN" ? "Perbaiki & kirim ulang" : "Ganti kiriman"}
          </button>
        )}
        {buka && <FormKirim t={t} idSiswa={idSiswa} onTutup={() => setBuka(false)} onTerkirim={() => { setBuka(false); onBerubah(); }} />}
      </div>
    </div>
  );
}

/** Portal & dashboard pribadi siswa: tugas kelas ananda semester itu, status, nilai, dan pengumpulan. */
export default function TugasPortal({ idSiswa, idPeriode }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);

  const muat = useCallback(() => {
    if (!idSiswa) return;
    const q = new URLSearchParams({ id_siswa: idSiswa, ...(idPeriode ? { id_periode: idPeriode } : {}) });
    fetch(`${API_URL}/portal/tugas?${q}`, { headers: authHeaders() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || "Gagal memuat tugas."); return d; })
      .then((d) => { setData(d); setGalat(null); })
      .catch((e) => setGalat(e.message));
  }, [idSiswa, idPeriode]);
  useEffect(() => { setData(null); muat(); }, [muat]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat tugas…</div>;
  if (!data.data.length) return <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4"><i className="bi bi-journal-arrow-up fs-2 d-block mb-2" aria-hidden="true"></i>Belum ada tugas untuk kelas ananda semester ini.</div></div>;

  const perlu = data.data.filter((t) => ["BELUM", "DIKEMBALIKAN"].includes(t.status) && !t.ditutup);
  const lain = data.data.filter((t) => !perlu.includes(t));
  return (
    <div data-portal-tugas>
      {perlu.length > 0 && <h2 className="h6 text-body-secondary">Perlu dikerjakan ({perlu.length})</h2>}
      {[...perlu].reverse().map((t) => <KartuTugas key={t.id} t={t} idSiswa={idSiswa} bolehKirim={data.boleh_kirim} onBerubah={muat} />)}
      {lain.length > 0 && <h2 className="h6 text-body-secondary mt-3">Sudah dikumpulkan / selesai</h2>}
      {lain.map((t) => <KartuTugas key={t.id} t={t} idSiswa={idSiswa} bolehKirim={data.boleh_kirim} onBerubah={muat} />)}
    </div>
  );
}
