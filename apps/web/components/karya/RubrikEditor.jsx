"use client";
// Penyusun rubrik STNKM: kriteria UMUM (S-T-N-K-M) dan SPESIFIK (dari TP/IKTP), 4 level berdeskriptor. Bisa dibuat AI lalu disunting.
import { useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";

export const DIMENSI = [["S", "Skill (keterampilan)"], ["T", "Teori (pengetahuan)"], ["N", "Nalar"], ["K", "Karakter"], ["M", "Minat"]];
export const LABEL_LEVEL = ["Mulai berkembang", "Sedang berkembang", "Berkembang sesuai harapan", "Sangat berkembang"];
export const JENIS_KARYA = [["TULISAN", "Tulisan"], ["GAMBAR", "Gambar"], ["PRAKARYA", "Prakarya"], ["URAIAN", "Jawaban uraian"], ["PROYEK", "Proyek"], ["LAINNYA", "Lainnya"]];
export const AI_MODE = [["GEMINI", "Gemini"], ["CLAUDE", "Claude"], ["QWEN", "Qwen"], ["DEEPSEEK", "DeepSeek"], ["OPENKEY", "OpenKey"]];

const kriteriaBaru = (kelompok, dimensi = "S", n = 1) => ({
  kode: kelompok === "UMUM" ? `U-${dimensi}` : `P${n}`, kelompok, dimensi, nama: "", deskripsi: "", id_indikator: null,
  level: LABEL_LEVEL.map((label, i) => ({ skor: i + 1, label, deskriptor: "" })),
});

export default function RubrikEditor({ konteks, awal, onSimpan, onBatal }) {
  const [r, setR] = useState(() => awal || { judul: "", jenis_karya: "GAMBAR", deskripsi_tugas: "", kriteria: [] });
  const [ai, setAi] = useState("GEMINI");
  const [memuat, setMemuat] = useState(false);
  const ubahK = (i, kunci, nilai) => setR((x) => ({ ...x, kriteria: x.kriteria.map((k, j) => (j === i ? { ...k, [kunci]: nilai } : k)) }));
  const ubahL = (i, l, nilai) => setR((x) => ({ ...x, kriteria: x.kriteria.map((k, j) => (j === i ? { ...k, level: k.level.map((v, m) => (m === l ? { ...v, deskriptor: nilai } : v)) } : k)) }));

  const buatAI = async () => {
    setMemuat(true);
    try {
      const res = await minta("POST", "/penilaian-karya/rubrik/ai", { ...konteks, jenis_karya: r.jenis_karya, deskripsi_tugas: r.deskripsi_tugas || null, ai_mode: ai });
      setR((x) => ({ ...x, kriteria: res.data, sumber: "AI", ai_mode: ai, judul: x.judul || `Rubrik ${konteks.judulTugas || "karya"}` }));
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
    finally { setMemuat(false); }
  };
  const simpan = async () => {
    if (!r.judul.trim()) return Swal.fire("Judul rubrik", "Isi judul rubrik.", "warning");
    if (!r.kriteria.length) return Swal.fire("Kriteria", "Tambahkan kriteria atau buat dengan AI.", "warning");
    try {
      const res = await minta(r.id ? "PUT" : "POST", r.id ? `/penilaian-karya/rubrik/${r.id}` : "/penilaian-karya/rubrik",
        { judul: r.judul, id_mapel: konteks.id_mapel, id_materi: konteks.id_materi || null, jenis_karya: r.jenis_karya, deskripsi_tugas: r.deskripsi_tugas, kriteria: r.kriteria, sumber: r.sumber, ai_mode: r.ai_mode });
      onSimpan(res.data);
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };

  const kelompok = (nama) => r.kriteria.map((k, i) => [k, i]).filter(([k]) => k.kelompok === nama);
  const blok = (nama, judul) => (
    <div className="mb-3">
      <div className="d-flex align-items-center mb-1">
        <div className="fw-semibold small text-uppercase text-muted me-auto">{judul}</div>
        <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setR((x) => ({ ...x, kriteria: [...x.kriteria, kriteriaBaru(nama, "S", x.kriteria.filter((k) => k.kelompok === "SPESIFIK").length + 1)] }))}>
          <i className="bi bi-plus-lg"></i> Tambah kriteria
        </button>
      </div>
      {kelompok(nama).length === 0 && <div className="small text-muted">Belum ada.</div>}
      {kelompok(nama).map(([k, i]) => (
        <div key={i} className="border rounded p-2 mb-2 small" data-kriteria-rubrik={k.kode}>
          <div className="row g-1 align-items-center mb-1">
            <div className="col-2"><input className="form-control form-control-sm" value={k.kode} onChange={(e) => ubahK(i, "kode", e.target.value)} aria-label="Kode kriteria" /></div>
            <div className="col-5"><input className="form-control form-control-sm" value={k.nama} placeholder="Nama kriteria" onChange={(e) => ubahK(i, "nama", e.target.value)} aria-label="Nama kriteria" /></div>
            <div className="col-4"><select className="form-select form-select-sm" value={k.dimensi} onChange={(e) => ubahK(i, "dimensi", e.target.value)} aria-label="Dimensi STNKM">{DIMENSI.map(([d, l]) => <option key={d} value={d}>{d} · {l}</option>)}</select></div>
            <div className="col-1 text-end"><button type="button" className="btn btn-sm btn-outline-danger" title="Hapus kriteria" onClick={() => setR((x) => ({ ...x, kriteria: x.kriteria.filter((_, j) => j !== i) }))}><i className="bi bi-trash"></i></button></div>
          </div>
          <input className="form-control form-control-sm mb-1" value={k.deskripsi} placeholder="Apa yang dinilai" onChange={(e) => ubahK(i, "deskripsi", e.target.value)} aria-label="Deskripsi kriteria" />
          <div className="row g-1">
            {k.level.map((l, m) => (
              <div className="col-6 col-lg-3" key={m}>
                <label className="form-label mb-0 text-muted" style={{ fontSize: ".72rem" }}>{l.skor}. {l.label}</label>
                <textarea className="form-control form-control-sm" rows={2} value={l.deskriptor} onChange={(e) => ubahL(i, m, e.target.value)} aria-label={`Deskriptor level ${l.skor}`} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div data-editor-rubrik>
      <div className="row g-2 small mb-2">
        <div className="col-md-6"><label className="form-label mb-0" htmlFor="rbJudul">Judul rubrik</label><input id="rbJudul" className="form-control form-control-sm" value={r.judul} onChange={(e) => setR({ ...r, judul: e.target.value })} /></div>
        <div className="col-md-3"><label className="form-label mb-0" htmlFor="rbJenis">Jenis karya</label><select id="rbJenis" className="form-select form-select-sm" value={r.jenis_karya || ""} onChange={(e) => setR({ ...r, jenis_karya: e.target.value })}>{JENIS_KARYA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="col-md-3"><label className="form-label mb-0" htmlFor="rbAi">Penyedia AI</label><select id="rbAi" className="form-select form-select-sm" value={ai} onChange={(e) => setAi(e.target.value)}>{AI_MODE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="col-12"><label className="form-label mb-0" htmlFor="rbTugas">Deskripsi tugas</label><textarea id="rbTugas" className="form-control form-control-sm" rows={2} value={r.deskripsi_tugas || ""} placeholder="mis. Gambarkan pecahan 1/2 dan 1/4 dengan benda di sekitarmu" onChange={(e) => setR({ ...r, deskripsi_tugas: e.target.value })} /></div>
      </div>
      <button type="button" className="btn btn-outline-primary btn-sm mb-3" onClick={buatAI} disabled={memuat} data-rubrik-ai>
        {memuat ? <><span className="spinner-border spinner-border-sm me-1"></span>AI menyusun rubrik…</> : <><i className="bi bi-stars me-1"></i>Buat rubrik dengan AI (umum STNKM + spesifik dari TP/IKTP)</>}
      </button>
      {blok("UMUM", "Kriteria umum · lima dimensi STNKM")}
      {blok("SPESIFIK", "Kriteria spesifik · dari TP / IKTP")}
      <div className="d-flex gap-2 justify-content-end">
        {onBatal && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onBatal}>Batal</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={simpan} data-simpan-rubrik><i className="bi bi-check2 me-1"></i>Simpan rubrik</button>
      </div>
    </div>
  );
}
