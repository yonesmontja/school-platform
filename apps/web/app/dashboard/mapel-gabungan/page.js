"use client";
// Mapel gabungan (mis. PJOK): lembar verifikasi materi mapel lain yang dicentang kepala sekolah/admin, dan nilai proses
// siswa dari materi itu. Nilai materi yang dicentang menjadi nilai akhir & deskripsi rapor mapel gabungan.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { API_URL } from "@/app/lib/config";
import { authHeaders } from "@/app/lib/akses";

async function panggil(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...authHeaders(true), ...(options.headers || {}) } });
  const teks = await res.text();
  let data = {};
  try { data = teks ? JSON.parse(teks) : {}; } catch { throw new Error("Respon server tidak valid."); }
  if (!res.ok) throw new Error(data.message || "Terjadi kesalahan pada server");
  return data;
}

const waktu = (v) => (v ? new Date(v).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "");
const angka = (v) => (v === null || v === undefined ? "–" : String(v).replace(".", ","));

function LembarVerifikasi({ idMapel, onTersimpan }) {
  const [data, setData] = useState(null);
  const [pilih, setPilih] = useState(new Set());
  const [kelas, setKelas] = useState("SEMUA");
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState("SEMUA");
  const [menyimpan, setMenyimpan] = useState(false);

  const muat = useCallback(async () => {
    setData(null);
    try {
      const d = await panggil(`${API_URL}/mapel-gabungan/${encodeURIComponent(idMapel)}/materi`);
      setData(d);
      setPilih(new Set(d.materi.filter((m) => m.dipilih).map((m) => m.id_materi)));
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, [idMapel]);
  useEffect(() => { muat(); }, [muat]);

  const tersimpan = useMemo(() => new Set((data?.materi || []).filter((m) => m.dipilih).map((m) => m.id_materi)), [data]);
  const daftarKelas = useMemo(() => [...new Map((data?.materi || []).map((m) => [m.id_kelas, m.kelas || m.id_kelas])).entries()], [data]);
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return (data?.materi || []).filter((m) => (kelas === "SEMUA" || m.id_kelas === kelas)
      && (saring === "SEMUA" || (saring === "USULAN" && m.usulan) || (saring === "DICENTANG" && pilih.has(m.id_materi)))
      && (!q || `${m.nama_materi} ${m.mapel}`.toLowerCase().includes(q)));
  }, [data, kelas, cari, saring, pilih]);

  if (!data) return <div className="p-3 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat lembar verifikasi…</div>;
  const boleh = data.boleh_ubah;
  const berubah = pilih.size !== tersimpan.size || [...pilih].some((id) => !tersimpan.has(id));
  const ubah = (id, centang) => setPilih((p) => { const n = new Set(p); centang ? n.add(id) : n.delete(id); return n; });
  const usulanTampil = tampil.filter((m) => m.usulan);

  const simpan = async () => {
    const { isConfirmed } = await Swal.fire({
      icon: "question", title: "Simpan lembar verifikasi?",
      html: `<b>${pilih.size}</b> materi menjadi materi <b>${data.mapel.nama_mapel}</b>. Materi dan nilainya disalin menjadi milik ${data.mapel.nama_mapel} (muncul di Input Nilai untuk gurunya) dan menjadi nilai proses serta nilai akhir rapornya; nilai tetap dihitung di mapel asalnya. Materi yang dilepas centangnya dihapus dari ${data.mapel.nama_mapel} beserta salinan nilainya.<br><br>Rapor yang sudah diterbitkan akan bertanda "data berubah" dan perlu diterbitkan ulang oleh wali kelas.`,
      showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    });
    if (!isConfirmed) return;
    setMenyimpan(true);
    try {
      const r = await panggil(`${API_URL}/mapel-gabungan/${encodeURIComponent(idMapel)}/materi`, { method: "PUT", body: JSON.stringify({ id_materi: [...pilih] }) });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: r.message, showConfirmButton: false, timer: 2500 });
      await muat();
      onTersimpan?.();
    } catch (e) { Swal.fire("Gagal menyimpan", e.message, "error"); } finally { setMenyimpan(false); }
  };

  return (
    <div>
      <div className="alert alert-light border small mb-3">
        Centang materi dari mapel lain yang termasuk <b>{data.mapel.nama_mapel}</b>. Materi bertanda <span className="badge text-bg-warning">Usulan</span> mengandung
        kata yang berkaitan dengan olahraga/permainan; tanda ini hanya bantuan, yang menentukan adalah centang kepala sekolah atau admin.
        Materi yang dicentang beserta seluruh nilainya disalin ke {data.mapel.nama_mapel}, sehingga gurunya bisa melanjutkan penilaian di Input Nilai.
        Salinan nilai mengikuti perubahan di mapel asal sampai guru {data.mapel.nama_mapel} mengubahnya.
        {!boleh && <> Anda dapat melihat lembar ini; perubahan dilakukan kepala sekolah atau admin.</>}
      </div>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-2">
        <div>
          <label className="form-label small mb-0" htmlFor="lvKelas">Kelas</label>
          <select id="lvKelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            <option value="SEMUA">Semua kelas</option>
            {daftarKelas.map(([id, nama]) => <option key={id} value={id}>{nama}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label small mb-0" htmlFor="lvSaring">Tampilkan</label>
          <select id="lvSaring" className="form-select form-select-sm" value={saring} onChange={(e) => setSaring(e.target.value)}>
            <option value="SEMUA">Semua materi</option>
            <option value="USULAN">Hanya usulan</option>
            <option value="DICENTANG">Hanya yang dicentang</option>
          </select>
        </div>
        <div className="flex-grow-1" style={{ minWidth: 200 }}>
          <label className="form-label small mb-0" htmlFor="lvCari">Cari materi</label>
          <input id="lvCari" className="form-control form-control-sm" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="mis. bola, lempar, team" />
        </div>
        {boleh && usulanTampil.length > 0 && (
          <button type="button" className="btn btn-sm btn-outline-warning" onClick={() => setPilih((p) => new Set([...p, ...usulanTampil.map((m) => m.id_materi)]))}>
            <i className="bi bi-check2-all me-1" aria-hidden="true"></i>Centang {usulanTampil.length} usulan yang tampil
          </button>
        )}
      </div>

      <div className="table-responsive border rounded">
        <table className="table table-sm table-hover align-middle mb-0" data-lembar-verifikasi>
          <thead className="table-light">
            <tr><th style={{ width: 40 }}><span className="visually-hidden">Centang</span></th><th>Materi</th><th>Mapel asal</th><th>Kelas</th><th>Semester</th><th className="text-center">Nilai</th><th>Diverifikasi</th></tr>
          </thead>
          <tbody>
            {tampil.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">Tidak ada materi yang cocok.</td></tr>}
            {tampil.map((m) => (
              <tr key={m.id_materi} className={pilih.has(m.id_materi) ? "table-success" : ""}>
                <td>
                  <input type="checkbox" className="form-check-input" id={`cm-${m.id_materi}`} disabled={!boleh} checked={pilih.has(m.id_materi)}
                    onChange={(e) => ubah(m.id_materi, e.target.checked)} aria-label={`Centang ${m.nama_materi}`} />
                </td>
                <td><label htmlFor={`cm-${m.id_materi}`} className="mb-0">{m.nama_materi}</label>{m.usulan && <span className="badge text-bg-warning ms-2">Usulan</span>}</td>
                <td className="small">{m.mapel}</td>
                <td className="small">{m.kelas || m.id_kelas || "–"}</td>
                <td className="small text-muted">{m.periode || "–"}</td>
                <td className="text-center small">{m.jumlah_nilai}</td>
                <td className="small text-muted">{m.disetujui ? <>{m.disetujui.oleh || "–"}<br />{waktu(m.disetujui.pada)}</> : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="d-flex flex-wrap align-items-center gap-2 mt-3 sticky-bottom bg-body py-2 border-top">
        <span className="small me-auto"><b>{pilih.size}</b> materi dicentang{berubah && <span className="text-warning-emphasis"> · ada perubahan yang belum disimpan</span>}</span>
        {boleh && berubah && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPilih(new Set(tersimpan))}>Batalkan perubahan</button>}
        {boleh && <button type="button" className="btn btn-sm btn-primary" data-simpan-verifikasi disabled={!berubah || menyimpan} onClick={simpan}>
          {menyimpan ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-patch-check me-1" aria-hidden="true"></i>}Simpan verifikasi
        </button>}
      </div>
    </div>
  );
}

function NilaiProses({ idMapel }) {
  const [kelas, setKelas] = useState([]);
  const [periode, setPeriode] = useState([]);
  const [idKelas, setIdKelas] = useState("");
  const [idPeriode, setIdPeriode] = useState("");
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(false);

  useEffect(() => {
    Promise.all([panggil(`${API_URL}/classes`), panggil(`${API_URL}/periodes`)]).then(([k, p]) => {
      setKelas(k.data || []);
      setPeriode(p.data || []);
      setIdKelas((k.data || [])[0]?.id_kelas || "");
      setIdPeriode(((p.data || []).find((x) => x.status_aktif === "AKTIF") || (p.data || [])[0])?.id_periode || "");
    }).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  useEffect(() => {
    if (!idKelas || !idPeriode) return;
    setMemuat(true);
    panggil(`${API_URL}/mapel-gabungan/${encodeURIComponent(idMapel)}/nilai?id_kelas=${encodeURIComponent(idKelas)}&id_periode=${encodeURIComponent(idPeriode)}`)
      .then(setData).catch((e) => Swal.fire("Gagal memuat", e.message, "error")).finally(() => setMemuat(false));
  }, [idMapel, idKelas, idPeriode]);

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div>
          <label className="form-label small mb-0" htmlFor="npKelas">Kelas</label>
          <select id="npKelas" className="form-select form-select-sm" value={idKelas} onChange={(e) => setIdKelas(e.target.value)}>
            {kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label small mb-0" htmlFor="npPeriode">Semester</label>
          <select id="npPeriode" className="form-select form-select-sm" value={idPeriode} onChange={(e) => setIdPeriode(e.target.value)}>
            {periode.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} {p.semester}</option>)}
          </select>
        </div>
        {memuat && <span className="spinner-border spinner-border-sm text-secondary mb-2" aria-label="Memuat"></span>}
      </div>
      {data && (data.jumlah_sumber === 0 && !data.materi.length ? (
        <div className="alert alert-warning small">Belum ada materi yang dicentang di lembar verifikasi, sehingga {data.mapel.nama_mapel} belum punya nilai.</div>
      ) : (
        <>
          <div className="table-responsive border rounded">
            <table className="table table-sm table-bordered align-middle mb-0 small" data-nilai-proses>
              <thead className="table-light">
                <tr>
                  <th rowSpan={2} className="align-middle">No</th>
                  <th rowSpan={2} className="align-middle">Nama siswa</th>
                  {data.materi.map((m, i) => <th key={m.id_materi} className="text-center" title={`${m.nama_materi} (${m.mapel})`}>M{i + 1}</th>)}
                  <th rowSpan={2} className="text-center align-middle">Rata-rata</th>
                  <th rowSpan={2} className="text-center align-middle">KKM {data.mapel.kkm ?? 75}</th>
                </tr>
                <tr>{data.materi.map((m) => <th key={m.id_materi} className="text-center fw-normal text-muted" style={{ fontSize: ".75rem" }}>{m.mapel}</th>)}</tr>
              </thead>
              <tbody>
                {data.siswa.map((s, i) => (
                  <tr key={s.id_siswa}>
                    <td className="text-center">{i + 1}</td>
                    <td>{s.nama_siswa}</td>
                    {data.materi.map((m) => {
                      const v = s.nilai?.[m.id_materi];
                      return <td key={m.id_materi} className={`text-center${v != null && v < (data.mapel.kkm ?? 75) ? " text-danger" : ""}`}>{angka(v)}</td>;
                    })}
                    <td className="text-center fw-bold">{angka(s.rata)}</td>
                    <td className="text-center">{s.tuntas === null ? "–" : s.tuntas ? <span className="badge text-bg-success">Tuntas</span> : <span className="badge text-bg-danger">Belum</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ol className="small text-muted mt-2 mb-1" style={{ columns: 2 }}>
            {data.materi.map((m) => <li key={m.id_materi}>{m.nama_materi} <span className="text-body-tertiary">({m.mapel})</span></li>)}
          </ol>
          {data.materi.length === 0 && <div className="small text-muted">Materi yang dicentang belum punya nilai di kelas dan semester ini.</div>}
          <div className="small text-muted">
            Rata-rata di sini adalah rata-rata nilai mentah (mode Konvensional). Nilai akhir di rapor mengikuti mode kalkulasi yang dipilih wali kelas
            di halaman <Link href="/dashboard/rapor">Rapor</Link>, beserta deskripsi capaian dari indikator materi.
          </div>
        </>
      ))}
    </div>
  );
}

export default function MapelGabunganPage() {
  const [mapel, setMapel] = useState(null);
  const [idMapel, setIdMapel] = useState("");
  const [tab, setTab] = useState("lembar");

  const muatMapel = useCallback(async (pertama = false) => {
    try {
      const d = await panggil(`${API_URL}/mapel-gabungan`);
      setMapel(d);
      if (pertama) {
        const awal = d.data.find((m) => m.jumlah_sumber > 0) || d.data.find((m) => /pjok|jasmani/i.test(m.nama_mapel)) || d.data[0];
        setIdMapel(awal?.id_mapel || "");
      }
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);
  useEffect(() => { muatMapel(true); }, [muatMapel]);

  if (!mapel) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat mapel…</div>;
  const aktif = mapel.data.find((m) => m.id_mapel === idMapel);

  return (
    <div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h1 className="h4 fw-bold mb-0 me-auto"><i className="bi bi-diagram-2 me-2 text-primary" aria-hidden="true"></i>Mapel Gabungan</h1>
        <label className="small text-muted" htmlFor="pilihMapel">Mapel</label>
        <select id="pilihMapel" className="form-select form-select-sm w-auto" value={idMapel} onChange={(e) => setIdMapel(e.target.value)}>
          {mapel.data.map((m) => <option key={m.id_mapel} value={m.id_mapel}>{m.nama_mapel}{m.jumlah_sumber ? ` · ${m.jumlah_sumber} materi` : ""}</option>)}
        </select>
      </div>
      {aktif && (
        <p className="small text-muted mb-3">
          Guru pengampu: <b>{aktif.guru?.nama_guru || "belum ditetapkan"}</b> · KKM {aktif.kkm ?? 75}.
          Guru pengampu dan KKM diubah di <Link href="/dashboard/master-mapel">Mata Pelajaran</Link>; pengampu per rombel di <Link href="/dashboard/pengampu">Pembagian Mengajar</Link>.
        </p>
      )}
      <ul className="nav nav-tabs mb-3" role="tablist">
        <li className="nav-item"><button type="button" role="tab" aria-selected={tab === "lembar"} className={`nav-link ${tab === "lembar" ? "active" : ""}`} onClick={() => setTab("lembar")}><i className="bi bi-ui-checks me-1" aria-hidden="true"></i>Lembar verifikasi</button></li>
        <li className="nav-item"><button type="button" role="tab" aria-selected={tab === "nilai"} className={`nav-link ${tab === "nilai" ? "active" : ""}`} onClick={() => setTab("nilai")}><i className="bi bi-table me-1" aria-hidden="true"></i>Nilai proses</button></li>
      </ul>
      {idMapel && (tab === "lembar" ? <LembarVerifikasi key={idMapel} idMapel={idMapel} onTersimpan={() => muatMapel()} /> : <NilaiProses key={idMapel} idMapel={idMapel} />)}
    </div>
  );
}
