"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { KETERANGAN, LABEL, LOKASI, WARNA, rincianStatus, tanggalPanjang } from "@/app/lib/kehadiranStaf";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Pantauan harian seluruh staf: status, jam, lokasi; koreksi/catatan manual dan tinjauan presensi di luar radius. */
export default function HarianStaf() {
  // Tanggal awal = hari ini menurut zona sekolah (dari server), bukan jam peramban
  const [tanggal, setTanggal] = useState("");
  const [data, setData] = useState(null);
  const [saring, setSaring] = useState("");

  const muat = useCallback(async (t) => {
    try {
      const d = await minta("GET", `/kehadiran-staf/harian${t ? `?tanggal=${t}` : ""}`);
      setData(d);
      if (!t) setTanggal(d.tanggal);
    } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);
  useEffect(() => { muat(""); }, [muat]);
  const gantiTanggal = (t) => { setTanggal(t); muat(t); };

  const koreksi = async (b) => {
    const c = b.catatan || {};
    const opsi = Object.entries(KETERANGAN).map(([k, l]) => `<option value="${k}" ${c.keterangan_status === k ? "selected" : ""}>${l}</option>`).join("");
    const r = await Swal.fire({
      title: `Kehadiran ${esc(b.nama)}`,
      html: `<div class="text-start small">
        <div class="mb-2 text-body-secondary">${esc(tanggalPanjang(tanggal))}</div>
        <label class="form-label mb-1" for="ks-jenis">Catat sebagai</label>
        <select id="ks-jenis" class="form-select form-select-sm mb-2">
          <option value="HADIR" ${c.keterangan_status ? "" : "selected"}>Hadir (isi jam)</option>${opsi}<option value="HAPUS">Hapus catatan</option>
        </select>
        <div id="ks-jam" class="row g-2 mb-2">
          <div class="col"><label class="form-label mb-1" for="ks-masuk">Jam masuk</label><input id="ks-masuk" type="time" class="form-control form-control-sm" value="${esc(c.jam_masuk || "")}"></div>
          <div class="col"><label class="form-label mb-1" for="ks-pulang">Jam pulang</label><input id="ks-pulang" type="time" class="form-control form-control-sm" value="${esc(c.jam_pulang || "")}"></div>
        </div>
        <label class="form-label mb-1" for="ks-ket">Keterangan</label>
        <textarea id="ks-ket" class="form-control form-control-sm" rows="2" maxlength="500" placeholder="Mis. surat dokter, tugas ke dinas, lupa presensi">${esc(c.keterangan || "")}</textarea>
      </div>`,
      showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
      didOpen: () => {
        const jenis = document.getElementById("ks-jenis");
        const atur = () => { document.getElementById("ks-jam").style.display = jenis.value === "HADIR" ? "" : "none"; };
        jenis.addEventListener("change", atur); atur();
      },
      preConfirm: () => {
        const jenis = document.getElementById("ks-jenis").value;
        const masuk = document.getElementById("ks-masuk").value;
        if (jenis === "HADIR" && !masuk) { Swal.showValidationMessage("Isi jam masuk."); return false; }
        return { jenis, masuk, pulang: document.getElementById("ks-pulang").value, ket: document.getElementById("ks-ket").value.trim() };
      },
    });
    if (!r.isConfirmed) return;
    const v = r.value;
    const body = { id_user: b.id_user, tanggal,
      ...(v.jenis === "HADIR" ? { jam_masuk: v.masuk, jam_pulang: v.pulang || null } : v.jenis === "HAPUS" ? {} : { keterangan_status: v.jenis }),
      keterangan: v.jenis === "HAPUS" ? null : v.ket || null };
    try {
      const h = await minta("PUT", "/kehadiran-staf/catat", body);
      Swal.fire({ toast: true, position: "top", icon: "success", title: h.message, showConfirmButton: false, timer: 2500 });
      muat(tanggal);
    } catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); }
  };

  const tinjau = async (b, keputusan) => {
    const r = await Swal.fire(keputusan === "DITERIMA"
      ? { icon: "question", title: "Terima presensi?", text: `${b.nama}: ${b.catatan.lokasi_masuk === "TANPA" ? "lokasi tidak terbaca" : `± ${b.catatan.jarak_masuk ?? b.catatan.jarak_pulang} m dari sekolah`}.`,
          input: "text", inputPlaceholder: "Catatan (opsional), mis. rapat di dinas", showCancelButton: true, confirmButtonText: "Terima", cancelButtonText: "Batal" }
      : { icon: "warning", title: "Tolak presensi?", text: "Hari itu akan dihitung tanpa keterangan.", input: "text", inputPlaceholder: "Alasan penolakan",
          inputValidator: (x) => (!x?.trim() ? "Tuliskan alasan penolakan." : null), showCancelButton: true, confirmButtonText: "Tolak", confirmButtonColor: "#dc3545", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try {
      const h = await minta("POST", `/kehadiran-staf/${b.catatan.id}/tinjau`, { keputusan, catatan: r.value?.trim() || null });
      Swal.fire({ toast: true, position: "top", icon: "success", title: h.message, showConfirmButton: false, timer: 2500 });
      muat(tanggal);
    } catch (e) { Swal.fire("Gagal", e.message, "warning"); }
  };

  if (!data) return <div className="text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat…</div>;
  const h = data.hitung || {};
  const baris = data.staf.filter((b) => !saring || (saring === "TINJAU" ? b.catatan?.perlu_tinjau && !b.catatan?.tinjauan : saring === "HADIR" ? ["HADIR", "TERLAMBAT"].includes(b.status?.kode) : b.status?.kode === saring));
  const kartu = [["HADIR", "Hadir", (h.HADIR || 0) + (h.TERLAMBAT || 0)], ["TERLAMBAT", "Terlambat", h.TERLAMBAT || 0], ["BELUM", "Belum presensi", h.BELUM || 0],
    ["TANPA_KETERANGAN", "Tanpa keterangan", h.TANPA_KETERANGAN || 0], ["TINJAU", "Perlu ditinjau", data.perlu_tinjau || 0]];
  const izin = ["IZIN", "SAKIT", "CUTI", "DINAS_LUAR"].reduce((a, k) => a + (h[k] || 0), 0);

  return (
    <div data-harian-staf>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <label className="visually-hidden" htmlFor="ks-tanggal">Tanggal</label>
        <input id="ks-tanggal" type="date" className="form-control form-control-sm w-auto" value={tanggal} onChange={(e) => e.target.value && gantiTanggal(e.target.value)} />
        <span className="small text-body-secondary me-auto">{tanggalPanjang(tanggal)}{data.jadwal ? ` · jam kerja ${data.jadwal.masuk}–${data.jadwal.pulang}` : ""}</span>
        <button type="button" className="btn btn-light btn-sm" onClick={() => muat(tanggal)}><i className="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>Muat ulang</button>
      </div>
      {data.bukan_hari_kerja && <div className="alert alert-info py-2 small"><i className="bi bi-calendar-heart me-1" aria-hidden="true"></i>{data.bukan_hari_kerja}: bukan hari kerja.</div>}
      <div className="row g-2 mb-3">
        {kartu.map(([k, l, n]) => (
          <div key={k} className="col-6 col-md">
            <button type="button" className={`card card-body py-2 w-100 text-start ${saring === k ? "border-primary border-2" : ""}`} onClick={() => setSaring(saring === k ? "" : k)} data-hitung-kehadiran={k}>
              <div className="small text-body-secondary">{l}</div><div className="fs-5 fw-bold">{n}</div>
            </button>
          </div>
        ))}
        <div className="col-6 col-md"><div className="card card-body py-2"><div className="small text-body-secondary">Izin/sakit/cuti/dinas</div><div className="fs-5 fw-bold">{izin}</div></div></div>
      </div>
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr><th>Nama</th><th>Status</th><th>Masuk</th><th>Pulang</th><th>Lokasi</th><th>Keterangan</th><th className="text-end">Aksi</th></tr></thead>
          <tbody>
            {baris.map((b) => {
              const c = b.catatan;
              const tunggu = c?.perlu_tinjau && !c?.tinjauan;
              return (
                <tr key={b.id_user} data-baris-staf={b.nama}>
                  <td><div className="fw-semibold">{b.nama}</div><div className="small text-body-secondary">{b.jabatan}</div></td>
                  <td>{b.status && <span className={`badge text-bg-${WARNA[b.status.kode]}`}>{b.status.label || LABEL[b.status.kode]}</span>}
                    {rincianStatus(b.status) && <div className="small text-body-secondary">{rincianStatus(b.status)}</div>}</td>
                  <td>{c?.jam_masuk || "—"}{c?.offline_masuk && <i className="bi bi-wifi-off ms-1 text-body-secondary" title="Dicatat di HP saat offline" aria-label="dicatat offline"></i>}</td>
                  <td>{c?.jam_pulang || "—"}{c?.offline_pulang && <i className="bi bi-wifi-off ms-1 text-body-secondary" title="Dicatat di HP saat offline" aria-label="dicatat offline"></i>}</td>
                  <td className="small">
                    {c?.lokasi_masuk ? <span className={c.lokasi_masuk === "DALAM" ? "text-success" : "text-warning"}>{LOKASI[c.lokasi_masuk]}{c.jarak_masuk != null && c.lokasi_masuk === "LUAR" ? ` (± ${c.jarak_masuk} m)` : ""}</span> : c?.sumber === "MANUAL" ? <span className="text-body-secondary">dicatat petugas</span> : "—"}
                    {c?.lokasi_pulang && c.lokasi_pulang !== "DALAM" && <div className="text-warning">pulang: {LOKASI[c.lokasi_pulang]}{c.jarak_pulang != null && c.lokasi_pulang === "LUAR" ? ` (± ${c.jarak_pulang} m)` : ""}</div>}
                    {c?.tinjauan && <div className={c.tinjauan === "DITERIMA" ? "text-success" : "text-danger"}>{c.tinjauan === "DITERIMA" ? "diterima" : "ditolak"}{c.catatan_tinjauan ? `: ${c.catatan_tinjauan}` : ""}</div>}
                  </td>
                  <td className="small">{c?.keterangan || ""}</td>
                  <td className="text-end text-nowrap">
                    {tunggu && data.boleh.tinjau && <>
                      <button type="button" className="btn btn-sm btn-outline-success me-1" onClick={() => tinjau(b, "DITERIMA")} data-terima-kehadiran={b.nama}>Terima</button>
                      <button type="button" className="btn btn-sm btn-outline-danger me-1" onClick={() => tinjau(b, "DITOLAK")}>Tolak</button>
                    </>}
                    {tunggu && !data.boleh.tinjau && <span className="badge text-bg-warning me-1">Menunggu tinjauan</span>}
                    {data.boleh.kelola && <button type="button" className="btn btn-sm btn-light" onClick={() => koreksi(b)} data-koreksi-kehadiran={b.nama}><i className="bi bi-pencil me-1" aria-hidden="true"></i>Catat</button>}
                  </td>
                </tr>
              );
            })}
            {baris.length === 0 && <tr><td colSpan={7} className="text-center text-body-secondary small py-3">Tidak ada staf pada saringan ini.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
