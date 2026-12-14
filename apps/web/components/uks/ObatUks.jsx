"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { esc, gagal, tgl, toast, useTerbaru, yakin } from "@/app/dashboard/administrasi/bantu";

const JUDUL_MUTASI = { MASUK: "Stok masuk", BUANG: "Buang (kedaluwarsa/rusak)", OPNAME: "Opname (hitung fisik)" };

async function formObat(o = null) {
  const { value, isConfirmed } = await Swal.fire({
    title: o ? `Ubah ${esc(o.nama)}` : "Tambah obat/bahan P3K", width: 560, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    html: `<div class="text-start">
      <label class="form-label small" for="oNama">Nama (sertakan kekuatan, mis. Parasetamol 500 mg)</label><input id="oNama" class="form-control mb-2" maxlength="120" value="${esc(o?.nama || "")}">
      <div class="row g-2 mb-2"><div class="col-4"><label class="form-label small" for="oSatuan">Satuan</label><input id="oSatuan" class="form-control" maxlength="30" value="${esc(o?.satuan || "tablet")}"></div>
        ${o ? "" : '<div class="col-4"><label class="form-label small" for="oAwal">Stok awal</label><input id="oAwal" type="number" min="0" class="form-control" value="0"></div>'}
        <div class="col-4"><label class="form-label small" for="oMin">Batas menipis</label><input id="oMin" type="number" min="0" class="form-control" value="${o?.stok_minimum ?? 5}"></div></div>
      <label class="form-label small" for="oKd">Kedaluwarsa (terdekat)</label><input id="oKd" type="date" class="form-control mb-2" value="${o?.kedaluwarsa || ""}">
      <label class="form-label small" for="oKet">Keterangan</label><input id="oKet" class="form-control" maxlength="300" value="${esc(o?.keterangan || "")}">
    </div>`,
    preConfirm: () => {
      const $ = (id) => document.getElementById(id);
      const v = { nama: $("oNama").value.trim(), satuan: $("oSatuan").value.trim(), stok_minimum: Number($("oMin").value || 0), kedaluwarsa: $("oKd").value || null, keterangan: $("oKet").value.trim() || null };
      if (!o) v.stok_awal = Number($("oAwal").value || 0);
      if (v.nama.length < 2 || !v.satuan) { Swal.showValidationMessage("Isi nama dan satuan."); return false; }
      return v;
    },
  });
  if (!isConfirmed) return false;
  return (o ? minta("PUT", `/uks/obat/${o.id}`, { ...value, aktif: o.aktif }) : minta("POST", "/uks/obat", value)).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
}

async function formMutasi(o, jenis, hariIni) {
  const { value, isConfirmed } = await Swal.fire({
    title: `${JUDUL_MUTASI[jenis]}: ${esc(o.nama)}`, width: 520, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    html: `<div class="text-start"><div class="small text-muted mb-2">Stok sekarang ${o.stok} ${esc(o.satuan)}.</div>
      <div class="row g-2 mb-2"><div class="col-6"><label class="form-label small" for="mJml">${jenis === "OPNAME" ? "Jumlah hasil hitung fisik" : "Jumlah"} (${esc(o.satuan)})</label><input id="mJml" type="number" min="${jenis === "OPNAME" ? 0 : 1}" class="form-control" value="${jenis === "OPNAME" ? o.stok : ""}"></div>
        <div class="col-6"><label class="form-label small" for="mTgl">Tanggal</label><input id="mTgl" type="date" class="form-control" max="${hariIni}" value="${hariIni}"></div></div>
      ${jenis === "MASUK" ? `<label class="form-label small" for="mKd">Kedaluwarsa stok baru (boleh kosong)</label><input id="mKd" type="date" class="form-control mb-2" value="">` : ""}
      <label class="form-label small" for="mKet">Keterangan</label><input id="mKet" class="form-control" maxlength="300" placeholder="${jenis === "MASUK" ? "mis. dari puskesmas / dibeli" : jenis === "BUANG" ? "mis. kedaluwarsa" : ""}"></div>`,
    preConfirm: () => {
      const $ = (id) => document.getElementById(id);
      const v = { jenis, jumlah: Number($("mJml").value), tanggal: $("mTgl").value || hariIni, keterangan: $("mKet").value.trim() || null, ...(jenis === "MASUK" ? { kedaluwarsa: $("mKd").value || null } : {}) };
      if (!Number.isInteger(v.jumlah) || v.jumlah < (jenis === "OPNAME" ? 0 : 1)) { Swal.showValidationMessage("Isi jumlah yang benar."); return false; }
      return v;
    },
  });
  if (!isConfirmed) return false;
  return minta("POST", `/uks/obat/${o.id}/mutasi`, value).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
}

