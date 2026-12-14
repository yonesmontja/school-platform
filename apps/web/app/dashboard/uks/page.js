"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { eksporRekapUksPdf, eksporRekapUksXlsx, namaBulan } from "@/components/uks/cetakUks";
import PemeriksaanUks from "@/components/uks/PemeriksaanUks";
import ObatUks from "@/components/uks/ObatUks";
import { esc, gagal, gantiTabUrl, tgl, toast, useTerbaru, yakin } from "../administrasi/bantu";

const WARNA_HASIL = { KEMBALI: "success", ISTIRAHAT: "info", PULANG: "warning", RUJUK: "danger" };
const KABARI = ["PULANG", "RUJUK"];
const peta = (a) => Object.fromEntries((a || []).map((x) => [x.kode, x.nama]));
const WA_LABEL = { TERKIRIM: "Orang tua sudah dikabari", SIAP: "Belum dikabari", TENANG: "Ditahan jam tenang", TANPA_NOMOR: "Tanpa nomor WA" };

/** UKS (fitur D Tahap A): kunjungan harian, profil kesehatan & izin obat, rekap bulanan. */
export default function UksPage() {
  const [pil, setPil] = useState(null);
  const [tab, setTab] = useState("kunjungan");
  const [galat, setGalat] = useState("");
  useEffect(() => {
    minta("GET", "/uks/pilihan").then((r) => setPil(r.data)).catch((e) => setGalat(e.message));
    const q = new URLSearchParams(window.location.search).get("tab");
    if (["profil", "pemeriksaan", "obat", "rekap"].includes(q)) setTab(q);
  }, []);
  const label = useMemo(() => (pil ? { keluhan: peta(pil.keluhan), hasil: peta(pil.hasil), golongan: peta(pil.golongan) } : null), [pil]);

  if (galat) return <div className="container-fluid py-3"><div className="alert alert-warning">{galat}</div></div>;
  if (!pil) return <div className="container-fluid py-3 text-muted">Memuat…</div>;
  const bolehRekap = pil.boleh.semua || pil.kelas_profil.length > 0;
  const tabs = [["kunjungan", "Kunjungan", "bi-heart-pulse"], ...(pil.boleh.profil ? [["profil", "Profil kesehatan", "bi-clipboard2-heart"], ["pemeriksaan", "Pemeriksaan", "bi-rulers"]] : []), ...(pil.boleh.semua ? [["obat", "Obat P3K", "bi-capsule"]] : []), ...(bolehRekap ? [["rekap", "Rekap", "bi-bar-chart"]] : [])];
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1300 }}>
      {pil.boleh.semua && <div className="small text-muted"><Link href="/dashboard/administrasi">Administrasi Sekolah</Link></div>}
      <h3 className="fw-bold mb-1"><i className="bi bi-heart-pulse text-danger me-2"></i>UKS</h3>
      <p className="text-muted small mb-3">Catat siswa yang datang ke UKS. Profil kesehatan bersifat rahasia: rinciannya hanya untuk petugas UKS dan wali kelas. Tidak masuk nilai rapor.</p>
      <ul className="nav nav-pills gap-1 mb-3" role="tablist">
        {tabs.map(([id, n, ikon]) => (
          <li key={id} className="nav-item"><button type="button" role="tab" aria-selected={tab === id} className={`nav-link ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); gantiTabUrl(id); }}>
            <i className={`bi ${ikon} me-1`}></i>{n}</button></li>
        ))}
      </ul>
      {tab === "kunjungan" && <Kunjungan pil={pil} label={label} />}
      {tab === "profil" && pil.boleh.profil && <Profil pil={pil} label={label} />}
      {tab === "pemeriksaan" && pil.boleh.profil && <PemeriksaanUks pil={pil} />}
      {tab === "obat" && pil.boleh.semua && <ObatUks pil={pil} />}
      {tab === "rekap" && bolehRekap && <Rekap pil={pil} label={label} />}
    </div>
  );
}

// ===================== KABAR ORANG TUA =====================
async function tampilkanWa(k, wa, onBerubah) {
  if (!wa) return;
  if (wa.status === "TERKIRIM") { toast(wa.keterangan); return; }
  if (wa.status !== "SIAP") { await Swal.fire({ icon: "info", title: "Kabar orang tua", text: wa.keterangan }); return; }
  const r = await Swal.fire({
    title: "Kabari orang tua", width: 600, showCancelButton: true, showDenyButton: true, confirmButtonText: "Buka WhatsApp", denyButtonText: "Sudah dikabari", cancelButtonText: "Nanti",
    html: `<div class="text-start small"><div class="mb-1">Kepada: <b>${esc(wa.nama_ortu || "orang tua/wali")}</b></div><pre class="border rounded p-2 bg-body-tertiary" style="white-space:pre-wrap">${esc(wa.pesan)}</pre></div>`,
  });
  if (r.isConfirmed) window.open(wa.tautan, "_blank", "noopener");
  if (r.isConfirmed || r.isDenied) {
    const t = await minta("POST", `/uks/kunjungan/${k.id}/kabari`, { tandai_terkirim: true }).catch(gagal);
    if (t) { toast(t.message); onBerubah?.(); }
  }
}

// ===================== FORMULIR KUNJUNGAN =====================
async function formKunjungan(pil, awal = null) {
  const baru = !awal;
  const opsi = (a, v) => a.map((x) => `<option value="${esc(x.kode)}" ${x.kode === v ? "selected" : ""}>${esc(x.nama)}</option>`).join("");
  let terpilih = awal ? { id_siswa: awal.id_siswa, nama_siswa: awal.nama_siswa, label: awal.label || {} } : null;
  let hasil = [];
  const { value, isConfirmed } = await Swal.fire({
    title: baru ? "Catat kunjungan UKS" : `Ubah kunjungan ${esc(awal.nama_siswa)}`, width: 680, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    html: `<div class="text-start">
      ${baru ? `<div class="row g-2 mb-1"><div class="col-5"><label class="form-label small" for="uKelas">Kelas</label><select id="uKelas" class="form-select"><option value="">Semua kelas</option>${pil.kelas.map((k) => `<option value="${esc(k.id_kelas)}">${esc(k.nama_kelas)}</option>`).join("")}</select></div>
        <div class="col-7"><label class="form-label small" for="uCari">Cari nama</label><input id="uCari" class="form-control" placeholder="Ketik minimal 2 huruf"></div></div>
        <select id="uSiswa" class="form-select mb-2" aria-label="Siswa"><option value="">Pilih kelas atau ketik nama</option></select>` : ""}
      <div id="uLabel" class="mb-2"></div>
      <div class="row g-2 mb-2"><div class="col-4"><label class="form-label small" for="uTgl">Tanggal</label><input id="uTgl" type="date" class="form-control" max="${pil.hari_ini}" value="${awal?.tanggal || pil.hari_ini}"></div>
        <div class="col-3"><label class="form-label small" for="uJam">Pukul</label><input id="uJam" type="time" class="form-control" value="${awal?.jam || pil.jam}"></div>
        <div class="col-5"><label class="form-label small" for="uKat">Keluhan</label><select id="uKat" class="form-select">${opsi(pil.keluhan, awal?.keluhan_kategori)}</select></div></div>
      <input id="uKeluhan" class="form-control mb-2" maxlength="300" placeholder="Uraian keluhan, mis. pusing sejak pagi" value="${esc(awal?.keluhan || "")}">
      <div class="row g-2 mb-2"><div class="col-3"><label class="form-label small" for="uSuhu">Suhu (°C)</label><input id="uSuhu" type="number" step="0.1" min="34" max="43" class="form-control" value="${awal?.suhu ?? ""}"></div>
        <div class="col-9"><label class="form-label small" for="uPeriksa">Pemeriksaan</label><input id="uPeriksa" class="form-control" maxlength="3000" value="${esc(awal?.pemeriksaan || "")}"></div></div>
      <label class="form-label small" for="uTindakan">Tindakan/P3K</label><input id="uTindakan" class="form-control mb-2" maxlength="3000" value="${esc(awal?.tindakan || "")}" placeholder="mis. istirahat, kompres, plester">
      <label class="form-label small" for="uObat">Obat yang diberikan (boleh kosong)</label><input id="uObat" class="form-control mb-1" maxlength="200" value="${esc(awal?.obat || "")}" placeholder="${pil.obat?.length ? "Kosongkan bila memilih dari stok di bawah" : ""}">
      ${pil.obat?.length ? `<div class="row g-2 mb-1"><div class="col-8"><select id="uObatStok" class="form-select form-select-sm" aria-label="Ambil dari stok UKS"><option value="">Tidak dari stok UKS</option>${pil.obat.map((o) => `<option value="${o.id}" ${o.id === awal?.id_obat ? "selected" : ""} ${o.stok <= 0 && o.id !== awal?.id_obat ? "disabled" : ""}>${esc(o.nama)} (stok ${o.stok} ${esc(o.satuan)})</option>`).join("")}</select></div><div class="col-4"><input id="uJmlObat" type="number" min="1" max="50" class="form-control form-control-sm" aria-label="Jumlah dari stok" value="${awal?.jumlah_obat || 1}"></div></div>` : ""}
      <div class="form-check mb-2 d-none" id="uKonfWrap"><input class="form-check-input" type="checkbox" id="uKonfirmasi" ${awal?.obat_konfirmasi_ortu ? "checked" : ""}>
        <label class="form-check-label small text-danger" for="uKonfirmasi">Orang tua belum memberi izin obat umum. Sudah dikonfirmasi orang tua (telepon/WA)</label></div>
      <div class="row g-2 mb-2"><div class="col-6"><label class="form-label small" for="uHasil">Hasil</label><select id="uHasil" class="form-select">${opsi(pil.hasil, awal?.hasil || "KEMBALI")}</select></div>
        <div class="col-6 d-none" id="uRujukWrap"><label class="form-label small" for="uRujukan">Dirujuk ke</label><input id="uRujukan" class="form-control" maxlength="150" value="${esc(awal?.rujukan || "")}" placeholder="mis. Puskesmas"></div></div>
      <div id="uPulangWrap" class="d-none"><label class="form-label small" for="uJemput">Dijemput oleh</label><input id="uJemput" class="form-control mb-2" maxlength="150" value="${esc(awal?.dijemput || "")}">
        ${awal?.presensi_sakit ? '<div class="small text-success mb-1"><i class="bi bi-check2 me-1"></i>Presensi harian sudah dicatat Sakit.</div>' : `<div class="form-check"><input class="form-check-input" type="checkbox" id="uSakit" checked><label class="form-check-label small" for="uSakit">Catat presensi harian Sakit untuk hari ini</label></div>`}
        <div class="small text-muted mt-1">Orang tua dikabari lewat WhatsApp setelah disimpan (di luar jam tenang 21.00–06.00).</div></div>
    </div>`,
    didOpen: () => {
      const $ = (id) => document.getElementById(id);
      const tampilLabel = () => {
        const l = terpilih?.label || {};
        $("uLabel").innerHTML = !terpilih ? "" : [
          l.alergi && `<div class="alert alert-danger py-1 px-2 small mb-1" data-label-alergi><i class="bi bi-exclamation-triangle me-1"></i><b>Alergi:</b> ${esc(l.alergi)}</div>`,
          l.kondisi && `<div class="alert alert-warning py-1 px-2 small mb-1"><i class="bi bi-heart-pulse me-1"></i><b>Perlu diperhatikan:</b> ${esc(l.kondisi)}</div>`,
          `<div class="small ${l.izin_obat ? "text-success" : "text-muted"}">${l.izin_obat ? '<i class="bi bi-check2-circle me-1"></i>Orang tua mengizinkan obat umum' : (l.ada_profil ? "Orang tua belum memberi izin obat umum" : "Profil kesehatan belum diisi orang tua")}</div>`,
        ].filter(Boolean).join("");
        segarkan();
      };
      const segarkan = () => {
        const h = $("uHasil").value;
        $("uRujukWrap").classList.toggle("d-none", h !== "RUJUK");
        $("uPulangWrap").classList.toggle("d-none", !KABARI.includes(h));
        $("uKonfWrap").classList.toggle("d-none", (!$("uObat").value.trim() && !$("uObatStok")?.value) || !!terpilih?.label?.izin_obat);
      };
      ["uHasil", "uObat"].forEach((id) => $(id).addEventListener("input", segarkan));
      $("uObatStok")?.addEventListener("change", segarkan);
      $("uHasil").addEventListener("change", segarkan);
      if (baru) {
        let t = null;
        const cari = () => {
          const q = $("uCari").value.trim();
          const kelas = $("uKelas").value;
          if (!kelas && q.length < 2) { $("uSiswa").innerHTML = '<option value="">Pilih kelas atau ketik nama</option>'; return; }
          const p = new URLSearchParams({ ...(q ? { q } : {}), ...(kelas ? { id_kelas: kelas } : {}) });
          minta("GET", `/uks/siswa?${p}`).then((r) => {
            hasil = r.data;
            $("uSiswa").innerHTML = `<option value="">${hasil.length ? "Pilih siswa…" : "Tidak ditemukan"}</option>` + hasil.map((s) => `<option value="${esc(s.id_siswa)}">${esc(s.nama_siswa)} · ${esc(s.nama_kelas || "")}${s.label.alergi || s.label.kondisi ? " ⚠" : ""}</option>`).join("");
            if (hasil.length === 1) { $("uSiswa").value = hasil[0].id_siswa; terpilih = hasil[0]; tampilLabel(); }
          }).catch(() => {});
        };
        $("uCari").addEventListener("input", () => { clearTimeout(t); t = setTimeout(cari, 300); });
        $("uKelas").addEventListener("change", cari);
        $("uSiswa").addEventListener("change", () => { terpilih = hasil.find((s) => s.id_siswa === $("uSiswa").value) || null; tampilLabel(); });
      }
      tampilLabel();
      segarkan();
    },
    preConfirm: () => {
      const $ = (id) => document.getElementById(id);
      if (baru && !terpilih) { Swal.showValidationMessage("Pilih siswa."); return false; }
      const v = {
        tanggal: $("uTgl").value, jam: $("uJam").value, keluhan_kategori: $("uKat").value, keluhan: $("uKeluhan").value.trim(),
        suhu: $("uSuhu").value ? Number($("uSuhu").value) : null, pemeriksaan: $("uPeriksa").value.trim() || null, tindakan: $("uTindakan").value.trim() || null,
        obat: $("uObat").value.trim() || null, obat_konfirmasi_ortu: $("uKonfirmasi").checked, hasil: $("uHasil").value,
        id_obat: $("uObatStok")?.value ? Number($("uObatStok").value) : null, jumlah_obat: $("uObatStok")?.value ? Number($("uJmlObat").value || 1) : null,
        rujukan: $("uRujukan").value.trim() || null, dijemput: $("uJemput").value.trim() || null, tandai_sakit: !!$("uSakit")?.checked,
      };
      if (baru) v.id_siswa = terpilih.id_siswa;
      if (v.keluhan.length < 3) { Swal.showValidationMessage("Tulis uraian keluhan."); return false; }
      if ((v.obat || v.id_obat) && !terpilih?.label?.izin_obat && !v.obat_konfirmasi_ortu) { Swal.showValidationMessage("Konfirmasi ke orang tua dulu sebelum memberi obat."); return false; }
      if (v.hasil === "RUJUK" && !v.rujukan) { Swal.showValidationMessage("Tulis tempat rujukan."); return false; }
      return v;
    },
  });
  if (!isConfirmed) return null;
  try {
    const r = baru ? await minta("POST", "/uks/kunjungan", { ...value, kirim_otomatis: true }) : await minta("PUT", `/uks/kunjungan/${awal.id}`, { ...value, kirim_otomatis: true });
    toast(r.presensi && !r.presensi.dicatat ? `${r.message} ${r.presensi.pesan}` : r.message);
    return r;
  } catch (e) { gagal(e); return null; }
}

// ===================== KUNJUNGAN =====================
function Kunjungan({ pil, label }) {
  const [tanggal, setTanggal] = useState(pil.hari_ini);
  const [kelas, setKelas] = useState("");
  const [lengkapi, setLengkapi] = useState(false);
  const [daftar, setDaftar] = useState(null);
  const terbaru = useTerbaru();
  const muat = useCallback(() => {
    const q = new URLSearchParams({ dari: lengkapi ? "2000-01-01" : tanggal, sampai: lengkapi ? pil.hari_ini : tanggal, ...(kelas ? { id_kelas: kelas } : {}), ...(lengkapi ? { belum_lengkap: 1 } : {}) });
    terbaru(minta("GET", `/uks/kunjungan?${q}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [tanggal, kelas, lengkapi, pil.hari_ini, terbaru]);
  useEffect(() => { muat(); }, [muat]);
  const muatTerkini = useRef(muat);
  muatTerkini.current = muat;
  const segar = () => muatTerkini.current();

  const catat = async (awal = null) => {
    const r = await formKunjungan(pil, awal);
    if (!r) return;
    segar();
    await tampilkanWa(r.data, r.wa, segar);
  };
  const hapus = async (k) => {
    if (!(await yakin(`Hapus kunjungan ${k.nama_siswa}?`, "Presensi yang sudah dicatat tidak ikut berubah."))) return;
    minta("DELETE", `/uks/kunjungan/${k.id}`).then((r) => { toast(r.message); segar(); }).catch(gagal);
  };
  const kabari = (k) => minta("POST", `/uks/kunjungan/${k.id}/kabari`, { kirim_otomatis: true }).then((r) => { segar(); return tampilkanWa(k, r.wa, segar); }).catch(gagal);
  const sakit = (k) => minta("POST", `/uks/kunjungan/${k.id}/presensi`).then((r) => { toast(r.message); segar(); }).catch(gagal);

  return (
    <div data-uks>
      <div className="d-flex flex-wrap gap-2 mb-3 align-items-end">
        <div><label className="form-label small mb-1" htmlFor="uks-tgl">Tanggal</label>
          <input id="uks-tgl" type="date" className="form-control form-control-sm" max={pil.hari_ini} value={tanggal} disabled={lengkapi} onChange={(e) => setTanggal(e.target.value || pil.hari_ini)} /></div>
        <div><label className="form-label small mb-1" htmlFor="uks-kelas">Kelas</label>
          <select id="uks-kelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            <option value="">Semua kelas</option>{pil.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select></div>
        {pil.boleh.petugas && <div className="form-check mb-1"><input className="form-check-input" type="checkbox" id="uks-lengkapi" checked={lengkapi} onChange={(e) => setLengkapi(e.target.checked)} />
          <label className="form-check-label small" htmlFor="uks-lengkapi">Hanya yang perlu dilengkapi</label></div>}
        {pil.boleh.catat && <button type="button" className="btn btn-sm btn-danger ms-auto" onClick={() => catat()} data-catat-uks><i className="bi bi-plus-lg me-1"></i>Catat kunjungan</button>}
      </div>
      {!pil.boleh.semua && <div className="small text-muted mb-2">Anda melihat kunjungan siswa kelas binaan Anda dan kunjungan yang Anda catat.</div>}
      {!daftar ? <div className="text-muted small">Memuat…</div> : !daftar.length ? <div className="text-muted small py-3 text-center border rounded">Belum ada kunjungan {lengkapi ? "yang perlu dilengkapi" : `pada ${tgl(tanggal)}`}.</div> : (
        <div className="list-group" data-daftar-uks>
          {daftar.map((k) => (
            <div key={k.id} className="list-group-item" data-kunjungan-uks={k.nama_siswa}>
              <div className="d-flex flex-wrap gap-2 align-items-start">
                <div className="me-auto">
                  <div className="fw-semibold">{k.nama_siswa} <span className="small fw-normal text-muted">· {k.nama_kelas} · {lengkapi ? `${tgl(k.tanggal)} ` : ""}{k.jam}</span></div>
                  <div className="small"><b>{label.keluhan[k.keluhan_kategori]}</b>: {k.keluhan}{k.suhu ? ` · ${k.suhu} °C` : ""}</div>
                  {(k.tindakan || k.obat) && <div className="small text-muted">{k.tindakan}{k.tindakan && k.obat ? " · " : ""}{k.obat && <><i className="bi bi-capsule me-1"></i>{k.obat}{k.obat_konfirmasi_ortu ? " (dikonfirmasi orang tua)" : ""}</>}</div>}
                  {(k.label?.alergi || k.label?.kondisi) && <div className="small text-danger"><i className="bi bi-exclamation-triangle me-1"></i>{[k.label.alergi && `Alergi: ${k.label.alergi}`, k.label.kondisi].filter(Boolean).join(" · ")}</div>}
                  <div className="small text-muted">Dicatat {k.nama_pencatat}{!k.lengkap && <span className="badge text-bg-light border ms-1">Perlu dilengkapi petugas</span>}</div>
                </div>
                <div className="text-end">
                  <span className={`badge text-bg-${WARNA_HASIL[k.hasil]}`} data-hasil-uks>{label.hasil[k.hasil]}{k.hasil === "RUJUK" && k.rujukan ? `: ${k.rujukan}` : ""}</span>
                  {KABARI.includes(k.hasil) && <div className="small mt-1">{WA_LABEL[k.wa_status] || "Belum dikabari"}{k.presensi_sakit ? " · Presensi Sakit" : ""}</div>}
                </div>
              </div>
              <div className="d-flex flex-wrap gap-1 mt-1">
                {KABARI.includes(k.hasil) && k.wa_status !== "TERKIRIM" && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => kabari(k)}><i className="bi bi-whatsapp me-1"></i>Kabari orang tua</button>}
                {KABARI.includes(k.hasil) && !k.presensi_sakit && <button type="button" className="btn btn-sm btn-outline-warning" onClick={() => sakit(k)}>Catat presensi Sakit</button>}
                {k.boleh_ubah && <button type="button" className="btn btn-sm btn-link" onClick={() => catat(k)}>{k.lengkap ? "Ubah" : "Lengkapi"}</button>}
                {k.boleh_ubah && <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => hapus(k)}>Hapus</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================== PROFIL =====================
async function formProfil(pil, s) {
  const p = s.profil || {};
  const { value, isConfirmed } = await Swal.fire({
    title: `Profil kesehatan ${esc(s.nama_siswa)}`, width: 620, showCancelButton: true, confirmButtonText: "Simpan & tandai diperiksa", cancelButtonText: "Batal",
    html: `<div class="text-start">
      <div class="row g-2 mb-2"><div class="col-4"><label class="form-label small" for="pGol">Golongan darah</label><select id="pGol" class="form-select"><option value="">-</option>${pil.golongan.map((g) => `<option value="${g.kode}" ${g.kode === p.golongan_darah ? "selected" : ""}>${esc(g.nama)}</option>`).join("")}</select></div>
        <div class="col-8 d-flex align-items-end"><div class="form-check"><input class="form-check-input" type="checkbox" id="pIzin" ${p.izin_obat ? "checked" : ""}><label class="form-check-label small" for="pIzin">Orang tua mengizinkan obat umum (dari formulir kertas)</label></div></div></div>
      <label class="form-label small" for="pAlergi">Alergi</label><textarea id="pAlergi" class="form-control mb-2" rows="2" maxlength="1000">${esc(p.alergi || "")}</textarea>
      <label class="form-label small" for="pKondisi">Kondisi yang perlu diperhatikan</label><textarea id="pKondisi" class="form-control mb-2" rows="2" maxlength="1000">${esc(p.kondisi || "")}</textarea>
      <label class="form-label small" for="pObat">Obat rutin</label><input id="pObat" class="form-control mb-2" maxlength="1000" value="${esc(p.obat_rutin || "")}">
      <div class="row g-2 mb-2"><div class="col-5"><label class="form-label small" for="pDNama">Kontak darurat</label><input id="pDNama" class="form-control" maxlength="150" value="${esc(p.darurat_nama || "")}"></div>
        <div class="col-3"><label class="form-label small" for="pDHub">Hubungan</label><input id="pDHub" class="form-control" maxlength="60" value="${esc(p.darurat_hubungan || "")}"></div>
        <div class="col-4"><label class="form-label small" for="pDWa">No. WA</label><input id="pDWa" class="form-control" maxlength="30" value="${esc(p.darurat_wa || "")}"></div></div>
      <label class="form-label small" for="pCatatan">Catatan petugas (tidak tampil di portal)</label><input id="pCatatan" class="form-control" maxlength="500" value="${esc(p.catatan_petugas || "")}">
    </div>`,
    preConfirm: () => {
      const $ = (id) => document.getElementById(id).value.trim() || null;
      return { golongan_darah: $("pGol"), alergi: $("pAlergi"), kondisi: $("pKondisi"), obat_rutin: $("pObat"), darurat_nama: $("pDNama"), darurat_hubungan: $("pDHub"),
        darurat_wa: $("pDWa"), catatan_petugas: $("pCatatan"), izin_obat: document.getElementById("pIzin").checked };
    },
  });
  if (!isConfirmed) return false;
  return minta("PUT", `/uks/profil/${encodeURIComponent(s.id_siswa)}`, value).then((r) => { toast(r.message); return true; }).catch((e) => { gagal(e); return false; });
}

async function rincian(id, label) {
  const r = await minta("GET", `/uks/rincian/${encodeURIComponent(id)}`).catch(gagal);
  if (!r) return;
  const d = r.data;
  const p = d.profil || {};
  const baris = (n, v) => (v ? `<tr><th class="fw-normal text-muted pe-2">${n}</th><td>${esc(v)}</td></tr>` : "");
  Swal.fire({
    title: esc(d.nama_siswa), width: 680, confirmButtonText: "Tutup",
    html: `<div class="text-start small">
      ${d.profil ? `<table class="mb-2">${baris("Golongan darah", label.golongan[p.golongan_darah])}${baris("Alergi", p.alergi)}${baris("Perlu diperhatikan", p.kondisi)}${baris("Obat rutin", p.obat_rutin)}
        ${baris("Kontak darurat", [p.darurat_nama, p.darurat_hubungan && `(${p.darurat_hubungan})`, p.darurat_wa].filter(Boolean).join(" "))}${baris("Izin obat umum", p.izin_obat ? "Ya" : "Belum")}${baris("Catatan petugas", p.catatan_petugas)}</table>`
        : '<div class="text-muted mb-2">Profil kesehatan belum diisi.</div>'}
      ${d.kontak?.no_wa ? `<div class="mb-2"><i class="bi bi-whatsapp me-1"></i>${esc(d.kontak.nama_ortu || "Orang tua")}: ${esc(d.kontak.no_wa)}</div>` : ""}
      <div class="fw-semibold mb-1">Riwayat kunjungan (${d.kunjungan.length})</div>
      ${d.kunjungan.length ? `<ul class="mb-0">${d.kunjungan.map((k) => `<li>${esc(tgl(k.tanggal))} ${esc(k.jam)}: ${esc(label.keluhan[k.keluhan_kategori] || "")} (${esc(k.keluhan)}) → ${esc(label.hasil[k.hasil] || "")}</li>`).join("")}</ul>` : '<div class="text-muted">Belum ada.</div>'}
    </div>`,
  });
}

function Profil({ pil, label }) {
  const [kelas, setKelas] = useState(pil.boleh.petugas ? "" : pil.kelas_profil[0]?.id_kelas || "");
  const [daftar, setDaftar] = useState(null);
  const terbaru = useTerbaru();
  const muat = useCallback(() => {
    setDaftar(null);
    if (!kelas && !pil.boleh.petugas) return;
    terbaru(minta("GET", `/uks/profil${kelas ? `?id_kelas=${encodeURIComponent(kelas)}` : ""}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [kelas, pil.boleh.petugas, terbaru]);
  useEffect(() => { muat(); }, [muat]);
  const muatTerkini = useRef(muat);
  muatTerkini.current = muat;
  const periksa = (s) => minta("PUT", `/uks/profil/${encodeURIComponent(s.id_siswa)}/periksa`, {}).then((r) => { toast(r.message); muatTerkini.current(); }).catch(gagal);
  const ubah = async (s) => { if (await formProfil(pil, s)) muatTerkini.current(); };

  return (
    <div data-profil-uks>
      <div className="d-flex flex-wrap gap-2 mb-3 align-items-end">
        <div><label className="form-label small mb-1" htmlFor="uks-pkelas">Kelas</label>
          <select id="uks-pkelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            {pil.boleh.petugas && <option value="">Menunggu diperiksa (semua kelas)</option>}
            {pil.kelas_profil.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select></div>
        <div className="small text-muted ms-auto">Orang tua mengisi profil dari portal tab Kesehatan; petugas UKS memeriksanya.</div>
      </div>
      {!daftar ? <div className="text-muted small">Memuat…</div> : !daftar.length ? <div className="text-muted small py-3 text-center border rounded">{kelas ? "Belum ada siswa." : "Tidak ada profil yang menunggu diperiksa."}</div> : (
        <div className="table-responsive"><table className="table table-sm align-middle" data-tabel-profil>
          <thead><tr><th>Siswa</th>{!kelas && <th>Kelas</th>}<th>Gol.</th><th>Alergi</th><th>Perlu diperhatikan</th><th>Izin obat</th><th>Status</th>{kelas && <th className="text-end">Kunjungan 90 hr</th>}<th></th></tr></thead>
          <tbody>{daftar.map((s) => {
            const p = s.profil;
            return (
              <tr key={s.id_siswa} data-profil-siswa={s.nama_siswa}>
                <td><button type="button" className="btn btn-link btn-sm p-0" onClick={() => rincian(s.id_siswa, label)}>{s.nama_siswa}</button></td>
                {!kelas && <td>{s.nama_kelas}</td>}
                <td>{p ? label.golongan[p.golongan_darah] || "-" : ""}</td>
                <td className="text-danger small">{p?.alergi}</td>
                <td className="small">{p?.kondisi}</td>
                <td>{p ? (p.izin_obat ? <i className="bi bi-check2-circle text-success" aria-label="Diizinkan"></i> : <span className="small text-muted">Belum</span>) : ""}</td>
                <td>{!p ? <span className="small text-muted">Belum diisi</span> : p.status === "MENUNGGU" ? <span className="badge text-bg-warning">Menunggu</span> : <span className="badge text-bg-success">Diperiksa</span>}</td>
                {kelas && <td className="text-end">{s.kunjungan_90 || ""}</td>}
                <td className="text-end text-nowrap">
                  {pil.boleh.petugas && p?.status === "MENUNGGU" && <button type="button" className="btn btn-sm btn-outline-success me-1" onClick={() => periksa(s)} data-periksa-profil>Diperiksa</button>}
                  {pil.boleh.petugas && <button type="button" className="btn btn-sm btn-link" onClick={() => ubah(s)}>{p ? "Ubah" : "Isi"}</button>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}

// ===================== REKAP =====================
function Rekap({ pil, label }) {
  const [bulan, setBulan] = useState(pil.hari_ini.slice(0, 7));
  const daftarKelas = pil.boleh.semua ? pil.kelas : pil.kelas_profil;
  const [kelas, setKelas] = useState(pil.boleh.semua ? "" : daftarKelas[0]?.id_kelas || "");
  const [d, setD] = useState(null);
  const terbaru = useTerbaru();
  useEffect(() => {
    setD(null);
    terbaru(minta("GET", `/uks/rekap?${new URLSearchParams({ bulan, ...(kelas ? { id_kelas: kelas } : {}) })}`)).then((r) => setD(r.data)).catch(gagal);
  }, [bulan, kelas, terbaru]);
  const namaKelas = daftarKelas.find((k) => k.id_kelas === kelas)?.nama_kelas || "";
  const excel = async () => {
    const akhir = new Date(Number(bulan.slice(0, 4)), Number(bulan.slice(5, 7)), 0).getDate();
    const q = new URLSearchParams({ dari: `${bulan}-01`, sampai: `${bulan}-${String(akhir).padStart(2, "0")}`, ...(kelas ? { id_kelas: kelas } : {}) });
    const k = await minta("GET", `/uks/kunjungan?${q}`).then((r) => r.data).catch(() => []);
    await eksporRekapUksXlsx(d, k, label, namaKelas);
  };
  const kartu = (judul, a) => (
    <div className="col-md-6 col-xl-4"><div className="card h-100"><div className="card-header small fw-semibold">{judul}</div>
      <ul className="list-group list-group-flush">{a.map((x) => <li key={x.kode} className="list-group-item d-flex small py-1"><span className="me-auto">{x.nama}</span><b>{x.jumlah}</b></li>)}</ul></div></div>
  );
  return (
    <div data-rekap-uks>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label className="form-label small mb-1" htmlFor="uks-bulan">Bulan</label>
          <input id="uks-bulan" type="month" className="form-control form-control-sm" max={pil.hari_ini.slice(0, 7)} value={bulan} onChange={(e) => setBulan(e.target.value || pil.hari_ini.slice(0, 7))} /></div>
        <div><label className="form-label small mb-1" htmlFor="uks-rkelas">Kelas</label>
          <select id="uks-rkelas" className="form-select form-select-sm" value={kelas} onChange={(e) => setKelas(e.target.value)}>
            {pil.boleh.semua && <option value="">Semua kelas</option>}{daftarKelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select></div>
        {d && <div className="ms-auto d-flex gap-2">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => eksporRekapUksPdf(d, namaKelas).catch(gagal)}><i className="bi bi-filetype-pdf me-1"></i>PDF</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => excel().catch(gagal)}><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
        </div>}
      </div>
      {!d ? <div className="text-muted">Memuat rekap…</div> : (
        <>
          <p className="mb-2"><b>{d.jumlah}</b> kunjungan oleh <b>{d.siswa}</b> siswa pada {namaBulan(d.bulan)}; obat diberikan {d.obat} kali; {d.presensi_sakit} dicatat Sakit di presensi.</p>
          <div className="row g-2 mb-3">{kartu("Keluhan", d.per_keluhan)}{kartu("Hasil", d.per_hasil)}
            <div className="col-md-12 col-xl-4"><div className="card h-100"><div className="card-header small fw-semibold">Per kelas</div>
              <ul className="list-group list-group-flush">{d.per_kelas.length ? d.per_kelas.map((k) => <li key={k.kelas} className="list-group-item d-flex small py-1"><span className="me-auto">{k.kelas}</span><b>{k.jumlah}</b><span className="text-muted ms-2">({k.pulang} pulang/rujuk)</span></li>)
                : <li className="list-group-item small text-muted">Belum ada kunjungan.</li>}</ul></div></div>
          </div>
          {d.sering && (
            <div className="card mb-2"><div className="card-header small fw-semibold">Sering ke UKS ({pil.aturan.sering}+ kunjungan dalam {pil.aturan.sering_hari} hari terakhir)</div>
              <div className="card-body py-2 small">{d.sering.length ? d.sering.map((s) => <span key={s.id_siswa} className="badge text-bg-warning-subtle text-warning-emphasis border me-1 mb-1">{s.nama_siswa} · {s.nama_kelas} · {s.jumlah}×</span>)
                : <span className="text-muted">Tidak ada.</span>}<div className="text-muted mt-1">Bukan peringkat; pertimbangkan berbicara dengan orang tua bila keluhan berulang.</div></div></div>
          )}
          <div className="small text-muted">Rekap hanya memuat angka; profil kesehatan tetap rahasia.</div>
        </>
      )}
    </div>
  );
}
