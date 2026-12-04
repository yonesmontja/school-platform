"use client";
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { panggilTugas } from "@/app/lib/tugas";

const hariIni = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
const besok = () => {
  const t = new Date(); t.setDate(t.getDate() + 1);
  if (t.getDay() === 0) t.setDate(t.getDate() + 1); // Minggu → Senin
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Formulir tugas baru/ubah. pilihan = {kelas, mapel, jenis} dari GET /tugas. */
export default function FormTugas({ awal, pilihan, idPeriode, onTutup, onSimpan }) {
  const tugasJenis = (pilihan.jenis || []).find((j) => /^tugas/i.test(j.kategori_penilaian));
  const [f, setF] = useState(() => ({
    judul: awal?.judul || "", petunjuk: awal?.petunjuk || "", id_kelas: awal?.id_kelas || "", id_mapel: awal?.id_mapel || "",
    id_materi: awal?.id_materi || "", id_jenis: awal?.id_jenis || (awal?.id ? "" : tugasJenis?.id_jenis || ""),
    tanggal_beri: awal?.tanggal_beri || hariIni(), tgl_tenggat: awal?.tenggat_lokal?.slice(0, 10) || besok(), jam_tenggat: awal?.tenggat_lokal?.slice(11, 16) || "07:00",
    cara: awal?.cara || "FOTO_TEKS",
  }));
  const [materi, setMateri] = useState([]);
  const [simpan, setSimpan] = useState(false);
  const [beban, setBeban] = useState([]);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!f.id_kelas || !f.id_mapel) return setMateri([]);
    panggilTugas(`/nilai/materi?${new URLSearchParams({ id_kelas: f.id_kelas, id_mapel: f.id_mapel, id_periode: awal?.id_periode || idPeriode || "" })}`)
      .then((r) => setMateri(r.data || [])).catch(() => setMateri([]));
  }, [f.id_kelas, f.id_mapel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tugas lain di kelas ini yang bertenggat di hari yang sama (semua mapel), agar beban siswa tidak menumpuk
  useEffect(() => {
    if (!f.id_kelas || !f.tgl_tenggat) return setBeban([]);
    const h = setTimeout(() => panggilTugas(`/tugas/beban?${new URLSearchParams({ id_kelas: f.id_kelas, dari: f.tgl_tenggat, sampai: f.tgl_tenggat })}`)
      .then((r) => setBeban((r.data || []).filter((t) => t.id !== awal?.id))).catch(() => setBeban([])), 300);
    return () => clearTimeout(h);
  }, [f.id_kelas, f.tgl_tenggat, awal?.id]);

  const kirim = async (e) => {
    e.preventDefault();
    setSimpan(true);
    try {
      const body = { judul: f.judul, petunjuk: f.petunjuk || null, id_kelas: f.id_kelas, id_mapel: f.id_mapel, id_materi: f.id_materi || null, id_jenis: f.id_jenis || null,
        tanggal_beri: f.tanggal_beri, tenggat: `${f.tgl_tenggat} ${f.jam_tenggat || "23:59"}`, cara: f.cara, ...(awal?.id ? {} : { id_periode: idPeriode || null }) };
      const r = await panggilTugas(awal?.id ? `/tugas/${awal.id}` : "/tugas", { method: awal?.id ? "PUT" : "POST", body: JSON.stringify(body) });
      Swal.fire({ toast: true, position: "top", icon: "success", title: r.message, showConfirmButton: false, timer: 2200 });
      onSimpan(r.data);
    } catch (err) {
      Swal.fire("Belum tersimpan", err.message, "warning");
    } finally { setSimpan(false); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={awal?.id ? "Ubah tugas" : "Tugas baru"} style={{ background: "rgba(15,23,42,.45)" }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <form className="modal-content" onSubmit={kirim} data-form-tugas>
          <div className="modal-header">
            <h5 className="modal-title">{awal?.id ? "Ubah tugas" : "Tugas baru"}</h5>
            <button type="button" className="btn-close" onClick={onTutup} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            <div className="row g-3">
              <div className="col-12">
                <label className="form-label" htmlFor="tg-judul">Judul tugas</label>
                <input id="tg-judul" className="form-control" required maxLength={200} value={f.judul} onChange={(e) => ubah("judul", e.target.value)} placeholder="mis. Latihan pecahan halaman 12" />
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="tg-kelas">Kelas</label>
                <select id="tg-kelas" className="form-select" required value={f.id_kelas} onChange={(e) => setF((x) => ({ ...x, id_kelas: e.target.value, id_materi: "" }))}>
                  <option value="">Pilih…</option>
                  {(pilihan.kelas || []).map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
                </select>
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="tg-mapel">Mata pelajaran</label>
                <select id="tg-mapel" className="form-select" required value={f.id_mapel} onChange={(e) => setF((x) => ({ ...x, id_mapel: e.target.value, id_materi: "" }))}>
                  <option value="">Pilih…</option>
                  {(pilihan.mapel || []).map((m) => <option key={m.id_mapel} value={m.id_mapel}>{m.nama_mapel}</option>)}
                </select>
              </div>
              <div className="col-12">
                <label className="form-label" htmlFor="tg-petunjuk">Petunjuk</label>
                <textarea id="tg-petunjuk" className="form-control" rows={4} maxLength={5000} value={f.petunjuk} onChange={(e) => ubah("petunjuk", e.target.value)}
                  placeholder="Apa yang dikerjakan, halaman buku, cara mengumpulkan…" />
                <div className="form-text">Foto atau PDF pendukung bisa dilampirkan setelah tugas disimpan.</div>
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="tg-beri">Diberikan</label>
                <input id="tg-beri" type="date" className="form-control" required value={f.tanggal_beri} onChange={(e) => ubah("tanggal_beri", e.target.value)} />
              </div>
              <div className="col-7 col-md-5">
                <label className="form-label" htmlFor="tg-tenggat">Tenggat</label>
                <input id="tg-tenggat" type="date" className="form-control" required value={f.tgl_tenggat} onChange={(e) => ubah("tgl_tenggat", e.target.value)} />
              </div>
              <div className="col-5 col-md-3">
                <label className="form-label" htmlFor="tg-jam">Jam</label>
                <input id="tg-jam" type="time" className="form-control" required value={f.jam_tenggat} onChange={(e) => ubah("jam_tenggat", e.target.value)} />
              </div>
              {beban.length > 0 && (
                <div className="col-12">
                  <div className={`alert py-2 small mb-0 ${beban.length >= 2 ? "alert-warning" : "alert-light border"}`} data-peringatan-beban>
                    <i className="bi bi-calendar-week me-1" aria-hidden="true"></i>Sudah ada {beban.length} tugas lain bertenggat di hari itu untuk kelas ini: {beban.map((t) => `${t.nama_mapel} (${t.judul})`).join(", ")}.
                    {beban.length >= 2 ? " Pertimbangkan tanggal lain agar beban siswa tidak menumpuk." : ""}
                  </div>
                </div>
              )}
              <div className="col-12">
                <span className="form-label d-block">Cara mengumpulkan</span>
                <div className="btn-group flex-wrap" role="group" aria-label="Cara mengumpulkan">
                  {[["FOTO_TEKS", "Lewat portal (foto/teks)"], ["KELAS", "Dikumpulkan di kelas"]].map(([k, l]) => (
                    <button key={k} type="button" className={`btn btn-sm ${f.cara === k ? "btn-primary" : "btn-outline-primary"}`} aria-pressed={f.cara === k} onClick={() => ubah("cara", k)}>{l}</button>
                  ))}
                </div>
                <div className="form-text">{f.cara === "KELAS" ? "Siswa hanya melihat tugasnya di portal; Anda mencatat siapa yang sudah mengumpulkan." : "Siswa atau orang tua mengirim foto hasil kerja atau jawaban dari portal. Siswa tanpa HP tetap bisa dicatat \"dikumpulkan di kelas\"."}</div>
              </div>
              <div className="col-md-7">
                <label className="form-label" htmlFor="tg-materi">Materi (TP) <small className="text-muted">(untuk Input Nilai)</small></label>
                <select id="tg-materi" className="form-select" value={f.id_materi} onChange={(e) => ubah("id_materi", e.target.value)}>
                  <option value="">(opsional) Pilih…</option>
                  {materi.map((m) => <option key={m.id_materi} value={m.id_materi}>{m.nama_materi}</option>)}
                </select>
              </div>
              <div className="col-md-5">
                <label className="form-label" htmlFor="tg-jenis">Jenis penilaian</label>
                <select id="tg-jenis" className="form-select" value={f.id_jenis} onChange={(e) => ubah("id_jenis", e.target.value)}>
                  <option value="">(opsional) Pilih…</option>
                  {(pilihan.jenis || []).map((j) => <option key={j.id_jenis} value={j.id_jenis}>{j.kategori_penilaian}</option>)}
                </select>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-light" onClick={onTutup}>Batal</button>
            <button type="submit" className="btn btn-primary" disabled={simpan} data-simpan-tugas>{simpan && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan</button>
          </div>
        </form>
      </div>
    </div>
  );
}