async function riwayat(o, jenis) {
  const r = await minta("GET", `/uks/obat/${o.id}/riwayat`).catch(gagal);
  if (!r) return;
  Swal.fire({ title: `Riwayat stok ${esc(o.nama)}`, width: 720, confirmButtonText: "Tutup",
    html: `<div class="text-start small" style="max-height:60vh;overflow:auto"><table class="table table-sm"><thead><tr><th>Tanggal</th><th>Jenis</th><th class="text-end">Jumlah</th><th class="text-end">Stok</th><th>Keterangan</th><th>Oleh</th></tr></thead><tbody>
      ${r.data.mutasi.map((m) => `<tr><td>${esc(tgl(m.tanggal))}</td><td>${esc(jenis[m.jenis] || m.jenis)}</td><td class="text-end">${m.jenis === "OPNAME" && m.jumlah > 0 ? "+" : ""}${m.jumlah}</td><td class="text-end">${m.stok_setelah}</td><td>${esc(m.keterangan || "")}</td><td>${esc(m.nama_oleh || "")}</td></tr>`).join("") || '<tr><td colspan="6" class="text-muted">Belum ada.</td></tr>'}
    </tbody></table></div>` });
}

/** Stok obat & bahan P3K UKS: daftar, mutasi stok, pengingat menipis dan kedaluwarsa. */
export default function ObatUks({ pil }) {
  const [d, setD] = useState(null);
  const terbaru = useTerbaru();
  const muat = useCallback(() => terbaru(minta("GET", "/uks/obat")).then((r) => setD(r)).catch(gagal), [terbaru]);
  useEffect(() => { muat(); }, [muat]);
  const muatTerkini = useRef(muat);
  muatTerkini.current = muat;
  const segar = (ok) => { if (ok) muatTerkini.current(); };
  const ubahAktif = (o) => minta("PUT", `/uks/obat/${o.id}`, { nama: o.nama, satuan: o.satuan, stok_minimum: o.stok_minimum, kedaluwarsa: o.kedaluwarsa, keterangan: o.keterangan, aktif: !o.aktif })
    .then((r) => { toast(o.aktif ? "Obat dinonaktifkan." : "Obat diaktifkan."); muatTerkini.current(); }).catch(gagal);
  const hapus = async (o) => { if (await yakin(`Hapus ${o.nama}?`, "Obat yang sudah punya riwayat stok hanya dinonaktifkan.")) minta("DELETE", `/uks/obat/${o.id}`).then((r) => { toast(r.message); muatTerkini.current(); }).catch(gagal); };
  const kelola = pil.boleh.petugas;

  return (
    <div data-obat-uks>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
        <div className="small text-muted me-auto">Stok berkurang otomatis saat obat dipilih di kunjungan UKS. Catat stok masuk, obat yang dibuang, dan hasil hitung fisik (opname) di sini.</div>
        {kelola && <button type="button" className="btn btn-sm btn-primary" onClick={async () => segar(await formObat())} data-tambah-obat><i className="bi bi-plus-lg me-1"></i>Tambah obat</button>}
      </div>
      {!d ? <div className="text-muted small">Memuat…</div> : !d.data.length ? <div className="text-muted small py-3 text-center border rounded">Belum ada obat. Tambahkan isi kotak P3K UKS.</div> : (
        <div className="table-responsive"><table className="table table-sm align-middle" data-tabel-obat>
          <thead><tr><th>Obat/bahan</th><th className="text-end">Stok</th><th>Kedaluwarsa</th><th>Keadaan</th><th></th></tr></thead>
          <tbody>{d.data.map((o) => (
            <tr key={o.id} className={o.aktif ? "" : "text-muted"} data-obat={o.nama}>
              <td><div className="fw-semibold">{o.nama}</div>{o.keterangan && <div className="small text-muted">{o.keterangan}</div>}</td>
              <td className="text-end" data-stok-obat><b>{o.stok}</b> {o.satuan}<div className="small text-muted">batas {o.stok_minimum}</div></td>
              <td>{o.kedaluwarsa ? tgl(o.kedaluwarsa) : "-"}</td>
              <td>{!o.aktif ? <span className="badge text-bg-secondary">Nonaktif</span> : <>
                {o.habis && <span className="badge text-bg-danger me-1">Habis</span>}{o.menipis && <span className="badge text-bg-warning me-1">Menipis</span>}
                {o.lewat && <span className="badge text-bg-danger me-1">Kedaluwarsa</span>}{o.segera && <span className="badge text-bg-info me-1">Segera kedaluwarsa</span>}
                {!o.habis && !o.menipis && !o.lewat && !o.segera && <span className="badge text-bg-success">Baik</span>}</>}</td>
              <td className="text-end text-nowrap">
                {kelola && o.aktif && <>
                  <button type="button" className="btn btn-sm btn-outline-success me-1" onClick={async () => segar(await formMutasi(o, "MASUK", pil.hari_ini))} data-stok-masuk>Masuk</button>
                  <button type="button" className="btn btn-sm btn-outline-danger me-1" onClick={async () => segar(await formMutasi(o, "BUANG", pil.hari_ini))} disabled={o.stok <= 0}>Buang</button>
                  <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={async () => segar(await formMutasi(o, "OPNAME", pil.hari_ini))}>Opname</button>
                </>}
                <button type="button" className="btn btn-sm btn-link" onClick={() => riwayat(o, d.jenis_mutasi)}>Riwayat</button>
                {kelola && <button type="button" className="btn btn-sm btn-link" onClick={async () => segar(await formObat(o))}>Ubah</button>}
                {kelola && <button type="button" className="btn btn-sm btn-link" onClick={() => ubahAktif(o)}>{o.aktif ? "Nonaktifkan" : "Aktifkan"}</button>}
                {kelola && <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => hapus(o)}>Hapus</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
