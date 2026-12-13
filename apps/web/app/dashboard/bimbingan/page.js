"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { cetakSuratPanggilan, eksporRekapBkPdf, eksporRekapBkXlsx } from "@/components/bimbingan/cetakBimbingan";
import { esc, gagal, gantiTabUrl, tgl, toast, useTerbaru, yakin } from "../administrasi/bantu";

const WARNA_STATUS = { DIBUKA: "danger", DIPANTAU: "warning", SELESAI: "success" };
const WARNA_PANGGIL = { DIUNDANG: "primary", HADIR: "success", TIDAK_HADIR: "danger", DIJADWAL_ULANG: "warning" };
const peta = (a) => Object.fromEntries((a || []).map((x) => [x.kode, x.nama]));
const namaPeriode = (p) => (p ? `${p.tahun_ajaran} ${p.semester}` : "");

/** Bimbingan & konseling (fitur C Tahap B): kasus per siswa, sesi rahasia, panggilan orang tua, rekap BK. */
export default function BimbinganPage() {
  const [pil, setPil] = useState(null);
  const [tab, setTab] = useState("kasus");
  const [galat, setGalat] = useState("");
  useEffect(() => {
    minta("GET", "/bimbingan/pilihan").then((r) => setPil(r.data)).catch((e) => setGalat(e.message));
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "rekap") setTab("rekap");
  }, []);
  const label = useMemo(() => (pil ? { kategori: peta(pil.kategori), status: peta(pil.status), sumber: peta(pil.sumber), sesi: peta(pil.jenis_sesi), panggil: peta(pil.status_panggilan) } : null), [pil]);

  if (galat) return <div className="container-fluid py-3"><div className="alert alert-warning">{galat}</div></div>;
  if (!pil) return <div className="container-fluid py-3 text-muted">Memuat…</div>;
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1300 }}>
      {pil.boleh.semua && <div className="small text-muted"><Link href="/dashboard/administrasi">Administrasi Sekolah</Link></div>}
      <h3 className="fw-bold mb-1"><i className="bi bi-life-preserver text-primary me-2"></i>Bimbingan & Konseling</h3>
      <p className="text-muted small mb-3">Isi kasus dan catatan sesi bersifat rahasia: hanya petugas BK, wali kelas siswa, dan konselornya. Tidak tampil di portal orang tua.</p>
      <ul className="nav nav-pills gap-1 mb-3" role="tablist">
        {[["kasus", "Kasus", "bi-folder2-open"], ["rekap", "Rekap", "bi-bar-chart"]].map(([id, n, ikon]) => (
          <li key={id} className="nav-item"><button type="button" role="tab" aria-selected={tab === id} className={`nav-link ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); gantiTabUrl(id); }}>
            <i className={`bi ${ikon} me-1`}></i>{n}</button></li>
        ))}
      </ul>
      {tab === "kasus" && <Kasus pil={pil} label={label} />}
      {tab === "rekap" && <Rekap pil={pil} label={label} />}
    </div>
  );
}

// ===================== FORMULIR =====================
async function formKasus(pil, awal = {}) {
  const opsi = (a, v) => a.map((x) => `<option value="${esc(x.kode ?? x.id)}" ${String(x.kode ?? x.id) === String(v ?? "") ? "selected" : ""}>${esc(x.nama ?? x.name)}</option>`).join("");
  const baru = !awal.id;
  const { value, isConfirmed } = await Swal.fire({
    title: baru ? "Buka kasus bimbingan" : "Ubah kasus", width: 620, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    html: `<div class="text-start">
      ${baru ? `<div class="row g-2 mb-2"><div class="col-5"><label class="form-label small" for="kKelas">Kelas</label><select id="kKelas" class="form-select"><option value="">Pilih…</option>${pil.kelas.map((k) => `<option value="${esc(k.id_kelas)}" ${k.id_kelas === awal.id_kelas ? "selected" : ""}>${esc(k.nama_kelas)}</option>`).join("")}</select></div>
        <div class="col-7"><label class="form-label small" for="kSiswa">Siswa</label><select id="kSiswa" class="form-select"><option value="">Pilih kelas dulu</option></select></div></div>` : ""}
      <label class="form-label small" for="kJudul">Judul singkat</label><input id="kJudul" class="form-control mb-2" maxlength="150" value="${esc(awal.judul || "")}" placeholder="Misalnya: Sering terlambat">
      <div class="row g-2 mb-2"><div class="col-6"><label class="form-label small" for="kKat">Kategori</label><select id="kKat" class="form-select">${opsi(pil.kategori, awal.kategori)}</select></div>
        <div class="col-6"><label class="form-label small" for="kKons">Konselor/penanggung jawab</label><select id="kKons" class="form-select"><option value="">${baru ? "Saya sendiri" : "Belum ditentukan"}</option>${opsi(pil.konselor, awal.id_konselor)}</select></div></div>
      <label class="form-label small" for="kLatar">Latar belakang (rahasia)</label><textarea id="kLatar" class="form-control" rows="4" maxlength="5000">${esc(awal.latar || "")}</textarea>
    </div>`,
    didOpen: () => {
      const kelas = document.getElementById("kKelas");
      if (!kelas) return;
      const isi = async () => {
        const sel = document.getElementById("kSiswa");
        if (!kelas.value) { sel.innerHTML = '<option value="">Pilih kelas dulu</option>'; return; }
        const r = await minta("GET", `/bimbingan/siswa?id_kelas=${encodeURIComponent(kelas.value)}`).catch(() => ({ data: [] }));
        sel.innerHTML = '<option value="">Pilih siswa…</option>' + r.data.map((s) => `<option value="${esc(s.id_siswa)}" ${s.id_siswa === awal.id_siswa ? "selected" : ""}>${esc(s.nama_siswa)}</option>`).join("");
      };
      kelas.addEventListener("change", isi);
      isi();
    },
    preConfirm: () => {
      const v = { judul: document.getElementById("kJudul").value.trim(), kategori: document.getElementById("kKat").value,
        id_konselor: document.getElementById("kKons").value ? Number(document.getElementById("kKons").value) : null, latar: document.getElementById("kLatar").value };
      if (baru) v.id_siswa = document.getElementById("kSiswa").value;
      if (baru && !v.id_siswa) { Swal.showValidationMessage("Pilih siswa."); return false; }
      if (!v.judul) { Swal.showValidationMessage("Tulis judul singkat."); return false; }
      return v;
    },
  });
  if (!isConfirmed) return null;
  try {
    const r = baru ? await minta("POST", "/bimbingan/kasus", { ...value, sumber: awal.sumber || "MANUAL" }) : await minta("PUT", `/bimbingan/kasus/${awal.id}`, value);
    toast(r.message);
    return r.data;
  } catch (e) { gagal(e); return null; }
}

// ===================== KASUS =====================
function Kasus({ pil, label }) {
  const [status, setStatus] = useState("AKTIF");
  const [kelas, setKelas] = useState("");
  const [cari, setCari] = useState("");
  const [daftar, setDaftar] = useState(null);
  const [buka, setBuka] = useState(null);
  const [detail, setDetail] = useState(null);
  const terbaru = useTerbaru();
  const terbaruDetail = useTerbaru();

  const muat = useCallback(() => {
    const q = new URLSearchParams({ status, ...(kelas ? { id_kelas: kelas } : {}), ...(cari.trim() ? { q: cari.trim() } : {}) });
    terbaru(minta("GET", `/bimbingan/kasus?${q}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [status, kelas, cari, terbaru]);
  useEffect(() => { const t = setTimeout(muat, 250); return () => clearTimeout(t); }, [muat]);
  const muatDetail = useCallback((id) => { setBuka(id); terbaruDetail(minta("GET", `/bimbingan/kasus/${id}`)).then((r) => setDetail(r.data)).catch(gagal); }, [terbaruDetail]);

  // Tautan dari Poin Karakter: ?buka=<id_siswa>&kelas=<id_kelas>&sumber=KARAKTER langsung membuka formulir kasus baru
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("buka");
    if (!id || !pil.boleh.buka) return;
    window.history.replaceState(null, "", window.location.pathname);
    formKasus(pil, { id_siswa: id, id_kelas: q.get("kelas") || "", sumber: q.get("sumber") || "WALI" }).then((d) => { if (d) { muat(); setBuka(d.id); setDetail(d); } });
  }, [pil, muat]);

  const baru = async () => { const d = await formKasus(pil); if (d) { muat(); setBuka(d.id); setDetail(d); } };
  const segar = (d) => { if (d) setDetail(d); muat(); };

  return (
    <div className="row g-3" data-bimbingan>
      <div className="col-lg-5">
        <div className="d-flex flex-wrap gap-2 mb-2">
          <select className="form-select form-select-sm w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="AKTIF">Aktif (dibuka & dipantau)</option>{pil.status.map((s) => <option key={s.kode} value={s.kode}>{s.nama}</option>)}<option value="SEMUA">Semua</option>
          </select>
          {pil.kelas.length > 1 && (
            <select className="form-select form-select-sm w-auto" aria-label="Kelas" value={kelas} onChange={(e) => setKelas(e.target.value)}>
              <option value="">Semua kelas</option>{pil.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
            </select>
          )}
          <input className="form-control form-control-sm" style={{ maxWidth: 180 }} placeholder="Cari siswa/judul" aria-label="Cari" value={cari} onChange={(e) => setCari(e.target.value)} />
          {pil.boleh.buka && <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={baru} data-kasus-baru><i className="bi bi-plus-lg me-1"></i>Kasus baru</button>}
        </div>
        {!daftar ? <div className="text-muted small">Memuat…</div> : !daftar.length ? <div className="text-muted small py-3">Tidak ada kasus.</div> : (
          <div className="list-group" data-daftar-kasus>
            {daftar.map((k) => (
              <button key={k.id} type="button" className={`list-group-item list-group-item-action ${buka === k.id ? "active" : ""}`} onClick={() => muatDetail(k.id)} data-kasus={k.nama_siswa}>
                <div className="d-flex gap-2 align-items-start">
                  <div className="me-auto text-start">
                    <div className="fw-semibold">{k.nama_siswa} <span className="small fw-normal opacity-75">· {k.nama_kelas}</span></div>
                    <div className="small">{k.judul}</div>
                    <div className="small opacity-75">{label.kategori[k.kategori]} · {k.jumlah_sesi} sesi{k.sesi_terakhir ? ` · terakhir ${tgl(k.sesi_terakhir)}` : ""}{k.konselor ? ` · ${k.konselor}` : ""}</div>
                    {k.panggilan_berikut && <div className="small"><i className="bi bi-calendar-event me-1"></i>Pertemuan orang tua {tgl(k.panggilan_berikut.tanggal)} {k.panggilan_berikut.jam}</div>}
                  </div>
                  <span className={`badge text-bg-${WARNA_STATUS[k.status]}`}>{label.status[k.status]}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="col-lg-7">
        {detail && buka === detail.id ? <Detail d={detail} pil={pil} label={label} onBerubah={segar} onHapus={() => { setBuka(null); setDetail(null); muat(); }} />
          : <div className="text-muted small border rounded p-4 text-center">Pilih kasus untuk melihat sesi, panggilan orang tua, dan statusnya.</div>}
      </div>
    </div>
  );
}

function Detail({ d, pil, label, onBerubah, onHapus }) {
  const ubah = d.boleh_tangani;
  const kirim = (metode, url, isi) => minta(metode, url, isi).then((r) => { toast(r.message); onBerubah(r.data); return r; }).catch((e) => { gagal(e); return null; });

  const gantiStatus = async (s) => {
    let ringkasan = d.ringkasan_akhir;
    if (s === "SELESAI") {
      const r = await Swal.fire({ title: "Tutup kasus", input: "textarea", inputValue: ringkasan || "", inputLabel: "Ringkasan akhir (rahasia): hasil dan kesepakatan", inputAttributes: { maxlength: 5000 },
        showCancelButton: true, confirmButtonText: "Tutup kasus", cancelButtonText: "Batal", inputValidator: (v) => (!v.trim() ? "Ringkasan akhir wajib diisi." : null) });
      if (!r.isConfirmed) return;
      ringkasan = r.value;
    }
    kirim("PUT", `/bimbingan/kasus/${d.id}`, { status: s, ...(s === "SELESAI" ? { ringkasan_akhir: ringkasan } : {}) });
  };
  const sesi = async (x) => {
    const { value, isConfirmed } = await Swal.fire({ title: x ? "Ubah sesi" : "Catat sesi bimbingan", width: 600, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      html: `<div class="text-start"><div class="row g-2 mb-2"><div class="col-5"><label class="form-label small" for="sTgl">Tanggal</label><input id="sTgl" type="date" class="form-control" max="${pil.hari_ini}" value="${x?.tanggal || pil.hari_ini}"></div>
        <div class="col-7"><label class="form-label small" for="sJenis">Jenis</label><select id="sJenis" class="form-select">${pil.jenis_sesi.map((j) => `<option value="${j.kode}" ${j.kode === x?.jenis ? "selected" : ""}>${esc(j.nama)}</option>`).join("")}</select></div></div>
        <label class="form-label small" for="sCat">Catatan (rahasia)</label><textarea id="sCat" class="form-control mb-2" rows="4" maxlength="5000">${esc(x?.catatan || "")}</textarea>
        <label class="form-label small" for="sRen">Rencana tindak lanjut</label><textarea id="sRen" class="form-control" rows="2" maxlength="2000">${esc(x?.rencana || "")}</textarea></div>`,
      preConfirm: () => {
        const v = { tanggal: document.getElementById("sTgl").value, jenis: document.getElementById("sJenis").value, catatan: document.getElementById("sCat").value.trim(), rencana: document.getElementById("sRen").value.trim() || null };
        if (v.catatan.length < 5) { Swal.showValidationMessage("Tulis catatan sesi."); return false; }
        return v;
      } });
    if (isConfirmed) kirim(x ? "PUT" : "POST", x ? `/bimbingan/sesi/${x.id}` : `/bimbingan/kasus/${d.id}/sesi`, value);
  };
  const panggil = async () => {
    const { value, isConfirmed } = await Swal.fire({ title: "Panggilan orang tua", width: 600, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      html: `<div class="text-start"><div class="row g-2 mb-2"><div class="col-6"><label class="form-label small" for="pNo">Nomor surat (boleh kosong)</label><input id="pNo" class="form-control" maxlength="60"></div>
        <div class="col-6"><label class="form-label small" for="pSurat">Tanggal surat</label><input id="pSurat" type="date" class="form-control" value="${pil.hari_ini}"></div>
        <div class="col-6"><label class="form-label small" for="pTgl">Tanggal pertemuan</label><input id="pTgl" type="date" class="form-control" min="${pil.hari_ini}"></div>
        <div class="col-6"><label class="form-label small" for="pJam">Pukul (WIT)</label><input id="pJam" type="time" class="form-control" value="09:00"></div></div>
        <label class="form-label small" for="pTempat">Tempat</label><input id="pTempat" class="form-control mb-2" maxlength="120" value="Ruang guru">
        <label class="form-label small" for="pPerlu">Keperluan (tercetak di surat; tulis umum, tanpa hal rahasia)</label><input id="pPerlu" class="form-control" maxlength="500" value="Membicarakan perkembangan ananda di sekolah"></div>`,
      preConfirm: () => {
        const v = { nomor: document.getElementById("pNo").value.trim() || null, tanggal_surat: document.getElementById("pSurat").value, tanggal_temu: document.getElementById("pTgl").value,
          jam_temu: document.getElementById("pJam").value, tempat: document.getElementById("pTempat").value.trim(), keperluan: document.getElementById("pPerlu").value.trim() };
        if (!v.tanggal_temu) { Swal.showValidationMessage("Isi tanggal pertemuan."); return false; }
        return v;
      } });
    if (!isConfirmed) return;
    const r = await kirim("POST", `/bimbingan/kasus/${d.id}/panggilan`, value);
    if (r && (await yakin("Cetak surat panggilan sekarang?", "Surat bertanda tangan bisa dicetak atau disimpan sebagai PDF.", "Cetak"))) cetakSuratPanggilan(r.data, r.data.panggilan.reduce((a, b) => (b.id > a.id ? b : a)));
  };
  const hasilPanggil = async (p) => {
    const { value, isConfirmed } = await Swal.fire({ title: "Hasil pertemuan", width: 560, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      html: `<div class="text-start"><label class="form-label small" for="hStatus">Status</label><select id="hStatus" class="form-select mb-2">${pil.status_panggilan.map((s) => `<option value="${s.kode}" ${s.kode === p.status ? "selected" : ""}>${esc(s.nama)}</option>`).join("")}</select>
        <label class="form-label small" for="hHasil">Hasil dan kesepakatan (rahasia)</label><textarea id="hHasil" class="form-control" rows="4" maxlength="3000">${esc(p.hasil || "")}</textarea></div>`,
      preConfirm: () => ({ status: document.getElementById("hStatus").value, hasil: document.getElementById("hHasil").value.trim() || null }) });
    if (isConfirmed) kirim("PUT", `/bimbingan/panggilan/${p.id}`, value);
  };
  const hapusKasus = async () => {
    if (!(await yakin("Hapus kasus ini?", "Semua sesi dan panggilan di dalamnya ikut terhapus."))) return;
    minta("DELETE", `/bimbingan/kasus/${d.id}`).then((r) => { toast(r.message); onHapus(); }).catch(gagal);
  };
  const hapusSesi = async (x) => { if (await yakin("Hapus sesi ini?", tgl(x.tanggal))) kirim("DELETE", `/bimbingan/sesi/${x.id}`); };
  const wa = d.orang_tua?.no_wa ? `https://wa.me/${String(d.orang_tua.no_wa).replace(/\D/g, "").replace(/^0/, "62")}` : null;

  return (
    <div className="card" data-detail-kasus={d.nama_siswa}>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-2 align-items-start mb-2">
          <div className="me-auto">
            <div className="small text-muted">{d.nama_kelas} · {label.kategori[d.kategori]} · {label.sumber[d.sumber]} · dibuka {tgl(d.tanggal_buka)}{d.dibuka_oleh ? ` oleh ${d.dibuka_oleh}` : ""}</div>
            <h2 className="h5 mb-0">{d.nama_siswa}: {d.judul}</h2>
            <div className="small">Konselor: {d.konselor || "-"}</div>
          </div>
          <span className={`badge fs-6 text-bg-${WARNA_STATUS[d.status]}`} data-status-kasus>{label.status[d.status]}</span>
        </div>
        {!d.rahasia && <div className="alert alert-secondary small py-2">Isi kasus bersifat rahasia dan tidak ditampilkan untuk akun Anda.</div>}
        {ubah && (
          <div className="d-flex flex-wrap gap-2 mb-3">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => sesi(null)} disabled={d.status === "SELESAI"} data-catat-sesi><i className="bi bi-chat-square-text me-1"></i>Catat sesi</button>
            <button type="button" className="btn btn-sm btn-outline-primary" onClick={panggil} disabled={d.status === "SELESAI"} data-panggil-ortu><i className="bi bi-envelope-paper me-1"></i>Panggil orang tua</button>
            {d.status !== "DIPANTAU" && <button type="button" className="btn btn-sm btn-outline-warning" onClick={() => gantiStatus("DIPANTAU")}>{d.status === "SELESAI" ? "Buka kembali (pantau)" : "Pantau"}</button>}
            {d.status !== "SELESAI" && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => gantiStatus("SELESAI")} data-tutup-kasus>Tutup kasus</button>}
            <button type="button" className="btn btn-sm btn-link" onClick={async () => { const x = await formKasus(pil, { ...d, latar: d.latar }); if (x) onBerubah(x); }}>Ubah</button>
            {pil.boleh.petugas && <button type="button" className="btn btn-sm btn-link text-danger" onClick={hapusKasus}>Hapus</button>}
          </div>
        )}
        {d.rahasia && d.latar && <div className="mb-3"><div className="small text-muted">Latar belakang</div><div style={{ whiteSpace: "pre-wrap" }}>{d.latar}</div></div>}
        {d.rahasia && d.ringkasan_akhir && <div className="mb-3 p-2 rounded bg-success-subtle"><div className="small text-muted">Ringkasan akhir ({tgl(d.tanggal_selesai)})</div><div style={{ whiteSpace: "pre-wrap" }}>{d.ringkasan_akhir}</div></div>}
        {d.rahasia && Object.keys(d.orang_tua || {}).length > 0 && (
          <div className="small mb-3"><i className="bi bi-people me-1"></i>{[d.orang_tua.ayah && `Ayah: ${d.orang_tua.ayah}`, d.orang_tua.ibu && `Ibu: ${d.orang_tua.ibu}`, d.orang_tua.wali && `Wali: ${d.orang_tua.wali}`].filter(Boolean).join(" · ")}
            {wa && <a className="ms-2" href={wa} target="_blank" rel="noreferrer"><i className="bi bi-whatsapp me-1"></i>{d.orang_tua.no_wa}</a>}</div>
        )}
        {d.karakter?.length > 0 && (
          <div className="mb-3"><div className="small text-muted mb-1">Catatan poin karakter yang dirujuk</div>
            <ul className="small mb-0">{d.karakter.map((c) => <li key={c.id}>{tgl(c.tanggal)}: {c.nama_butir}{c.keterangan ? ` (${c.keterangan})` : ""}</li>)}</ul></div>
        )}

        <h3 className="h6 mt-3">Panggilan orang tua</h3>
        {!d.panggilan.length ? <div className="small text-muted mb-2">Belum ada.</div> : (
          <div className="list-group mb-3" data-daftar-panggilan>
            {d.panggilan.map((p) => (
              <div key={p.id} className="list-group-item">
                <div className="d-flex flex-wrap gap-2 align-items-start">
                  <div className="me-auto">
                    <div className="fw-semibold">{tgl(p.tanggal_temu)} pukul {p.jam_temu} · {p.tempat}</div>
                    {p.keperluan && <div className="small">{p.keperluan}</div>}
                    {p.hasil && <div className="small text-success mt-1" style={{ whiteSpace: "pre-wrap" }}>{p.hasil}</div>}
                  </div>
                  <span className={`badge text-bg-${WARNA_PANGGIL[p.status]}`}>{label.panggil[p.status]}</span>
                  {ubah && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSuratPanggilan(d, p)}><i className="bi bi-printer me-1"></i>Surat</button>}
                  {ubah && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => hasilPanggil(p)} data-hasil-panggilan>Hasil</button>}
                </div>
              </div>
            ))}
          </div>
        )}

        <h3 className="h6">Sesi bimbingan ({d.sesi.length})</h3>
        {!d.sesi.length ? <div className="small text-muted">Belum ada sesi.</div> : (
          <div className="list-group" data-daftar-sesi>
            {d.sesi.map((x) => (
              <div key={x.id} className="list-group-item">
                <div className="small text-muted">{tgl(x.tanggal)} · {label.sesi[x.jenis]}{x.nama_pencatat ? ` · ${x.nama_pencatat}` : ""}
                  {x.boleh_ubah && <><button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={() => sesi(x)}>Ubah</button><button type="button" className="btn btn-link btn-sm p-0 ms-2 text-danger" onClick={() => hapusSesi(x)}>Hapus</button></>}</div>
                {x.catatan && <div style={{ whiteSpace: "pre-wrap" }}>{x.catatan}</div>}
                {x.rencana && <div className="small text-primary mt-1"><i className="bi bi-arrow-right-circle me-1"></i>{x.rencana}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ===================== REKAP =====================
function Rekap({ pil, label }) {
  const [periode, setPeriode] = useState(pil.id_periode || pil.periode[0]?.id_periode || "");
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); if (periode) minta("GET", `/bimbingan/rekap?id_periode=${encodeURIComponent(periode)}`).then((r) => setD(r.data)).catch(gagal); }, [periode]);
  const p = pil.periode.find((x) => x.id_periode === periode);
  const kartu = (judul, a) => (
    <div className="col-md-6 col-xl-3"><div className="card h-100"><div className="card-header small fw-semibold">{judul}</div>
      <ul className="list-group list-group-flush">{a.map((x) => <li key={x.kode} className="list-group-item d-flex small py-1"><span className="me-auto">{x.nama}</span><b>{x.jumlah}</b></li>)}</ul></div></div>
  );
  return (
    <div data-rekap-bk>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label className="form-label small mb-1" htmlFor="bk-periode">Semester</label>
          <select id="bk-periode" className="form-select form-select-sm" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {pil.periode.map((x) => <option key={x.id_periode} value={x.id_periode}>{namaPeriode(x)}{x.id_periode === pil.id_periode ? " (aktif)" : ""}</option>)}
          </select></div>
        {d && <div className="ms-auto d-flex gap-2">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => eksporRekapBkPdf(d, namaPeriode(p)).catch(gagal)}><i className="bi bi-filetype-pdf me-1"></i>PDF</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => eksporRekapBkXlsx(d, namaPeriode(p), label).catch(gagal)}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
        </div>}
      </div>
      {!d ? <div className="text-muted">Memuat rekap…</div> : (
        <>
          <p className="mb-2"><b>{d.jumlah}</b> kasus, <b>{d.jumlah_sesi}</b> sesi bimbingan.</p>
          <div className="row g-2 mb-3">{kartu("Status", d.per_status)}{kartu("Kategori", d.per_kategori)}{kartu("Jenis sesi", d.sesi)}{kartu("Panggilan orang tua", d.panggilan)}</div>
          <div className="card"><div className="card-header small fw-semibold">Per kelas</div>
            <div className="table-responsive"><table className="table table-sm mb-0"><thead><tr><th>Kelas</th><th className="text-end">Kasus</th><th className="text-end">Selesai</th></tr></thead>
              <tbody>{d.per_kelas.length ? d.per_kelas.map((k) => <tr key={k.kelas}><td>{k.kelas}</td><td className="text-end">{k.jumlah}</td><td className="text-end">{k.selesai}</td></tr>)
                : <tr><td colSpan={3} className="text-muted">Belum ada kasus.</td></tr>}</tbody></table></div></div>
          <div className="small text-muted mt-2">Rekap hanya memuat angka; isi kasus dan catatan konseling tetap rahasia.</div>
        </>
      )}
    </div>
  );
}
