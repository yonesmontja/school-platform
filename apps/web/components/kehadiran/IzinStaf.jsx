"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { STATUS_IZIN, bukaLampiranIzin, kirimIzin, rentangTeks, tanggalPendek } from "@/app/lib/kehadiranStaf";
import { eksporIzinPdf, eksporIzinXlsx } from "@/components/kehadiran/eksporKehadiran";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = (title) => Swal.fire({ toast: true, position: "top", icon: "success", title, showConfirmButton: false, timer: 3000 });

/** Formulir pengajuan izin (milik sendiri, atau atas nama staf bagi kepala sekolah/petugas Kepegawaian). */
function FormIzin({ data, onSelesai, onBatal }) {
  const [f, setF] = useState({ id_user: "", jenis: "IZIN", mulai: "", selesai: "", alasan: "" });
  const [berkas, setBerkas] = useState([]);
  const [kirim, setKirim] = useState(false);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === "mulai" && (!x.selesai || x.selesai < v) ? { selesai: v } : {}) }));
  const simpan = async (e) => {
    e.preventDefault();
    setKirim(true);
    try {
      const r = await kirimIzin(f, berkas);
      toast(r.message);
      onSelesai();
    } catch (err) { Swal.fire("Belum terkirim", err.message, "warning"); } finally { setKirim(false); }
  };
  return (
    <form className="card mb-3 border-primary" onSubmit={simpan} data-form-izin>
      <div className="card-body">
        <h2 className="h6 fw-bold">Ajukan izin</h2>
        <div className="row g-2">
          {data.boleh.atas_nama && (
            <div className="col-12 col-md-4">
              <label className="form-label small mb-1" htmlFor="iz-staf">Untuk</label>
              <select id="iz-staf" className="form-select form-select-sm" value={f.id_user} onChange={(e) => ubah("id_user", e.target.value)}>
                <option value="">{data.boleh.ajukan ? "Saya sendiri" : "Pilih staf…"}</option>
                {data.staf.map((s) => <option key={s.id_user} value={s.id_user}>{s.nama} ({s.jabatan})</option>)}
              </select>
            </div>
          )}
          <div className="col-6 col-md-3">
            <label className="form-label small mb-1" htmlFor="iz-jenis">Jenis</label>
            <select id="iz-jenis" className="form-select form-select-sm" value={f.jenis} onChange={(e) => ubah("jenis", e.target.value)}>
              {Object.entries(data.jenis).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div className="col-6 col-md-auto"><label className="form-label small mb-1" htmlFor="iz-mulai">Mulai</label><input id="iz-mulai" type="date" className="form-control form-control-sm" value={f.mulai} onChange={(e) => ubah("mulai", e.target.value)} required /></div>
          <div className="col-6 col-md-auto"><label className="form-label small mb-1" htmlFor="iz-selesai">Sampai</label><input id="iz-selesai" type="date" className="form-control form-control-sm" min={f.mulai} value={f.selesai} onChange={(e) => ubah("selesai", e.target.value)} required /></div>
          <div className="col-12">
            <label className="form-label small mb-1" htmlFor="iz-alasan">Alasan</label>
            <textarea id="iz-alasan" className="form-control form-control-sm" rows="2" maxLength={1000} value={f.alasan} onChange={(e) => ubah("alasan", e.target.value)} required placeholder="Mis. sakit demam, mengantar orang tua berobat, tugas rapat di dinas" />
          </div>
          <div className="col-12">
            <label className="form-label small mb-1" htmlFor="iz-lampiran">Lampiran (opsional, mis. surat dokter): foto atau PDF, maks. 3 berkas @ 5 MB</label>
            <input id="iz-lampiran" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="form-control form-control-sm" onChange={(e) => setBerkas([...e.target.files].slice(0, 3))} />
          </div>
        </div>
        <div className="small text-body-secondary mt-2"><i className="bi bi-shield-lock me-1" aria-hidden="true"></i>Alasan dan lampiran hanya terlihat oleh Anda, kepala sekolah, dan petugas Kepegawaian. Guru pengganti hanya melihat jadwal sesinya.</div>
        <div className="d-flex gap-2 mt-3">
          <button type="submit" className="btn btn-primary btn-sm" disabled={kirim} data-kirim-izin>{kirim && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}Kirim pengajuan</button>
          <button type="button" className="btn btn-light btn-sm" onClick={onBatal}>Batal</button>
        </div>
      </div>
    </form>
  );
}

