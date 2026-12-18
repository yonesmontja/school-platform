"use client";

import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { sisaWaktu, formatWaktu } from "@/app/lib/situsDemo";

const STATUS = {
  BELUM: ["secondary", "Belum diaktifkan", "Akun uji coba masih nonaktif. Tekan Aktifkan untuk membuat sandi."],
  SIAP: ["info", "Siap, menunggu login penguji", "Hitungan 7×24 jam dimulai saat akun penguji pertama kali masuk."],
  BERJALAN: ["success", "Sedang berjalan", "Penguji sudah masuk. Data uji coba dihapus otomatis saat waktunya habis."],
  SELESAI: ["dark", "Selesai", "Data uji coba sudah dihapus dan akun dinonaktifkan. Aktifkan lagi bila perlu uji coba baru."],
};
const waktu = (iso) => (iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "–");

function pesanUntukPenguji(url, sandi, jam) {
  const utama = sandi.find((s) => s.username === "catrina");
  const lain = sandi.filter((s) => s.username !== "catrina");
  return [
    "Ibu Catrina, berikut akses uji coba SAPrapor:",
    "",
    `Alamat: ${url}`,
    `Username: ${utama?.username}`,
    `Sandi: ${utama?.sandi}`,
    "",
    `Masa uji coba ${jam / 24 === 7 ? "7×24 jam" : `${jam} jam`} dimulai saat Ibu pertama kali masuk. Data di sana salinan data sekolah yang disamarkan (nama siswa, orang tua, dan guru adalah nama rekaan). Semua yang Ibu tambah atau ubah disimpan terpisah dan dihapus otomatis ketika masa uji coba berakhir; WhatsApp dan email tidak dikirim.`,
    "",
    "Akun contoh untuk melihat tampilan peran lain:",
    ...lain.map((s) => `- ${s.label}: ${s.username} / ${s.sandi}`),
    "",
    "Penjelasan rumus & SOP penilaian ada di menu Dokumen Teknis → tab Panduan Penilaian (Excel).",
  ].join("\n");
}

