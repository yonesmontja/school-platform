"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { PERAN_PEMBUAT, STATUS, kabariBerubah, panggilPengumuman, teksWaktu } from "@/app/lib/pengumuman";
import { useAkses } from "@/app/lib/akses";
import DaftarPengumuman, { BadgeKategori, DetailPengumuman } from "@/components/pengumuman/DaftarPengumuman";
import FormPengumuman from "@/components/pengumuman/FormPengumuman";
import RekapDibaca from "@/components/pengumuman/RekapDibaca";
import RekapKonfirmasi from "@/components/pengumuman/RekapKonfirmasi";
import KabariWa from "@/components/pengumuman/KabariWa";
import Pengisi from "@/components/dashboard/Pengisi";

/** Pengumuman: "Untuk saya" (semua staf & operator) dan "Kelola" (pembuat pengumuman, kepala sekolah, admin, peninjau). */
export default function PengumumanPage() {
  const { role } = useAkses();
  const [idBuka, setIdBuka] = useState(null);
  const [tab, setTab] = useState("saya");
  const [kelola, setKelola] = useState(null); // respons ?kelola=1
  const [form, setForm] = useState(null); // null | {} (baru) | pengumuman
  const [rekap, setRekap] = useState(null);
  const [rekapKonf, setRekapKonf] = useState(null);
  const [kabari, setKabari] = useState(null);
  const [lihat, setLihat] = useState(null);
  const [segar, setSegar] = useState(0);

  useEffect(() => {
    const baca = () => setIdBuka(new URLSearchParams(window.location.search).get("id"));
    baca();
    window.addEventListener("popstate", baca);
    return () => window.removeEventListener("popstate", baca);
  }, []);

  const muatKelola = useCallback(() => {
    panggilPengumuman("/pengumuman?kelola=1").then(setKelola).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);
  useEffect(() => { muatKelola(); }, [muatKelola]);
  // Draf dari agenda Kaldik ("Buat pengumuman" di Kaldik): dibuka sebagai formulir baru sekali, lalu dihapus
  useEffect(() => {
    if (!kelola?.pilihan || !kelola?.boleh_buat) return;
    const simpan = sessionStorage.getItem("pengumuman-draf");
    if (!simpan) return;
    sessionStorage.removeItem("pengumuman-draf");
    try { setForm({ draf: JSON.parse(simpan) }); } catch { /* draf rusak diabaikan */ }
  }, [kelola]);

  const bolehKelola = kelola && (kelola.boleh_buat || kelola.boleh_lihat_semua);

  const aksi = async (p, jenis) => {
    try {
      if (jenis === "hapus") {
        const ok = await Swal.fire({ title: "Hapus pengumuman ini?", text: "Pengumuman, lampiran, dan tanda dibacanya ikut terhapus. Pilih Arsipkan bila hanya ingin berhenti menayangkan.", icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
        if (!ok.isConfirmed) return;
        await panggilPengumuman(`/pengumuman/${p.id}`, { method: "DELETE" });
      } else if (jenis === "arsip") {
        await panggilPengumuman(`/pengumuman/${p.id}/arsip`, { method: "PUT", body: JSON.stringify({ arsip: p.status !== "ARSIP" }) });
      } else if (jenis === "sematkan") {
        await panggilPengumuman(`/pengumuman/${p.id}/sematkan`, { method: "PUT", body: JSON.stringify({ disematkan: !p.disematkan }) });
      }
      muatKelola(); setSegar((x) => x + 1); kabariBerubah();
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  return (
    <div className="container-fluid py-3" data-halaman-pengumuman>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h1 className="h4 mb-0"><i className="bi bi-megaphone me-2" aria-hidden="true"></i>Pengumuman</h1>
          <div className="small text-body-secondary">Pengumuman sekolah, kelas, dan ekskul untuk guru, staf, orang tua, dan siswa.</div>
        </div>
        {kelola?.boleh_buat && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({})} data-buat-pengumuman><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Buat pengumuman</button>}
      </div>

      {bolehKelola && (
        <ul className="nav nav-tabs mb-3" role="tablist">
          {[["saya", "Untuk saya"], ["kelola", kelola.boleh_lihat_semua ? "Kelola semua" : "Buatan saya"]].map(([k, l]) => (
            <li key={k} className="nav-item" role="presentation"><button type="button" role="tab" aria-selected={tab === k} className={`nav-link ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}</button></li>
          ))}
        </ul>
      )}

      {tab === "saya" || !bolehKelola ? <DaftarPengumuman idBuka={idBuka} onRekap={setRekap} segar={segar} /> : (
        !kelola.data.length ? (
          <div className="text-center text-body-secondary py-5 border rounded">
            <i className="bi bi-megaphone fs-1 d-block mb-2" aria-hidden="true"></i>Belum ada pengumuman.{kelola.boleh_buat ? " Tekan Buat pengumuman." : ""}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover align-middle" data-tabel-pengumuman>
              <thead className="table-light"><tr><th>Judul</th><th>Sasaran</th><th>Tayang</th><th>Status</th><th className="text-center">Dibaca</th><th className="text-center">Konfirmasi</th><th></th></tr></thead>
              <tbody>
                {kelola.data.map((p) => (
                  <tr key={p.id} data-baris-pengumuman={p.judul}>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        {p.disematkan && <i className="bi bi-pin-angle-fill text-danger" title="Disematkan" aria-label="Disematkan"></i>}
                        <a href={`/dashboard/pengumuman?id=${p.id}`} onClick={(e) => { e.preventDefault(); setLihat(p.id); }} className="fw-semibold text-decoration-none">{p.judul}</a>
                      </div>
                      <div className="small d-flex flex-wrap gap-2 align-items-center mt-1">
                        <BadgeKategori kategori={p.kategori} />
                        <Pengisi pengisi={p.nama_pembuat} sebaris />
                        {p.peran_pembuat && <span className="text-muted">({PERAN_PEMBUAT[p.peran_pembuat]})</span>}
                        {p.diperbarui_pada && <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">Diperbarui</span>}
                      </div>
                    </td>
                    <td className="small">{p.sasaran_teks}</td>
                    <td className="small text-nowrap">{teksWaktu(p.tayang_lokal)}{p.kedaluwarsa_lokal && <div className="text-muted">s.d. {teksWaktu(p.kedaluwarsa_lokal)}</div>}</td>
                    <td><span className={`badge bg-${STATUS[p.status]?.warna}`}>{STATUS[p.status]?.label}</span></td>
                    <td className="text-center">
                      {p.boleh_rekap ? <button type="button" className="btn btn-sm btn-link" onClick={() => setRekap(p)} data-buka-rekap={p.judul}>{p.jumlah_dibaca} akun</button> : p.jumlah_dibaca}
                    </td>
                    <td className="text-center small">
                      {p.konfirmasi ? (
                        <button type="button" className="btn btn-sm btn-link px-1" onClick={() => setRekapKonf(p)} data-buka-konfirmasi={p.judul}
                          title="Rekap konfirmasi Setuju/Tidak">
                          <i className="bi bi-patch-question me-1" aria-hidden="true"></i>
                          <span className="text-success">{p.konfirmasi.setuju}</span>/<span className="text-danger">{p.konfirmasi.tidak}</span>
                          <span className="text-muted"> dari {p.konfirmasi.total}</span>
                        </button>
                      ) : <span className="text-muted">-</span>}
                    </td>
                    <td className="text-end text-nowrap">
                      {p.boleh_kelola && (
                        <div className="btn-group btn-group-sm">
                          {p.sasaran !== "STAF" && (
                            <button type="button" className="btn btn-outline-success" onClick={() => setKabari(p)} data-kabari-pengumuman={p.judul}
                              title="Kabari orang tua lewat WhatsApp"><i className="bi bi-whatsapp" aria-hidden="true"></i><span className="visually-hidden">Kabari WA</span></button>
                          )}
                          <button type="button" className="btn btn-outline-primary" onClick={() => setForm(p)} data-ubah-pengumuman={p.judul}><i className="bi bi-pencil" aria-hidden="true"></i><span className="visually-hidden">Ubah</span></button>
                          <button type="button" className="btn btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Aksi lain"></button>
                          <ul className="dropdown-menu dropdown-menu-end">
                            <li><button type="button" className="dropdown-item" onClick={() => aksi(p, "sematkan")}><i className="bi bi-pin-angle me-2" aria-hidden="true"></i>{p.disematkan ? "Lepas sematan" : "Sematkan"}</button></li>
                            <li><button type="button" className="dropdown-item" onClick={() => aksi(p, "arsip")} data-arsip-pengumuman={p.judul}><i className="bi bi-archive me-2" aria-hidden="true"></i>{p.status === "ARSIP" ? "Tayangkan lagi" : "Arsipkan sekarang"}</button></li>
                            <li><hr className="dropdown-divider" /></li>
                            <li><button type="button" className="dropdown-item text-danger" onClick={() => aksi(p, "hapus")}><i className="bi bi-trash me-2" aria-hidden="true"></i>Hapus</button></li>
                          </ul>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {form && kelola?.pilihan && (
        <FormPengumuman awal={form.id ? form : null} draf={form.draf ?? null} pilihan={kelola.pilihan} operator={role === "operator"}
          onTutup={(berubah) => { setForm(null); if (berubah) { muatKelola(); setSegar((x) => x + 1); if (!form.id) setTab("kelola"); } }} />
      )}
      {lihat && <DetailPengumuman id={lihat} onTutup={() => { setLihat(null); muatKelola(); }} onRekap={setRekap} />}
      {rekap && <RekapDibaca pengumuman={rekap} onTutup={() => setRekap(null)} />}
      {rekapKonf && <RekapKonfirmasi pengumuman={rekapKonf} onTutup={() => setRekapKonf(null)} />}
      {kabari && <KabariWa pengumuman={kabari} onTutup={(terkirim) => { setKabari(null); if (terkirim) { muatKelola(); setSegar((x) => x + 1); } }} />}
    </div>
  );
}
