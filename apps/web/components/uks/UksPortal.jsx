"use client";
import { useEffect, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { gagal, tgl, toast } from "@/app/dashboard/administrasi/bantu";

const WARNA_HASIL = { KEMBALI: "success", ISTIRAHAT: "info", PULANG: "warning", RUJUK: "danger" };
const KOSONG = { golongan_darah: "", alergi: "", kondisi: "", obat_rutin: "", darurat_nama: "", darurat_hubungan: "", darurat_wa: "", izin_obat: false };

/** Portal tab Kesehatan: profil kesehatan & izin obat (diisi orang tua, diperiksa petugas UKS) dan kunjungan UKS ananda. */
export default function UksPortal({ idSiswa }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);
  const [ubah, setUbah] = useState(false);
  const [form, setForm] = useState(KOSONG);
  const [simpan, setSimpan] = useState(false);

  useEffect(() => {
    if (!idSiswa) return;
    setData(null);
    minta("GET", `/portal/uks?id_siswa=${encodeURIComponent(idSiswa)}`).then((d) => { setData(d.data); setGalat(null); }).catch((e) => setGalat(e.message));
  }, [idSiswa]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat data kesehatan…</div>;
  const p = data.profil;
  const gol = Object.fromEntries(data.golongan.map((g) => [g.kode, g.nama]));
  const mulaiUbah = () => { setForm({ ...KOSONG, ...Object.fromEntries(Object.keys(KOSONG).map((k) => [k, p?.[k] ?? KOSONG[k]])) }); setUbah(true); };
  const kirim = (e) => {
    e.preventDefault();
    setSimpan(true);
    minta("POST", "/portal/uks/profil", { id_siswa: idSiswa, ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() || null : v])) })
      .then((r) => { toast(r.message); setData(r.data); setUbah(false); }).catch(gagal).finally(() => setSimpan(false));
  };
  const isian = (k, n, extra = {}) => (
    <div className={extra.col || "col-12"}>
      <label className="form-label small mb-1" htmlFor={`kes-${k}`}>{n}</label>
      {extra.area ? <textarea id={`kes-${k}`} className="form-control form-control-sm" rows={2} maxLength={1000} value={form[k]} placeholder={extra.ph} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
        : <input id={`kes-${k}`} className="form-control form-control-sm" maxLength={extra.max || 150} value={form[k]} placeholder={extra.ph} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />}
    </div>
  );

  return (
    <div data-portal-uks>
      <div className="card shadow-sm border-0 mb-3"><div className="card-body">
        <div className="d-flex flex-wrap gap-2 align-items-start mb-2">
          <h5 className="h6 fw-bold me-auto mb-0"><i className="bi bi-clipboard2-heart text-danger me-1"></i>Profil kesehatan</h5>
          {p && <span className={`badge text-bg-${p.status === "DIPERIKSA" ? "success" : "warning"}`} data-status-profil>{p.status === "DIPERIKSA" ? "Sudah diperiksa petugas UKS" : "Menunggu diperiksa"}</span>}
          {data.boleh_ubah && !ubah && <button type="button" className="btn btn-sm btn-outline-primary" onClick={mulaiUbah} data-ubah-profil>{p ? "Perbarui" : "Isi profil"}</button>}
        </div>
        {ubah ? (
          <form onSubmit={kirim} data-form-kesehatan>
            <div className="row g-2">
              <div className="col-sm-4"><label className="form-label small mb-1" htmlFor="kes-gol">Golongan darah</label>
                <select id="kes-gol" className="form-select form-select-sm" value={form.golongan_darah || ""} onChange={(e) => setForm({ ...form, golongan_darah: e.target.value })}>
                  <option value="">-</option>{data.golongan.map((g) => <option key={g.kode} value={g.kode}>{g.nama}</option>)}</select></div>
              {isian("alergi", "Alergi (makanan, obat, lainnya)", { area: true, ph: "Kosongkan bila tidak ada" })}
              {isian("kondisi", "Kondisi yang perlu diperhatikan sekolah", { area: true, ph: "mis. asma, epilepsi, mudah mimisan" })}
              {isian("obat_rutin", "Obat rutin", { max: 1000 })}
              {isian("darurat_nama", "Kontak darurat", { col: "col-sm-5" })}
              {isian("darurat_hubungan", "Hubungan", { col: "col-sm-3", max: 60, ph: "mis. Ibu" })}
              {isian("darurat_wa", "No. WhatsApp", { col: "col-sm-4", max: 30 })}
              <div className="col-12"><div className="form-check">
                <input className="form-check-input" type="checkbox" id="kes-izin" checked={!!form.izin_obat} onChange={(e) => setForm({ ...form, izin_obat: e.target.checked })} />
                <label className="form-check-label small" htmlFor="kes-izin">Saya mengizinkan petugas UKS memberikan <b>obat umum</b> (mis. parasetamol, obat maag, minyak kayu putih, obat luka) bila ananda sakit di sekolah. Tanpa izin ini, sekolah menghubungi saya dulu.</label>
              </div></div>
            </div>
            <div className="d-flex gap-2 mt-2">
              <button type="submit" className="btn btn-sm btn-primary" disabled={simpan} data-simpan-kesehatan>Simpan</button>
              <button type="button" className="btn btn-sm btn-link" onClick={() => setUbah(false)}>Batal</button>
            </div>
          </form>
        ) : !p ? (
          <div className="small text-muted">Belum diisi. Mohon isi alergi, kondisi yang perlu diperhatikan, kontak darurat, dan izin obat umum agar sekolah dapat menolong ananda dengan tepat.</div>
        ) : (
          <div className="row g-2 small">
            <div className="col-sm-4"><div className="text-muted">Golongan darah</div>{gol[p.golongan_darah] || "-"}</div>
            <div className="col-sm-8"><div className="text-muted">Izin obat umum</div>{p.izin_obat ? <span className="text-success"><i className="bi bi-check2-circle me-1"></i>Diizinkan</span> : "Belum diizinkan (sekolah menghubungi Anda dulu)"}</div>
            <div className="col-sm-6"><div className="text-muted">Alergi</div>{p.alergi || "-"}</div>
            <div className="col-sm-6"><div className="text-muted">Perlu diperhatikan</div>{p.kondisi || "-"}</div>
            <div className="col-sm-6"><div className="text-muted">Obat rutin</div>{p.obat_rutin || "-"}</div>
            <div className="col-sm-6"><div className="text-muted">Kontak darurat</div>{[p.darurat_nama, p.darurat_hubungan && `(${p.darurat_hubungan})`, p.darurat_wa].filter(Boolean).join(" ") || "-"}</div>
          </div>
        )}
      </div></div>

      {data.pemeriksaan?.length > 0 && (
        <div className="card shadow-sm border-0 mb-3" data-pemeriksaan-portal><div className="card-body">
          <h5 className="h6 fw-bold"><i className="bi bi-rulers text-primary me-1"></i>Pemeriksaan kesehatan berkala</h5>
          <div className="table-responsive"><table className="table table-sm mb-1">
            <thead><tr><th>Semester</th><th>Tanggal</th><th className="text-end">Tinggi</th><th className="text-end">Berat</th><th>Status gizi</th><th>Mata</th><th>Telinga</th><th>Gigi</th><th>Kuku & rambut</th></tr></thead>
            <tbody>{data.pemeriksaan.map((p) => (
              <tr key={p.id}><td className="small">{p.periode}</td><td className="small">{tgl(p.tanggal)}</td><td className="text-end">{p.tinggi_cm ? `${p.tinggi_cm} cm` : "-"}</td><td className="text-end">{p.berat_kg ? `${p.berat_kg} kg` : "-"}</td>
                <td>{p.status_gizi ? <span className={`badge text-bg-${p.status_gizi === "BAIK" ? "success" : ["KURANG", "LEBIH"].includes(p.status_gizi) ? "warning" : "danger"}`}>{data.status_gizi[p.status_gizi]}</span> : "-"}</td>
                {["mata", "telinga", "gigi", "kebersihan"].map((k) => <td key={k} className="small">{p[k] === "PERLU" ? <span className="text-warning-emphasis">Perlu perhatian</span> : p[k] === "BAIK" ? "Baik" : "-"}</td>)}</tr>
            ))}</tbody></table></div>
          {data.pemeriksaan.filter((p) => p.tindak_lanjut).slice(0, 2).map((p) => <div key={p.id} className="small p-2 rounded bg-body-tertiary mb-1"><i className="bi bi-chat-quote me-1"></i><b>Saran sekolah ({p.periode}):</b> {p.tindak_lanjut}</div>)}
          <div className="small text-muted">Status gizi menurut IMT/U (WHO 2007, kategori Kemenkes) untuk mendampingi tumbuh kembang ananda, bukan penilaian.</div>
        </div></div>
      )}

      <h5 className="h6 fw-bold"><i className="bi bi-heart-pulse text-danger me-1"></i>Kunjungan UKS sejak {tgl(data.mulai)}</h5>
      {!data.kunjungan.length ? (
        <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4">Ananda belum pernah ke UKS pada periode ini.</div></div>
      ) : (
        <div className="list-group shadow-sm" data-daftar-uks-portal>
          {data.kunjungan.map((k) => (
            <div key={k.id} className="list-group-item">
              <div className="d-flex gap-2 align-items-start">
                <div className="me-auto">
                  <div className="fw-semibold">{data.keluhan[k.keluhan_kategori]}: {k.keluhan}</div>
                  <div className="small text-muted">{tgl(k.tanggal)} pukul {k.jam}{k.suhu ? ` · suhu ${k.suhu} °C` : ""}{k.nama_pencatat ? ` · dicatat ${k.nama_pencatat}` : ""}</div>
                  {k.tindakan && <div className="small">Penanganan: {k.tindakan}</div>}
                  {k.obat && <div className="small"><i className="bi bi-capsule me-1"></i>Obat: {k.obat}</div>}
                  {k.dijemput && <div className="small">Dijemput: {k.dijemput}</div>}
                </div>
                <span className={`badge text-bg-${WARNA_HASIL[k.hasil]}`}>{data.hasil[k.hasil]}{k.hasil === "RUJUK" && k.rujukan ? `: ${k.rujukan}` : ""}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="small text-muted mt-2">Rincian profil hanya dibaca petugas UKS dan wali kelas; guru yang menolong ananda melihat catatan alergi dan kondisi yang perlu diperhatikan. Tidak masuk nilai rapor.</div>
    </div>
  );
}