/** Kendali situs uji coba demo.saprapor.com (Admin, situs asli). */
export default function UjiCobaPage() {
  const [d, setD] = useState(null);
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState("");
  const [sandi, setSandi] = useState(null);
  const [jam, setJam] = useState(168);
  const [batasAi, setBatasAi] = useState(30);
  const [tambahJam, setTambahJam] = useState(24);
  const [kini, setKini] = useState(() => Date.now());

  const muat = useCallback(() => {
    minta("GET", "/uji-coba").then((r) => { setD(r.data); setGalat(""); }).catch((e) => setGalat(e.message));
  }, []);
  useEffect(() => { muat(); }, [muat]);
  useEffect(() => {
    const t = setInterval(() => { setKini(Date.now()); }, 30000);
    const m = setInterval(muat, 60000);
    return () => { clearInterval(t); clearInterval(m); };
  }, [muat]);

  const aktifkan = async () => {
    const ulang = d?.status && d.status !== "BELUM";
    const ok = await Swal.fire({
      icon: "warning", title: ulang ? "Mulai uji coba baru dari awal?" : "Aktifkan uji coba?",
      html: `Data situs uji coba dikembalikan ke salinan awal${ulang ? " (<b>semua perubahan penguji dihapus</b>)" : ""} dan sandi baru dibuat untuk semua akun uji coba.<br>Sandi hanya ditampilkan sekali.`,
      showCancelButton: true, confirmButtonText: ulang ? "Ya, mulai dari awal" : "Aktifkan", cancelButtonText: "Batal",
    });
    if (!ok.isConfirmed) return;
    setSibuk("aktifkan");
    try {
      const r = await minta("POST", "/uji-coba/aktifkan", { jam: Number(jam), batas_ai_harian: Number(batasAi) });
      setD(r.data);
      setSandi(r.sandi);
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
    finally { setSibuk(""); }
  };

  const perpanjang = async () => {
    setSibuk("perpanjang");
    try {
      const r = await minta("POST", "/uji-coba/perpanjang", { jam: Number(tambahJam), batas_ai_harian: Number(batasAi) });
      setD(r.data);
      Swal.fire({ icon: "success", title: r.message, timer: 1800, showConfirmButton: false });
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
    finally { setSibuk(""); }
  };

  const akhiri = async () => {
    const ok = await Swal.fire({
      icon: "warning", title: "Akhiri uji coba sekarang?", text: "Semua data yang diinput penguji dihapus dan akun uji coba dinonaktifkan.",
      showCancelButton: true, confirmButtonText: "Akhiri & hapus data", confirmButtonColor: "#d63939", cancelButtonText: "Batal",
    });
    if (!ok.isConfirmed) return;
    setSibuk("akhiri");
    try {
      const r = await minta("POST", "/uji-coba/akhiri");
      setD(r.data);
      setSandi(null);
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
    finally { setSibuk(""); }
  };

  const salin = (teks) => navigator.clipboard?.writeText(teks).then(() => Swal.fire({ icon: "success", title: "Disalin", timer: 1200, showConfirmButton: false }));

  if (galat) return <div className="alert alert-danger">{galat}</div>;
  if (!d) return <div className="text-body-secondary p-4"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;

  const [warna, label, ket] = STATUS[d.status] || ["secondary", "Belum disiapkan", "Situs uji coba belum disiapkan di server."];
  const sisa = d.berakhir_pada ? Math.max(0, (new Date(d.berakhir_pada).getTime() - kini) / 1000) : null;

  return (
    <div className="container-xl py-2">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h2 className="h4 mb-0"><i className="bi bi-flask me-2"></i>Uji Coba (Demo)</h2>
        <a href={d.url} target="_blank" rel="noreferrer" className="ms-2 small">{d.url} <i className="bi bi-box-arrow-up-right"></i></a>
      </div>
      <p className="text-body-secondary small mb-3">
        Situs terpisah untuk penguji dari luar sekolah: kode sama, tetapi basis data, berkas, dan kunci aplikasinya sendiri.
        Datanya salinan data sekolah yang disamarkan (nama rekaan; tanpa NISN, nomor WA, alamat, foto, tanda tangan, catatan BK/UKS).
        Semua yang diinput penguji dihapus otomatis 7×24 jam setelah akun penguji pertama kali masuk.
      </p>

      {!d.templat_ada && (
        <div className="alert alert-warning">
          <b>Templat data uji coba belum dibuat.</b> Jalankan sekali di server: <code>cd infra &amp;&amp; sh demo/siapkan-demo.sh</code>
          (menyalin & menyamarkan data terkini, lalu menyalakan situs uji coba).
        </div>
      )}

      {sandi && (
        <div className="card border-success mb-3" data-sandi-uji-coba>
          <div className="card-header bg-success-subtle fw-semibold"><i className="bi bi-key me-2"></i>Sandi akun uji coba — catat sekarang, tidak ditampilkan lagi</div>
          <div className="card-body">
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-3">
                <thead><tr><th>Peran</th><th>Username</th><th>Sandi</th></tr></thead>
                <tbody>
                  {sandi.map((s) => (
                    <tr key={s.username}>
                      <td>{s.label}</td><td><code>{s.username}</code></td><td><code data-sandi={s.username}>{s.sandi}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="form-label small fw-semibold">Pesan siap kirim untuk penguji</label>
            <textarea className="form-control form-control-sm font-monospace mb-2" rows={12} readOnly value={pesanUntukPenguji(d.url, sandi, d.jam_uji)} />
            <button type="button" className="btn btn-sm btn-outline-success" onClick={() => salin(pesanUntukPenguji(d.url, sandi, d.jam_uji))}>
              <i className="bi bi-clipboard me-1"></i>Salin pesan
            </button>
          </div>
        </div>
      )}

      <div className="row g-3">
        <div className="col-lg-7">
          <div className="card h-100">
            <div className="card-body">
              <div className="d-flex align-items-center gap-2 mb-2">
                <span className={`badge text-bg-${warna}`} data-status-uji-coba={d.status || ""}>{label}</span>
                {d.status === "BERJALAN" && sisa != null && <span className="fw-semibold">sisa {sisaWaktu(sisa)}</span>}
              </div>
              <p className="small text-body-secondary">{ket}</p>
              <dl className="row small mb-0">
                <dt className="col-5">Akun penguji</dt><dd className="col-7"><code>{d.akun_utama}</code> (Admin)</dd>
                <dt className="col-5">Diaktifkan</dt><dd className="col-7">{waktu(d.diaktifkan_pada)}</dd>
                <dt className="col-5">Login pertama penguji</dt><dd className="col-7">{waktu(d.mulai_pada)}</dd>
                <dt className="col-5">Data dihapus otomatis</dt><dd className="col-7">{d.berakhir_pada ? formatWaktu(d.berakhir_pada) : "–"}</dd>
                {d.selesai_pada && <><dt className="col-5">Selesai</dt><dd className="col-7">{waktu(d.selesai_pada)}</dd></>}
                <dt className="col-5">Perubahan data oleh akun uji</dt><dd className="col-7">{d.perubahan ?? "–"}{d.perubahan_terakhir ? ` (terakhir ${waktu(d.perubahan_terakhir)})` : ""}</dd>
                <dt className="col-5">Batas AI per hari</dt><dd className="col-7">{d.batas_ai_harian} permintaan</dd>
                <dt className="col-5">Templat data dibuat</dt><dd className="col-7">{waktu(d.templat_dibuat)}</dd>
              </dl>
            </div>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="card h-100">
            <div className="card-body d-flex flex-column gap-3">
              <div>
                <div className="fw-semibold mb-2">{d.status && d.status !== "BELUM" ? "Mulai uji coba baru" : "Aktifkan uji coba"}</div>
                <div className="row g-2 mb-2">
                  <div className="col-6">
                    <label className="form-label small mb-1">Lama (jam)</label>
                    <input type="number" min={1} max={720} className="form-control form-control-sm" value={jam} onChange={(e) => setJam(e.target.value)} />
                  </div>
                  <div className="col-6">
                    <label className="form-label small mb-1">Batas AI / hari</label>
                    <input type="number" min={0} max={500} className="form-control form-control-sm" value={batasAi} onChange={(e) => setBatasAi(e.target.value)} />
                  </div>
                </div>
                <button type="button" className="btn btn-primary btn-sm w-100" disabled={!d.templat_ada || !!sibuk} onClick={aktifkan} data-aktifkan-uji-coba>
                  {sibuk === "aktifkan" ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-play-circle me-1"></i>}
                  {d.status && d.status !== "BELUM" ? "Ulang dari awal & buat sandi baru" : "Aktifkan & buat sandi"}
                </button>
              </div>
              {d.status === "BERJALAN" && (
                <div>
                  <div className="fw-semibold mb-2">Perpanjang</div>
                  <div className="input-group input-group-sm">
                    <input type="number" min={1} max={336} className="form-control" value={tambahJam} onChange={(e) => setTambahJam(e.target.value)} />
                    <span className="input-group-text">jam</span>
                    <button type="button" className="btn btn-outline-primary" disabled={!!sibuk} onClick={perpanjang}>Perpanjang</button>
                  </div>
                </div>
              )}
              {(d.status === "SIAP" || d.status === "BERJALAN") && (
                <button type="button" className="btn btn-outline-danger btn-sm mt-auto" disabled={!!sibuk} onClick={akhiri}>
                  <i className="bi bi-stop-circle me-1"></i>Akhiri sekarang & hapus data uji coba
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
