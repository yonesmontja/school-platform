"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import PemindaiQr from "@/components/perpustakaan/PemindaiQr";
import Literasi from "@/components/perpustakaan/Literasi";
import { bacaImpor, cetakLabel, eksporLaporanPdf, eksporLaporanXlsx, unduhTemplatImpor } from "@/components/perpustakaan/cetakPerpustakaan";
import { esc, gagal, gantiTabUrl, kirimForm, nilai, tgl, toast, useTerbaru, yakin } from "../administrasi/bantu";

const STATUS = { DIPINJAM: ["Dipinjam", "primary"], KEMBALI: ["Dikembalikan", "success"], HILANG: ["Hilang", "dark"] };
const TINDAK = { MENUNGGU: "Menunggu penggantian", DIGANTI: "Diganti", DIMAAFKAN: "Dimaafkan" };
const JENIS = { SISWA: "Siswa", GURU: "Guru/staf", KELAS: "Kelas" };

function LencanaPinjam({ p }) {
  if (p.status === "DIPINJAM" && p.terlambat > 0) return <span className="badge text-bg-danger">Terlambat {p.terlambat} hari</span>;
  const [n, w] = STATUS[p.status] || [p.status, "secondary"];
  return <span className={`badge text-bg-${w}`}>{n}{p.status === "HILANG" && p.tindak_lanjut ? ` · ${TINDAK[p.tindak_lanjut]}` : ""}{p.status === "KEMBALI" && p.kondisi_kembali === "RUSAK" ? " · rusak" : ""}</span>;
}

/** Perpustakaan (Tahap A): sirkulasi lewat pindai QR, katalog & label, laporan, aturan; wali kelas & guru melihat pinjamannya. */
export default function PerpustakaanPage() {
  const [pilihan, setPilihan] = useState(null);
  const [ringkas, setRingkas] = useState(null);
  const [tab, setTab] = useState(null);
  const [galat, setGalat] = useState("");

  const tabs = useMemo(() => {
    if (!pilihan) return [];
    const b = pilihan.boleh;
    return [
      b.lihat && { id: "sirkulasi", label: "Sirkulasi", ikon: "bi-arrow-left-right" },
      b.lihat && { id: "katalog", label: "Katalog & Label", ikon: "bi-book" },
      b.lihat && { id: "laporan", label: "Laporan", ikon: "bi-bar-chart" },
      b.aturan && { id: "aturan", label: "Aturan", ikon: "bi-sliders" },
      b.wali && { id: "kelas", label: "Kelas saya", ikon: "bi-people" },
      b.literasi && { id: "literasi", label: "Literasi", ikon: "bi-book-half" },
      b.saya && { id: "saya", label: "Pinjaman saya", ikon: "bi-person" },
    ].filter(Boolean);
  }, [pilihan]);

  const muatRingkas = useCallback(() => minta("GET", "/perpustakaan/ringkasan").then((r) => setRingkas(r.data)).catch(() => {}), []);
  useEffect(() => {
    minta("GET", "/perpustakaan/pilihan").then((r) => {
      setPilihan(r.data);
      if (r.data.boleh.lihat) muatRingkas();
    }).catch((e) => setGalat(e.message));
  }, [muatRingkas]);
  useEffect(() => {
    if (!tabs.length || tab) return;
    const q = new URLSearchParams(window.location.search).get("tab");
    setTab(tabs.some((t) => t.id === q) ? q : tabs[0].id);
  }, [tabs, tab]);
  const pindah = (t) => { setTab(t); gantiTabUrl(t); if (pilihan?.boleh.lihat) muatRingkas(); };

  if (galat) return <div className="container-fluid py-3"><div className="alert alert-warning">{galat}</div></div>;
  if (!pilihan || !tab) return <div className="container-fluid py-3 text-muted">{pilihan && !tabs.length ? "Menu ini untuk petugas perpustakaan, wali kelas, guru, dan pengelola sekolah." : "Memuat…"}</div>;
  const props = { pilihan, kelola: pilihan.boleh.kelola, segarkan: muatRingkas };
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1250 }}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="me-auto">
          {pilihan.boleh.lihat && <div className="small text-muted"><Link href="/dashboard/administrasi">Administrasi Sekolah</Link></div>}
          <h3 className="fw-bold mb-0"><i className="bi bi-book text-primary me-2"></i>Perpustakaan</h3>
        </div>
        {pilihan.boleh.lihat && !pilihan.boleh.kelola && <span className="badge text-bg-secondary">Mode lihat saja</span>}
      </div>
      {ringkas && pilihan.boleh.lihat && (
        <div className="row g-2 mb-3" data-ringkasan-perpustakaan>
          {[
            ["Koleksi", `${ringkas.judul} judul`, `${ringkas.eksemplar} salinan tersedia`, "bi-book", "primary"],
            ["Sedang dipinjam", `${ringkas.dipinjam}`, ringkas.terlambat ? `${ringkas.terlambat} lewat tanggal kembali` : "tidak ada yang terlambat", "bi-arrow-left-right", ringkas.terlambat ? "danger" : "success"],
            ["Hari ini", `${ringkas.hari_ini} dipinjam`, `${ringkas.kembali_hari_ini} dikembalikan`, "bi-calendar-day", "info"],
            ["Buku hilang", `${ringkas.hilang_menunggu}`, "menunggu penggantian", "bi-journal-x", ringkas.hilang_menunggu ? "warning" : "secondary"],
          ].map(([j, n, sub, ikon, w]) => (
            <div key={j} className="col-6 col-lg-3"><div className="card h-100"><div className="card-body py-2">
              <div className="small text-muted"><i className={`bi ${ikon} text-${w} me-1`}></i>{j}</div><div className="fs-5 fw-bold">{n}</div><div className="small text-muted">{sub}</div>
            </div></div></div>
          ))}
        </div>
      )}
      <ul className="nav nav-pills flex-nowrap overflow-auto gap-1 mb-3" role="tablist">
        {tabs.map((t) => (
          <li key={t.id} className="nav-item">
            <button type="button" role="tab" aria-selected={tab === t.id} className={`nav-link text-nowrap ${tab === t.id ? "active" : ""}`} onClick={() => pindah(t.id)}>
              <i className={`bi ${t.ikon} me-1`}></i>{t.label}
            </button>
          </li>
        ))}
      </ul>
      {tab === "sirkulasi" && <Sirkulasi {...props} />}
      {tab === "katalog" && <Katalog {...props} />}
      {tab === "laporan" && <Laporan {...props} />}
      {tab === "aturan" && <Aturan {...props} />}
      {tab === "kelas" && <DaftarSederhana url="/perpustakaan/kelas" kosong="Tidak ada buku yang sedang dipinjam siswa kelas Anda." keterangan="Pinjaman siswa kelas binaan Anda dan buku yang dipinjam atas nama kelas. Ingatkan siswa yang terlambat; pengembalian dicatat petugas perpustakaan." />}
      {tab === "literasi" && <Literasi />}
      {tab === "saya" && <DaftarSederhana url="/perpustakaan/saya" kosong="Anda tidak sedang meminjam buku." keterangan="Buku perpustakaan yang tercatat atas nama Anda." />}
    </div>
  );
}

