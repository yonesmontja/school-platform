"use client";
import { useState } from "react";
import Swal from "sweetalert2";
import { KATEGORI, SASARAN, dariInput, keInput, panggilPengumuman } from "@/app/lib/pengumuman";
import { kecilkanFoto } from "@/app/lib/foto";
import EditorKaya from "@/components/editor/EditorKaya";
import BerkasTugas from "@/components/tugas/BerkasTugas";

const MODE_AI = [["GEMINI", "Gemini"], ["CLAUDE", "Claude"], ["QWEN", "Qwen"], ["DEEPSEEK", "DeepSeek"], ["OPENKEY", "OpenKey"]];

/**
 * Formulir buat/ubah pengumuman. pilihan = { sekolah, sasaran, tingkat, kelas, ekskul } dari server.
 * Setelah tersimpan formulir tetap terbuka agar lampiran bisa ditambahkan; onSimpan dipanggil saat ditutup.
 */
export default function FormPengumuman({ awal = null, draf = null, pilihan, operator = false, onTutup }) {
  const [p, setP] = useState(awal);
  // Beranda publik hanya untuk kepala sekolah/admin (operator tidak), dan hanya sasaran Semua warga sekolah
  const publikBoleh = Boolean(pilihan.sekolah) && !operator;
  const [f, setF] = useState(() => ({
    judul: awal?.judul || draf?.judul || "", isi: awal?.isi || draf?.isi || "", kategori: awal?.kategori || draf?.kategori || "UMUM",
    sasaran: awal?.sasaran || draf?.sasaran || pilihan.sasaran[0] || "SEMUA", target: (awal?.target || []).map(String),
    publik: Boolean(awal?.publik), sumber: awal?.sumber ?? draf?.sumber ?? null,
    disematkan: Boolean(awal?.disematkan), jadwal: awal ? awal.status === "TERJADWAL" : false,
    tayang: keInput(awal?.tayang_lokal), kedaluwarsa: keInput(awal?.kedaluwarsa_lokal), keterangan: "",
    perlu: Boolean(awal?.perlu_konfirmasi), pertanyaan: awal?.pertanyaan_konfirmasi || "", tenggat: keInput(awal?.tenggat_konfirmasi_lokal),
  }));
  const [sibuk, setSibuk] = useState(false);
  const [berubah, setBerubah] = useState(false);
  const [aiMode, setAiMode] = useState("GEMINI");
  const [aiSibuk, setAiSibuk] = useState(false);
  const [usul, setUsul] = useState(null); // hasil perapi AI, belum dipakai sebelum disetujui
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const ganti = (k) => (e) => ubah(k, e.target.type === "checkbox" ? e.target.checked : e.target.value);
  const centang = (v) => ubah("target", f.target.includes(v) ? f.target.filter((x) => x !== v) : [...f.target, v]);
  const butuhTarget = ["TINGKAT", "KELAS", "EKSKUL"].includes(f.sasaran);
  // Konfirmasi hanya untuk sasaran yang menyentuh portal (orang tua & siswa)
  const bolehKonfirmasi = ["SEMUA", "PORTAL", "TINGKAT", "KELAS", "EKSKUL"].includes(f.sasaran);
  const sudahTayang = p && p.status !== "TERJADWAL";

  const simpan = async () => {
    if (!f.judul.trim()) return Swal.fire("Judul belum diisi", "Tulis judul pengumuman.", "warning");
    if (butuhTarget && !f.target.length) return Swal.fire("Sasaran belum dipilih", "Pilih minimal satu tingkat, kelas, atau ekskul.", "warning");
    if (f.jadwal && !f.tayang) return Swal.fire("Waktu tayang belum diisi", "Isi tanggal dan jam tayang, atau pilih Tayang sekarang.", "warning");
    if (f.perlu && bolehKonfirmasi && !f.pertanyaan.trim()) return Swal.fire("Pertanyaan konfirmasi belum diisi", "Tulis pertanyaan yang harus dijawab orang tua, mis. \"Apakah Bapak/Ibu bisa hadir?\".", "warning");
    setSibuk(true);
    try {
      const badan = {
        judul: f.judul, isi: f.isi, kategori: f.kategori, sasaran: f.sasaran, target: butuhTarget ? f.target : [],
        disematkan: f.disematkan, tayang_mulai: f.jadwal ? dariInput(f.tayang) : (p ? p.tayang_lokal : null),
        kedaluwarsa: dariInput(f.kedaluwarsa), keterangan: f.keterangan || undefined,
        perlu_konfirmasi: f.perlu && bolehKonfirmasi, pertanyaan_konfirmasi: f.perlu && bolehKonfirmasi ? f.pertanyaan : null,
        tenggat_konfirmasi: f.perlu && bolehKonfirmasi ? dariInput(f.tenggat) : null,
        // Hanya dikirim bila berhak; tanpa kiriman, server mempertahankan status lama
        ...(publikBoleh ? { publik: f.publik && f.sasaran === "SEMUA" } : {}),
        // Asal (agenda Kaldik) hanya dikirim bila ada; tanpa kiriman, server mempertahankan asal lama
        ...(f.sumber?.id_agenda ? { sumber: { jenis: "KALDIK", id_agenda: f.sumber.id_agenda } } : {}),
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

  // Perapi AI: hanya judul & isi yang dikirim (server membuang HTML); usulan tidak menimpa isi sebelum disetujui
  const rapikanAi = async () => {
    if (!f.judul.trim()) return Swal.fire("Judul belum diisi", "Tulis judul dulu agar bisa dirapikan.", "warning");
    if (!f.isi.replace(/<[^>]*>/g, " ").trim()) return Swal.fire("Isi belum diisi", "Tulis isi pengumuman dulu.", "warning");
    setAiSibuk(true);
    try {
      const d = await panggilPengumuman(`/pengumuman/${p ? p.id : 0}/ai`, { method: "POST",
        body: JSON.stringify({ ai_mode: aiMode, judul: f.judul, isi: f.isi, kategori: f.kategori, sasaran: f.sasaran }) });
      setUsul(d.data);
    } catch (e) { Swal.fire("Gagal merapikan", e.message, "error"); } finally { setAiSibuk(false); }
  };
  const pakaiUsul = () => {
    ubah("judul", usul.judul.slice(0, 200));
    ubah("isi", usul.isi_html);
    setUsul(null);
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
              <div className="d-flex flex-wrap align-items-center gap-2 mt-2" data-ai-pengumuman>
                <select className="form-select form-select-sm w-auto" aria-label="Penyedia AI" value={aiMode} onChange={(e) => setAiMode(e.target.value)} disabled={aiSibuk}>
                  {MODE_AI.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={rapikanAi} disabled={aiSibuk} data-rapikan-ai>
                  {aiSibuk ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-stars me-1" aria-hidden="true"></i>}Rapikan dengan AI
                </button>
                <span className="small text-muted">Hanya judul dan isi yang dikirim ke AI, tanpa nama siswa atau orang tua.</span>
              </div>
              {usul && (
                <div className="border rounded p-2 mt-2 bg-light" role="region" aria-label="Usulan perapian AI" data-usul-ai>
                  <div className="small fw-semibold">Usulan judul</div>
                  <div className="mb-2">{usul.judul}</div>
                  <div className="small fw-semibold">Usulan isi</div>
                  <div className="small mb-2" style={{ whiteSpace: "pre-line" }}>{usul.isi}</div>
                  {usul.catatan?.length > 0 && (
                    <>
                      <div className="small fw-semibold">Catatan untuk Anda</div>
                      <ul className="small mb-2">{usul.catatan.map((c, i) => <li key={i}>{c}</li>)}</ul>
                    </>
                  )}
                  <div className="d-flex gap-2">
                    <button type="button" className="btn btn-sm btn-primary" onClick={pakaiUsul}>Pakai usulan</button>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setUsul(null)}>Tutup</button>
                  </div>
                  <div className="form-text">Belum tersimpan. Usulan baru berlaku setelah Anda menekan Pakai usulan lalu Simpan.</div>
                </div>
              )}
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
            {publikBoleh && f.sasaran === "SEMUA" && (
              <div className="form-check mb-2" data-publik-form>
                <input className="form-check-input" type="checkbox" id="pg-publik" checked={f.publik} onChange={ganti("publik")} />
                <label className="form-check-label" htmlFor="pg-publik">Tampilkan di beranda publik situs sekolah</label>
                <div className="form-text">Judul, tanggal, dan ringkasan isi tampil di halaman depan. Lampiran dan pertanyaan konfirmasi tidak ditampilkan.</div>
              </div>
            )}
            {bolehKonfirmasi && (
              <div className="border rounded p-2 mb-2" data-konfirmasi-form>
                <div className="form-check">
                  <input className="form-check-input" type="checkbox" id="pg-perlu" checked={f.perlu} onChange={ganti("perlu")} />
                  <label className="form-check-label" htmlFor="pg-perlu">Minta konfirmasi orang tua/siswa (Setuju / Tidak setuju)</label>
                </div>
                {f.perlu && (
                  <div className="mt-2">
                    <label className="form-label small fw-semibold" htmlFor="pg-tanya">Pertanyaan</label>
                    <input id="pg-tanya" className="form-control form-control-sm" maxLength={200} value={f.pertanyaan} onChange={ganti("pertanyaan")}
                      placeholder="mis. Apakah Bapak/Ibu bisa hadir pada Sabtu pagi?" />
                    <label className="form-label small fw-semibold mt-2" htmlFor="pg-tenggat-konf">Tenggat jawaban (opsional)</label>
                    <input id="pg-tenggat-konf" type="datetime-local" className="form-control form-control-sm" value={f.tenggat} onChange={ganti("tenggat")} />
                    <div className="form-text">Jawaban setelah tenggat tetap diterima, tetapi ditandai terlambat di rekap. Jawaban wajib beralasan bila tidak setuju.</div>
                  </div>
                )}
              </div>
            )}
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
