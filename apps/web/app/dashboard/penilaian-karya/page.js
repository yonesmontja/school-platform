"use client";
// Penilaian Karya (AI): nilai karya/hasil kerja/jawaban uraian siswa dari foto (kamera HP atau unggahan) dengan rubrik STNKM.
// AI mengusulkan level per kriteria + alasan + transkrip + umpan balik; guru memeriksa & menyetujui; nilai dikirim ke Input Nilai
// (STNKM manual) dan karya bisa disimpan ke e-portofolio. ?id= membuka satu penilaian.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { API_URL } from "@/app/lib/config";
import { authHeaders } from "@/app/lib/akses";
import RubrikEditor, { DIMENSI, LABEL_LEVEL, AI_MODE } from "@/components/karya/RubrikEditor";
import { eksporKaryaPdf, eksporKaryaXlsx } from "@/components/karya/eksporKarya";

const STATUS = { BELUM: ["Belum dinilai", "secondary"], USULAN_AI: ["Usulan AI", "warning"], DISETUJUI: ["Disetujui", "success"] };
const toast = (title, icon = "success") => Swal.fire({ toast: true, position: "top-end", icon, title, showConfirmButton: false, timer: 2800 });
const tgl = (v) => (v ? new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");

/** Perkecil foto di peramban (sisi terpanjang 1600 px, JPEG) agar unggahan dari HP ringan. */
async function perkecil(berkas) {
  try {
    const bmp = await createImageBitmap(berkas);
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b || berkas), "image/jpeg", 0.85));
  } catch { return berkas; }
}

/** Nilai & poin di peramban (sama dengan server): jumlah level / (4 x kriteria) x 100; poin = rata-rata level per dimensi x 25. */
export function hitungKarya(kriteria, skor) {
  const ada = (kriteria || []).filter((k) => skor?.[k.kode] >= 1);
  if (!ada.length) return { nilai: null, poin: null };
  const nilai = Math.round((ada.reduce((a, k) => a + Math.min(4, skor[k.kode]), 0) / (4 * ada.length)) * 10000) / 100;
  const poin = {};
  DIMENSI.forEach(([d]) => { const p = ada.filter((k) => k.dimensi === d); if (p.length) poin[d] = Math.round((p.reduce((a, k) => a + skor[k.kode], 0) / p.length) * 25 * 100) / 100; });
  return { nilai, poin };
}

function FotoKarya({ idPenilaian, idSiswa, n, onHapus, besar }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let hidup = true, u = null;
    fetch(`${API_URL}/penilaian-karya/${idPenilaian}/siswa/${encodeURIComponent(idSiswa)}/foto/${n}`, { headers: authHeaders(false) })
      .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && hidup) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => {});
    return () => { hidup = false; if (u) URL.revokeObjectURL(u); };
  }, [idPenilaian, idSiswa, n]);
  return (
    <div className="position-relative d-inline-block me-1 mb-1">
      {url ? <img src={url} alt={`Foto karya ${n + 1}`} style={besar ? { maxWidth: "100%", maxHeight: 420, borderRadius: 6 } : { width: 56, height: 56, objectFit: "cover", borderRadius: 4 }} /> // eslint-disable-line @next/next/no-img-element
        : <div className="bg-light border rounded" style={{ width: besar ? 200 : 56, height: besar ? 150 : 56 }}></div>}
      {onHapus && <button type="button" className="btn btn-sm btn-danger position-absolute top-0 end-0 p-0 px-1" style={{ fontSize: ".65rem" }} onClick={onHapus} title="Hapus foto"><i className="bi bi-x"></i></button>}
    </div>
  );
}