// ===================== SIRKULASI =====================
async function tanyaKembali(p) {
  const r = await Swal.fire({
    title: "Catat pengembalian", html: `<div class="text-start small"><b>${esc(p.judul)}</b> (${esc(p.kode)})<br>dari ${esc(p.peminjam)}</div>`,
    input: "radio", inputOptions: { BAIK: "Kondisi baik", RUSAK: "Rusak" }, inputValue: "BAIK",
    showCancelButton: true, confirmButtonText: "Kembalikan", cancelButtonText: "Batal",
  });
  return r.isConfirmed ? r.value : null;
}

async function tanyaHilang(p, pilihan) {
  const r = await Swal.fire({
    title: p.status === "HILANG" ? "Tindak lanjut buku hilang" : "Catat buku hilang", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
    html: `<div class="text-start small"><div class="mb-2"><b>${esc(p.judul)}</b> (${esc(p.kode)}) · ${esc(p.peminjam)}</div>
      <label class="form-label mb-0" for="iTindak">Tindak lanjut</label>
      <select id="iTindak" class="form-select form-select-sm mb-2">${pilihan.tindak.map((t) => `<option value="${t.kode}" ${p.tindak_lanjut === t.kode ? "selected" : ""}>${esc(t.nama)}</option>`).join("")}</select>
      <label class="form-label mb-0" for="iCat">Catatan</label><input id="iCat" class="form-control form-control-sm" value="${esc(p.catatan || "")}" placeholder="mis. diganti buku yang sama">
      <div class="text-muted mt-2">Tidak ada denda uang. "Diganti" membuat label ini tersedia lagi untuk buku pengganti.</div></div>`,
    preConfirm: () => ({ tindak_lanjut: nilai("iTindak"), catatan: nilai("iCat") || null }),
  });
  return r.isConfirmed ? r.value : null;
}

function AksiPinjam({ p, pilihan, kelola, onBerubah }) {
  if (!kelola) return null;
  const jalan = (janji) => janji.then((r) => { toast(r.message); onBerubah?.(); }).catch(gagal);
  return (
    <div className="d-flex gap-1 flex-wrap justify-content-end">
      {p.status === "DIPINJAM" && <>
        <button type="button" className="btn btn-sm btn-success" onClick={async () => { const k = await tanyaKembali(p); if (k) jalan(minta("POST", `/perpustakaan/pinjam/${p.id}/kembali`, { kondisi: k })); }}>Kembali</button>
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => jalan(minta("POST", `/perpustakaan/pinjam/${p.id}/perpanjang`))}>Perpanjang</button>
      </>}
      {(p.status === "DIPINJAM" || (p.status === "HILANG" && p.tindak_lanjut === "MENUNGGU")) && (
        <button type="button" className="btn btn-sm btn-outline-dark" onClick={async () => { const d = await tanyaHilang(p, pilihan); if (d) jalan(minta("POST", `/perpustakaan/pinjam/${p.id}/hilang`, d)); }}>{p.status === "HILANG" ? "Tindak lanjut" : "Hilang"}</button>
      )}
    </div>
  );
}