/** Sesi mengajar yang terdampak izin beserta penunjukan guru pengganti. */
function SesiPengganti({ izin, sesi, onBerubah }) {
  const tunjuk = async (x) => {
    let calon;
    try { calon = (await minta("GET", `/kehadiran-staf/calon-pengganti/${encodeURIComponent(x.id_jadwal)}`)).data; } catch (e) { return Swal.fire("Gagal", e.message, "error"); }
    const opsi = calon.map((c) => `<option value="${esc(c.id_guru)}" ${c.bebas ? "" : "disabled"} ${x.id_guru_pengganti === c.id_guru ? "selected" : ""}>${esc(c.nama)}${c.bebas ? ` · ${c.sesi_hari_ini} sesi hari itu` : ` · ${esc(c.alasan)}`}</option>`).join("");
    const r = await Swal.fire({
      title: "Guru pengganti",
      html: `<div class="text-start small">
        <div class="mb-2 text-body-secondary">${esc(tanggalPendek(x.tanggal))}, ${esc(x.mulai)}–${esc(x.selesai)} · ${esc(x.judul)} ${esc(x.nama_kelas || "")}</div>
        <label class="form-label mb-1" for="pg-guru">Pengganti (guru yang bebas di jam ini tampil di atas)</label>
        <select id="pg-guru" class="form-select form-select-sm mb-2"><option value="">Tanpa guru pengganti (tugas mandiri)</option>${opsi}</select>
        <label class="form-label mb-1" for="pg-cat">Catatan tugas untuk kelas / pengganti</label>
        <textarea id="pg-cat" class="form-control form-control-sm" rows="2" maxlength="500" placeholder="Mis. lanjutkan latihan hal. 24">${esc(x.catatan || "")}</textarea>
      </div>`,
      showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
      preConfirm: () => ({ id_guru_pengganti: document.getElementById("pg-guru").value || null, catatan: document.getElementById("pg-cat").value.trim() || null }),
    });
    if (!r.isConfirmed) return;
    try { toast((await minta("PUT", "/kehadiran-staf/pengganti", { id_jadwal: x.id_jadwal, ...r.value })).message); onBerubah(); } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); }
  };
  if (!sesi.length) return <div className="small text-body-secondary">Tidak ada sesi mengajar terjadwal dalam rentang ini.</div>;
  return (
    <div className="list-group list-group-flush small" data-sesi-izin>
      {sesi.map((x) => (
        <div key={x.id_jadwal} className="list-group-item px-0 d-flex align-items-center gap-2" data-sesi-pengganti={`${x.judul} ${x.nama_kelas || ""}`.trim()}>
          <div className="me-auto">
            <div><b>{tanggalPendek(x.tanggal)}</b> {x.mulai}–{x.selesai} · {x.judul} {x.nama_kelas}</div>
            <div className={x.ditangani ? "text-success" : "text-warning"}>
              {x.ditangani ? (x.nama_pengganti ? `Pengganti: ${x.nama_pengganti}` : "Tugas mandiri tanpa pengganti") : "Belum ada pengganti"}
              {x.catatan && <span className="text-body-secondary"> · {x.catatan}</span>}
            </div>
          </div>
          {izin.boleh.pengganti && <button type="button" className="btn btn-sm btn-outline-primary text-nowrap" onClick={() => tunjuk(x)} data-tunjuk-pengganti>{x.ditangani ? "Ubah" : "Tunjuk pengganti"}</button>}
        </div>
      ))}
    </div>
  );
}