function PanelPeriksa({ p, s, onSimpan, onTutup }) {
  const kriteria = p.rubrik?.kriteria || [];
  const [skor, setSkor] = useState(s.skor || {});
  const [umpan, setUmpan] = useState(s.umpan_balik || "");
  const h = useMemo(() => hitungKarya(kriteria, skor), [kriteria, skor]);
  const simpan = async (setujui) => {
    try { const r = await minta("PUT", `/penilaian-karya/${p.id}/siswa/${encodeURIComponent(s.id_siswa)}`, { skor, umpan_balik: umpan, setujui }); toast(r.message); onSimpan(r.data); }
    catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  return (
    <div className="border rounded p-2 bg-body-tertiary small" data-panel-periksa={s.id_siswa}>
      <div className="row g-2">
        <div className="col-lg-5">
          {Array.from({ length: s.jumlah_foto || 0 }).map((_, n) => <FotoKarya key={n} idPenilaian={p.id} idSiswa={s.id_siswa} n={n} besar />)}
          {s.transkrip && <div className="mt-1"><b>Transkrip:</b> <span className="text-break">{s.transkrip}</span></div>}
        </div>
        <div className="col-lg-7">
          <table className="table table-sm align-middle mb-2">
            <thead><tr><th>Kriteria</th><th className="text-center" colSpan={4}>Level</th></tr></thead>
            <tbody>
              {kriteria.map((k) => (
                <tr key={k.kode}>
                  <td style={{ minWidth: 160 }}>
                    <div className="fw-semibold">{k.nama} <span className="badge text-bg-light border">{k.dimensi}</span></div>
                    {s.alasan?.[k.kode] && <div className="text-muted">AI: {s.alasan[k.kode]}</div>}
                  </td>
                  {[1, 2, 3, 4].map((lv) => (
                    <td key={lv} className="text-center" title={k.level?.[lv - 1]?.deskriptor || LABEL_LEVEL[lv - 1]}>
                      <input type="radio" className="form-check-input" name={`lv-${s.id_siswa}-${k.kode}`} checked={skor[k.kode] === lv} onChange={() => setSkor({ ...skor, [k.kode]: lv })} aria-label={`${k.nama} level ${lv}`} />
                      <div style={{ fontSize: ".65rem" }}>{lv}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <label className="form-label mb-0" htmlFor={`ub-${s.id_siswa}`}>Umpan balik untuk siswa</label>
          <textarea id={`ub-${s.id_siswa}`} className="form-control form-control-sm mb-2" rows={2} value={umpan} onChange={(e) => setUmpan(e.target.value)} />
          <div className="d-flex flex-wrap align-items-center gap-2">
            <span>Nilai: <b data-nilai-pratinjau>{h.nilai ?? "-"}</b> · {DIMENSI.map(([d]) => h.poin?.[d] != null ? `${d} ${h.poin[d]}` : null).filter(Boolean).join(" · ")}</span>
            <button type="button" className="btn btn-outline-secondary btn-sm ms-auto" onClick={onTutup}>Tutup</button>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => simpan(false)}>Simpan draf</button>
            <button type="button" className="btn btn-success btn-sm" onClick={() => simpan(true)} data-setujui-karya><i className="bi bi-check2-circle me-1"></i>Setujui</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Detail({ id }) {
  const [p, setP] = useState(null);
  const [ai, setAi] = useState("GEMINI");
  const [buka, setBuka] = useState(null);
  const [sibuk, setSibuk] = useState({});
  const [rubrikBaru, setRubrikBaru] = useState(false);
  const [rubrikList, setRubrikList] = useState([]);
  const unggahRef = useRef({});

  const muat = useCallback(async () => { const r = await minta("GET", `/penilaian-karya/${id}`); setP(r.data); return r.data; }, [id]);
  useEffect(() => { muat().catch((e) => Swal.fire("Gagal memuat", e.message, "error")); }, [muat]);
  useEffect(() => { if (p?.id_mapel) minta("GET", `/penilaian-karya/rubrik?${new URLSearchParams({ id_mapel: p.id_mapel, id_materi: p.id_materi || "" })}`).then((r) => setRubrikList(r.data)).catch(() => {}); }, [p?.id_mapel, p?.id_materi, rubrikBaru]);
  const ganti = (row) => setP((x) => ({ ...x, siswa: x.siswa.map((s) => (s.id_siswa === row.id_siswa ? { ...s, ...row } : s)) }));

  const unggah = async (s, files) => {
    setSibuk((b) => ({ ...b, [s.id_siswa]: "foto" }));
    try {
      for (const f of [...files].slice(0, 4)) {
        const fd = new FormData();
        fd.append("berkas", await perkecil(f), "karya.jpg");
        const res = await fetch(`${API_URL}/penilaian-karya/${id}/siswa/${encodeURIComponent(s.id_siswa)}/foto`, { method: "POST", headers: authHeaders(false), body: fd });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.message || "Gagal mengunggah foto.");
        ganti(j.data);
      }
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
    finally { setSibuk((b) => ({ ...b, [s.id_siswa]: null })); }
  };
  const hapusFoto = async (s, n) => {
    try { const r = await minta("DELETE", `/penilaian-karya/${id}/siswa/${encodeURIComponent(s.id_siswa)}/foto/${n}`); ganti(r.data); } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const baca = async (s, diam = false) => {
    setSibuk((b) => ({ ...b, [s.id_siswa]: "ai" }));
    try { const r = await minta("POST", `/penilaian-karya/${id}/siswa/${encodeURIComponent(s.id_siswa)}/baca`, { ai_mode: ai }); ganti(r.data); if (!diam) { toast(r.message); setBuka(s.id_siswa); } return true; }
    catch (e) { if (!diam) Swal.fire("Belum bisa", e.message, "warning"); return e.message; }
    finally { setSibuk((b) => ({ ...b, [s.id_siswa]: null })); }
  };
  const bacaSemua = async () => {
    const sasaran = p.siswa.filter((s) => s.jumlah_foto > 0 && s.status === "BELUM");
    if (!sasaran.length) return Swal.fire("Tidak ada", "Tidak ada siswa berfoto yang belum dinilai.", "info");
    let ok = 0, galat = null;
    for (const s of sasaran) { const r = await baca(s, true); if (r === true) ok++; else galat = r; }
    Swal.fire(ok ? "Selesai" : "Belum bisa", `${ok} dari ${sasaran.length} karya dinilai AI.${galat ? ` Galat terakhir: ${galat}` : ""} Periksa lalu setujui satu per satu.`, ok ? "success" : "warning");
  };
  const kirim = async () => {
    try { const r = await minta("POST", `/penilaian-karya/${id}/kirim`); Swal.fire("Terkirim", r.message, "success"); muat(); } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const portofolio = async (s) => {
    try { const r = await minta("POST", `/penilaian-karya/${id}/siswa/${encodeURIComponent(s.id_siswa)}/portofolio`); ganti(r.data); toast(r.message); } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const pakaiRubrik = async (idRubrik) => {
    if (p.siswa.some((s) => s.status !== "BELUM")) {
      const k = await Swal.fire({ title: "Ganti rubrik?", text: "Usulan dan nilai yang sudah ada akan dikosongkan karena kriterianya berbeda.", icon: "warning", showCancelButton: true, confirmButtonText: "Ganti", cancelButtonText: "Batal" });
      if (!k.isConfirmed) return;
    }
    try { await minta("PUT", `/penilaian-karya/${id}`, { id_rubrik: idRubrik }); setRubrikBaru(false); muat(); } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const ekspor = async (jenis) => { try { await (jenis === "pdf" ? eksporKaryaPdf(p) : eksporKaryaXlsx(p)); } catch (e) { Swal.fire("Gagal ekspor", e.message, "error"); } };

  if (!p) return <div className="text-muted small p-3"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;
  const disetujui = p.siswa.filter((s) => s.status === "DISETUJUI").length;
  return (
    <div data-detail-karya>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <a href="/dashboard/penilaian-karya" className="btn btn-outline-secondary btn-sm" aria-label="Kembali ke daftar"><i className="bi bi-arrow-left"></i></a>
        <div className="me-auto">
          <h4 className="fw-bold mb-0">{p.judul}</h4>
          <div className="small text-muted">{p.nama_kelas} · {p.nama_mapel}{p.materi ? ` · ${p.materi}` : ""} · {tgl(p.tanggal)} · {disetujui}/{p.siswa.length} disetujui{p.terkirim_pada ? ` · terkirim ke Input Nilai ${tgl(p.terkirim_pada)}` : ""}</div>
        </div>
        <select className="form-select form-select-sm w-auto" value={ai} onChange={(e) => setAi(e.target.value)} aria-label="Penyedia AI pembaca foto">{AI_MODE.filter(([v]) => ["GEMINI", "CLAUDE"].includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={bacaSemua} disabled={!p.rubrik} data-baca-semua><i className="bi bi-stars me-1"></i>Baca semua dengan AI</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={kirim} disabled={!disetujui} data-kirim-karya><i className="bi bi-send me-1"></i>Kirim ke Input Nilai</button>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => ekspor("pdf")} data-ekspor-karya="pdf"><i className="bi bi-file-earmark-pdf"></i></button>
        <button type="button" className="btn btn-success btn-sm" onClick={() => ekspor("xlsx")} data-ekspor-karya="xlsx"><i className="bi bi-file-earmark-excel"></i></button>
      </div>

      <div className="card shadow-sm mb-3"><div className="card-body small">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <b>Rubrik:</b> {p.rubrik ? <span data-rubrik-aktif>{p.rubrik.judul} · {p.rubrik.kriteria.length} kriteria</span> : <span className="text-danger">belum dipilih</span>}
          <select className="form-select form-select-sm w-auto ms-auto" value="" onChange={(e) => e.target.value && pakaiRubrik(Number(e.target.value))} aria-label="Pakai rubrik tersimpan">
            <option value="">Pakai rubrik tersimpan…</option>
            {rubrikList.map((r) => <option key={r.id} value={r.id}>{r.judul}</option>)}
          </select>
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setRubrikBaru((v) => !v)} data-rubrik-baru><i className="bi bi-plus-lg me-1"></i>Rubrik baru</button>
        </div>
        {p.rubrik && !rubrikBaru && (
          <div className="mt-2 d-flex flex-wrap gap-1">{p.rubrik.kriteria.map((k) => <span key={k.kode} className={`badge ${k.kelompok === "UMUM" ? "text-bg-primary" : "text-bg-info"}`} title={k.deskripsi}>{k.kode} · {k.nama} ({k.dimensi})</span>)}</div>
        )}
        {rubrikBaru && <div className="mt-3"><RubrikEditor konteks={{ id_kelas: p.id_kelas, id_mapel: p.id_mapel, id_materi: p.id_materi, judulTugas: p.judul }} onSimpan={(r) => pakaiRubrik(r.id)} onBatal={() => setRubrikBaru(false)} /></div>}
      </div></div>

      <div className="card shadow-sm"><div className="list-group list-group-flush">
        {p.siswa.map((s) => (
          <div key={s.id_siswa} className="list-group-item" data-baris-karya={s.id_siswa}>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <div className="fw-semibold" style={{ minWidth: 160 }}>{s.nama_siswa}</div>
              <div>{Array.from({ length: s.jumlah_foto || 0 }).map((_, n) => <FotoKarya key={n} idPenilaian={p.id} idSiswa={s.id_siswa} n={n} onHapus={s.status === "DISETUJUI" ? null : () => hapusFoto(s, n)} />)}</div>
              <input type="file" accept="image/*" capture="environment" multiple className="d-none" ref={(el) => { unggahRef.current[s.id_siswa] = el; }} onChange={(e) => { unggah(s, e.target.files); e.target.value = ""; }} data-input-foto={s.id_siswa} />
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => unggahRef.current[s.id_siswa]?.click()} disabled={!!sibuk[s.id_siswa] || (s.jumlah_foto || 0) >= 4 || s.status === "DISETUJUI"} title="Foto dengan kamera HP atau pilih berkas">
                {sibuk[s.id_siswa] === "foto" ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-camera"></i>} Foto
              </button>
              <span className={`badge text-bg-${STATUS[s.status]?.[1] || "secondary"}`} data-status-karya={s.status}>{STATUS[s.status]?.[0] || s.status}</span>
              {s.nilai != null && <span className="fw-bold">{s.nilai}</span>}
              <div className="ms-auto d-flex gap-1">
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => baca(s)} disabled={!s.jumlah_foto || !p.rubrik || !!sibuk[s.id_siswa] || s.status === "DISETUJUI"} data-baca-ai={s.id_siswa}>
                  {sibuk[s.id_siswa] === "ai" ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-stars"></i>} Baca AI
                </button>
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setBuka(buka === s.id_siswa ? null : s.id_siswa)} disabled={!p.rubrik} data-periksa={s.id_siswa}>Periksa</button>
                {s.status === "DISETUJUI" && s.jumlah_foto > 0 && !s.id_portofolio && <button type="button" className="btn btn-outline-success btn-sm" onClick={() => portofolio(s)} title="Simpan ke e-portofolio"><i className="bi bi-images"></i></button>}
              </div>
            </div>
            {buka === s.id_siswa && <div className="mt-2"><PanelPeriksa p={p} s={s} onSimpan={(row) => { ganti(row); if (row.status === "DISETUJUI") setBuka(null); }} onTutup={() => setBuka(null)} /></div>}
          </div>
        ))}
      </div></div>
    </div>
  );
}

function Daftar() {
  const [ref, setRef] = useState(null);
  const [saring, setSaring] = useState({ id_periode: "", id_kelas: "" });
  const [data, setData] = useState([]);
  const [baru, setBaru] = useState(null);
  const [materi, setMateri] = useState([]);
  useEffect(() => {
    minta("GET", "/nilai/filters").then((r) => {
      setRef(r);
      const aktif = (r.periodes || []).find((p) => p.status_aktif === "AKTIF");
      setSaring((s) => ({ ...s, id_periode: aktif?.id_periode || "" }));
    }).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);
  useEffect(() => {
    if (!saring.id_periode) return;
    minta("GET", `/penilaian-karya?${new URLSearchParams(Object.fromEntries(Object.entries(saring).filter(([, v]) => v)))}`).then((r) => setData(r.data)).catch(() => {});
  }, [saring]);
  useEffect(() => {
    if (!baru?.id_kelas || !baru?.id_mapel) return setMateri([]);
    minta("GET", `/nilai/materi?${new URLSearchParams({ id_kelas: baru.id_kelas, id_mapel: baru.id_mapel, id_periode: saring.id_periode })}`).then((r) => setMateri(r.data || [])).catch(() => setMateri([]));
  }, [baru?.id_kelas, baru?.id_mapel, saring.id_periode]);

  const buat = async () => {
    if (!baru.judul?.trim() || !baru.id_kelas || !baru.id_mapel) return Swal.fire("Lengkapi", "Isi judul tugas, kelas, dan mapel.", "warning");
    try {
      const r = await minta("POST", "/penilaian-karya", { ...baru, id_periode: saring.id_periode, id_materi: baru.id_materi || null, id_jenis: baru.id_jenis || null });
      window.location.href = `/dashboard/penilaian-karya?id=${r.data.id}`;
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  if (!ref) return <div className="text-muted small p-3"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;
  return (
    <div>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h4 className="fw-bold mb-1"><i className="bi bi-camera me-2 text-primary"></i>Penilaian Karya (AI)</h4>
          <p className="text-muted small mb-0">Foto karya, tulisan, atau jawaban uraian siswa langsung dari kamera HP; AI mengusulkan nilai sesuai rubrik STNKM, guru memeriksa dan menyetujui. Foto dikirim ke AI tanpa nama siswa.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setBaru({ judul: "", id_kelas: saring.id_kelas || "", id_mapel: "", id_materi: "", id_jenis: "", tanggal: new Date().toISOString().slice(0, 10) })} data-karya-baru><i className="bi bi-plus-lg me-1"></i>Penilaian baru</button>
      </div>
      {baru && (
        <div className="card shadow-sm mb-3"><div className="card-body row g-2 small">
          <div className="col-md-6"><label className="form-label mb-0" htmlFor="kbJudul">Judul tugas</label><input id="kbJudul" className="form-control form-control-sm" value={baru.judul} onChange={(e) => setBaru({ ...baru, judul: e.target.value })} placeholder="mis. Menggambar pecahan sederhana" /></div>
          <div className="col-md-3"><label className="form-label mb-0" htmlFor="kbKelas">Kelas</label><select id="kbKelas" className="form-select form-select-sm" value={baru.id_kelas} onChange={(e) => setBaru({ ...baru, id_kelas: e.target.value, id_materi: "" })}><option value="">Pilih…</option>{(ref.classes || []).map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}</select></div>
          <div className="col-md-3"><label className="form-label mb-0" htmlFor="kbMapel">Mata pelajaran</label><select id="kbMapel" className="form-select form-select-sm" value={baru.id_mapel} onChange={(e) => setBaru({ ...baru, id_mapel: e.target.value, id_materi: "" })}><option value="">Pilih…</option>{(ref.subjects || []).map((m) => <option key={m.id_mapel} value={m.id_mapel}>{m.nama_mapel}</option>)}</select></div>
          <div className="col-md-5"><label className="form-label mb-0" htmlFor="kbMateri">Materi (TP)</label><select id="kbMateri" className="form-select form-select-sm" value={baru.id_materi} onChange={(e) => setBaru({ ...baru, id_materi: e.target.value })}><option value="">(opsional) Pilih…</option>{materi.map((m) => <option key={m.id_materi} value={m.id_materi}>{m.nama_materi}{m.indikator?.length ? ` · ${m.indikator.length} IKTP` : ""}</option>)}</select></div>
          <div className="col-md-4"><label className="form-label mb-0" htmlFor="kbJenis">Jenis penilaian</label><select id="kbJenis" className="form-select form-select-sm" value={baru.id_jenis} onChange={(e) => setBaru({ ...baru, id_jenis: e.target.value })}><option value="">(opsional) Pilih…</option>{(ref.mbks || []).map((j) => <option key={j.id_jenis} value={j.id_jenis}>{j.kategori_penilaian}</option>)}</select></div>
          <div className="col-md-3"><label className="form-label mb-0" htmlFor="kbTgl">Tanggal</label><input id="kbTgl" type="date" className="form-control form-control-sm" value={baru.tanggal} onChange={(e) => setBaru({ ...baru, tanggal: e.target.value })} /></div>
          <div className="col-12 text-muted">Materi dan jenis penilaian diperlukan untuk mengirim nilai ke Input Nilai. Rubrik dipilih atau dibuat setelah penilaian dibuat.</div>
          <div className="col-12 d-flex gap-2 justify-content-end"><button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setBaru(null)}>Batal</button><button type="button" className="btn btn-primary btn-sm" onClick={buat} data-buat-karya>Buat</button></div>
        </div></div>
      )}
      <div className="card shadow-sm">
        <div className="card-header d-flex gap-2 align-items-center">
          <select className="form-select form-select-sm w-auto" value={saring.id_periode} onChange={(e) => setSaring({ ...saring, id_periode: e.target.value })} aria-label="Periode">{(ref.periodes || []).map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester})</option>)}</select>
          <select className="form-select form-select-sm w-auto" value={saring.id_kelas} onChange={(e) => setSaring({ ...saring, id_kelas: e.target.value })} aria-label="Kelas"><option value="">Semua kelas</option>{(ref.classes || []).map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}</select>
        </div>
        <div className="table-responsive"><table className="table table-sm table-hover align-middle mb-0 small" data-daftar-karya>
          <thead className="table-light"><tr><th>Tugas</th><th>Kelas</th><th>Mapel</th><th>Tanggal</th><th>Rubrik</th><th className="text-center">Disetujui</th><th>Input Nilai</th></tr></thead>
          <tbody>
            {data.length === 0 && <tr><td colSpan="7" className="text-center text-muted py-4">Belum ada penilaian karya.</td></tr>}
            {data.map((p) => (
              <tr key={p.id}>
                <td><a href={`/dashboard/penilaian-karya?id=${p.id}`} className="fw-semibold">{p.judul}</a></td>
                <td>{p.nama_kelas}</td><td>{p.nama_mapel}</td><td>{tgl(p.tanggal)}</td><td>{p.rubrik?.judul || <span className="text-danger">belum</span>}</td>
                <td className="text-center">{p.dinilai}</td><td>{p.terkirim_pada ? tgl(p.terkirim_pada) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}

export default function PenilaianKarya() {
  const [id, setId] = useState(undefined);
  useEffect(() => {
    const baca = () => setId(new URLSearchParams(window.location.search).get("id"));
    baca();
    window.addEventListener("popstate", baca);
    return () => window.removeEventListener("popstate", baca);
  }, []);
  if (id === undefined) return null;
  return <div className="container-fluid px-0" data-halaman-karya>{id ? <Detail key={id} id={id} /> : <Daftar />}</div>;
}