function Sirkulasi({ pilihan, kelola, segarkan }) {
  const [peminjam, setPeminjam] = useState(null);
  const [keranjang, setKeranjang] = useState([]);
  const [pesan, setPesan] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const [cari, setCari] = useState("");
  const [hasilCari, setHasilCari] = useState([]);
  const [kelasPinjam, setKelasPinjam] = useState("");
  const [jatuhTempo, setJatuhTempo] = useState("");
  const [versi, setVersi] = useState(0);

  const muatPeminjam = useCallback((jenis, id) => minta("GET", `/perpustakaan/peminjam/${jenis}/${encodeURIComponent(id)}`).then((r) => setPeminjam(r.data)).catch(gagal), []);
  const segar = () => { setVersi((v) => v + 1); segarkan(); if (peminjam) muatPeminjam(peminjam.jenis, peminjam.id); };

  useEffect(() => {
    if (cari.trim().length < 2) { setHasilCari([]); return undefined; }
    const t = setTimeout(() => minta("GET", `/perpustakaan/peminjam?q=${encodeURIComponent(cari.trim())}`).then((r) => setHasilCari(r.data)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [cari]);

  const pilihPeminjam = (jenis, id) => { setKeranjang([]); setPesan(null); setCari(""); setHasilCari([]); muatPeminjam(jenis, id); };

  const kembalikanCepat = (e) => minta("POST", "/perpustakaan/kembali", { kode: e.kode }).then((r) => { setPesan({ w: "success", t: r.message }); segar(); }).catch((x) => setPesan({ w: "warning", t: x.message }));

  const onKode = async (teks) => {
    setSibuk(true);
    try {
      const r = await minta("POST", "/perpustakaan/pindai", { kode: teks });
      if (r.data.jenis === "SISWA") { pilihPeminjam("SISWA", r.data.peminjam.id); return; }
      const e = r.data.eksemplar;
      if (e.pinjam) {
        if (!kelola) { setPesan({ w: "info", t: `${e.judul} (${e.kode}) sedang dipinjam ${e.pinjam.peminjam}, kembali ${tgl(e.pinjam.jatuh_tempo)}.` }); return; }
        const ok = await Swal.fire({ title: "Buku ini sedang dipinjam", html: `<b>${esc(e.judul)}</b> (${esc(e.kode)})<br>oleh ${esc(e.pinjam.peminjam)}${e.pinjam.terlambat ? ` · <span class="text-danger">terlambat ${e.pinjam.terlambat} hari</span>` : ""}`,
          showCancelButton: true, confirmButtonText: "Catat dikembalikan", cancelButtonText: "Batal", confirmButtonColor: "#198754" });
        if (ok.isConfirmed) await kembalikanCepat(e);
        return;
      }
      if (["HILANG", "DITARIK"].includes(e.kondisi)) { setPesan({ w: "warning", t: `${e.kode} berstatus ${e.kondisi.toLowerCase()}; tidak bisa dipinjam.` }); return; }
      if (!peminjam) { setPesan({ w: "info", t: `${e.judul} (${e.kode}) tersedia. Pindai kartu pelajar atau pilih peminjam dulu.` }); setKeranjang([e]); return; }
      setKeranjang((k) => (k.some((x) => x.kode === e.kode) ? k : [...k, e]));
      setPesan(null);
    } catch (x) { setPesan({ w: "warning", t: x.message }); } finally { setSibuk(false); }
  };

  const pinjamkan = () => {
    setSibuk(true);
    minta("POST", "/perpustakaan/pinjam", { jenis: peminjam.jenis, id: peminjam.id, kode: keranjang.map((x) => x.kode), jatuh_tempo: jatuhTempo || null })
      .then((r) => { setPesan({ w: "success", t: `${peminjam.nama}: ${r.message}` }); setKeranjang([]); setJatuhTempo(""); segar(); })
      .catch((x) => setPesan({ w: "warning", t: x.message })).finally(() => setSibuk(false));
  };

  const sisa = peminjam?.maks != null ? peminjam.maks - peminjam.pinjam.length : null;
  return (
    <>
      <div className="row g-3 mb-3">
        <div className="col-lg-5">
          <div className="card h-100"><div className="card-body">
            <h6 className="fw-bold"><i className="bi bi-qr-code-scan me-1"></i>Pindai</h6>
            <PemindaiQr onKode={onKode} sibuk={sibuk} petunjuk="Pinjam: pindai kartu pelajar lalu label buku. Kembali: cukup pindai label buku." />
            <hr />
            <label className="form-label small mb-1" htmlFor="cariPeminjam">Atau cari peminjam (siswa / guru)</label>
            <input id="cariPeminjam" className="form-control form-control-sm" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Ketik nama…" />
            {hasilCari.length > 0 && (
              <div className="list-group list-group-flush border rounded mt-1" style={{ maxHeight: 220, overflow: "auto" }}>
                {hasilCari.map((h) => (
                  <button key={`${h.jenis}-${h.id}`} type="button" className="list-group-item list-group-item-action py-1 small" onClick={() => pilihPeminjam(h.jenis, h.id)}>
                    {h.nama} <span className="text-muted">· {h.jenis === "GURU" ? "Guru/staf" : `Kelas ${h.kelas || "-"}`}</span>
                  </button>
                ))}
              </div>
            )}
            {kelola && (
              <div className="input-group input-group-sm mt-2">
                <span className="input-group-text">Pinjam kelas</span>
                <select className="form-select" value={kelasPinjam} onChange={(e) => setKelasPinjam(e.target.value)} aria-label="Kelas peminjam">
                  <option value="">Pilih kelas…</option>
                  {pilihan.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
                </select>
                <button type="button" className="btn btn-outline-secondary" disabled={!kelasPinjam} onClick={() => pilihPeminjam("KELAS", kelasPinjam)}>Pilih</button>
              </div>
            )}
          </div></div>
        </div>
        <div className="col-lg-7">
          <div className="card h-100" data-peminjam><div className="card-body">
            {pesan && <div className={`alert alert-${pesan.w} py-2 small`} data-pesan-sirkulasi>{pesan.t}</div>}
            {!peminjam ? (
              <div className="text-muted small">Belum ada peminjam dipilih.{keranjang.length > 0 && " Buku yang dipindai menunggu peminjam."}</div>
            ) : (
              <>
                <div className="d-flex align-items-center gap-2 mb-2">
                  {peminjam.foto_url ? <img src={peminjam.foto_url} alt="" width={44} height={58} className="rounded object-fit-cover" /> : <i className={`bi ${peminjam.jenis === "KELAS" ? "bi-people" : "bi-person-circle"} fs-2 text-muted`}></i>}
                  <div className="me-auto">
                    <div className="fw-bold" data-nama-peminjam>{peminjam.nama}</div>
                    <div className="small text-muted">{JENIS[peminjam.jenis]}{peminjam.jenis === "SISWA" && peminjam.kelas ? ` · Kelas ${peminjam.kelas}` : ""}
                      {sisa != null && ` · meminjam ${peminjam.pinjam.length} dari ${peminjam.maks}`}</div>
                    {!peminjam.aktif && <span className="badge text-bg-warning">Siswa tidak aktif</span>}
                    {peminjam.hilang_menunggu > 0 && <span className="badge text-bg-dark ms-1">{peminjam.hilang_menunggu} buku hilang belum diganti</span>}
                  </div>
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setPeminjam(null); setKeranjang([]); setPesan(null); }}>Selesai</button>
                </div>
                {peminjam.pinjam.length > 0 && (
                  <table className="table table-sm small align-middle mb-2"><tbody>
                    {peminjam.pinjam.map((p) => (
                      <tr key={p.id}><td><div className="fw-semibold">{p.judul}</div><div className="text-muted">{p.kode} · kembali {tgl(p.jatuh_tempo)}</div></td>
                        <td><LencanaPinjam p={p} /></td><td className="text-end"><AksiPinjam p={p} pilihan={pilihan} kelola={kelola} onBerubah={segar} /></td></tr>
                    ))}
                  </tbody></table>
                )}
                {kelola && (
                  <div className="border rounded p-2 bg-light">
                    <div className="small fw-semibold mb-1">Akan dipinjam {keranjang.length ? `(${keranjang.length})` : ""}</div>
                    {keranjang.length === 0 ? <div className="small text-muted">Pindai label buku yang akan dipinjam.</div> : (
                      <ul className="list-unstyled small mb-2" data-keranjang>
                        {keranjang.map((e) => (
                          <li key={e.kode} className="d-flex align-items-center gap-2"><i className="bi bi-book"></i><span className="me-auto">{e.judul} <span className="text-muted">({e.kode})</span></span>
                            <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => setKeranjang((k) => k.filter((x) => x.kode !== e.kode))} aria-label="Batalkan">×</button></li>
                        ))}
                      </ul>
                    )}
                    <div className="d-flex flex-wrap gap-2 align-items-center">
                      <label className="small text-muted" htmlFor="iJt">Kembali</label>
                      <input id="iJt" type="date" className="form-control form-control-sm" style={{ width: 160 }} value={jatuhTempo} min={pilihan.hari_ini} onChange={(e) => setJatuhTempo(e.target.value)} />
                      <span className="small text-muted me-auto">kosong = {peminjam.jenis === "KELAS" ? pilihan.aturan.lama_pinjam_kelas : pilihan.aturan.lama_pinjam} hari</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={!keranjang.length || sibuk} onClick={pinjamkan} data-pinjamkan>
                        <i className="bi bi-check2-circle me-1"></i>Pinjamkan
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div></div>
        </div>
      </div>
      <DaftarPinjam pilihan={pilihan} kelola={kelola} versi={versi} onBerubah={segar} />
    </>
  );
}

function DaftarPinjam({ pilihan, kelola, versi, onBerubah }) {
  const awal = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("status") : null;
  const [saring, setSaring] = useState({ status: ["AKTIF", "TERLAMBAT", "KEMBALI", "HILANG", "SEMUA"].includes(awal) ? awal : "AKTIF", q: "", id_kelas: "", jenis: "" });
  const [daftar, setDaftar] = useState(null);
  const terbaru = useTerbaru();
  const muat = useCallback(() => {
    const q = new URLSearchParams(Object.fromEntries(Object.entries(saring).filter(([, v]) => v)));
    terbaru(minta("GET", `/perpustakaan/pinjam?${q}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [saring, terbaru]);
  useEffect(() => { const t = setTimeout(muat, 250); return () => clearTimeout(t); }, [muat, versi]);
  const ubah = (k, v) => setSaring((s) => ({ ...s, [k]: v }));
  return (
    <div className="card"><div className="card-body">
      <div className="d-flex flex-wrap gap-2 mb-2 align-items-center">
        <h6 className="fw-bold mb-0 me-auto">Daftar peminjaman</h6>
        <select className="form-select form-select-sm w-auto" value={saring.status} onChange={(e) => ubah("status", e.target.value)} aria-label="Status">
          <option value="AKTIF">Sedang dipinjam</option><option value="TERLAMBAT">Terlambat</option><option value="KEMBALI">Sudah kembali</option><option value="HILANG">Hilang</option><option value="SEMUA">Semua</option>
        </select>
        <select className="form-select form-select-sm w-auto" value={saring.jenis} onChange={(e) => ubah("jenis", e.target.value)} aria-label="Jenis peminjam">
          <option value="">Semua peminjam</option>{Object.entries(JENIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <select className="form-select form-select-sm w-auto" value={saring.id_kelas} onChange={(e) => ubah("id_kelas", e.target.value)} aria-label="Kelas">
          <option value="">Semua kelas</option>{pilihan.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
        </select>
        <input className="form-control form-control-sm" style={{ width: 200 }} placeholder="Cari judul, kode, nama…" value={saring.q} onChange={(e) => ubah("q", e.target.value)} />
      </div>
      {!daftar ? <div className="text-muted small">Memuat…</div> : daftar.length === 0 ? <div className="text-muted small">Tidak ada data.</div> : (
        <div className="table-responsive"><table className="table table-sm table-hover small align-middle mb-0" data-daftar-pinjam>
          <thead><tr><th>Buku</th><th>Peminjam</th><th>Pinjam</th><th>Kembali</th><th>Status</th><th></th></tr></thead>
          <tbody>{daftar.map((p) => (
            <tr key={p.id}>
              <td><div className="fw-semibold">{p.judul}</div><div className="text-muted">{p.kode}</div></td>
              <td>{p.peminjam}<div className="text-muted">{JENIS[p.jenis]}{p.jenis === "SISWA" && p.kelas ? ` · ${p.kelas}` : ""}</div></td>
              <td>{tgl(p.tgl_pinjam)}{p.dicatat_oleh && <div className="text-muted">oleh {p.dicatat_oleh}</div>}</td>
              <td>{p.tgl_kembali ? tgl(p.tgl_kembali) : <>batas {tgl(p.jatuh_tempo)}</>}{p.perpanjang > 0 && <div className="text-muted">diperpanjang {p.perpanjang}×</div>}</td>
              <td><LencanaPinjam p={p} />{p.catatan && <div className="text-muted">{p.catatan}</div>}</td>
              <td className="text-end"><AksiPinjam p={p} pilihan={pilihan} kelola={kelola} onBerubah={onBerubah} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div></div>
  );
}

// ===================== KATALOG =====================
async function formBuku(pilihan, b) {
  const r = await Swal.fire({
    title: b ? "Ubah buku" : "Buku baru", width: 660, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
    html: `<div class="text-start small">
      <div class="mb-2"><label class="form-label mb-0" for="iJudul">Judul</label><input id="iJudul" class="form-control form-control-sm" value="${esc(b?.judul || "")}"></div>
      <div class="row g-2 mb-2"><div class="col-6"><label class="form-label mb-0" for="iPenulis">Penulis</label><input id="iPenulis" class="form-control form-control-sm" value="${esc(b?.penulis || "")}"></div>
        <div class="col-6"><label class="form-label mb-0" for="iPenerbit">Penerbit</label><input id="iPenerbit" class="form-control form-control-sm" value="${esc(b?.penerbit || "")}"></div></div>
      <div class="row g-2 mb-2"><div class="col-3"><label class="form-label mb-0" for="iTahun">Tahun</label><input id="iTahun" type="number" class="form-control form-control-sm" value="${b?.tahun ?? ""}"></div>
        <div class="col-5"><label class="form-label mb-0" for="iIsbn">ISBN (boleh kosong)</label><input id="iIsbn" class="form-control form-control-sm" value="${esc(b?.isbn || "")}"></div>
        <div class="col-4"><label class="form-label mb-0" for="iRak">Lokasi rak</label><input id="iRak" class="form-control form-control-sm" value="${esc(b?.lokasi_rak || "")}" placeholder="mis. A2"></div></div>
      <div class="row g-2 mb-2"><div class="col-6"><label class="form-label mb-0" for="iKat">Kategori</label><select id="iKat" class="form-select form-select-sm">${pilihan.kategori.map((k) => `<option value="${k.kode}" ${b?.kategori === k.kode ? "selected" : ""}>${esc(k.nama)}</option>`).join("")}</select></div>
        <div class="col-6"><label class="form-label mb-0" for="iJenjang">Jenjang baca</label><select id="iJenjang" class="form-select form-select-sm"><option value="">Semua</option>${pilihan.jenjang.map((k) => `<option value="${k.kode}" ${b?.jenjang === k.kode ? "selected" : ""}>${esc(k.nama)}</option>`).join("")}</select></div></div>
      ${b ? "" : `<div class="row g-2 mb-2"><div class="col-4"><label class="form-label mb-0" for="iJumlah">Jumlah salinan</label><input id="iJumlah" type="number" min="0" max="200" class="form-control form-control-sm" value="1"></div>
        <div class="col-8"><label class="form-label mb-0" for="iSumber">Sumber</label><input id="iSumber" class="form-control form-control-sm" placeholder="mis. BOS 2026, hibah"></div></div>`}
      <div><label class="form-label mb-0" for="iSinopsis">Sinopsis singkat</label><textarea id="iSinopsis" rows="2" class="form-control form-control-sm">${esc(b?.sinopsis || "")}</textarea></div></div>`,
    preConfirm: () => {
      const d = { judul: nilai("iJudul"), penulis: nilai("iPenulis") || null, penerbit: nilai("iPenerbit") || null, tahun: Number(nilai("iTahun")) || null, isbn: nilai("iIsbn") || null,
        lokasi_rak: nilai("iRak") || null, kategori: nilai("iKat"), jenjang: nilai("iJenjang") || null, sinopsis: nilai("iSinopsis") || null };
      if (!b) { d.jumlah = Number(nilai("iJumlah")) || 0; d.sumber = nilai("iSumber") || null; }
      if (!d.judul) { Swal.showValidationMessage("Judul wajib diisi."); return false; }
      return minta(b ? "PUT" : "POST", b ? `/perpustakaan/buku/${b.id}` : "/perpustakaan/buku", d).catch((e) => Swal.showValidationMessage(e.message));
    },
  });
  if (r.isConfirmed && r.value) { toast(r.value.message); return r.value; }
  return null;
}

function Katalog({ pilihan, kelola, segarkan }) {
  const [saring, setSaring] = useState({ q: "", kategori: "", jenjang: "", nonaktif: "" });
  const [daftar, setDaftar] = useState(null);
  const [detail, setDetail] = useState(null);
  const [pilih, setPilih] = useState([]);
  const terbaru = useTerbaru();
  const muat = useCallback(() => {
    const q = new URLSearchParams(Object.fromEntries(Object.entries(saring).filter(([, v]) => v)));
    terbaru(minta("GET", `/perpustakaan/buku?${q}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [saring, terbaru]);
  useEffect(() => { const t = setTimeout(muat, 250); return () => clearTimeout(t); }, [muat]);
  const bukaDetail = (id) => minta("GET", `/perpustakaan/buku/${id}`).then((r) => setDetail(r.data)).catch(gagal);
  const segar = () => { muat(); segarkan(); if (detail) bukaDetail(detail.id); };
  const namaKat = (k) => pilihan.kategori.find((x) => x.kode === k)?.nama || k;

  const impor = async (e) => {
    const berkas = e.target.files?.[0];
    e.target.value = "";
    if (!berkas) return;
    try {
      const baris = await bacaImpor(berkas);
      if (!baris.length) { Swal.fire("Berkas kosong", "Tidak ada baris buku di lembar pertama.", "info"); return; }
      const ok = await Swal.fire({ title: `Impor ${baris.length} judul?`, text: `Total ${baris.reduce((a, b) => a + (Number(b.jumlah) || 0), 0)} salinan akan mendapat kode label baru.`, showCancelButton: true, confirmButtonText: "Impor", cancelButtonText: "Batal" });
      if (!ok.isConfirmed) return;
      const r = await minta("POST", "/perpustakaan/buku/impor", { baris });
      Swal.fire("Selesai", r.message, "success"); segar();
    } catch (x) { Swal.fire("Belum bisa", x.message, "warning"); }
  };

  return (
    <div className="row g-3">
      <div className={detail ? "col-lg-7" : "col-12"}>
        <div className="card"><div className="card-body">
          <div className="d-flex flex-wrap gap-2 mb-2 align-items-center">
            <input className="form-control form-control-sm" style={{ width: 220 }} placeholder="Cari judul, penulis, ISBN, kode…" value={saring.q} onChange={(e) => setSaring({ ...saring, q: e.target.value })} />
            <select className="form-select form-select-sm w-auto" value={saring.kategori} onChange={(e) => setSaring({ ...saring, kategori: e.target.value })} aria-label="Kategori">
              <option value="">Semua kategori</option>{pilihan.kategori.map((k) => <option key={k.kode} value={k.kode}>{k.nama}</option>)}
            </select>
            <select className="form-select form-select-sm w-auto" value={saring.jenjang} onChange={(e) => setSaring({ ...saring, jenjang: e.target.value })} aria-label="Jenjang">
              <option value="">Semua jenjang</option>{pilihan.jenjang.map((k) => <option key={k.kode} value={k.kode}>{k.nama}</option>)}
            </select>
            <div className="form-check form-check-inline small mb-0"><input id="cNonaktif" type="checkbox" className="form-check-input" checked={!!saring.nonaktif} onChange={(e) => setSaring({ ...saring, nonaktif: e.target.checked ? "1" : "" })} /><label className="form-check-label" htmlFor="cNonaktif">Dikeluarkan</label></div>
            <div className="ms-auto d-flex gap-1 flex-wrap">
              {pilih.length > 0 && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => cetakLabel({ id_buku: pilih })}><i className="bi bi-qr-code me-1"></i>Label ({pilih.length} judul)</button>}
              {kelola && <>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={unduhTemplatImpor}><i className="bi bi-download me-1"></i>Templat</button>
                <label className="btn btn-sm btn-outline-secondary mb-0"><i className="bi bi-file-earmark-excel me-1"></i>Impor Excel<input type="file" accept=".xlsx" hidden onChange={impor} /></label>
                <button type="button" className="btn btn-sm btn-primary" onClick={async () => { const r = await formBuku(pilihan); if (r) { segar(); if (r.data?.id) bukaDetail(r.data.id); } }} data-buku-baru><i className="bi bi-plus-lg me-1"></i>Buku baru</button>
              </>}
            </div>
          </div>
          {!daftar ? <div className="text-muted small">Memuat…</div> : daftar.length === 0 ? <div className="text-muted small">Belum ada buku. {kelola && "Tambahkan satu per satu atau impor dari Excel."}</div> : (
            <div className="table-responsive"><table className="table table-sm table-hover small align-middle mb-0" data-katalog>
              <thead><tr><th style={{ width: 28 }}><input type="checkbox" className="form-check-input" aria-label="Pilih semua" checked={pilih.length > 0 && pilih.length === daftar.length} onChange={(e) => setPilih(e.target.checked ? daftar.map((b) => b.id) : [])} /></th>
                <th>Judul</th><th>Kategori</th><th>Rak</th><th className="text-end">Salinan</th><th className="text-end">Tersedia</th></tr></thead>
              <tbody>{daftar.map((b) => (
                <tr key={b.id} role="button" className={detail?.id === b.id ? "table-primary" : ""} onClick={() => bukaDetail(b.id)}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="form-check-input" aria-label={`Pilih ${b.judul}`} checked={pilih.includes(b.id)} onChange={(e) => setPilih((p) => (e.target.checked ? [...p, b.id] : p.filter((x) => x !== b.id)))} /></td>
                  <td><div className="d-flex gap-2 align-items-center">{b.sampul_url && <img src={b.sampul_url} alt="" width={26} height={36} className="rounded object-fit-cover" />}<div><div className="fw-semibold">{b.judul}</div><div className="text-muted">{[b.penulis, b.penerbit, b.tahun].filter(Boolean).join(" · ")}</div></div></div></td>
                  <td>{namaKat(b.kategori)}{b.jenjang && <div className="text-muted">{pilihan.jenjang.find((j) => j.kode === b.jenjang)?.nama}</div>}</td>
                  <td>{b.lokasi_rak || "-"}</td><td className="text-end">{b.eksemplar}</td>
                  <td className="text-end"><span className={`badge text-bg-${b.tersedia ? "success" : "secondary"}`}>{b.tersedia}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div></div>
      </div>
      {detail && <div className="col-lg-5"><DetailBuku d={detail} pilihan={pilihan} kelola={kelola} onTutup={() => setDetail(null)} onBerubah={segar} /></div>}
    </div>
  );
}

function DetailBuku({ d, pilihan, kelola, onTutup, onBerubah }) {
  const jalan = (janji) => janji.then((r) => { toast(r.message); onBerubah(); }).catch(gagal);
  const tambah = async () => {
    const r = await Swal.fire({ title: "Tambah salinan", showCancelButton: true, confirmButtonText: "Tambah", cancelButtonText: "Batal", focusConfirm: false,
      html: `<div class="text-start small"><label class="form-label mb-0" for="iN">Jumlah</label><input id="iN" type="number" min="1" max="200" value="1" class="form-control form-control-sm mb-2">
        <label class="form-label mb-0" for="iS">Sumber</label><input id="iS" class="form-control form-control-sm" placeholder="mis. BOS 2026"></div>`,
      preConfirm: () => ({ jumlah: Number(nilai("iN")) || 1, sumber: nilai("iS") || null }) });
    if (r.isConfirmed) jalan(minta("POST", `/perpustakaan/buku/${d.id}/eksemplar`, r.value));
  };
  const ubahSalinan = async (e) => {
    const r = await Swal.fire({ title: `Salinan ${e.kode}`, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
      html: `<div class="text-start small"><label class="form-label mb-0" for="iK">Kondisi</label><select id="iK" class="form-select form-select-sm mb-2">${pilihan.kondisi.map((k) => `<option value="${k.kode}" ${e.kondisi === k.kode ? "selected" : ""}>${esc(k.nama)}</option>`).join("")}</select>
        <label class="form-label mb-0" for="iC">Catatan</label><input id="iC" class="form-control form-control-sm" value="${esc(e.catatan || "")}"></div>`,
      preConfirm: () => ({ kondisi: nilai("iK"), catatan: nilai("iC") || null, sumber: e.sumber }) });
    if (r.isConfirmed) jalan(minta("PUT", `/perpustakaan/eksemplar/${e.id}`, r.value));
  };
  const sampul = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = "";
    if (f) jalan(kirimForm(`/perpustakaan/buku/${d.id}/sampul`, { sampul: f }));
  };
  const warna = { BAIK: "success", RUSAK: "warning", HILANG: "dark", DITARIK: "secondary" };
  return (
    <div className="card" data-detail-buku><div className="card-body">
      <div className="d-flex gap-2 mb-2">
        {d.sampul_url ? <img src={d.sampul_url} alt="" width={70} height={96} className="rounded object-fit-cover" /> : <div className="bg-light rounded d-flex align-items-center justify-content-center text-muted" style={{ width: 70, height: 96 }}><i className="bi bi-book fs-3"></i></div>}
        <div className="me-auto">
          <h5 className="fw-bold mb-0">{d.judul}</h5>
          <div className="small text-muted">{[d.penulis, d.penerbit, d.tahun].filter(Boolean).join(" · ")}</div>
          <div className="small">{pilihan.kategori.find((k) => k.kode === d.kategori)?.nama}{d.lokasi_rak && ` · Rak ${d.lokasi_rak}`}{d.isbn && ` · ISBN ${d.isbn}`}</div>
          <div className="small text-muted">Dipinjam {d.kali_dipinjam} kali{!d.aktif && " · dikeluarkan dari katalog"}</div>
        </div>
        <button type="button" className="btn-close" aria-label="Tutup" onClick={onTutup}></button>
      </div>
      {d.sinopsis && <p className="small">{d.sinopsis}</p>}
      {kelola && (
        <div className="d-flex flex-wrap gap-1 mb-2">
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={async () => { if (await formBuku(pilihan, d)) onBerubah(); }}>Ubah</button>
          <label className="btn btn-sm btn-outline-secondary mb-0">Sampul<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={sampul} /></label>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={tambah}>+ Salinan</button>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={async () => { if (!d.aktif || (await yakin("Keluarkan dari katalog?", "Riwayat peminjaman tetap tersimpan; buku bisa ditampilkan lagi.", "Keluarkan"))) jalan(minta("POST", `/perpustakaan/buku/${d.id}/aktif`, { aktif: !d.aktif })); }}>{d.aktif ? "Keluarkan" : "Tampilkan lagi"}</button>
        </div>
      )}
      <div className="d-flex align-items-center mb-1"><h6 className="fw-bold mb-0 me-auto">Salinan ({d.eksemplar.length})</h6>
        {d.eksemplar.length > 0 && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => cetakLabel({ id_buku: [d.id] })} data-cetak-label><i className="bi bi-qr-code me-1"></i>Cetak label</button>}</div>
      <table className="table table-sm small align-middle"><tbody>
        {d.eksemplar.map((e) => (
          <tr key={e.id}><td className="font-monospace">{e.kode}</td>
            <td><span className={`badge text-bg-${warna[e.kondisi]}`}>{pilihan.kondisi.find((k) => k.kode === e.kondisi)?.nama}</span>{e.catatan && <div className="text-muted">{e.catatan}</div>}</td>
            <td>{e.pinjam ? <>{e.pinjam.peminjam}<div className="text-muted">kembali {tgl(e.pinjam.jatuh_tempo)}</div></> : <span className="text-muted">di rak</span>}</td>
            <td className="text-end">{kelola && <button type="button" className="btn btn-sm btn-link p-0" onClick={() => ubahSalinan(e)}>Ubah</button>}</td></tr>
        ))}
      </tbody></table>
      {d.riwayat.length > 0 && <>
        <h6 className="fw-bold">Riwayat peminjaman</h6>
        <div style={{ maxHeight: 260, overflow: "auto" }}><table className="table table-sm small mb-0"><tbody>
          {d.riwayat.map((p) => <tr key={p.id}><td>{tgl(p.tgl_pinjam)}</td><td>{p.peminjam}{p.kelas && p.jenis === "SISWA" ? ` (${p.kelas})` : ""}</td><td className="text-muted">{p.kode}</td><td><LencanaPinjam p={p} /></td></tr>)}
        </tbody></table></div>
      </>}
    </div></div>
  );
}

// ===================== LAPORAN =====================
function Laporan({ pilihan }) {
  const [bulan, setBulan] = useState(pilihan.hari_ini.slice(0, 7));
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); minta("GET", `/perpustakaan/laporan?bulan=${bulan}`).then((r) => setD(r.data)).catch(gagal); }, [bulan]);
  return (
    <div className="card"><div className="card-body" data-laporan-perpustakaan>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <input type="month" className="form-control form-control-sm w-auto" value={bulan} onChange={(e) => e.target.value && setBulan(e.target.value)} aria-label="Bulan" />
        <div className="ms-auto d-flex gap-1">
          <button type="button" className="btn btn-sm btn-outline-danger" disabled={!d} onClick={() => eksporLaporanPdf(d)}><i className="bi bi-file-earmark-pdf me-1"></i>PDF</button>
          <button type="button" className="btn btn-sm btn-outline-success" disabled={!d} onClick={() => eksporLaporanXlsx(d)}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
        </div>
      </div>
      {!d ? <div className="text-muted small">Memuat…</div> : <>
        <div className="row g-2 mb-3">
          {[["Peminjaman", d.sirkulasi.pinjam, `siswa ${d.sirkulasi.siswa} · guru ${d.sirkulasi.guru} · kelas ${d.sirkulasi.kelas}`],
            ["Siswa peminjam", d.sirkulasi.peminjam_siswa, "siswa berbeda"],
            ["Dikembalikan", d.sirkulasi.kembali, `${d.sirkulasi.kembali_terlambat} terlambat`],
            ["Belum kembali (lewat)", d.terlambat.length, "per hari ini"]].map(([j, n, s]) => (
            <div key={j} className="col-6 col-lg-3"><div className="border rounded p-2 h-100"><div className="small text-muted">{j}</div><div className="fs-5 fw-bold">{n}</div><div className="small text-muted">{s}</div></div></div>
          ))}
        </div>
        <div className="row g-3">
          <div className="col-lg-6">
            <h6 className="fw-bold">Peminjaman per kelas</h6>
            <table className="table table-sm small"><thead><tr><th>Kelas</th><th className="text-end">Pinjaman siswa</th><th className="text-end">Siswa peminjam</th><th className="text-end">Pinjam kelas</th></tr></thead>
              <tbody>{d.per_kelas.length ? d.per_kelas.map((k) => <tr key={k.id_kelas}><td>{k.kelas}</td><td className="text-end">{k.siswa}</td><td className="text-end">{k.peminjam}</td><td className="text-end">{k.kelas_pinjam}</td></tr>) : <tr><td colSpan={4} className="text-muted">Belum ada.</td></tr>}</tbody></table>
            <h6 className="fw-bold">Koleksi</h6>
            <table className="table table-sm small"><thead><tr><th>Kategori</th><th className="text-end">Judul</th><th className="text-end">Salinan</th></tr></thead>
              <tbody>{d.koleksi.per_kategori.map((k) => <tr key={k.kategori}><td>{k.nama}</td><td className="text-end">{k.judul}</td><td className="text-end">{k.eksemplar}</td></tr>)}</tbody></table>
          </div>
          <div className="col-lg-6">
            <h6 className="fw-bold">Paling sering dipinjam</h6>
            <ol className="small">{d.terlaris.length ? d.terlaris.map((b) => <li key={b.id_buku}>{b.judul} <span className="text-muted">({b.kali}×)</span></li>) : <li className="text-muted">Belum ada.</li>}</ol>
            <h6 className="fw-bold">Lewat tanggal kembali</h6>
            <table className="table table-sm small"><tbody>{d.terlambat.length ? d.terlambat.map((p) => <tr key={p.id}><td>{p.judul}<div className="text-muted">{p.kode}</div></td><td>{p.peminjam}{p.kelas && p.jenis === "SISWA" ? ` (${p.kelas})` : ""}</td><td className="text-danger text-nowrap">{p.terlambat} hari</td></tr>) : <tr><td className="text-muted">Tidak ada.</td></tr>}</tbody></table>
            <h6 className="fw-bold">Buku hilang</h6>
            <table className="table table-sm small"><tbody>{d.hilang.length ? d.hilang.map((p) => <tr key={p.id}><td>{p.judul}<div className="text-muted">{p.kode}</div></td><td>{p.peminjam}</td><td>{TINDAK[p.tindak_lanjut]}</td></tr>) : <tr><td className="text-muted">Tidak ada.</td></tr>}</tbody></table>
          </div>
        </div>
      </>}
    </div></div>
  );
}

// ===================== ATURAN =====================
function Aturan({ pilihan }) {
  const [a, setA] = useState(pilihan.aturan);
  const [sibuk, setSibuk] = useState(false);
  const kolom = [["lama_pinjam", "Lama pinjam (hari)", 1, 60], ["maks_siswa", "Maks. buku per siswa", 1, 20], ["maks_guru", "Maks. buku per guru/staf", 1, 50],
    ["maks_perpanjang", "Maks. perpanjangan", 0, 10], ["lama_pinjam_kelas", "Lama pinjam kelas (hari)", 1, 366]];
  const simpan = (e) => { e.preventDefault(); setSibuk(true); minta("PUT", "/perpustakaan/aturan", a).then((r) => { toast(r.message); Object.assign(pilihan.aturan, a); }).catch(gagal).finally(() => setSibuk(false)); };
  return (
    <form className="card" style={{ maxWidth: 560 }} onSubmit={simpan}><div className="card-body">
      {kolom.map(([k, l, min, max]) => (
        <div key={k} className="row g-2 align-items-center mb-2"><label className="col-7 small" htmlFor={`a-${k}`}>{l}</label>
          <div className="col-5"><input id={`a-${k}`} type="number" min={min} max={max} className="form-control form-control-sm" value={a[k]} onChange={(e) => setA({ ...a, [k]: Number(e.target.value) })} /></div></div>
      ))}
      <div className="small text-muted mb-2">Keterlambatan tidak didenda; peminjam yang terlambat muncul di Perlu Tindakan petugas dan wali kelas. Pinjam kelas (buku paket/bacaan kelas) tidak dibatasi jumlahnya.</div>
      <button className="btn btn-primary btn-sm" disabled={sibuk}>Simpan aturan</button>
    </div></form>
  );
}

// ===================== KELAS SAYA / PINJAMAN SAYA =====================
function DaftarSederhana({ url, kosong, keterangan }) {
  const [d, setD] = useState(null);
  useEffect(() => { minta("GET", url).then((r) => setD(r.data)).catch(gagal); }, [url]);
  return (
    <div className="card"><div className="card-body">
      <div className="small text-muted mb-2">{keterangan}</div>
      {!d ? <div className="text-muted small">Memuat…</div> : d.length === 0 ? <div className="text-muted small">{kosong}</div> : (
        <div className="table-responsive"><table className="table table-sm small align-middle mb-0" data-daftar-sederhana>
          <thead><tr><th>Buku</th><th>Peminjam</th><th>Pinjam</th><th>Batas kembali</th><th>Status</th></tr></thead>
          <tbody>{d.map((p) => <tr key={p.id}><td><div className="fw-semibold">{p.judul}</div><div className="text-muted">{p.kode}</div></td><td>{p.peminjam}</td><td>{tgl(p.tgl_pinjam)}</td><td>{tgl(p.jatuh_tempo)}</td><td><LencanaPinjam p={p} /></td></tr>)}</tbody>
        </table></div>
      )}
    </div></div>
  );
}
