"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { eksporKarakterPdf, eksporKarakterXlsx } from "@/components/karakter/cetakKarakter";
import { esc, gagal, gantiTabUrl, tgl, toast, useTerbaru, yakin } from "../administrasi/bantu";

const WARNA = { APRESIASI: "success", PEMBINAAN: "warning" };
const LABEL = { APRESIASI: "Apresiasi", PEMBINAAN: "Perlu pembinaan" };
const namaPeriode = (p) => (p ? `${p.tahun_ajaran} ${p.semester}` : "");

/** Poin Karakter (fitur C Tahap A): catat cepat apresiasi/pembinaan, rekap kelas, catatan saya, katalog butir. */
export default function KarakterPage() {
  const [pil, setPil] = useState(null);
  const [tab, setTab] = useState(null);
  const [galat, setGalat] = useState("");

  const muat = useCallback(() => minta("GET", "/karakter/pilihan").then((r) => setPil(r.data)).catch((e) => setGalat(e.message)), []);
  useEffect(() => { muat(); }, [muat]);
  const tabs = useMemo(() => {
    if (!pil) return [];
    const b = pil.boleh;
    return [
      b.catat && { id: "catat", label: "Catat", ikon: "bi-plus-circle" },
      b.rekap && { id: "rekap", label: "Rekap kelas", ikon: "bi-people" },
      b.catat && { id: "saya", label: "Catatan saya", ikon: "bi-person-check" },
      (b.katalog || b.catat || b.rekap) && { id: "katalog", label: "Katalog & aturan", ikon: "bi-list-stars" },
    ].filter(Boolean);
  }, [pil]);
  useEffect(() => {
    if (!tabs.length || tab) return;
    const q = new URLSearchParams(window.location.search).get("tab");
    setTab(tabs.some((t) => t.id === q) ? q : tabs[0].id);
  }, [tabs, tab]);

  if (galat) return <div className="container-fluid py-3"><div className="alert alert-warning">{galat}</div></div>;
  if (!pil || !tab) return <div className="container-fluid py-3 text-muted">Memuat…</div>;
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1250 }}>
      <h3 className="fw-bold mb-1"><i className="bi bi-award text-primary me-2"></i>Poin Karakter</h3>
      <p className="text-muted small mb-3">Catat kebiasaan baik dan hal yang perlu dibina. Tanpa sanksi otomatis, tanpa peringkat, dan tidak masuk nilai rapor.</p>
      <ul className="nav nav-pills flex-nowrap overflow-auto gap-1 mb-3" role="tablist">
        {tabs.map((t) => (
          <li key={t.id} className="nav-item">
            <button type="button" role="tab" aria-selected={tab === t.id} className={`nav-link text-nowrap ${tab === t.id ? "active" : ""}`} onClick={() => { setTab(t.id); gantiTabUrl(t.id); }}>
              <i className={`bi ${t.ikon} me-1`}></i>{t.label}
            </button>
          </li>
        ))}
      </ul>
      {tab === "catat" && <Catat pil={pil} />}
      {tab === "rekap" && <Rekap pil={pil} />}
      {tab === "saya" && <DaftarCatatan url="/karakter/catatan?saya=1" pil={pil} tampilSiswa kosong="Belum ada catatan yang Anda buat semester ini." />}
      {tab === "katalog" && <Katalog pil={pil} onBerubah={muat} />}
    </div>
  );
}