/** Tab Izin: pengajuan, keputusan kepala sekolah, guru pengganti, rekap per staf dengan ekspor. */
export default function IzinStaf() {
  const [data, setData] = useState(null);
  const [saring, setSaring] = useState({ status: "", mulai: "", selesai: "" });
  const [form, setForm] = useState(false);
  const [buka, setBuka] = useState(null); // detail izin
  const [rekap, setRekap] = useState(null);
  const [ekspor, setEkspor] = useState(null);

  const muat = useCallback(async (s = saring) => {
    try {
      const q = new URLSearchParams(Object.fromEntries(Object.entries(s).filter(([, v]) => v)));
      const d = await minta("GET", `/kehadiran-staf/izin?${q}`);
      setData(d);
      setSaring((x) => ({ ...x, mulai: d.mulai, selesai: d.selesai }));
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, [saring]);
  useEffect(() => { muat(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const bukaDetail = async (id) => {
    if (buka?.id === id) return setBuka(null);
    try { setBuka((await minta("GET", `/kehadiran-staf/izin/${id}`)).data); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const segarkan = async () => { await muat(); if (buka) setBuka((await minta("GET", `/kehadiran-staf/izin/${buka.id}`)).data); };

  const putuskan = async (x, keputusan) => {
    const r = await Swal.fire(keputusan === "DISETUJUI"
      ? { icon: "question", title: "Setujui pengajuan?", text: `${x.nama}: ${x.label_jenis.toLowerCase()} ${rentangTeks(x.mulai, x.selesai)} (${x.hari_kerja} hari kerja).`, input: "text", inputPlaceholder: "Catatan (opsional)", showCancelButton: true, confirmButtonText: "Setujui", cancelButtonText: "Batal" }
      : { icon: "warning", title: "Tolak pengajuan?", input: "text", inputPlaceholder: "Alasan penolakan", inputValidator: (v) => (!v?.trim() ? "Tuliskan alasan penolakan." : null), showCancelButton: true, confirmButtonText: "Tolak", confirmButtonColor: "#dc3545", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try {
      const h = await minta("POST", `/kehadiran-staf/izin/${x.id}/putuskan`, { keputusan, catatan: r.value?.trim() || null });
      await Swal.fire({ icon: "success", title: keputusan === "DISETUJUI" ? "Disetujui" : "Ditolak", text: h.message, confirmButtonText: h.sesi_perlu_pengganti ? "Atur pengganti" : "OK" });
      await muat();
      if (h.sesi_perlu_pengganti) setBuka((await minta("GET", `/kehadiran-staf/izin/${x.id}`)).data);
    } catch (e) { Swal.fire("Gagal", e.message, "warning"); }
  };

  const batal = async (x) => {
    const r = await Swal.fire({ icon: "warning", title: "Batalkan pengajuan?", text: x.status === "DISETUJUI" ? "Keterangan hari-hari izin dan penunjukan guru pengganti ikut dihapus." : "", showCancelButton: true, confirmButtonText: "Ya, batalkan", cancelButtonText: "Tidak" });
    if (!r.isConfirmed) return;
    try { toast((await minta("POST", `/kehadiran-staf/izin/${x.id}/batal`)).message); setBuka(null); muat(); } catch (e) { Swal.fire("Gagal", e.message, "warning"); }
  };

  const muatRekap = async () => {
    if (rekap) return setRekap(null);
    try { setRekap(await minta("GET", `/kehadiran-staf/izin-rekap?mulai=${saring.mulai}&selesai=${saring.selesai}`)); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const unduh = async (jenis) => {
    setEkspor(jenis);
    try { await (jenis === "pdf" ? eksporIzinPdf(rekap) : eksporIzinXlsx(rekap)); } catch (e) { if (e?.message) Swal.fire("Gagal mengekspor", e.message, "error"); } finally { setEkspor(null); }
  };

  if (!data) return <div className="text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat izin…</div>;
  const menunggu = data.data.filter((x) => x.status === "DIAJUKAN").length;

  return (
    <div data-izin-staf>
      <div className="d-flex flex-wrap align-items-end gap-2 mb-3">
        {(data.boleh.ajukan || data.boleh.atas_nama) && !form && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm(true)} data-ajukan-izin><i className="bi bi-plus-lg me-1" aria-hidden="true"></i>Ajukan izin</button>}
        <div className="ms-auto d-flex flex-wrap gap-2 align-items-end">
          <div><label className="form-label small mb-0" htmlFor="iz-f-mulai">Dari</label><input id="iz-f-mulai" type="date" className="form-control form-control-sm" value={saring.mulai} onChange={(e) => setSaring((x) => ({ ...x, mulai: e.target.value }))} /></div>
          <div><label className="form-label small mb-0" htmlFor="iz-f-selesai">Sampai</label><input id="iz-f-selesai" type="date" className="form-control form-control-sm" value={saring.selesai} onChange={(e) => setSaring((x) => ({ ...x, selesai: e.target.value }))} /></div>
          <div><label className="form-label small mb-0" htmlFor="iz-f-status">Status</label>
            <select id="iz-f-status" className="form-select form-select-sm" value={saring.status} onChange={(e) => setSaring((x) => ({ ...x, status: e.target.value }))}>
              <option value="">Semua</option>{Object.entries(STATUS_IZIN).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select></div>
          <button type="button" className="btn btn-light btn-sm" onClick={() => { setRekap(null); muat(); }}>Terapkan</button>
          {data.boleh.lihat_semua && <button type="button" className={`btn btn-sm ${rekap ? "btn-secondary" : "btn-outline-secondary"}`} onClick={muatRekap} data-rekap-izin><i className="bi bi-table me-1" aria-hidden="true"></i>Rekap per staf</button>}
        </div>
      </div>
      {form && <FormIzin data={data} onBatal={() => setForm(false)} onSelesai={() => { setForm(false); muat(); }} />}
      {data.boleh.putuskan && menunggu > 0 && <div className="alert alert-warning py-2 small"><i className="bi bi-hourglass-split me-1" aria-hidden="true"></i>{menunggu} pengajuan menunggu keputusan Anda.</div>}

      {rekap && (
        <div className="card mb-3" data-tabel-rekap-izin>
          <div className="card-body">
            <div className="d-flex align-items-center gap-2 mb-2">
              <h2 className="h6 fw-bold mb-0 me-auto">Rekap izin {rentangTeks(rekap.mulai, rekap.selesai)}</h2>
              <button type="button" className="btn btn-outline-danger btn-sm" disabled={!!ekspor} onClick={() => unduh("pdf")} data-ekspor-izin="pdf">{ekspor === "pdf" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>}PDF</button>
              <button type="button" className="btn btn-outline-success btn-sm" disabled={!!ekspor} onClick={() => unduh("xlsx")} data-ekspor-izin="xlsx">{ekspor === "xlsx" ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>}Excel</button>
            </div>
            <div className="table-responsive">
              <table className="table table-sm align-middle small mb-1">
                <thead><tr><th>Nama</th>{Object.values(data.jenis).map((l) => <th key={l} className="text-center">{l}</th>)}<th className="text-center">Jumlah hari</th><th className="text-center">Pengajuan</th></tr></thead>
                <tbody>{rekap.staf.map((s) => (
                  <tr key={s.id_user} data-rekap-izin-baris={s.nama}><td><div className="fw-semibold">{s.nama}</div><div className="text-body-secondary">{s.jabatan}</div></td>
                    {Object.keys(data.jenis).map((k) => <td key={k} className="text-center">{s.hari[k] || ""}</td>)}
                    <td className="text-center fw-semibold">{s.jumlah_hari}</td>
                    <td className="text-center">{s.pengajuan ? `${s.disetujui} disetujui${s.ditolak ? `, ${s.ditolak} ditolak` : ""}` : ""}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="small text-body-secondary">Hari = hari kerja berketerangan di catatan kehadiran (dari izin yang disetujui maupun dicatat petugas).</div>
          </div>
        </div>
      )}

      {data.data.length === 0 && <div className="card card-body small text-body-secondary">Belum ada pengajuan pada rentang ini.</div>}
      <div className="list-group">
        {data.data.map((x) => {
          const st = STATUS_IZIN[x.status];
          const d = buka?.id === x.id ? buka : null;
          return (
            <div key={x.id} className={`list-group-item ${x.status === "DIAJUKAN" ? "border-start border-warning border-3" : ""}`} data-izin={x.nama}>
              <button type="button" className="btn btn-link text-reset text-decoration-none p-0 w-100 text-start d-flex align-items-center gap-2" onClick={() => bukaDetail(x.id)} aria-expanded={!!d}>
                <div className="me-auto">
                  <div className="fw-semibold">{data.boleh.lihat_semua ? `${x.nama} · ` : ""}{x.label_jenis} <span className="fw-normal text-body-secondary">{rentangTeks(x.mulai, x.selesai)} · {x.hari_kerja} hari kerja</span></div>
                  <div className="small text-body-secondary text-truncate">{x.alasan}{x.jumlah_lampiran ? ` · ${x.jumlah_lampiran} lampiran` : ""}</div>
                </div>
                <span className={`badge text-bg-${st.warna}`} data-status-izin={x.status}>{st.label}</span>
                <i className={`bi ${d ? "bi-chevron-up" : "bi-chevron-down"}`} aria-hidden="true"></i>
              </button>
              {d && (
                <div className="mt-2 pt-2 border-top small" data-detail-izin>
                  <div className="mb-1"><b>Alasan:</b> {d.alasan}</div>
                  {d.lampiran?.length > 0 && <div className="mb-1"><b>Lampiran:</b> {d.lampiran.map((l) => (
                    <button key={l.n} type="button" className="btn btn-link btn-sm p-0 me-2 align-baseline" onClick={() => bukaLampiranIzin(d.id, l.n).catch((e) => Swal.fire("Gagal", e.message, "error"))}>
                      <i className={`bi ${l.mime === "application/pdf" ? "bi-file-earmark-pdf" : "bi-image"} me-1`} aria-hidden="true"></i>{l.nama}</button>))}</div>}
                  {d.diputuskan_oleh && <div className="mb-1 text-body-secondary">{d.status === "DITOLAK" ? "Ditolak" : "Disetujui"} oleh {d.diputuskan_oleh}{d.catatan_keputusan ? `: ${d.catatan_keputusan}` : ""}</div>}
                  {d.status === "DISETUJUI" && <div className="mt-2"><div className="fw-semibold mb-1">Sesi mengajar & guru pengganti</div><SesiPengganti izin={d} sesi={d.sesi} onBerubah={segarkan} /></div>}
                  {d.status === "DIAJUKAN" && d.sesi?.length > 0 && <div className="text-body-secondary mt-1">{d.sesi.length} sesi mengajar dalam rentang ini; guru pengganti diatur setelah disetujui.</div>}
                  <div className="d-flex gap-2 mt-2">
                    {d.boleh.putuskan && <>
                      <button type="button" className="btn btn-success btn-sm" onClick={() => putuskan(d, "DISETUJUI")} data-setujui-izin>Setujui</button>
                      <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => putuskan(d, "DITOLAK")}>Tolak</button>
                    </>}
                    {d.boleh.batal && <button type="button" className="btn btn-light btn-sm ms-auto" onClick={() => batal(d)}>Batalkan pengajuan</button>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
