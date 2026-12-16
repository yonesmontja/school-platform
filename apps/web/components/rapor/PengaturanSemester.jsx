"use client";
// Pengaturan rapor resmi per semester (tanggal rapor, kalkulasi akademik, bobot STNKM, tampilan kokurikuler).
// Semua orang yang membuka Pusat Rapor melihatnya sebagai keterangan; hanya kepala sekolah & admin yang menetapkan/mengubah,
// selama semester belum dikunci dan paling lambat akhir bulan terakhir semester (aturan di server).
import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { API_URL } from "@/app/lib/config";
import { DIMENSI, MODE_KALKULASI, TAMPILAN_KOKURIKULER, tanggalPanjang } from "@/components/rapor/raporDokumen";

export const TAMPILAN_SEMESTER = [...TAMPILAN_KOKURIKULER, { value: "tidak", label: "Tidak dipakai (rapor tanpa kokurikuler)" }];
const BOBOT_BAWAAN = { S: 1, T: 1, N: 1, K: 1, M: 1 };

const waktu = (iso) => (iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function PengaturanSemester({ idPeriode, pengaturan, bolehUbah, onTersimpan }) {
  const [buka, setBuka] = useState(false);
  const [form, setForm] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  useEffect(() => { setBuka(false); }, [idPeriode]);

  if (!pengaturan) return null;
  const p = pengaturan;
  const mode = MODE_KALKULASI.find((m) => m.value === p.mode_kalkulasi);
  const tampilan = TAMPILAN_SEMESTER.find((t) => t.value === p.tampilan_kokurikuler);
  const bisaAtur = bolehUbah && !p.tertutup;

  const mulai = () => {
    setForm({ tanggal_rapor: p.tanggal_rapor || "", mode_kalkulasi: p.mode_kalkulasi, bobot: { ...BOBOT_BAWAAN, ...(p.bobot || {}) }, tampilan_kokurikuler: p.tampilan_kokurikuler, nomor_sk: p.nomor_sk || "", tampilkan_pbpm: p.tampilkan_pbpm !== false, alasan: "" });
    setBuka(true);
  };
  const simpan = async () => {
    if (!form.tanggal_rapor) return Swal.fire("Tanggal rapor", "Isi tanggal rapor semester ini.", "warning");
    setSibuk(true);
    try {
      const res = await fetch(`${API_URL}/rapor/pengaturan/${idPeriode}`, {
        method: "PUT",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: JSON.stringify({ ...form, bobot: form.mode_kalkulasi === "3" ? form.bobot : null }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j.errors && Object.values(j.errors)[0]?.[0]) || j.message || "Gagal menyimpan pengaturan rapor.");
      setBuka(false);
      onTersimpan?.(j.data);
      Swal.fire({ icon: "success", title: "Tersimpan", text: j.message, timer: j.message?.includes("terbit") ? undefined : 2500 });
    } catch (e) {
      Swal.fire("Gagal menyimpan", e.message, "error");
    } finally { setSibuk(false); }
  };

  return (
    <div className="border rounded p-2 bg-body-tertiary" data-pengaturan-semester>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <span className="fw-semibold small"><i className="bi bi-shield-lock me-1" aria-hidden="true"></i>Pengaturan rapor resmi semester ini</span>
        {!p.tersimpan && <span className="badge text-bg-warning" data-belum-ditetapkan>Belum ditetapkan</span>}
        {p.tertutup && <span className="badge text-bg-secondary">Tetap</span>}
        <span className="ms-auto"></span>
        {bisaAtur && !buka && (
          <button type="button" className="btn btn-sm btn-outline-primary" data-atur-pengaturan onClick={mulai}>
            <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>{p.tersimpan ? "Ubah" : "Tetapkan"}
          </button>
        )}
      </div>

      {!buka ? (
        <>
          <div className="row g-2 small">
            <div className="col-12 col-md-3"><div className="text-muted">Tanggal rapor</div><div className="fw-semibold" data-tanggal-rapor>{p.tanggal_rapor ? tanggalPanjang(p.tanggal_rapor) : "Belum ditetapkan"}</div></div>
            <div className="col-12 col-md-4"><div className="text-muted">Kalkulasi akademik</div><div className="fw-semibold">{mode?.label}</div><div className="text-muted" style={{ fontSize: ".75rem" }}>{mode?.info}</div></div>
            <div className="col-12 col-md-5"><div className="text-muted">Tampilan kokurikuler</div><div className="fw-semibold">{tampilan?.label}</div></div>
            <div className="col-12 col-md-7"><div className="text-muted">Perjalanan Tema PBPM</div><div className="fw-semibold" data-tampilkan-pbpm>{p.tampilkan_pbpm !== false ? "Ditampilkan sesudah capaian akademik (satu halaman per tema)" : "Tidak ditampilkan di rapor"}</div></div>
            <div className="col-12"><div className="text-muted">Nomor SK Kepala Sekolah</div><div className="fw-semibold" data-nomor-sk>{p.nomor_sk || <span className="text-muted fw-normal">Belum diisi (kaki halaman rapor tanpa nomor SK)</span>}</div></div>
            {p.mode_kalkulasi === "3" && p.bobot && (
              <div className="col-12"><span className="text-muted">Bobot: </span>{DIMENSI.map((d) => <span key={d.key} className="badge text-bg-light border me-1">{d.label} {p.bobot[d.key]}</span>)}</div>
            )}
          </div>
          <div className="text-muted mt-2" style={{ fontSize: ".75rem" }}>
            {p.tersimpan
              ? <>Ditetapkan {p.ditetapkan_oleh ? `oleh ${p.ditetapkan_oleh}` : ""} {waktu(p.tanggal_ditetapkan_pada)}{p.diubah_oleh && p.diubah_pada !== p.tanggal_ditetapkan_pada ? ` · terakhir diubah ${p.diubah_oleh}, ${waktu(p.diubah_pada)}` : ""}. </>
              : <>Kalkulasi dan kokurikuler di atas adalah draf dari semester sebelumnya. Rapor resmi bisa diterbitkan setelah kepala sekolah atau admin menetapkan tanggal rapor. </>}
            {p.tertutup ? p.tertutup : p.batas_ubah ? `Kepala sekolah atau admin masih bisa mengubahnya sampai ${tanggalPanjang(p.batas_ubah)}.` : ""}
            {!bolehUbah && " Pengaturan ini ditetapkan kepala sekolah atau admin."}
          </div>
        </>
      ) : (
        <div className="row g-2">
          <div className="col-12 col-md-3">
            <label className="form-label small mb-0" htmlFor="aturTanggal">Tanggal rapor</label>
            <input id="aturTanggal" type="date" className="form-control form-control-sm" value={form.tanggal_rapor} max={p.batas_ubah || undefined}
              onChange={(e) => setForm((f) => ({ ...f, tanggal_rapor: e.target.value }))} />
          </div>
          <div className="col-12 col-md-4">
            <label className="form-label small mb-0" htmlFor="aturMode">Kalkulasi akademik</label>
            <select id="aturMode" className="form-select form-select-sm" value={form.mode_kalkulasi} onChange={(e) => setForm((f) => ({ ...f, mode_kalkulasi: e.target.value }))}>
              {MODE_KALKULASI.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div className="col-12 col-md-5">
            <label className="form-label small mb-0" htmlFor="aturKoku">Tampilan kokurikuler</label>
            <select id="aturKoku" className="form-select form-select-sm" value={form.tampilan_kokurikuler} onChange={(e) => setForm((f) => ({ ...f, tampilan_kokurikuler: e.target.value }))}>
              {TAMPILAN_SEMESTER.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="col-12">
            <div className="form-check form-switch small">
              <input id="aturPbpm" type="checkbox" className="form-check-input" checked={form.tampilkan_pbpm} onChange={(e) => setForm((f) => ({ ...f, tampilkan_pbpm: e.target.checked }))} />
              <label className="form-check-label" htmlFor="aturPbpm">Tampilkan halaman <b>Perjalanan Tema PBPM</b> (realita, imajinasi, makna, produk anak tanpa peringkat) di rapor sekolah</label>
            </div>
          </div>
          <div className="col-12">
            <label className="form-label small mb-0" htmlFor="aturSk">Nomor SK Kepala Sekolah tentang rapor semester ini</label>
            <input id="aturSk" className="form-control form-control-sm" maxLength={100} value={form.nomor_sk} onChange={(e) => setForm((f) => ({ ...f, nomor_sk: e.target.value }))}
              placeholder="mis. 421.2/015/SAP/XII/2026" />
            <div className="form-text small">Dicetak di kaki setiap halaman rapor (kecuali sampul) dan dibekukan saat rapor diterbitkan atau disahkan. Mengisi nomor yang masih kosong tidak perlu alasan.</div>
          </div>
          {form.mode_kalkulasi === "3" && (
            <div className="col-12 d-flex flex-wrap gap-2">
              {DIMENSI.map((d) => (
                <div key={d.key} className="input-group input-group-sm" style={{ width: 130 }}>
                  <span className={`input-group-text fw-bold text-${d.color}`}>{d.label}</span>
                  <input type="number" className="form-control" min="0" max="1" step="0.1" value={form.bobot[d.key]} aria-label={`Bobot ${d.label}`}
                    onChange={(e) => setForm((f) => ({ ...f, bobot: { ...f.bobot, [d.key]: Math.min(1, Math.max(0, parseFloat(e.target.value) || 0)) } }))} />
                </div>
              ))}
            </div>
          )}
          {p.tersimpan && (
            <div className="col-12">
              <label className="form-label small mb-0" htmlFor="aturAlasan">Alasan perubahan (tercatat di Log Aktivitas)</label>
              <input id="aturAlasan" className="form-control form-control-sm" maxLength={500} value={form.alasan} onChange={(e) => setForm((f) => ({ ...f, alasan: e.target.value }))}
                placeholder="mis. jadwal pembagian rapor dimundurkan rapat dewan guru" />
            </div>
          )}
          <div className="col-12 small text-muted">
            {p.batas_ubah && <>Tanggal rapor paling lambat {tanggalPanjang(p.batas_ubah)}. </>}
            Rapor yang sudah terbit akan bertanda berubah bila pengaturan diubah, lalu perlu diterbitkan ulang wali kelas.
          </div>
          <div className="col-12 d-flex gap-2">
            <button type="button" className="btn btn-sm btn-primary" disabled={sibuk} onClick={simpan} data-simpan-pengaturan>
              {sibuk && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Simpan pengaturan
            </button>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={sibuk} onClick={() => setBuka(false)}>Batal</button>
          </div>
        </div>
      )}
    </div>
  );
}
