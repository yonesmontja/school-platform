"use client";
import { useState } from "react";
import Swal from "sweetalert2";
import { KATEGORI, SASARAN, dariInput, keInput, panggilPengumuman } from "@/app/lib/pengumuman";
import { kecilkanFoto } from "@/app/lib/foto";
import EditorKaya from "@/components/editor/EditorKaya";
import BerkasTugas from "@/components/tugas/BerkasTugas";

/**
 * Formulir buat/ubah pengumuman. pilihan = { sekolah, sasaran, tingkat, kelas, ekskul } dari server.
 * Setelah tersimpan formulir tetap terbuka agar lampiran bisa ditambahkan; onSimpan dipanggil saat ditutup.
 */
export default function FormPengumuman({ awal = null, pilihan, operator = false, onTutup }) {
  const [p, setP] = useState(awal);
  const [f, setF] = useState(() => ({
    judul: awal?.judul || "", isi: awal?.isi || "", kategori: awal?.kategori || "UMUM",
    sasaran: awal?.sasaran || pilihan.sasaran[0] || "SEMUA", target: (awal?.target || []).map(String),
    disematkan: Boolean(awal?.disematkan), jadwal: awal ? awal.status === "TERJADWAL" : false,
    tayang: keInput(awal?.tayang_lokal), kedaluwarsa: keInput(awal?.kedaluwarsa_lokal), keterangan: "",
  }));
  const [sibuk, setSibuk] = useState(false);
  const [berubah, setBerubah] = useState(false);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const ganti = (k) => (e) => ubah(k, e.target.type === "checkbox" ? e.target.checked : e.target.value);
  const centang = (v) => ubah("target", f.target.includes(v) ? f.target.filter((x) => x !== v) : [...f.target, v]);
  const butuhTarget = ["TINGKAT", "KELAS", "EKSKUL"].includes(f.sasaran);
  const sudahTayang = p && p.status !== "TERJADWAL";

  const simpan = async () => {
    if (!f.judul.trim()) return Swal.fire("Judul belum diisi", "Tulis judul pengumuman.", "warning");
    if (butuhTarget && !f.target.length) return Swal.fire("Sasaran belum dipilih", "Pilih minimal satu tingkat, kelas, atau ekskul.", "warning");
    if (f.jadwal && !f.tayang) return Swal.fire("Waktu tayang belum diisi", "Isi tanggal dan jam tayang, atau pilih Tayang sekarang.", "warning");
    setSibuk(true);
    try {
      const badan = {
        judul: f.judul, isi: f.isi, kategori: f.kategori, sasaran: f.sasaran, target: butuhTarget ? f.target : [],
        disematkan: f.disematkan, tayang_mulai: f.jadwal ? dariInput(f.tayang) : (p ? p.tayang_lokal : null),
        kedaluwarsa: dariInput(f.kedaluwarsa), keterangan: f.keterangan || undefined,
      };
      const d = await panggilPengumuman(p ? `/pengumuman/${p.id}` : "/pengumuman", { method: p ? "PUT" : "POST", body: JSON.stringify(badan) });
      setP(d.data);
      setBerubah(true);
      ubah("keterangan", "");
      Swal.fire({ icon: "success", title: d.message, text: p ? "" : "Tambahkan lampiran bila perlu, lalu tekan Selesai.", timer: 2200, showConfirmButton: false });
    } catch (e) { Swal.fire("Gagal menyimpan", e.message, "error"); } finally { setSibuk(false); }
  };

  const unggah = async (files) => {
    setSibuk(true);
    try {
      let d = null;
      for (const file of files) {
        const fd = new FormData();
        fd.append("berkas", await kecilkanFoto(file));
        d = await panggilPengumuman(`/pengumuman/${p.id}/lampiran`, { method: "POST", body: fd });
      }
      if (d) { setP(d.data); setBerubah(true); }
    } catch (e) { Swal.fire("Gagal mengunggah", e.message, "error"); } finally { setSibuk(false); }
  };

  const hapusLampiran = async (n) => {
    const ok = await Swal.fire({ title: "Hapus lampiran ini?", icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { const d = await panggilPengumuman(`/pengumuman/${p.id}/lampiran/${n}`, { method: "DELETE" }); setP(d.data); setBerubah(true); }
    catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={p ? "Ubah pengumuman" : "Buat pengumuman"} style={{ background: "rgba(15,23,42,.45)" }} data-form-pengumuman>
      <div className="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{p ? "Ubah pengumuman" : "Buat pengumuman"}</h5>
            <button type="button" className="btn-close" onClick={() => onTutup(berubah)} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            <div className="mb-3">
              <label className="form-label small fw-semibold" htmlFor="pg-judul">Judul</label>
              <input id="pg-judul" className="form-control" maxLength={200} value={f.judul} onChange={ganti("judul")} placeholder="mis. Libur awal puasa" />
            </div>
            <div className="row g-2 mb-3">
              <div className="col-md-5">
                <label className="form-label small fw-semibold" htmlFor="pg-kat">Kategori</label>
                <select id="pg-kat" className="form-select" value={f.kategori} onChange={ganti("kategori")}>
                  {Object.entries(KATEGORI).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                {f.kategori === "DARURAT" && <div className="form-text text-danger">Pengumuman darurat tampil sebagai pita merah di atas halaman penerima sampai dibuka.</div>}
              </div>
              <div className="col-md-7">
                <label className="form-label small fw-semibold" htmlFor="pg-sasaran">Sasaran</label>
                <select id="pg-sasaran" className="form-select" value={f.sasaran} onChange={(e) => setF((x) => ({ ...x, sasaran: e.target.value, target: [] }))}>
                  {pilihan.sasaran.map((k) => <option key={k} value={k}>{k === "KELAS" && !pilihan.sekolah ? "Orang tua & siswa kelas binaan saya" : k === "EKSKUL" && !pilihan.sekolah ? "Anggota ekskul yang saya bina" : SASARAN[k]}</option>)}
                </select>
              </div>
            </div>
            {butuhTarget && (
              <div className="border rounded p-2 mb-3" data-target-pengumuman>
                <div className="small text-muted mb-1">{f.sasaran === "TINGKAT" ? "Pilih tingkat" : f.sasaran === "KELAS" ? "Pilih kelas" : "Pilih ekskul"}</div>
                <div className="d-flex flex-wrap gap-3">
                  {(f.sasaran === "TINGKAT" ? pilihan.tingkat.map((t) => [String(t), `Kelas ${t}`]) : f.sasaran === "KELAS" ? pilihan.kelas.map((k) => [k.id_kelas, k.nama_kelas]) : pilihan.ekskul.map((e) => [String(e.id), e.nama]))
                    .map(([v, l]) => (
                      <div key={v} className="form-check">
                        <input className="form-check-input" type="checkbox" id={`pg-t-${v}`} checked={f.target.includes(v)} onChange={() => centang(v)} />
                        <label className="form-check-label" htmlFor={`pg-t-${v}`}>{l}</label>
                      </div>
                    ))}
                </div>
              </div>
            )}
            <div className="mb-3">
              <EditorKaya value={f.isi} onChange={(v) => ubah("isi", v)} label="Isi pengumuman" placeholder="Tulis isi pengumuman…" entitas={operator ? undefined : "pengumuman"} />
            </div>
            <div className="row g-2 mb-2">
              <div className="col-md-6">
                <div className="small fw-semibold mb-1">Waktu tayang</div>
                <div className="form-check">
                  <input className="form-check-input" type="radio" name="pg-jadwal" id="pg-sekarang" checked={!f.jadwal} onChange={() => ubah("jadwal", false)} disabled={sudahTayang} />
                  <label className="form-check-label" htmlFor="pg-sekarang">{sudahTayang ? "Sudah tayang" : "Tayang sekarang"}</label>
                </div>
                <div className="form-check">
                  <input className="form-check-input" type="radio" name="pg-jadwal" id="pg-terjadwal" checked={f.jadwal} onChange={() => ubah("jadwal", true)} disabled={sudahTayang} />
                  <label className="form-check-label" htmlFor="pg-terjadwal">Jadwalkan</label>
                </div>
                {f.jadwal && !sudahTayang && <input type="datetime-local" className="form-control form-control-sm mt-1" aria-label="Tanggal dan jam tayang" value={f.tayang} onChange={ganti("tayang")} />}
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold" htmlFor="pg-habis">Tayang sampai (opsional)</label>
                <input id="pg-habis" type="datetime-local" className="form-control form-control-sm" value={f.kedaluwarsa} onChange={ganti("kedaluwarsa")} />
                <div className="form-text">Setelah lewat, pengumuman pindah ke Arsip.</div>
              </div>
            </div>
            <div className="form-check mb-2">
              <input className="form-check-input" type="checkbox" id="pg-sematkan" checked={f.disematkan} onChange={ganti("disematkan")} />
              <label className="form-check-label" htmlFor="pg-sematkan">Sematkan di paling atas</label>
            </div>
            {sudahTayang && (
              <div className="mb-2">
                <label className="form-label small fw-semibold" htmlFor="pg-ket">Keterangan perubahan (opsional)</label>
                <input id="pg-ket" className="form-control form-control-sm" maxLength={300} value={f.keterangan} onChange={ganti("keterangan")} placeholder="mis. tanggal diundur" />
                <div className="form-text">Pengumuman yang diubah setelah tayang ditandai "Diperbarui", dan versi lamanya tersimpan.</div>
              </div>
            )}
            {p && (
              <div className="border-top pt-2 mt-3">
                <div className="d-flex align-items-center gap-2 mb-2">
                  <span className="small fw-semibold me-auto">Lampiran (foto/PDF, maks. 5)</span>
                  <label className={`btn btn-sm btn-outline-secondary ${sibuk || (p.lampiran?.length || 0) >= 5 ? "disabled" : ""}`}>
                    <i className="bi bi-paperclip me-1" aria-hidden="true"></i>Lampirkan foto/PDF
                    <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp,application/pdf" data-lampiran-pengumuman
                      onChange={(e) => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) unggah(fs); }} />
                  </label>
                </div>
                {p.lampiran?.length ? <BerkasTugas daftar={p.lampiran} label="Lampiran" onHapus={hapusLampiran} /> : <div className="small text-muted">Belum ada lampiran.</div>}
              </div>
            )}
          </div>
          <div className="modal-footer">
            {p && <button type="button" className="btn btn-outline-secondary btn-sm me-auto" onClick={() => onTutup(true)}>Selesai</button>}
            <button type="button" className="btn btn-primary btn-sm" disabled={sibuk} onClick={simpan} data-simpan-pengumuman>
              {sibuk && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}
              {p ? "Simpan perubahan" : f.jadwal ? "Jadwalkan" : "Tayangkan"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
