"use client";
import { useState } from "react";
import Swal from "sweetalert2";
import { kabariBerubah, panggilPengumuman, teksWaktu } from "@/app/lib/pengumuman";

/**
 * Konfirmasi Setuju/Tidak untuk satu pengumuman (Tahap B), dijawab di portal orang tua/siswa.
 * Bisa untuk beberapa anak sekaligus: tiap anak dijawab sendiri. Tidak setuju wajib beralasan.
 * Jawaban terakhir berlaku, jadi yang sudah menjawab masih bisa mengubah.
 */
export default function KonfirmasiPengumuman({ id, konfirmasi, onBerubah }) {
  const [siswa, setSiswa] = useState(() => konfirmasi?.siswa || []);
  const [pilih, setPilih] = useState(null); // { id_siswa, nama_siswa, jawaban }
  const [alasan, setAlasan] = useState("");
  const [simpan, setSimpan] = useState(false);

  if (!konfirmasi || siswa.length === 0) return null;
  const belum = siswa.filter((s) => !s.jawaban).length;

  const buka = (s, jawaban) => { setPilih({ id_siswa: s.id_siswa, nama_siswa: s.nama_siswa, jawaban }); setAlasan(""); };

  const kirim = async () => {
    if (pilih.jawaban === "TIDAK" && !alasan.trim()) { Swal.fire("Alasan diperlukan", "Tuliskan alasan bila tidak setuju.", "warning"); return; }
    setSimpan(true);
    try {
      await panggilPengumuman(`/pengumuman/${id}/konfirmasi`, {
        method: "POST",
        body: JSON.stringify({ id_siswa: pilih.id_siswa, jawaban: pilih.jawaban, alasan: pilih.jawaban === "TIDAK" ? alasan.trim() : null }),
      });
      setSiswa((lama) => lama.map((s) => (s.id_siswa === pilih.id_siswa
        ? { ...s, jawaban: { id_siswa: s.id_siswa, jawaban: pilih.jawaban, alasan: pilih.jawaban === "TIDAK" ? alasan.trim() : null, dijawab_pada: new Date().toISOString() } }
        : s)));
      setPilih(null);
      Swal.fire({ toast: true, position: "top", icon: "success", title: pilih.jawaban === "SETUJU" ? "Konfirmasi tersimpan: setuju." : "Konfirmasi tersimpan: tidak setuju.", showConfirmButton: false, timer: 2200 });
      kabariBerubah();
      onBerubah?.();
    } catch (e) { Swal.fire("Gagal menyimpan", e.message, "error"); }
    finally { setSimpan(false); }
  };

  return (
    <div className={`alert ${konfirmasi.tutup ? "alert-secondary" : "alert-warning"} border mt-3 mb-0`} data-konfirmasi-pengumuman>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <i className="bi bi-patch-question fs-5" aria-hidden="true"></i>
        <div className="fw-semibold me-auto">{konfirmasi.pertanyaan}</div>
        {konfirmasi.tenggat_lokal && <span className="badge bg-light text-dark border">Tenggat {teksWaktu(konfirmasi.tenggat_lokal)}</span>}
      </div>
      {konfirmasi.tutup && <div className="small mt-1">Tenggat sudah lewat; jawaban masih diterima tetapi ditandai terlambat.</div>}
      {belum > 0 && <div className="small mt-1">{belum} anak belum dijawab. Mohon konfirmasi kehadiran/kesediaan Anda.</div>}

      <div className="d-flex flex-column gap-2 mt-3">
        {siswa.map((s) => (
          <div key={s.id_siswa} className="bg-body border rounded p-2" data-konfirmasi-siswa={s.nama_siswa}>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <span className="fw-semibold">{s.nama_siswa}</span>
              <span className="small text-muted">{s.nama_kelas}</span>
              {s.jawaban && (
                <span className={`badge ${s.jawaban.jawaban === "SETUJU" ? "bg-success" : "bg-danger"} ms-auto`} data-jawaban={s.jawaban.jawaban}>
                  {s.jawaban.jawaban === "SETUJU" ? "Setuju" : "Tidak setuju"}
                </span>
              )}
              {!s.jawaban && <span className="badge bg-secondary ms-auto">Belum dijawab</span>}
            </div>
            {s.jawaban?.alasan && <div className="small text-muted mt-1">Alasan: {s.jawaban.alasan}</div>}
            {s.jawaban?.dijawab_pada && <div className="small text-muted">Dijawab {new Date(s.jawaban.dijawab_pada).toLocaleString("id-ID")}</div>}

            {pilih?.id_siswa === s.id_siswa ? (
              <div className="mt-2">
                {pilih.jawaban === "TIDAK" && (
                  <div className="mb-2">
                    <label className="form-label small mb-1" htmlFor={`alasan-${s.id_siswa}`}>Alasan tidak setuju</label>
                    <textarea id={`alasan-${s.id_siswa}`} className="form-control form-control-sm" rows={2} maxLength={500}
                      placeholder="Contoh: ada acara keluarga pada tanggal itu" value={alasan} onChange={(e) => setAlasan(e.target.value)} />
                  </div>
                )}
                <div className="d-flex gap-2">
                  <button type="button" className={`btn btn-sm ${pilih.jawaban === "SETUJU" ? "btn-success" : "btn-danger"}`} onClick={kirim} disabled={simpan} data-kirim-konfirmasi>
                    {simpan ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : null}
                    Kirim {pilih.jawaban === "SETUJU" ? "Setuju" : "Tidak setuju"}
                  </button>
                  <button type="button" className="btn btn-sm btn-light border" onClick={() => setPilih(null)}>Batal</button>
                </div>
              </div>
            ) : (
              <div className="d-flex gap-2 mt-2">
                <button type="button" className="btn btn-sm btn-success" onClick={() => buka(s, "SETUJU")} data-konfirmasi-setuju>Setuju</button>
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => buka(s, "TIDAK")} data-konfirmasi-tidak>Tidak setuju</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
