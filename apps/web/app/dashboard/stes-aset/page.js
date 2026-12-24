"use client";
// STES × Aset (kurikulum PBPM): heatmap cakupan (materi & IKTP) dan capaian kelas (rata poin STNKM) per sel
// aset (Manusia–Budaya–Alam) × STES (Sains–Teknologi–Entrepreneurship–Sosial), serta Filosofi Yayasan Alirena.
// Tanpa peringkat siswa. Guru melihat kelas yang diampu & dibina (dibatasi di server).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { useAkses } from "@/app/lib/akses";
import { ASET, STES } from "@/app/lib/stesAset";

const angka = (v) => (v === null || v === undefined ? "–" : String(Math.round(v * 10) / 10).replace(".", ","));

// Skala satu warna (terang → gelap) dari warna utama tema; mode gelap mengikuti --bs-body-bg
const isiSel = (rasio) => {
  if (rasio === null) return { background: "var(--bs-tertiary-bg)" };
  const p = Math.round(12 + rasio * 70);
  return { background: `color-mix(in srgb, var(--bs-primary) ${p}%, var(--bs-body-bg))`, color: p > 50 ? "#fff" : undefined };
};

function Heatmap({ data, ukuran, pilih, setPilih }) {
  const nilai = (c) => (ukuran === "capaian" ? c.capaian : c.materi);
  const semua = STES.flatMap((s) => ASET.map((a) => nilai(data.sel[s.kode][a.kode]))).filter((v) => v !== null && v !== undefined);
  const maks = Math.max(1, ...semua);
  const min = ukuran === "capaian" && semua.length ? Math.min(...semua) : 0;
  const rasio = (v) => (v === null || v === undefined || (ukuran === "cakupan" && !v) ? null : maks === min ? 1 : (v - min) / (maks - min));
  const isi = (c) => (ukuran === "capaian"
    ? <><div className="fs-5 fw-semibold">{angka(c.capaian)}</div><div className="small opacity-75">{c.entri ? `${c.entri} entri nilai` : "belum dinilai"}</div></>
    : <><div className="fs-5 fw-semibold">{c.materi}</div><div className="small opacity-75">{c.materi ? `materi · ${c.iktp} IKTP` : "belum disentuh"}</div></>);
  const judulSel = (s, a, c) => `${s.label} × ${a.label}: ${c.materi} materi, ${c.iktp} IKTP${c.capaian !== null ? `, capaian rata ${angka(c.capaian)} (${c.entri} entri)` : ", belum ada nilai"}`;

  return (
    <div className="table-responsive">
      <table className="table table-borderless align-middle text-center mb-1" style={{ borderCollapse: "separate", borderSpacing: 4, minWidth: 560 }} data-heatmap={ukuran}>
        <caption className="small text-muted text-start">
          {ukuran === "capaian"
            ? "Rata-rata poin STNKM gabungan (0–100) entri nilai reguler materi di sel itu; dimensi yang tidak dinilai diabaikan, remedial tidak dihitung. Warna lebih gelap = rata lebih tinggi di antara sel."
            : "Jumlah materi yang menyentuh STES dan aset itu (materi bertanda ganda dihitung di setiap selnya). Warna lebih gelap = lebih banyak materi."}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="text-start small text-muted fw-normal">STES ↓ · Aset →</th>
            {ASET.map((a) => <th key={a.kode} scope="col"><i className={`bi ${a.ikon} me-1`} style={{ color: a.warna }}></i>{a.label}<div className="small fw-normal text-muted">{a.arti}</div></th>)}
            <th scope="col" className="text-muted">Semua aset</th>
          </tr>
        </thead>
        <tbody>
          {STES.map((s) => (
            <tr key={s.kode}>
              <th scope="row" className="text-start"><i className={`bi ${s.ikon} me-1`} style={{ color: s.warna }}></i>{s.label}<div className="small fw-normal text-muted">{s.arti}</div></th>
              {ASET.map((a) => {
                const c = data.sel[s.kode][a.kode];
                const aktif = pilih?.s === s.kode && pilih?.a === a.kode;
                return (
                  <td key={a.kode} className="p-0">
                    <button type="button" className={`btn w-100 h-100 rounded-3 py-2 border-0 ${aktif ? "shadow" : ""}`}
                      style={{ ...isiSel(rasio(nilai(c))), outline: aktif ? "3px solid var(--bs-emphasis-color)" : "none", minHeight: 74 }}
                      title={judulSel(s, a, c)} aria-label={judulSel(s, a, c)} aria-pressed={aktif} data-sel={`${s.kode}-${a.kode}`}
                      onClick={() => setPilih(aktif ? null : { s: s.kode, a: a.kode })}>{isi(c)}</button>
                  </td>
                );
              })}
              <td className="small text-muted">{ukuran === "capaian" ? angka(data.total_stes[s.kode].capaian) : `${data.total_stes[s.kode].materi} materi`}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="text-start text-muted">Semua STES</th>
            {ASET.map((a) => <td key={a.kode} className="small text-muted">{ukuran === "capaian" ? angka(data.total_aset[a.kode].capaian) : `${data.total_aset[a.kode].materi} materi`}</td>)}
            <td></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function DaftarMateri({ judul, materi, kosong }) {
  return (
    <div className="card shadow-sm mt-3" data-daftar-materi>
      <div className="card-header fw-semibold">{judul} <span className="badge text-bg-light border fw-normal">{materi.length}</span></div>
      {!materi.length ? <div className="card-body small text-muted">{kosong}</div> : (
        <div className="table-responsive">
          <table className="table table-sm table-hover mb-0 align-middle small">
            <thead><tr><th>Materi</th><th>Mapel</th><th>Kelas</th><th>Penanda</th><th className="text-end">IKTP</th><th className="text-end">Capaian</th></tr></thead>
            <tbody>
              {materi.map((m) => (
                <tr key={m.id_materi} data-materi={m.id_materi}>
                  <td className="fw-semibold">{m.nama_materi}</td>
                  <td>{m.nama_mapel}</td>
                  <td>{m.nama_kelas}</td>
                  <td>
                    {m.sumber === "tema" && <span className="badge text-bg-light border fw-normal me-1" title={`Ikut cabang Peta Tema «${m.tema}»`}><i className="bi bi-bezier2 me-1"></i>tema</span>}
                    {[...m.stes.map((k) => STES.find((x) => x.kode === k)?.label), ...m.aset.map((k) => ASET.find((x) => x.kode === k)?.label)].join(", ") || <span className="text-warning-emphasis">belum ditandai</span>}
                  </td>
                  <td className="text-end">{m.iktp}</td>
                  <td className="text-end">{m.capaian === null ? <span className="text-muted">–</span> : <>{angka(m.capaian)} <span className="text-muted">({m.entri})</span></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Filosofi({ bolehUbah }) {
  const [d, setD] = useState(null);
  const [isi, setIsi] = useState(null);
  const [simpan, setSimpan] = useState(false);
  useEffect(() => {
    minta("GET", "/filosofi").then((r) => { setD(r.data); setIsi({ ...r.data.filosofi, tampilkan: r.data.tampilkan }); })
      .catch((e) => Swal.fire("Gagal memuat filosofi", e.message, "error"));
  }, []);
  if (!isi) return <div className="text-muted small p-3">Memuat filosofi…</div>;
  const ubah = (k, v) => setIsi((f) => ({ ...f, [k]: v }));
  const ubahMisi = (i, k, v) => setIsi((f) => ({ ...f, misi: f.misi.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }));
  const kirim = async () => {
    setSimpan(true);
    try {
      const { tampilkan, ...filosofi } = isi;
      const r = await minta("PUT", "/filosofi", { filosofi, tampilkan });
      setD((x) => ({ ...x, ...r.data }));
      setIsi({ ...r.data.filosofi, tampilkan: r.data.tampilkan });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Filosofi tersimpan", showConfirmButton: false, timer: 2000 });
    } catch (e) {
      Swal.fire("Gagal menyimpan", e.message, "error");
    } finally {
      setSimpan(false);
    }
  };
  const ro = !bolehUbah;
  return (
    <div className="card shadow-sm" data-filosofi>
      <div className="card-body">
        <p className="small text-muted">
          Filosofi lembaga menjadi akar Peta Pengetahuan dan konteks kurikulum PBPM. {bolehUbah ? "Kepala sekolah dan admin dapat mengubahnya." : "Hanya kepala sekolah dan admin yang dapat mengubahnya."}
          {!d?.diubah && " Isi saat ini masih teks bawaan; periksa dulu sebelum ditampilkan di beranda."}
        </p>
        <div className="row g-3">
          <div className="col-md-6"><label className="form-label small fw-bold text-muted">Lembaga</label>
            <input className="form-control" readOnly={ro} value={isi.lembaga || ""} maxLength={120} onChange={(e) => ubah("lembaga", e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small fw-bold text-muted">Rumus</label>
            <input className="form-control" readOnly={ro} value={isi.rumus || ""} maxLength={120} onChange={(e) => ubah("rumus", e.target.value)} placeholder="Aset + STES = Abad 21" /></div>
          <div className="col-12"><label className="form-label small fw-bold text-muted">Visi *</label>
            <input className="form-control fw-semibold" readOnly={ro} required value={isi.visi || ""} maxLength={200} onChange={(e) => ubah("visi", e.target.value)} data-isian="visi" /></div>
          <div className="col-12">
            <label className="form-label small fw-bold text-muted">Misi → nilai</label>
            {(isi.misi || []).map((m, i) => (
              <div key={i} className="input-group input-group-sm mb-1">
                <input className="form-control" style={{ maxWidth: 220 }} readOnly={ro} value={m.judul} maxLength={60} aria-label={`Misi ${i + 1}`} onChange={(e) => ubahMisi(i, "judul", e.target.value)} />
                <span className="input-group-text">→</span>
                <input className="form-control" readOnly={ro} value={m.nilai} maxLength={160} aria-label={`Nilai misi ${i + 1}`} onChange={(e) => ubahMisi(i, "nilai", e.target.value)} />
                {!ro && <button type="button" className="btn btn-outline-danger" aria-label={`Hapus misi ${i + 1}`} onClick={() => setIsi((f) => ({ ...f, misi: f.misi.filter((_, j) => j !== i) }))}><i className="bi bi-x-lg"></i></button>}
              </div>
            ))}
            {!ro && (isi.misi || []).length < 8 && <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setIsi((f) => ({ ...f, misi: [...(f.misi || []), { judul: "", nilai: "" }] }))}><i className="bi bi-plus-lg me-1"></i>Tambah misi</button>}
          </div>
          <div className="col-12"><label className="form-label small fw-bold text-muted">Uraian singkat</label>
            <textarea className="form-control" rows={3} readOnly={ro} value={isi.uraian || ""} maxLength={1200} onChange={(e) => ubah("uraian", e.target.value)} /></div>
          <div className="col-12">
            <div className="form-check form-switch">
              <input className="form-check-input" type="checkbox" id="tampilkan-filosofi" disabled={ro} checked={!!isi.tampilkan} onChange={(e) => ubah("tampilkan", e.target.checked)} data-sakelar-filosofi />
              <label className="form-check-label" htmlFor="tampilkan-filosofi">Tampilkan bagian singkat (visi, misi, rumus) di beranda publik</label>
            </div>
          </div>
        </div>
        {bolehUbah && (
          <div className="d-flex gap-2 justify-content-end mt-3">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setIsi((f) => ({ ...d.bawaan, tampilkan: f.tampilkan }))}>Kembalikan ke bawaan</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={simpan || !isi.visi?.trim()} onClick={kirim} data-simpan-filosofi>
              {simpan ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-check2 me-1"></i>}Simpan filosofi
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function StesAsetPage() {
  const { isAdmin, isKepsek } = useAkses();
  const [ref, setRef] = useState({ periodes: [], mapel: [] });
  const [f, setF] = useState({ id_periode: "", id_kelas: "", id_mapel: "" });
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [ukuran, setUkuran] = useState("cakupan");
  const [pilih, setPilih] = useState(null);
  const [tab, setTab] = useState("heatmap");
  const [daftarKelas, setDaftarKelas] = useState([]); // kelas terjangkau (dari muatan tanpa saringan kelas)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "filosofi") setTab("filosofi");
    Promise.all([minta("GET", "/periodes"), minta("GET", "/subjects")])
      .then(([p, m]) => {
        const periodes = p.data || [];
        setRef({ periodes, mapel: m.data || [] });
        setF((x) => ({ ...x, id_periode: periodes.find((y) => y.status_aktif === "AKTIF")?.id_periode || periodes[0]?.id_periode || "" }));
      })
      .catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  const muat = useCallback(async () => {
    if (!f.id_periode) return;
    setMemuat(true);
    try {
      const r = await minta("GET", `/analitik/stes-aset?${new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))}`);
      setData(r.data);
      if (!f.id_kelas) setDaftarKelas(r.data.kelas || []);
      setPilih(null);
    } catch (e) {
      Swal.fire("Gagal memuat STES × Aset", e.message, "error");
    } finally {
      setMemuat(false);
    }
  }, [f]);
  useEffect(() => { if (tab === "heatmap") muat(); }, [muat, tab]);

  const materiSel = useMemo(() => {
    if (!data || !pilih) return null;
    const id = new Set(data.sel[pilih.s][pilih.a].id_materi);
    return data.materi.filter((m) => id.has(m.id_materi));
  }, [data, pilih]);
  const belum = useMemo(() => (data ? data.materi.filter((m) => !(m.stes.length && m.aset.length)) : []), [data]);
  const kosongSel = useMemo(() => (data ? STES.flatMap((s) => ASET.filter((a) => !data.sel[s.kode][a.kode].materi).map((a) => `${s.label} × ${a.label}`)) : []), [data]);

  return (
    <div className="container-fluid py-3">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h4 className="fw-bold mb-0"><i className="bi bi-grid-3x3-gap text-primary me-2"></i>STES × Aset</h4>
        <span className="text-muted small">Kurikulum PBPM: aset daerah (Manusia–Budaya–Alam) dikembangkan lewat Sains, Teknologi, Entrepreneurship, Sosial.</span>
      </div>
      <ul className="nav nav-tabs mb-3">
        <li className="nav-item"><button type="button" className={`nav-link ${tab === "heatmap" ? "active" : ""}`} onClick={() => setTab("heatmap")} data-tab="heatmap"><i className="bi bi-grid-3x3 me-1"></i>Heatmap</button></li>
        <li className="nav-item"><button type="button" className={`nav-link ${tab === "filosofi" ? "active" : ""}`} onClick={() => setTab("filosofi")} data-tab="filosofi"><i className="bi bi-compass me-1"></i>Filosofi Lembaga</button></li>
      </ul>

      {tab === "filosofi" ? <Filosofi bolehUbah={isAdmin || isKepsek} /> : (
        <>
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            <select className="form-select form-select-sm w-auto" aria-label="Semester" value={f.id_periode} onChange={(e) => setF({ ...f, id_periode: e.target.value })}>
              {ref.periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester}){p.status_aktif === "AKTIF" ? " ⭐" : ""}</option>)}
            </select>
            <select className="form-select form-select-sm w-auto" aria-label="Kelas" value={f.id_kelas} onChange={(e) => setF({ ...f, id_kelas: e.target.value })} data-saring-kelas>
              <option value="">Semua kelas{daftarKelas.length ? ` (${daftarKelas.length})` : ""}</option>
              {daftarKelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
            </select>
            <select className="form-select form-select-sm w-auto" aria-label="Mata pelajaran" value={f.id_mapel} onChange={(e) => setF({ ...f, id_mapel: e.target.value })}>
              <option value="">Semua mapel</option>
              {ref.mapel.map((m) => <option key={m.id_mapel} value={m.id_mapel}>{m.nama_mapel}</option>)}
            </select>
            <div className="btn-group btn-group-sm ms-md-auto" role="group" aria-label="Ukuran heatmap">
              <button type="button" className={`btn ${ukuran === "cakupan" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setUkuran("cakupan")} data-ukuran="cakupan">Cakupan</button>
              <button type="button" className={`btn ${ukuran === "capaian" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setUkuran("capaian")} data-ukuran="capaian">Capaian kelas</button>
            </div>
          </div>

          {memuat && !data && <div className="text-muted small">Memuat…</div>}
          {data && (
            <>
              <div className="d-flex flex-wrap gap-2 mb-3 small" data-ringkas>
                <span className="badge text-bg-light border fw-normal fs-6">{data.ringkas.materi} materi</span>
                <span className="badge text-bg-light border fw-normal fs-6" title="Materi dengan minimal satu STES dan satu aset">{data.ringkas.ditandai} ditandai
                  <span className="text-muted"> ({data.ringkas.dari_materi} sendiri · {data.ringkas.dari_tema} ikut tema)</span></span>
                {data.ringkas.belum > 0 && <span className="badge text-bg-warning fw-normal fs-6">{data.ringkas.belum} belum ditandai</span>}
              </div>
              <div className="card shadow-sm"><div className="card-body">
                <Heatmap data={data} ukuran={ukuran} pilih={pilih} setPilih={setPilih} />
                {kosongSel.length > 0 && data.ringkas.ditandai > 0 && (
                  <div className="small text-muted mt-1" data-sel-kosong><i className="bi bi-lightbulb me-1"></i>Belum disentuh materi semester ini: {kosongSel.join("; ")}. Bisa menjadi gagasan cabang tema berikutnya.</div>
                )}
              </div></div>
              {materiSel && (
                <DaftarMateri judul={`${STES.find((x) => x.kode === pilih.s).label} × ${ASET.find((x) => x.kode === pilih.a).label}`} materi={materiSel} kosong="Belum ada materi di sel ini." />
              )}
              {belum.length > 0 && (
                <DaftarMateri judul="Belum ditandai (tidak masuk heatmap)" materi={belum}
                  kosong="" />
              )}
              <div className="small text-muted mt-2">
                Tandai materi di <Link href="/dashboard/master-materi">Materi</Link>, atau tandai cabang mapel di <Link href="/dashboard/perangkat-ajar">Peta Tema</Link>: materi yang belum ditandai sendiri ikut cabang tema kelasnya.
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