// ===================== CATAT =====================
function Catat({ pil }) {
  const [kelas, setKelas] = useState(pil.kelas_binaan[0] || "");
  const [siswa, setSiswa] = useState([]);
  const [pilih, setPilih] = useState([]);
  const [jenis, setJenis] = useState("APRESIASI");
  const [butir, setButir] = useState(null);
  const [tanggal, setTanggal] = useState(pil.hari_ini);
  const [ket, setKet] = useState("");
  const [sensitif, setSensitif] = useState(false);
  const [jurnal, setJurnal] = useState(false);
  const [kirim, setKirim] = useState(false);

  useEffect(() => {
    setPilih([]); setSiswa([]);
    if (kelas) minta("GET", `/karakter/siswa?id_kelas=${encodeURIComponent(kelas)}`).then((r) => setSiswa(r.data)).catch(gagal);
  }, [kelas]);
  const daftar = pil.butir.filter((b) => b.jenis === jenis);
  const kelompok = daftar.reduce((a, b) => ({ ...a, [b.kategori]: [...(a[b.kategori] || []), b] }), {});

  const simpan = async () => {
    setKirim(true);
    try {
      const r = await minta("POST", "/karakter/catat", { id_siswa: pilih, id_butir: butir.id, tanggal, keterangan: ket || null, sensitif, jurnal });
      toast(r.message);
      setPilih([]); setKet(""); setSensitif(false);
    } catch (e) { gagal(e); } finally { setKirim(false); }
  };

  return (
    <div className="row g-3" data-catat-karakter>
      <div className="col-lg-5">
        <div className="card h-100"><div className="card-body">
          <h2 className="h6">1. Pilih siswa</h2>
          <select className="form-select form-select-sm mb-2" aria-label="Kelas" value={kelas} onChange={(e) => setKelas(e.target.value)} data-kelas-karakter>
            <option value="">Pilih kelas…</option>
            {pil.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}{pil.kelas_binaan.includes(k.id_kelas) ? " (kelas Anda)" : ""}</option>)}
          </select>
          {siswa.length > 0 && (
            <>
              <div className="d-flex gap-2 small mb-1">
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setPilih(siswa.map((s) => s.id_siswa))}>Pilih semua</button>
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setPilih([])}>Kosongkan</button>
                <span className="ms-auto text-muted">{pilih.length} dipilih</span>
              </div>
              <div className="d-flex flex-wrap gap-1" style={{ maxHeight: 360, overflowY: "auto" }}>
                {siswa.map((s) => {
                  const on = pilih.includes(s.id_siswa);
                  return (
                    <button key={s.id_siswa} type="button" className={`btn btn-sm ${on ? "btn-primary" : "btn-outline-secondary"}`} aria-pressed={on} data-siswa-karakter={s.nama_siswa}
                      onClick={() => setPilih((x) => (on ? x.filter((y) => y !== s.id_siswa) : [...x, s.id_siswa]))}>{s.nama_siswa}</button>
                  );
                })}
              </div>
            </>
          )}
        </div></div>
      </div>
      <div className="col-lg-7">
        <div className="card h-100"><div className="card-body">
          <h2 className="h6">2. Pilih perilaku</h2>
          <div className="btn-group btn-group-sm mb-2" role="group" aria-label="Jenis">
            {Object.entries(LABEL).map(([k, n]) => (
              <button key={k} type="button" className={`btn ${jenis === k ? `btn-${WARNA[k]}` : `btn-outline-${WARNA[k]}`}`} onClick={() => { setJenis(k); setButir(null); setSensitif(false); }}>{n}</button>
            ))}
          </div>
          <div style={{ maxHeight: 300, overflowY: "auto" }}>
            {Object.entries(kelompok).map(([kat, isi]) => (
              <div key={kat} className="mb-2">
                <div className="small text-muted">{kat}</div>
                {isi.map((b) => (
                  <button key={b.id} type="button" className={`btn btn-sm me-1 mb-1 ${butir?.id === b.id ? `btn-${WARNA[jenis]}` : `btn-outline-${WARNA[jenis]}`}`} onClick={() => setButir(b)} data-butir-karakter={b.nama}>
                    {b.nama} <span className="badge text-bg-light ms-1">{b.poin}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="row g-2 mt-1">
            <div className="col-sm-4"><label className="form-label small mb-1" htmlFor="kar-tanggal">Tanggal</label>
              <input id="kar-tanggal" type="date" className="form-control form-control-sm" value={tanggal} max={pil.hari_ini} onChange={(e) => setTanggal(e.target.value)} /></div>
            <div className="col-sm-8"><label className="form-label small mb-1" htmlFor="kar-ket">Keterangan (boleh kosong)</label>
              <input id="kar-ket" className="form-control form-control-sm" maxLength={500} value={ket} onChange={(e) => setKet(e.target.value)} placeholder="Misalnya: membantu teman membereskan kelas" /></div>
          </div>
          {jenis === "PEMBINAAN" && (
            <div className="form-check mt-2"><input id="kar-sensitif" type="checkbox" className="form-check-input" checked={sensitif} onChange={(e) => setSensitif(e.target.checked)} />
              <label className="form-check-label small" htmlFor="kar-sensitif">Sensitif: tidak tampil di portal orang tua; keterangan hanya untuk wali kelas, kepala sekolah, dan Anda</label></div>
          )}
          <div className="form-check mt-1"><input id="kar-jurnal" type="checkbox" className="form-check-input" checked={jurnal} onChange={(e) => setJurnal(e.target.checked)} />
            <label className="form-check-label small" htmlFor="kar-jurnal">Jadikan juga catatan anekdotal (masuk profil STNKM, bukan nilai rapor)</label></div>
          <button type="button" className={`btn btn-${WARNA[jenis]} mt-3`} disabled={!pilih.length || !butir || kirim} onClick={simpan} data-simpan-karakter>
            {kirim ? "Menyimpan…" : `Simpan untuk ${pilih.length || 0} siswa`}
          </button>
        </div></div>
      </div>
    </div>
  );
}

// ===================== DAFTAR CATATAN =====================
async function aksiCatatan(c, jenis) {
  if (jenis === "tindak") {
    const { value, isConfirmed } = await Swal.fire({ title: "Tindak lanjut", input: "textarea", inputValue: c.tindak_lanjut || "", inputAttributes: { maxlength: 500 },
      inputLabel: "Misalnya: dinasihati, orang tua diberi tahu, dirujuk ke guru BK (kosongkan untuk menghapus)", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal" });
    if (!isConfirmed) return false;
    return minta("PUT", `/karakter/catatan/${c.id}`, { tindak_lanjut: value || null }).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
  }
  if (jenis === "ubah") {
    const { value, isConfirmed } = await Swal.fire({ title: "Ubah keterangan", html: `<input id="swKet" class="form-control" maxlength="500" value="${esc(c.keterangan || "")}">
      ${c.jenis === "PEMBINAAN" ? `<div class="form-check text-start mt-2"><input id="swSens" type="checkbox" class="form-check-input" ${c.sensitif ? "checked" : ""}><label class="form-check-label" for="swSens">Sensitif</label></div>` : ""}`,
      showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      preConfirm: () => ({ keterangan: document.getElementById("swKet").value, ...(c.jenis === "PEMBINAAN" ? { sensitif: document.getElementById("swSens").checked } : {}) }) });
    if (!isConfirmed) return false;
    return minta("PUT", `/karakter/catatan/${c.id}`, value).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
  }
  if (!(await yakin("Hapus catatan ini?", `${c.nama_butir}${c.nama_siswa ? ` · ${c.nama_siswa}` : ""}${c.ada_jurnal ? ". Jurnal anekdotal yang dibuat darinya ikut terhapus." : ""}`))) return false;
  return minta("DELETE", `/karakter/catatan/${c.id}`).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
}

function DaftarCatatan({ url, tampilSiswa, kosong, versi = 0, onBerubah }) {
  const [data, setData] = useState(null);
  const terbaru = useTerbaru();
  const muat = useCallback(() => terbaru(minta("GET", url)).then((r) => setData(r.data)).catch(gagal), [url, terbaru]);
  useEffect(() => { setData(null); muat(); }, [muat, versi]);
  const aksi = async (c, j) => { if (await aksiCatatan(c, j)) { muat(); onBerubah?.(); } };
  if (!data) return <div className="text-muted small">Memuat catatan…</div>;
  if (!data.length) return <div className="text-muted small py-3">{kosong}</div>;
  return (
    <div className="list-group" data-daftar-karakter>
      {data.map((c) => (
        <div key={c.id} className="list-group-item" data-catatan-karakter={c.nama_butir}>
          <div className="d-flex flex-wrap gap-2 align-items-start">
            <span className={`badge text-bg-${WARNA[c.jenis]}`}>{c.jenis === "APRESIASI" ? "+" : "!"}{c.poin}</span>
            <div className="me-auto">
              <div className="fw-semibold">{c.nama_butir}{c.sensitif && <i className="bi bi-lock-fill text-secondary ms-1" title="Sensitif"></i>}{c.ada_jurnal && <i className="bi bi-journal-text text-primary ms-1" title="Ada jurnal anekdotal"></i>}</div>
              <div className="small text-muted">{tampilSiswa && c.nama_siswa ? `${c.nama_siswa} · ` : ""}{tgl(c.tanggal)} · {c.kategori}{c.nama_pencatat ? ` · ${c.nama_pencatat}` : ""}</div>
              {c.keterangan && <div className="small">{c.keterangan}</div>}
              {c.tersembunyi && <div className="small text-muted fst-italic">Keterangan tertutup (sensitif).</div>}
              {c.jenis === "PEMBINAAN" && (c.tindak_lanjut
                ? <div className="small text-success"><i className="bi bi-check2-circle me-1"></i>{c.tindak_lanjut}</div>
                : <div className="small text-warning-emphasis">Belum ada tindak lanjut</div>)}
            </div>
            <div className="d-flex gap-2">
              {c.boleh_tindak && c.jenis === "PEMBINAAN" && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => aksi(c, "tindak")} data-tindak-karakter>Tindak lanjut</button>}
              {c.boleh_ubah && <button type="button" className="btn btn-sm btn-link p-0" onClick={() => aksi(c, "ubah")}>Ubah</button>}
              {c.boleh_ubah && <button type="button" className="btn btn-sm btn-link p-0 text-danger" onClick={() => aksi(c, "hapus")}>Hapus</button>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ===================== REKAP =====================
function Rekap({ pil }) {
  const [kelas, setKelas] = useState(pil.kelas_rekap.find((k) => pil.kelas_binaan.includes(k.id_kelas))?.id_kelas || pil.kelas_rekap[0]?.id_kelas || "");
  const [periode, setPeriode] = useState(pil.id_periode || pil.periode[0]?.id_periode || "");
  const [rekap, setRekap] = useState(null);
  const [siswa, setSiswa] = useState("");
  const [jenis, setJenis] = useState("");
  const [versi, setVersi] = useState(0);
  const terbaru = useTerbaru();
  const muat = useCallback(() => {
    if (!kelas || !periode) return;
    terbaru(minta("GET", `/karakter/rekap?id_kelas=${encodeURIComponent(kelas)}&id_periode=${encodeURIComponent(periode)}`)).then((r) => setRekap(r.data)).catch(gagal);
  }, [kelas, periode, terbaru]);
  useEffect(() => { setRekap(null); setSiswa(""); muat(); }, [muat]);
  if (!pil.kelas_rekap.length) return <div className="alert alert-info">Rekap tersedia untuk wali kelas dan pengelola sekolah.</div>;
  const p = pil.periode.find((x) => x.id_periode === periode);
  const q = new URLSearchParams({ id_kelas: kelas, id_periode: periode, ...(siswa ? { id_siswa: siswa } : {}), ...(jenis ? { jenis } : {}) });
  const unduh = async (j) => {
    try {
      if (j === "pdf") return await eksporKarakterPdf(rekap, namaPeriode(p));
      const r = await minta("GET", `/karakter/catatan?id_kelas=${encodeURIComponent(kelas)}&id_periode=${encodeURIComponent(periode)}`);
      await eksporKarakterXlsx(rekap, r.data, namaPeriode(p));
    } catch (e) { gagal(e); }
  };
  const salin = async (t) => { try { await navigator.clipboard.writeText(t); toast("Kalimat disalin. Tempel di Catatan Wali bila sesuai."); } catch { Swal.fire("Salin manual", t, "info"); } };

  return (
    <div data-rekap-karakter>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label className="form-label small mb-1" htmlFor="rk-kelas">Kelas</label>
          <select id="rk-kelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            {pil.kelas_rekap.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select></div>
        <div><label className="form-label small mb-1" htmlFor="rk-periode">Semester</label>
          <select id="rk-periode" className="form-select form-select-sm" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {pil.periode.map((x) => <option key={x.id_periode} value={x.id_periode}>{namaPeriode(x)}{x.id_periode === pil.id_periode ? " (aktif)" : ""}</option>)}
          </select></div>
        {rekap && (
          <div className="ms-auto d-flex gap-2">
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => unduh("pdf")}><i className="bi bi-filetype-pdf me-1"></i>PDF</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => unduh("xlsx")}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
          </div>
        )}
      </div>
      {!rekap ? <div className="text-muted">Memuat rekap…</div> : (
        <>
          <div className="row g-2 mb-3">
            {[
              ["Apresiasi", `${rekap.ringkas.apresiasi} catatan`, `${rekap.ringkas.poin_apresiasi} poin`, "bi-hand-thumbs-up", "success"],
              ["Perlu pembinaan", `${rekap.ringkas.pembinaan} catatan`, `${rekap.ringkas.belum_ditindak} belum ditindaklanjuti`, "bi-flag", "warning"],
              ["Perlu bimbingan", `${rekap.ringkas.perlu_bimbingan} siswa`, `≥ ${rekap.aturan.ambang_pembinaan} pembinaan dalam ${rekap.aturan.rentang_hari} hari`, "bi-life-preserver", rekap.ringkas.perlu_bimbingan ? "danger" : "secondary"],
              ["Siswa", `${rekap.ringkas.siswa}`, rekap.wali?.nama_guru ? `Wali: ${rekap.wali.nama_guru}` : "", "bi-people", "primary"],
            ].map(([j, n, sub, ikon, w]) => (
              <div key={j} className="col-6 col-lg-3"><div className="card h-100"><div className="card-body py-2">
                <div className="small text-muted"><i className={`bi ${ikon} text-${w} me-1`}></i>{j}</div><div className="fs-5 fw-bold">{n}</div><div className="small text-muted">{sub}</div>
              </div></div></div>
            ))}
          </div>
          <div className="row g-3">
            <div className="col-lg-5">
              <div className="card"><div className="card-header small fw-semibold">Per siswa (urut nama)</div>
                <div className="table-responsive" style={{ maxHeight: 560 }}><table className="table table-sm align-middle mb-0" data-tabel-karakter>
                  <thead><tr><th>Nama</th><th className="text-end" title="Poin apresiasi">Apresiasi</th><th className="text-end">Pembinaan</th><th></th></tr></thead>
                  <tbody>{rekap.siswa.map((s) => (
                    <tr key={s.id_siswa} role="button" className={siswa === s.id_siswa ? "table-primary" : ""} onClick={() => setSiswa(siswa === s.id_siswa ? "" : s.id_siswa)}>
                      <td>{s.nama_siswa}{s.perlu_bimbingan && <span className="badge text-bg-danger ms-1" data-perlu-bimbingan>Perlu bimbingan</span>}{s.perlu_bimbingan && <a className="small ms-1" href={`/dashboard/bimbingan?buka=${encodeURIComponent(s.id_siswa)}&kelas=${encodeURIComponent(kelas)}&sumber=KARAKTER`} onClick={(e) => e.stopPropagation()} data-buka-kasus>Buka kasus</a>}</td>
                      <td className="text-end">{s.poin_apresiasi}</td><td className="text-end">{s.pembinaan}{s.belum_ditindak ? <span className="text-warning-emphasis"> ({s.belum_ditindak})</span> : null}</td>
                      <td>{s.kalimat && <button type="button" className="btn btn-link btn-sm p-0" title="Salin kalimat untuk Catatan Wali" onClick={(e) => { e.stopPropagation(); salin(s.kalimat); }}><i className="bi bi-clipboard"></i></button>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              </div>
            </div>
            <div className="col-lg-7">
              <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                <div className="btn-group btn-group-sm" role="group" aria-label="Saring jenis">
                  {[["", "Semua"], ["APRESIASI", "Apresiasi"], ["PEMBINAAN", "Pembinaan"]].map(([v, n]) => (
                    <button key={v} type="button" className={`btn ${jenis === v ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setJenis(v)}>{n}</button>
                  ))}
                </div>
                {siswa && <button type="button" className="btn btn-sm btn-link" onClick={() => setSiswa("")}>Semua siswa</button>}
              </div>
              <DaftarCatatan url={`/karakter/catatan?${q}`} tampilSiswa versi={versi} onBerubah={() => { setVersi((x) => x + 1); muat(); }} kosong="Belum ada catatan." />
            </div>
          </div>
          <div className="small text-muted mt-2">Diurutkan menurut nama, tanpa peringkat. Tombol <i className="bi bi-clipboard"></i> menyalin kalimat ringkas sebagai bahan Catatan Wali; poin tidak masuk nilai rapor.</div>
        </>
      )}
    </div>
  );
}

// ===================== KATALOG =====================
async function formButir(pil, b) {
  const opsi = (arr, v) => arr.map((x) => `<option value="${esc(x[0])}" ${x[0] === v ? "selected" : ""}>${esc(x[1])}</option>`).join("");
  const { value, isConfirmed } = await Swal.fire({
    title: b ? "Ubah butir" : "Butir baru", width: 560, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    html: `<div class="text-start">
      <label class="form-label small" for="bNama">Nama perilaku</label><input id="bNama" class="form-control mb-2" maxlength="150" value="${esc(b?.nama || "")}">
      <div class="row g-2"><div class="col-6"><label class="form-label small" for="bJenis">Jenis</label><select id="bJenis" class="form-select">${opsi([["APRESIASI", "Apresiasi"], ["PEMBINAAN", "Perlu pembinaan"]], b?.jenis || "APRESIASI")}</select></div>
      <div class="col-6"><label class="form-label small" for="bPoin">Poin</label><input id="bPoin" type="number" min="1" max="50" class="form-control" value="${b?.poin ?? 2}"></div>
      <div class="col-6"><label class="form-label small" for="bKat">Kategori</label><input id="bKat" class="form-control" list="bKatDaftar" maxlength="40" value="${esc(b?.kategori || "")}">
        <datalist id="bKatDaftar">${pil.kategori.map((k) => `<option value="${esc(k)}">`).join("")}</datalist></div>
      <div class="col-6"><label class="form-label small" for="bDim">Dimensi STNKM (jurnal anekdotal)</label><select id="bDim" class="form-select">${opsi(Object.entries(pil.dimensi), b?.dimensi || "K")}</select></div></div>
      ${b ? `<div class="form-check mt-2"><input id="bAktif" type="checkbox" class="form-check-input" ${b.aktif ? "checked" : ""}><label class="form-check-label" for="bAktif">Aktif (tampil saat mencatat)</label></div>` : ""}
    </div>`,
    preConfirm: () => ({ nama: document.getElementById("bNama").value.trim(), jenis: document.getElementById("bJenis").value, poin: Number(document.getElementById("bPoin").value),
      kategori: document.getElementById("bKat").value.trim(), dimensi: document.getElementById("bDim").value, ...(b ? { aktif: document.getElementById("bAktif").checked, urutan: b.urutan } : {}) }),
  });
  if (!isConfirmed) return false;
  return minta(b ? "PUT" : "POST", b ? `/karakter/butir/${b.id}` : "/karakter/butir", value).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
}

function Katalog({ pil, onBerubah }) {
  const [data, setData] = useState(null);
  const ubah = pil.boleh.katalog;
  const muat = useCallback(() => minta("GET", "/karakter/butir").then((r) => setData(r.data)).catch(gagal), []);
  useEffect(() => { muat(); }, [muat]);
  const simpan = async (b) => { if (await formButir(pil, b)) { muat(); onBerubah(); } };
  const aturan = async () => {
    const a = pil.aturan;
    const { value, isConfirmed } = await Swal.fire({ title: "Aturan poin karakter", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      html: `<div class="text-start"><label class="form-label small" for="aAmbang">Ambang perlu bimbingan (jumlah catatan pembinaan)</label><input id="aAmbang" type="number" min="1" max="50" class="form-control mb-2" value="${a.ambang_pembinaan}">
        <label class="form-label small" for="aRentang">Dalam rentang (hari)</label><input id="aRentang" type="number" min="7" max="366" class="form-control mb-2" value="${a.rentang_hari}">
        <label class="form-label small" for="aUbah">Pencatat boleh mengubah/menghapus catatannya selama (hari)</label><input id="aUbah" type="number" min="0" max="60" class="form-control" value="${a.ubah_hari}"></div>`,
      preConfirm: () => ({ ambang_pembinaan: Number(document.getElementById("aAmbang").value), rentang_hari: Number(document.getElementById("aRentang").value), ubah_hari: Number(document.getElementById("aUbah").value) }) });
    if (!isConfirmed) return;
    minta("PUT", "/karakter/aturan", value).then((r) => { toast(r.message); onBerubah(); }).catch(gagal);
  };
  if (!data) return <div className="text-muted">Memuat katalog…</div>;
  return (
    <div data-katalog-karakter>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
        <div className="small text-muted me-auto">Perlu bimbingan bila ada <b>{pil.aturan.ambang_pembinaan}</b> catatan pembinaan dalam <b>{pil.aturan.rentang_hari}</b> hari. Pencatat boleh mengubah catatannya selama {pil.aturan.ubah_hari} hari.</div>
        {ubah && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={aturan}><i className="bi bi-sliders me-1"></i>Aturan</button>}
        {ubah && <button type="button" className="btn btn-sm btn-primary" onClick={() => simpan(null)} data-butir-baru><i className="bi bi-plus-lg me-1"></i>Butir baru</button>}
      </div>
      <div className="table-responsive"><table className="table table-sm align-middle">
        <thead><tr><th>Perilaku</th><th>Jenis</th><th>Kategori</th><th className="text-end">Poin</th><th>STNKM</th><th className="text-end">Dipakai</th><th></th></tr></thead>
        <tbody>{data.map((b) => (
          <tr key={b.id} className={b.aktif ? "" : "text-muted"}>
            <td>{b.nama}{!b.aktif && <span className="badge text-bg-secondary ms-1">nonaktif</span>}</td>
            <td><span className={`badge text-bg-${WARNA[b.jenis]}`}>{LABEL[b.jenis]}</span></td><td>{b.kategori}</td><td className="text-end">{b.poin}</td><td>{b.dimensi}</td><td className="text-end">{b.dipakai}</td>
            <td>{ubah && <button type="button" className="btn btn-sm btn-link p-0" onClick={() => simpan(b)}>Ubah</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
