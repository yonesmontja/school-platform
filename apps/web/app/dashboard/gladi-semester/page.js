"use client";
// Gladi Tutup Semester (admin & kepala sekolah): jalankan Tutup Semester pada salinan data, baca setiap pemeriksaan & temuan,
// catat tindak lanjut, sahkan berita acara (kepala sekolah, PIN), dan unduh dokumen resmi (PDF/Excel).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { useAkses } from "@/app/lib/akses";
import { mintaDenganPin } from "@/components/tte/denganPin";
import { LABEL_STATUS, kesimpulanGladi, teksRincian, eksporGladiPdf, eksporGladiXlsx } from "@/components/semester/eksporGladi";

const WARNA = { LULUS: "success", TEMUAN: "danger", GALAT: "dark", ANTRE: "secondary", BERJALAN: "primary" };
const IKON = { OK: "bi-check-circle-fill text-success", GAGAL: "bi-x-circle-fill text-danger", PERHATIAN: "bi-exclamation-triangle-fill text-warning", INFO: "bi-info-circle text-secondary" };
const waktu = (v) => (v ? new Date(v).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-");

export default function GladiSemester() {
  const a = useAkses();
  const [d, setD] = useState(null);
  const [pilih, setPilih] = useState(null);
  const [detail, setDetail] = useState(null);
  const [opsi, setOpsi] = useState({ tanggal_mulai: "", tanggal_selesai: "", salin_jadwal: true });
  const [saring, setSaring] = useState("temuan");

  const muat = useCallback(async () => {
    const r = await minta("GET", "/gladi-semester");
    setD(r);
    setOpsi((o) => (o.tanggal_mulai || !r.usulan ? o : { ...o, tanggal_mulai: r.usulan.tanggal_mulai || "", tanggal_selesai: r.usulan.tanggal_selesai || "" }));
    setPilih((p) => p ?? r.data?.[0]?.id ?? null);
    return r;
  }, []);
  useEffect(() => { muat().catch((e) => Swal.fire("Gagal memuat", e.message, "error")); }, [muat]);
  const muatDetail = useCallback(async (id) => { if (!id) return setDetail(null); const r = await minta("GET", `/gladi-semester/${id}`); setDetail(r.data); }, []);
  useEffect(() => { muatDetail(pilih).catch(() => {}); }, [pilih, muatDetail]);

  // Pantau gladi yang sedang berjalan
  const berjalan = (d?.data || []).some((g) => g.status === "ANTRE" || g.status === "BERJALAN");
  useEffect(() => {
    if (!berjalan) return;
    const t = setInterval(() => { muat().then(() => muatDetail(pilih)).catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [berjalan, muat, muatDetail, pilih]);

  const jalankan = async () => {
    const k = await Swal.fire({
      title: "Jalankan gladi Tutup Semester?", icon: "question", showCancelButton: true, confirmButtonText: "Jalankan", cancelButtonText: "Batal",
      html: `<p class="small mb-0">Tutup Semester ${d?.aktif ? `${d.aktif.tahun_ajaran} ${d.aktif.semester}` : ""} dijalankan pada <b>salinan data</b> yang dibuat dan dihapus otomatis. Data asli tidak berubah. Prosesnya sekitar 1–3 menit.</p>`,
    });
    if (!k.isConfirmed) return;
    try {
      const r = await minta("POST", "/gladi-semester", { tanggal_mulai: opsi.tanggal_mulai || null, tanggal_selesai: opsi.tanggal_selesai || null, salin_jadwal: opsi.salin_jadwal });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 });
      setPilih(r.data.id);
      muat();
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const tindakLanjut = async (i, selesai) => {
    const { value: catatan, isConfirmed } = await Swal.fire({
      title: selesai ? "Tandai sudah dibenahi" : "Tandai belum dibenahi", input: "textarea", inputValue: i.catatan_tindak_lanjut || "",
      inputLabel: "Catatan tindak lanjut (opsional)", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    });
    if (!isConfirmed) return;
    try { await minta("PATCH", `/gladi-semester/${detail.id}/item/${i.id}`, { selesai, catatan }); muatDetail(detail.id); muat(); }
    catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const sahkan = async () => {
    try {
      const r = await mintaDenganPin("POST", `/gladi-semester/${detail.id}/sahkan`, {}, { judul: "Sahkan berita acara gladi", keterangan: "Masukkan PIN tanda tangan Anda." });
      if (!r) return;
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: r.message, showConfirmButton: false, timer: 3500 });
      muatDetail(detail.id); muat();
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const ekspor = async (jenis) => {
    try { await (jenis === "pdf" ? eksporGladiPdf(detail) : eksporGladiXlsx(detail)); }
    catch (e) { Swal.fire("Gagal ekspor", e.message, "error"); }
  };

  const item = useMemo(() => (detail?.item || []).filter((i) => saring === "semua" || (saring === "temuan" ? ["GAGAL", "PERHATIAN"].includes(i.status) : i.status === saring)), [detail, saring]);
  const perBagian = useMemo(() => item.reduce((m, i) => { (m[i.bagian] ||= []).push(i); return m; }, {}), [item]);
  const selesai = detail && ["LULUS", "TEMUAN", "GALAT"].includes(detail.status);

  if (!d) return <div className="text-muted small p-3"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;
  return (
    <div className="container-fluid px-0" data-halaman-gladi>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          <h4 className="fw-bold mb-1"><i className="bi bi-clipboard2-check me-2 text-primary"></i>Gladi Tutup Semester</h4>
          <p className="text-muted small mb-0">Uji coba Tutup Semester pada salinan data sekolah (dibuat dan dihapus otomatis), lalu baca setiap pemeriksaan sebelum menutup semester sungguhan.</p>
        </div>
        {a.isAdmin && <Link href="/dashboard/tutup-semester" className="btn btn-outline-secondary btn-sm"><i className="bi bi-box-arrow-right me-1"></i>Tutup Semester</Link>}
      </div>

      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card shadow-sm mb-3"><div className="card-body">
            <h6 className="fw-bold mb-2">Jalankan gladi</h6>
            <div className="small text-muted mb-2">Semester aktif: <b>{d.aktif ? `${d.aktif.tahun_ajaran} ${d.aktif.semester}` : "-"}</b>{d.usulan?.tahun_ajaran ? <> → <b>{d.usulan.tahun_ajaran} {d.usulan.semester}</b></> : null}</div>
            <div className="row g-2 small">
              <div className="col-6"><label className="form-label mb-0" htmlFor="glMulai">Tanggal mulai</label><input id="glMulai" type="date" className="form-control form-control-sm" value={opsi.tanggal_mulai} onChange={(e) => setOpsi({ ...opsi, tanggal_mulai: e.target.value })} /></div>
              <div className="col-6"><label className="form-label mb-0" htmlFor="glSelesai">Tanggal selesai</label><input id="glSelesai" type="date" className="form-control form-control-sm" value={opsi.tanggal_selesai} onChange={(e) => setOpsi({ ...opsi, tanggal_selesai: e.target.value })} /></div>
              <div className="col-12 form-check ms-1"><input id="glJadwal" type="checkbox" className="form-check-input" checked={opsi.salin_jadwal} onChange={(e) => setOpsi({ ...opsi, salin_jadwal: e.target.checked })} /><label className="form-check-label" htmlFor="glJadwal">Salin pola jadwal mingguan</label></div>
            </div>
            <button type="button" className="btn btn-primary btn-sm w-100 mt-2" onClick={jalankan} disabled={berjalan} data-jalankan-gladi>
              {berjalan ? <><span className="spinner-border spinner-border-sm me-1"></span>Gladi sedang berjalan…</> : <><i className="bi bi-play-fill me-1"></i>Jalankan gladi</>}
            </button>
          </div></div>

          <div className="card shadow-sm"><div className="card-header"><h3 className="card-title fs-6 fw-semibold mb-0">Riwayat gladi</h3></div>
            <div className="list-group list-group-flush small" data-riwayat-gladi>
              {d.data.length === 0 && <div className="list-group-item text-muted">Belum ada gladi.</div>}
              {d.data.map((g) => (
                <button type="button" key={g.id} className={`list-group-item list-group-item-action ${pilih === g.id ? "active" : ""}`} onClick={() => setPilih(g.id)}>
                  <div className="d-flex align-items-center gap-2">
                    <span className={`badge text-bg-${WARNA[g.status]}`}>{LABEL_STATUS[g.status]}</span>
                    <span className="fw-semibold">{g.label_asal}</span>
                    {g.id_tte && <i className="bi bi-patch-check-fill ms-auto" title="Disahkan kepala sekolah"></i>}
                  </div>
                  <div className={pilih === g.id ? "" : "text-muted"}>{waktu(g.mulai_pada || g.created_at)} · {g.nama_user}{["LULUS", "TEMUAN"].includes(g.status) ? ` · ${g.jumlah_gagal} gagal, ${g.jumlah_perhatian} perhatian` : ""}{g.belum_ditindaklanjuti ? ` · ${g.belum_ditindaklanjuti} belum dibenahi` : ""}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="col-lg-8">
          {!detail ? <div className="card shadow-sm"><div className="card-body text-muted text-center py-5">Jalankan gladi atau pilih dari riwayat.</div></div> : (
            <div className="card shadow-sm" data-detail-gladi>
              <div className="card-header d-flex flex-wrap align-items-center gap-2">
                <span className={`badge text-bg-${WARNA[detail.status]} fs-6`} data-status-gladi={detail.status}>{LABEL_STATUS[detail.status]}</span>
                <span className="fw-semibold">{detail.label_asal} → {detail.label_tujuan || "semester berikutnya"}</span>
                <span className="text-muted small">Nomor {detail.kode}</span>
                <div className="ms-auto d-flex gap-2">
                  {selesai && detail.status !== "GALAT" && a.isKepsek && !detail.tte && <button type="button" className="btn btn-success btn-sm" onClick={sahkan} data-sahkan-gladi><i className="bi bi-pen me-1"></i>Sahkan berita acara</button>}
                  {selesai && <button type="button" className="btn btn-danger btn-sm" onClick={() => ekspor("pdf")} data-ekspor-gladi="pdf"><i className="bi bi-file-earmark-pdf me-1"></i>Berita acara</button>}
                  {selesai && <button type="button" className="btn btn-success btn-sm" onClick={() => ekspor("xlsx")} data-ekspor-gladi="xlsx"><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>}
                </div>
              </div>
              <div className="card-body">
                {!selesai && <div className="alert alert-primary small d-flex align-items-center gap-2" data-tahap-gladi><span className="spinner-border spinner-border-sm"></span>{detail.status === "ANTRE" ? "Menunggu giliran…" : detail.tahap || "Berjalan…"}</div>}
                {detail.status === "GALAT" && <div className="alert alert-dark small"><b>Gladi berakhir dengan galat:</b> <span className="text-break">{String(detail.pesan_galat || "").slice(0, 600)}</span></div>}
                {selesai && detail.status !== "GALAT" && (
                  <>
                    <div className={`alert alert-${detail.status === "LULUS" ? "success" : "danger"} small mb-3`}>{kesimpulanGladi(detail)}</div>
                    <div className="row g-2 small mb-3 text-center">
                      {[["Lulus", detail.jumlah_ok, "success"], ["Gagal", detail.jumlah_gagal, "danger"], ["Perhatian", detail.jumlah_perhatian, "warning"], ["Durasi", `${detail.durasi_detik ?? "-"} dtk`, "secondary"]].map(([l, v, w]) => (
                        <div className="col-3" key={l}><div className={`border rounded p-2 border-${w}`}><div className="fw-bold fs-5">{v}</div><div className="text-muted">{l}</div></div></div>
                      ))}
                    </div>
                    <div className="small text-muted mb-2">
                      Pelaksana {detail.nama_user} · {waktu(detail.mulai_pada)} · salinan {detail.sumber?.tabel ?? "-"} tabel, {detail.sumber?.baris ?? "-"} baris
                      {detail.tte && <> · <span className="text-success"><i className="bi bi-patch-check-fill me-1"></i>Disahkan {detail.tte.nama} (kode {detail.tte.kode})</span></>}
                    </div>
                    <div className="btn-group btn-group-sm mb-3" role="group" aria-label="Saring pemeriksaan">
                      {[["temuan", "Temuan"], ["GAGAL", "Gagal"], ["PERHATIAN", "Perhatian"], ["OK", "Lulus"], ["INFO", "Info"], ["semua", "Semua"]].map(([k, l]) => (
                        <button key={k} type="button" className={`btn btn-outline-secondary ${saring === k ? "active" : ""}`} onClick={() => setSaring(k)}>{l}</button>
                      ))}
                    </div>
                    {item.length === 0 && <div className="text-muted small">Tidak ada pemeriksaan pada saringan ini.</div>}
                    {Object.entries(perBagian).map(([bagian, daftar]) => (
                      <div key={bagian} className="mb-3">
                        <div className="fw-semibold small text-uppercase text-muted mb-1">{bagian}</div>
                        <ul className="list-group list-group-flush small">
                          {daftar.map((i) => (
                            <li key={i.id} className="list-group-item px-0" data-item-gladi={i.status}>
                              <div className="d-flex gap-2">
                                <i className={`bi ${IKON[i.status]}`}></i>
                                <div className="flex-grow-1">
                                  <div>{i.pesan}{i.href && <Link href={i.href} className="ms-2">Buka</Link>}</div>
                                  {teksRincian(i.rincian) && <div className="text-muted text-break">{teksRincian(i.rincian)}</div>}
                                  {i.tindak_lanjut && (
                                    <div className="mt-1 d-flex flex-wrap align-items-center gap-2">
                                      <span className={`badge ${i.tindak_lanjut === "SELESAI" ? "text-bg-success" : "text-bg-light border"}`}>{i.tindak_lanjut === "SELESAI" ? "Sudah dibenahi" : "Belum dibenahi"}</span>
                                      {i.catatan_tindak_lanjut && <span className="text-muted">{i.catatan_tindak_lanjut}</span>}
                                      {i.ditindaklanjuti_oleh && <span className="text-muted">· {i.ditindaklanjuti_oleh}, {waktu(i.ditindaklanjuti_pada)}</span>}
                                      <button type="button" className="btn btn-link btn-sm p-0" onClick={() => tindakLanjut(i, i.tindak_lanjut !== "SELESAI")} data-tindak-lanjut>
                                        {i.tindak_lanjut === "SELESAI" ? "Tandai belum" : "Tandai sudah dibenahi"}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
