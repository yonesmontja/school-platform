"use client";
// Tugas & PR online: guru pengampu/wali kelas memberi tugas per kelas + mapel; siswa/orang tua mengumpulkan dari portal;
// guru memeriksa, menilai, mengembalikan, lalu mengirim nilai ke Input Nilai. ?id= membuka satu tugas.
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { panggilTugas, teksTenggat } from "@/app/lib/tugas";
import FormTugas from "@/components/tugas/FormTugas";
import DetailTugas from "@/components/tugas/DetailTugas";
import KalenderBeban from "@/components/tugas/KalenderBeban";
import RekapKelas from "@/components/tugas/RekapKelas";

const TAMPILAN = [["daftar", "Daftar", "bi-list-task"], ["kalender", "Kalender beban", "bi-calendar-week"], ["rekap", "Rekap kelas", "bi-table"]];

function BarisTugas({ t }) {
  const persen = t.jumlah_siswa ? Math.round((100 * t.terkumpul) / t.jumlah_siswa) : 0;
  return (
    <tr data-baris-tugas={t.judul}>
      <td>
        <a href={`/dashboard/tugas?id=${t.id}`} className="fw-semibold">{t.judul}</a>
        <div className="d-flex flex-wrap gap-1 mt-1">
          {t.ditutup && <span className="badge bg-secondary">Ditutup</span>}
          {t.cara === "KELAS" && <span className="badge bg-light text-dark border">Dikumpulkan di kelas</span>}
          {t.perlu_periksa > 0 && <span className="badge bg-primary">{t.perlu_periksa} perlu diperiksa</span>}
          {t.terkirim_pada && <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">Terkirim ke Input Nilai</span>}
        </div>
      </td>
      <td className="text-nowrap">{t.nama_kelas}<div className="small text-muted">{t.nama_mapel}</div></td>
      <td className={`text-nowrap ${t.lewat_tenggat ? "text-muted" : ""}`}>{teksTenggat(t.tenggat_lokal)}</td>
      <td style={{ minWidth: 140 }}>
        <div className="small">{t.terkumpul}/{t.jumlah_siswa} terkumpul · {t.dinilai} dinilai</div>
        <div className="progress" style={{ height: 6 }} role="progressbar" aria-label={`${persen}% terkumpul`} aria-valuenow={persen} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-bar" style={{ width: `${persen}%` }}></div>
        </div>
      </td>
    </tr>
  );
}

export default function TugasPage() {
  const [id, setId] = useState(undefined);
  const [data, setData] = useState(null);
  const [saring, setSaring] = useState({ id_periode: "", id_kelas: "" });
  const [form, setForm] = useState(false);
  const [tampil, setTampil] = useState("daftar");

  useEffect(() => {
    const baca = () => setId(new URLSearchParams(window.location.search).get("id"));
    baca();
    window.addEventListener("popstate", baca);
    return () => window.removeEventListener("popstate", baca);
  }, []);

  const muat = useCallback(async (s) => {
    try {
      const q = new URLSearchParams(Object.fromEntries(Object.entries(s).filter(([, v]) => v)));
      const d = await panggilTugas(`/tugas?${q}`);
      setData(d);
      setSaring((x) => ({ ...x, id_periode: d.id_periode || "" }));
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);

  useEffect(() => { if (id === null) muat(saring); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (id === undefined) return null;
  if (id) return <DetailTugas id={id} />;
  if (!data) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat tugas…</div>;

  const ganti = (k, v) => { const s = { ...saring, [k]: v }; setSaring(s); muat(s); };
  const aktif = data.data.filter((t) => !t.ditutup && !t.lewat_tenggat);
  const lainnya = data.data.filter((t) => t.ditutup || t.lewat_tenggat);
  const tabel = (daftar) => (
    <div className="table-responsive">
      <table className="table table-sm table-hover align-middle mb-0 small">
        <thead className="table-light"><tr><th>Tugas</th><th>Kelas</th><th>Tenggat</th><th>Pengumpulan</th></tr></thead>
        <tbody>{daftar.map((t) => <BarisTugas key={t.id} t={t} />)}</tbody>
      </table>
    </div>
  );

  return (
    <div className="container-fluid py-3" data-halaman-tugas>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h1 className="h4 mb-0"><i className="bi bi-journal-arrow-up me-2" aria-hidden="true"></i>Tugas &amp; PR</h1>
          <div className="small text-body-secondary">Beri tugas, terima kiriman foto/jawaban dari portal siswa dan orang tua, nilai, lalu kirim ke Input Nilai.</div>
        </div>
        <label className="visually-hidden" htmlFor="tg-periode">Semester</label>
        <select id="tg-periode" className="form-select form-select-sm w-auto" value={saring.id_periode} onChange={(e) => ganti("id_periode", e.target.value)}>
          {data.pilihan.periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} {p.semester}{p.status_aktif === "AKTIF" ? " (aktif)" : ""}{p.terkunci ? " 🔒" : ""}</option>)}
        </select>
        <label className="visually-hidden" htmlFor="tg-saring-kelas">Kelas</label>
        <select id="tg-saring-kelas" className="form-select form-select-sm w-auto" value={saring.id_kelas} onChange={(e) => ganti("id_kelas", e.target.value)}>
          <option value="">Semua kelas</option>
          {data.pilihan.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm(true)} data-tugas-baru><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Tugas baru</button>
      </div>

      <ul className="nav nav-pills mb-3 gap-1" role="tablist">
        {TAMPILAN.map(([k, l, ikon]) => (
          <li key={k} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={tampil === k} className={`nav-link py-1 px-3 ${tampil === k ? "active" : ""}`} onClick={() => setTampil(k)} data-tampilan-tugas={k}>
              <i className={`bi ${ikon} me-1`} aria-hidden="true"></i>{l}
            </button>
          </li>
        ))}
      </ul>

      {tampil === "kalender" && <KalenderBeban kelas={data.pilihan.kelas} idKelas={saring.id_kelas} />}
      {tampil === "rekap" && <RekapKelas key={saring.id_kelas || "semua"} kelas={data.pilihan.kelas} idKelasAwal={saring.id_kelas} idPeriode={saring.id_periode} />}
      {tampil === "daftar" && (data.data.length === 0 ? (
        <div className="text-center text-body-secondary py-5 border rounded">
          <i className="bi bi-journal-arrow-up fs-1 d-block mb-2" aria-hidden="true"></i>
          Belum ada tugas di semester ini. Tekan <strong>Tugas baru</strong> untuk memberi PR atau tugas kelas.
        </div>
      ) : (
        <>
          <div className="card shadow-sm mb-3">
            <div className="card-header fw-semibold">Berjalan <span className="badge bg-primary ms-1">{aktif.length}</span></div>
            {aktif.length ? tabel(aktif) : <div className="card-body small text-muted">Tidak ada tugas yang masih berjalan.</div>}
          </div>
          {lainnya.length > 0 && (
            <div className="card shadow-sm">
              <div className="card-header fw-semibold">Lewat tenggat atau ditutup <span className="badge bg-secondary ms-1">{lainnya.length}</span></div>
              {tabel(lainnya)}
            </div>
          )}
        </>
      ))}

      {form && <FormTugas pilihan={data.pilihan} idPeriode={saring.id_periode} onTutup={() => setForm(false)}
        onSimpan={(t) => { setForm(false); window.history.pushState(null, "", `/dashboard/tugas?id=${t.id}`); setId(String(t.id)); }} />}
    </div>
  );
}
