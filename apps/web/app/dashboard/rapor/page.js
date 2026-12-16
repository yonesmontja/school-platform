"use client";
import { useState, useEffect, useMemo, useRef, useCallback, Fragment } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { useAkses } from "@/app/lib/akses";
import { PESAN_PULIH, bacaPulih, hapusPulih, simpanPulih } from "@/app/lib/pulihHalaman";

const getToken = () => localStorage.getItem("token");
import {
  DIMENSI, FRASA_POSITIF, FRASA_BIMBINGAN, MODE_KALKULASI, JENIS_DOKUMEN, AI_MODES, PREDIKAT, CATATAN_DEFAULT, CATATAN_P5_DEFAULT, num, rata, todayYmd, tanggalPanjang, formatNomorWA, labelKelasResmi, mapelBerlaku, hitungRapor, arsipRapor, raporDariArsip, susunPesanWA, RAPOR_CSS, PREVIEW_CSS, cssKakiRapor, KopIdentitas, TandaTangan, HalamanBerkop, Sampul, Biodata, Akademik, RaporP5, RaporPbpm, TAMPILAN_KOKURIKULER,
} from "@/components/rapor/raporDokumen";
import { API_URL } from "@/app/lib/config";
import { ttdDataUrl } from "@/app/lib/ttd";
import { lengkapiTteRapor } from "@/components/tte/gambarTte";
import { muatSekolah } from "@/app/lib/dokumenResmi";
import { eksporErapor } from "@/components/rapor/eksporErapor";
import PenjelasanDeskripsi from "@/components/rapor/PenjelasanDeskripsi";
import PenerbitanRapor from "@/components/rapor/PenerbitanRapor";
import LegerKelas from "@/components/rapor/LegerKelas";
import RekapPenilaian from "@/components/rapor/RekapPenilaian";
import KartuCetakRapor, { catatCetakRapor } from "@/components/rapor/KartuCetakRapor";
import PengaturanSemester from "@/components/rapor/PengaturanSemester";

// Modal sederhana berbasis state agar tidak bergantung pada JS Bootstrap
const Modal = ({ show, title, icon, headerClass = "bg-primary text-white", size = "modal-lg", onClose, children, footer }) => {
  if (!show) return null;
  return (
    <>
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className={`modal-dialog ${size} modal-dialog-centered modal-dialog-scrollable`}>
          <div className="modal-content border-0 shadow">
            <div className={`modal-header ${headerClass}`}>
              <h5 className="modal-title fw-bold"><i className={`bi ${icon} me-2`}></i>{title}</h5>
              <button type="button" className={`btn-close${headerClass.includes("text-white") ? " btn-close-white" : ""}`} onClick={onClose} aria-label="Tutup"></button>
            </div>
            <div className="modal-body bg-body-tertiary">{children}</div>
            {footer && <div className="modal-footer">{footer}</div>}
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show"></div>
    </>
  );
};

export default function CetakRaporPage() {
  const { isGuru, bolehKelolaKelas } = useAkses();
  const [classes, setClasses] = useState([]);
  const [periodes, setPeriodes] = useState([]);
  const [filters, setFilters] = useState({ id_periode: "", id_kelas: "", id_siswa: "" });
  const [jenisDokumen, setJenisDokumen] = useState("lengkap");
  const [segarCetak, setSegarCetak] = useState(0); // naik setiap cetak tercatat → kartu Riwayat Cetak dimuat ulang
  // Pengaturan rapor resmi semester (ditetapkan kepala sekolah/admin): tanggal, kalkulasi, bobot, kokurikuler.
  // Tidak bisa diubah dari pilihan di halaman ini kecuali lewat panel pengaturan oleh kepala sekolah/admin.
  const [pengaturan, setPengaturan] = useState(null);
  const [bolehAtur, setBolehAtur] = useState(false);
  const modeKalkulasi = pengaturan?.mode_kalkulasi || "2";
  const bobot = useMemo(() => ({ S: 1, T: 1, N: 1, K: 1, M: 1, ...(pengaturan?.bobot || {}) }), [pengaturan]);
  const tanggalRapor = pengaturan?.tanggal_rapor || null;
  // Selama tanggal resmi belum ditetapkan, pratinjau memakai tanggal hari ini (rapor sementara, tidak bisa diterbitkan)
  const tanggalCetak = tanggalRapor || todayYmd();
  const tampilanKokurikuler = pengaturan?.tampilan_kokurikuler || "deskripsi";
  // Pengaturan semester sudah tetap (dikunci / lewat batas): rapor ditampilkan dari arsip rapor resmi, bukan dihitung ulang
  const modeArsip = !!pengaturan?.tertutup;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  // Tampilan: rapor per siswa atau leger satu kelas
  const [tampilan, setTampilan] = useState("siswa");

  // Modal Catatan Wali (AI)
  const [showCatatan, setShowCatatan] = useState(false);
  const [catatanDraft, setCatatanDraft] = useState("");
  const [aiMode, setAiMode] = useState("GEMINI");
  const [aiLoading, setAiLoading] = useState(false);
  const [simpanLoading, setSimpanLoading] = useState(false);
  const [bukaWaSetelahSimpan, setBukaWaSetelahSimpan] = useState(true);

  // Modal WhatsApp
  const [showWA, setShowWA] = useState(false);
  const [waLoading, setWaLoading] = useState(false);

  const previewRef = useRef(null);

  // Panel WhatsApp terbuka → keadaan disimpan agar pulih bila halaman dimuat ulang saat kembali (lib/pulihHalaman)
  const KUNCI_PULIH = "rapor_pulih";
  const [dipulihkan, setDipulihkan] = useState(false);
  useEffect(() => {
    const simpanan = bacaPulih(KUNCI_PULIH);
    if (simpanan?.filters?.id_siswa) {
      setFilters(simpanan.filters);
      setJenisDokumen(simpanan.jenisDokumen);
      setShowWA(true);
      setDipulihkan(true);
    }
  }, []);
  useEffect(() => {
    if (showWA && filters.id_siswa) simpanPulih(KUNCI_PULIH, { filters, jenisDokumen });
  }, [showWA, filters, jenisDokumen]);
  const tutupWA = () => {
    setShowWA(false);
    setDipulihkan(false);
    hapusPulih(KUNCI_PULIH);
  };

  // Guru hanya membuka rapor kelas binaannya (wali kelas)
  const kelasTersedia = useMemo(() => classes.filter((k) => bolehKelolaKelas(k.id_kelas)), [classes, bolehKelolaKelas]);
  useEffect(() => {
    if (isGuru && kelasTersedia.length === 1 && !filters.id_kelas) setFilters((f) => ({ ...f, id_kelas: kelasTersedia[0].id_kelas }));
  }, [isGuru, kelasTersedia]);

  const safeFetch = async (url, opts = {}) => {
    const res = await fetch(url, { ...opts, headers: { Accept: "application/json", Authorization: `Bearer ${getToken()}`, ...opts.headers } });
    if (res.status === 401) { window.location.href = "/login"; throw new Error("Sesi berakhir, silakan login ulang."); }
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch (e) { throw new Error(`Respon server tidak valid. Status: ${res.status}`); }
    if (!res.ok) {
      const firstError = json.errors ? Object.values(json.errors)[0]?.[0] : null;
      throw new Error(firstError || json.reason || json.message || "Terjadi kesalahan pada server");
    }
    return json;
  };
  const postJSON = (url, body) => safeFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  useEffect(() => {
    if (!getToken()) { window.location.href = "/login"; return; }
    (async () => {
      try {
        const res = await safeFetch(`${API_URL}/nilai/filters`);
        setClasses(res.classes || []);
        setPeriodes(res.periodes || []);
        const aktif = (res.periodes || []).find((p) => p.status_aktif === "AKTIF");
        // Tautan dari Perlu Tindakan (?id_kelas=&id_periode=) didahulukan
        const q = new URLSearchParams(window.location.search);
        if (q.get("id_kelas") && q.get("id_periode")) setFilters((f) => ({ ...f, id_kelas: q.get("id_kelas"), id_periode: q.get("id_periode"), id_siswa: "" }));
        // Periode yang dipulihkan (lihat KUNCI_PULIH) tidak ditimpa periode aktif
        else if (aktif) setFilters((f) => (f.id_periode ? f : { ...f, id_periode: aktif.id_periode }));
      } catch (err) { Swal.fire("Error", err.message, "error"); }
    })();
  }, []);

  // Pengaturan rapor resmi semester terpilih
  useEffect(() => {
    if (!filters.id_periode) { setPengaturan(null); return; }
    let batal = false;
    safeFetch(`${API_URL}/rapor/pengaturan?${new URLSearchParams({ id_periode: filters.id_periode })}`)
      .then((r) => { if (!batal) { setPengaturan(r.data); setBolehAtur(!!r.boleh_ubah); } })
      .catch((e) => { if (!batal) Swal.fire("Gagal memuat pengaturan rapor", e.message, "error"); });
    return () => { batal = true; };
  }, [filters.id_periode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Data rapor dimuat ulang saat kelas/periode berubah; siswa yang sama tetap terpilih bila masih ada
  useEffect(() => {
    const { id_kelas, id_periode } = filters;
    if (!id_kelas || !id_periode) { setData(null); return; }
    let batal = false;
    (async () => {
      setLoading(true);
      try {
        const res = await safeFetch(`${API_URL}/rapor/data?${new URLSearchParams({ id_kelas, id_periode })}`);
        // Tanda tangan kepala sekolah dimuat dengan akun staf (berkasnya tidak publik) lalu disisipkan sebagai data URL
        // Tanda tangan elektronik ber-PIN: goresan penanda tangan + stempel sekolah (pengesahan kepala sekolah)
        const [ttd, terbit] = await Promise.all([ttdDataUrl(res.settings?.ttd_kepsek_url), lengkapiTteRapor(res.terbit, res.settings)]);
        if (batal) return;
        setData({ ...res, terbit, settings: { ...(res.settings || {}), ttdDataUrl: ttd } });
        setFilters((f) => (res.students.some((s) => s.id_siswa === f.id_siswa) ? f : { ...f, id_siswa: "" }));
      } catch (err) { if (!batal) Swal.fire("Gagal Memuat Data", err.message, "error"); }
      finally { if (!batal) setLoading(false); }
    })();
    return () => { batal = true; };
  }, [filters.id_kelas, filters.id_periode]);

  // Status rapor resmi per siswa (dari panel Rapor resmi); QR & tanda tangan elektronik hanya dicetak bila
  // pengaturan cetak sama dengan saat rapor itu diterbitkan, agar isi cetakan sama dengan yang diverifikasi
  const [statusTerbit, setStatusTerbit] = useState({});
  // Tanda tangan elektronik ber-PIN di status panel dilengkapi gambarnya (goresan penanda tangan + stempel sekolah)
  const urutanStatus = useRef(0);
  const terimaStatus = useCallback((m) => {
    const ke = ++urutanStatus.current;
    setStatusTerbit(m);
    const ids = Object.keys(m);
    if (!ids.some((id) => m[id]?.tte_wali || m[id]?.tte_kepsek)) return;
    muatSekolah().then((sek) => lengkapiTteRapor(ids.map((id) => m[id]), sek)).then((lengkap) => {
      if (ke === urutanStatus.current) setStatusTerbit(Object.fromEntries(ids.map((id, i) => [id, lengkap[i]])));
    }).catch(() => {});
  }, []);
  const terbitSiswa = filters.id_siswa ? statusTerbit[filters.id_siswa] || null : null;
  const sesuaiTerbit = (t) => !!t && t.mode_kalkulasi === modeKalkulasi && t.tanggal_rapor === tanggalRapor
    && (modeKalkulasi !== "3" || DIMENSI.every((d) => Number(t.bobot?.[d.key]) === Number(bobot[d.key])));
  // Rapor dari arsip rapor resmi siswa (semester yang sudah tetap)
  const ambilArsip = useCallback((id) => {
    if (!modeArsip || !data) return null;
    const t = (data.terbit || []).find((x) => x.id_siswa === id);
    return raporDariArsip(t, data.students.find((x) => x.id_siswa === id)?.foto_url || null, data.settings);
  }, [modeArsip, data]);
  const rapor = useMemo(() => {
    if (!data || !filters.id_siswa) return null;
    const arsip = ambilArsip(filters.id_siswa);
    if (arsip) return arsip;
    const r = hitungRapor(data, filters.id_siswa, modeKalkulasi, bobot);
    return r && { ...r, terbit: sesuaiTerbit(terbitSiswa) ? terbitSiswa : null };
  }, [data, filters.id_siswa, modeKalkulasi, bobot, tanggalRapor, terbitSiswa, ambilArsip]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tanggal & tampilan kokurikuler mengikuti arsip bila rapor ditampilkan dari arsip
  const tglTampil = rapor?.dariArsip ? rapor.meta?.tanggal || tanggalCetak : tanggalCetak;
  const tampilanTampil = rapor?.dariArsip ? rapor.meta?.tampilan_kokurikuler || "deskripsi" : tampilanKokurikuler;
  // Semester tanpa kokurikuler: pengaturan semester "tidak dipakai" (bukan hanya rapor yang sedang tampil)
  const tanpaKokurikuler = tampilanTampil === "tidak" || (!rapor?.dariArsip && tampilanKokurikuler === "tidak");
  useEffect(() => { if (tanpaKokurikuler && jenisDokumen === "p5") setJenisDokumen("lengkap"); }, [tanpaKokurikuler, jenisDokumen]);
  // Halaman Perjalanan Tema PBPM (UR-43): menurut pengaturan semester, atau pengaturan saat terbit bila dari arsip
  const tampilkanPbpm = rapor?.dariArsip ? rapor.meta?.tampilkan_pbpm !== false : pengaturan?.tampilkan_pbpm !== false;
  const temaPbpm = useMemo(() => (tampilkanPbpm ? rapor?.pbpm || [] : []), [tampilkanPbpm, rapor]);
  useEffect(() => { if (rapor && !temaPbpm.length && jenisDokumen === "pbpm") setJenisDokumen("lengkap"); }, [rapor, temaPbpm.length, jenisDokumen]);
  // Cuplikan rapor seluruh rombel (nilai per mapel seperti tercetak) untuk diterbitkan
  const susunKiriman = () => (data?.students || []).map((s) => {
    const r = hitungRapor(data, s.id_siswa, modeKalkulasi, bobot);
    return {
      id_siswa: s.id_siswa,
      rata_umum: r && r.rataUmum !== "-" ? Number(r.rataUmum) : null,
      mapel: (r?.mapelRows || []).map((m) => ({ nama: m.nama, kkm: m.kkm, nilai: m.nilai })),
      // Arsip rapor final: isi rapor seperti tercetak beserta pengaturan semester saat terbit
      arsip: arsipRapor(r, { tanggal: tanggalRapor, mode_kalkulasi: modeKalkulasi, bobot: modeKalkulasi === "3" ? bobot : null, tampilan_kokurikuler: tampilanKokurikuler, tampilkan_pbpm: pengaturan?.tampilkan_pbpm !== false }),
    };
  });
  const wa = useMemo(() => (rapor ? susunPesanWA(rapor) : null), [rapor]);

  // Rekap satu kelas untuk disalin ke format nilai e-Rapor (lembar per mapel, kehadiran, kokurikuler, catatan wali)
  const handleErapor = async () => {
    if (!data?.students?.length) return Swal.fire("Pilih kelas", "Pilih periode dan kelas terlebih dahulu.", "info");
    try {
      const hasil = await eksporErapor({ data, modeKalkulasi, bobot });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `Rekap e-Rapor: ${hasil.mapel} mapel, ${hasil.siswa} siswa`, showConfirmButton: false, timer: 3000 });
    } catch (err) { Swal.fire("Gagal ekspor", err.message, "error"); }
  };

  // Urutan halaman sesuai jenis dokumen; halaman terakhir tanpa pemisah agar tidak ada kertas kosong
  const halaman = useMemo(() => {
    if (!rapor) return [];
    const list = [];
    if (jenisDokumen === "lengkap") list.push({ key: "sampul", jenis: "sampul" }, { key: "biodata", jenis: "biodata" });
    if (jenisDokumen === "lengkap" || jenisDokumen === "akademik") list.push({ key: "akademik", jenis: "akademik" });
    // Perjalanan Tema PBPM: satu halaman per tema, sesudah capaian akademik
    if (jenisDokumen === "lengkap" || jenisDokumen === "pbpm") temaPbpm.forEach((t) => list.push({ key: `pbpm-${t.id_peta}`, jenis: "pbpm", tema: t }));
    if ((jenisDokumen === "lengkap" || jenisDokumen === "p5") && !tanpaKokurikuler) rapor.proyek.forEach((p, i) => list.push({ key: p.id_proyek, jenis: "p5", proyek: p, urutan: i + 1 }));
    return list;
  }, [rapor, jenisDokumen, tanpaKokurikuler, temaPbpm]);

  const siswaList = data?.students || [];
  const idxSiswa = siswaList.findIndex((s) => s.id_siswa === filters.id_siswa);
  const pindahSiswa = (arah) => {
    const next = siswaList[idxSiswa + arah];
    if (next) setFilters((f) => ({ ...f, id_siswa: next.id_siswa }));
  };

  const butuhSiswa = () => {
    if (rapor) return true;
    Swal.fire("Pilih Siswa Dulu", "Pilih Periode, Kelas, dan Peserta Didik terlebih dahulu.", "warning");
    return false;
  };

  // --- CETAK (jendela cetak bawaan browser → Simpan sebagai PDF) ---
  const handleCetak = () => {
    if (!butuhSiswa()) return;
    if (halaman.length === 0) return Swal.fire("Tidak Ada Halaman", "Kelas ini belum memiliki kegiatan kokurikuler untuk dicetak.", "info");
    if (!previewRef.current) { setTampilan("siswa"); return Swal.fire("Buka rapor per siswa", "Cetak rapor memakai pratinjau per siswa. Untuk leger kelas, pakai tombol PDF atau Excel di tab Leger.", "info"); }
    const win = window.open("", "_blank", "width=1024,height=768");
    if (!win) return Swal.fire("Pop-up Diblokir", "Izinkan pop-up untuk situs ini agar jendela cetak bisa dibuka.", "warning");
    const judul = `Rapor_${jenisDokumen}_${rapor.siswa.nama_siswa}`.replace(/[^\w\-]+/g, "_");
    win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>${judul}</title><style>
      @page { size: A4 portrait; margin: 15mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { margin: 0; }
      ${RAPOR_CSS}
      ${cssKakiRapor(rapor)}
    </style></head><body>${previewRef.current.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    // Riwayat cetak per siswa (versi rapor resmi yang dicetak, atau rapor sementara)
    catatCetakRapor({ idSiswa: filters.id_siswa, idPeriode: filters.id_periode, idTerbit: rapor.terbit?.id, jenis: jenisDokumen }).then(() => setSegarCetak((n) => n + 1));
    // Beri waktu gambar tanda tangan termuat sebelum dialog cetak muncul
    setTimeout(() => { win.print(); win.close(); }, 800);
  };

  // --- CATATAN WALI KELAS ---
  const bukaCatatan = () => {
    if (!butuhSiswa()) return;
    setCatatanDraft(rapor.catatanTersimpan ? rapor.catatan : "");
    setShowCatatan(true);
  };

  const generateCatatan = async () => {
    setAiLoading(true);
    try {
      const res = await postJSON(`${API_URL}/rapor/catatan-wali/generate`, { id_siswa: filters.id_siswa, ai_mode: aiMode });
      setCatatanDraft(res.data);
      const pakaiLokal = res.mode === "LOKAL" && aiMode !== "LOKAL";
      Swal.fire({
        toast: true, position: "top-end", showConfirmButton: false, timer: pakaiLokal ? 4500 : 2500,
        icon: pakaiLokal ? "warning" : "success",
        title: pakaiLokal ? "AI tidak tersedia (key kosong/gagal atau belum ada jurnal). Narasi disusun secara lokal." : "Narasi selesai disusun.",
      });
    } catch (err) { Swal.fire("Gagal", err.message, "error"); }
    finally { setAiLoading(false); }
  };

  const simpanCatatan = async () => {
    const teks = catatanDraft.trim();
    if (!teks) return Swal.fire("Perhatian", "Catatan tidak boleh kosong.", "warning");
    setSimpanLoading(true);
    try {
      const res = await postJSON(`${API_URL}/rapor/catatan-wali`, { id_siswa: filters.id_siswa, id_periode: filters.id_periode, catatan_final: teks });
      setData((d) => ({ ...d, catatan_wali: [...d.catatan_wali.filter((c) => c.id_siswa !== filters.id_siswa), res.data] }));
      setShowCatatan(false);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Catatan tersimpan!", showConfirmButton: false, timer: 2000 });
      if (bukaWaSetelahSimpan) setShowWA(true);
    } catch (err) { Swal.fire("Gagal Menyimpan", err.message, "error"); }
    finally { setSimpanLoading(false); }
  };

  // --- WHATSAPP ---
  const bukaWA = () => { if (butuhSiswa()) setShowWA(true); };
  const bukaChat = (nomor, teks) => {
    const url = nomor ? `https://wa.me/${nomor}?text=${encodeURIComponent(teks)}` : `https://api.whatsapp.com/send?text=${encodeURIComponent(teks)}`;
    window.open(url, "_blank", "noopener");
  };
  const salin = async (teks) => {
    try {
      await navigator.clipboard.writeText(teks);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Ringkasan rapor disalin!", showConfirmButton: false, timer: 2000 });
    } catch (e) { Swal.fire("Gagal Menyalin", "Browser menolak akses clipboard.", "error"); }
  };
  const kirimOtomatis = async () => {
    const antrean = [
      wa.nomorOrtu && { target: wa.nomorOrtu, message: wa.pesanOrtu },
      wa.idGrup && { target: wa.idGrup, message: wa.pesanGrup },
      wa.nomorKepsek && { target: wa.nomorKepsek, message: wa.pesanGrup },
    ].filter(Boolean);
    if (antrean.length === 0) {
      return Swal.fire("Tujuan Kosong", "Nomor WA orang tua, nomor Kepsek, dan ID grup guru belum diisi. Lengkapi di Master Siswa/Ortu dan Pengaturan Sekolah, atau gunakan tombol WA manual.", "warning");
    }
    setWaLoading(true);
    try {
      const res = await postJSON(`${API_URL}/whatsapp`, { daftar_pesan: antrean });
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${res.count} pesan terkirim otomatis via API!`, showConfirmButton: false, timer: 3000 });
    } catch (err) { Swal.fire("Belum Terkirim", err.message, "warning"); }
    finally { setWaLoading(false); }
  };

  const waApiAktif = !!data?.settings?.status_wa_api && !!data?.settings?.has_wa_api_token;

  return (
    <div className="container-fluid mb-5">
      <style>{RAPOR_CSS + PREVIEW_CSS}</style>

      {/* HEADER HALAMAN */}
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h3 className="fw-bold text-primary mb-0"><i className="bi bi-file-earmark-richtext me-2"></i>Pusat Cetak &amp; Distribusi Rapor</h3>
          <small className="text-muted">Pratinjau, cetak PDF, catatan wali kelas berbasis AI, dan kirim ringkasan ke WhatsApp</small>
        </div>
        <ol className="breadcrumb mb-0 small">
          <li className="breadcrumb-item"><Link href="/dashboard">Dashboard</Link></li>
          <li className="breadcrumb-item">Laporan</li>
          <li className="breadcrumb-item active" aria-current="page">Cetak Rapor</li>
        </ol>
      </div>

      {/* PANEL KONTROL */}
      <div className="card card-outline card-primary shadow-sm mb-3">
        <div className="card-header d-flex flex-wrap align-items-center gap-2">
          <h3 className="card-title fw-semibold mb-0 me-auto"><i className="bi bi-sliders me-2"></i>Parameter Rapor</h3>
          <div className="btn-group btn-group-sm">
            <button type="button" className="btn btn-warning fw-semibold" onClick={bukaCatatan} title="Catatan Wali Kelas (AI)">
              <i className="bi bi-magic me-1"></i><span className="d-none d-sm-inline">Catatan Wali</span>
            </button>
            <button type="button" className="btn btn-success fw-semibold" onClick={bukaWA} title="Kirim ringkasan ke WhatsApp">
              <i className="bi bi-whatsapp me-1"></i><span className="d-none d-sm-inline">WhatsApp</span>
            </button>
            <button type="button" className="btn btn-primary fw-semibold" onClick={handleErapor} disabled={!data?.students?.length} title="Unduh rekap nilai satu kelas untuk diisikan ke e-Rapor">
              <i className="bi bi-file-earmark-spreadsheet me-1"></i><span className="d-none d-sm-inline">e-Rapor</span>
            </button>
            <button type="button" className="btn btn-danger fw-semibold" onClick={handleCetak} title="Cetak / simpan PDF">
              <i className="bi bi-file-earmark-pdf me-1"></i><span className="d-none d-sm-inline">Cetak PDF</span>
            </button>
          </div>
        </div>
        <div className="card-body">
          <div className="row g-3">
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fw-semibold small mb-1">Periode</label>
              <select className="form-select" value={filters.id_periode} onChange={(e) => setFilters((f) => ({ ...f, id_periode: e.target.value }))}>
                <option value="">— Pilih Periode —</option>
                {periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester}){p.status_aktif === "AKTIF" ? " • Aktif" : ""}</option>)}
              </select>
            </div>
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fw-semibold small mb-1">Kelas</label>
              <select className="form-select" value={filters.id_kelas} onChange={(e) => setFilters((f) => ({ ...f, id_kelas: e.target.value }))}>
                <option value="">— Pilih Kelas —</option>
                {kelasTersedia.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
              </select>
              {isGuru && classes.length > 0 && kelasTersedia.length === 0 && <div className="form-text text-danger">Anda belum menjadi wali kelas mana pun.</div>}
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label fw-semibold small mb-1">Peserta Didik</label>
              <div className="input-group">
                <button type="button" className="btn btn-outline-secondary" disabled={idxSiswa <= 0} onClick={() => pindahSiswa(-1)} title="Siswa sebelumnya"><i className="bi bi-chevron-left"></i></button>
                <select className="form-select" value={filters.id_siswa} disabled={!data} onChange={(e) => setFilters((f) => ({ ...f, id_siswa: e.target.value }))}>
                  <option value="">{data ? "— Pilih Peserta Didik —" : "— Pilih Kelas Dulu —"}</option>
                  {siswaList.map((s, i) => <option key={s.id_siswa} value={s.id_siswa}>{i + 1}. {s.nama_siswa}</option>)}
                </select>
                <button type="button" className="btn btn-outline-secondary" disabled={idxSiswa < 0 || idxSiswa >= siswaList.length - 1} onClick={() => pindahSiswa(1)} title="Siswa berikutnya"><i className="bi bi-chevron-right"></i></button>
              </div>
            </div>
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label fw-semibold small mb-1">Jenis Dokumen</label>
              <select className="form-select" value={jenisDokumen} onChange={(e) => setJenisDokumen(e.target.value)}>
                {JENIS_DOKUMEN.filter((j) => !(tanpaKokurikuler && j.value === "p5") && !(j.value === "pbpm" && !temaPbpm.length)).map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
              </select>
            </div>
            <div className="col-12 col-lg-9">
              <PengaturanSemester idPeriode={filters.id_periode} pengaturan={pengaturan} bolehUbah={bolehAtur} onTersimpan={setPengaturan} />
            </div>
          </div>
        </div>
      </div>

      {filters.id_kelas && filters.id_periode && data && (
        <PenerbitanRapor idKelas={filters.id_kelas} idPeriode={filters.id_periode} onStatus={terimaStatus} susunKiriman={susunKiriman}
          pengaturan={{ mode_kalkulasi: modeKalkulasi, bobot, tanggal_rapor: tanggalRapor }} siapTerbit={!!(pengaturan?.tersimpan && tanggalRapor)}
          versiPengaturan={pengaturan ? `${pengaturan.mode_kalkulasi}|${pengaturan.tanggal_rapor}|${JSON.stringify(pengaturan.bobot)}` : ""}
          terkunci={!!periodes.find((p) => p.id_periode === filters.id_periode)?.terkunci} />
      )}
      {modeArsip && rapor && (
        <div className={`alert ${rapor.dariArsip ? "alert-info" : "alert-warning"} small d-flex align-items-center gap-2`} data-mode-arsip={rapor.dariArsip ? "arsip" : "tanpa-arsip"}>
          <i className={`bi ${rapor.dariArsip ? "bi-archive" : "bi-exclamation-triangle"}`} aria-hidden="true"></i>
          <span>{rapor.dariArsip
            ? `Pengaturan rapor semester ini sudah tetap. Rapor ditampilkan dari arsip rapor resmi versi ${rapor.terbit.versi}${rapor.terbit.disahkan_pada ? ", yang sudah disahkan" : ""}${rapor.terbit.alasan_ganti ? ` (versi pengganti: ${rapor.terbit.alasan_ganti})` : ""}, sehingga tidak berubah walau data atau pengaturan sekolah berubah kemudian.`
            : "Pengaturan rapor semester ini sudah tetap, tetapi siswa ini belum punya arsip rapor resmi. Pratinjau dihitung dari data sekarang dan bisa berbeda dari rapor yang dibagikan dulu."}</span>
        </div>
      )}
      {terbitSiswa && !rapor?.terbit && (
        <div className="alert alert-warning small d-flex flex-wrap align-items-center gap-2">
          <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
          <span className="me-auto">Rapor resmi siswa ini diterbitkan dengan tanggal, kalkulasi, atau bobot yang berbeda dari pengaturan rapor semester sekarang. QR keaslian tidak dicetak sampai wali kelas menerbitkan ulang.</span>
        </div>
      )}

      {/* TAB: RAPOR PER SISWA / LEGER KELAS */}
      {data && (
        <ul className="nav nav-tabs mb-3" role="tablist">
          <li className="nav-item"><button type="button" role="tab" aria-selected={tampilan === "siswa"} className={`nav-link ${tampilan === "siswa" ? "active" : ""}`} onClick={() => setTampilan("siswa")}><i className="bi bi-person-vcard me-1" aria-hidden="true"></i>Rapor per siswa</button></li>
          <li className="nav-item"><button type="button" role="tab" aria-selected={tampilan === "leger"} data-tab-leger className={`nav-link ${tampilan === "leger" ? "active" : ""}`} onClick={() => setTampilan("leger")}><i className="bi bi-table me-1" aria-hidden="true"></i>Leger kelas</button></li>
          <li className="nav-item"><button type="button" role="tab" aria-selected={tampilan === "penilaian"} data-tab-penilaian className={`nav-link ${tampilan === "penilaian" ? "active" : ""}`} onClick={() => setTampilan("penilaian")}><i className="bi bi-ui-checks-grid me-1" aria-hidden="true"></i>Penilaian</button></li>
        </ul>
      )}
      {data && tampilan === "leger" && (
        <div className="mb-3">
          <LegerKelas data={data} modeKalkulasi={modeKalkulasi} bobot={bobot} statusTerbit={statusTerbit} ambilRapor={modeArsip ? ambilArsip : null}
            onPilihSiswa={(id) => { setFilters((f) => ({ ...f, id_siswa: id })); setTampilan("siswa"); }} />
        </div>
      )}

      {data && tampilan === "penilaian" && (
        <div className="mb-3">
          <RekapPenilaian data={data} onPilihSiswa={(id) => { setFilters((f) => ({ ...f, id_siswa: id })); setTampilan("siswa"); }} />
        </div>
      )}

      {/* RINGKASAN SISWA */}
      {tampilan === "siswa" && rapor && (
        <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xxl-5 g-3 mb-3">
          <div className="col">
            <div className="info-box shadow-sm mb-0 h-100">
              <span className="info-box-icon text-bg-primary shadow-sm"><i className="bi bi-mortarboard"></i></span>
              <div className="info-box-content">
                <span className="info-box-text small">Rata-rata Akademik</span>
                <span className="info-box-number fs-5">{rapor.rataUmum}</span>
                <small className="text-muted text-truncate">{rapor.mapelRows.filter((m) => m.nilai !== null).length} dari {rapor.mapelRows.length} mapel bernilai</small>
              </div>
            </div>
          </div>
          <div className="col">
            <div className="info-box shadow-sm mb-0 h-100">
              <span className="info-box-icon text-bg-success shadow-sm"><i className="bi bi-bullseye"></i></span>
              <div className="info-box-content">
                <span className="info-box-text small">Indeks STNKM</span>
                <span className="small fw-semibold">{DIMENSI.map((d) => `${d.key}:${rapor.poinSTNKM[d.key]}`).join(" ")}</span>
                <small className="text-muted">Bonus jurnal: {rapor.bonusJurnal.toFixed(1)}</small>
              </div>
            </div>
          </div>
          <div className="col">
            <div className="info-box shadow-sm mb-0 h-100">
              <span className="info-box-icon text-bg-warning shadow-sm"><i className="bi bi-calendar-x"></i></span>
              <div className="info-box-content">
                <span className="info-box-text small">Ketidakhadiran</span>
                <span className="info-box-number fs-6">S {rapor.presensi.sakit} · I {rapor.presensi.izin} · A {rapor.presensi.alpa}</span>
                <small className="text-muted">{data.presensi.length ? "Dari data presensi" : "Belum ada data presensi"}</small>
              </div>
            </div>
          </div>
          <div className="col">
            <div className="info-box shadow-sm mb-0 h-100">
              <span className={`info-box-icon shadow-sm ${rapor.catatanTersimpan ? "text-bg-info" : "text-bg-secondary"}`}><i className="bi bi-chat-quote"></i></span>
              <div className="info-box-content">
                <span className="info-box-text small">Catatan Wali</span>
                <span className="info-box-number fs-6">{rapor.catatanTersimpan ? "Tersimpan" : "Otomatis"}</span>
                <button type="button" className="btn btn-link btn-sm p-0 text-start" onClick={bukaCatatan}>{rapor.catatanTersimpan ? "Ubah catatan" : "Susun dengan AI"}</button>
              </div>
            </div>
          </div>
          <div className="col" style={{ minWidth: 0 }}>
            <KartuCetakRapor idSiswa={filters.id_siswa} idPeriode={filters.id_periode} idKelas={filters.id_kelas} segar={segarCetak} />
          </div>
        </div>
      )}

      {/* PRATINJAU */}
      {data && tampilan !== "siswa" ? null : !filters.id_kelas || !filters.id_periode || !filters.id_siswa ? (
        <div className="card shadow-sm"><div className="card-body text-center py-5 text-muted">
          <i className="bi bi-book display-5 text-primary opacity-50"></i>
          <h5 className="fw-semibold mt-3">Pilih Periode, Kelas, dan Peserta Didik untuk menampilkan pratinjau rapor</h5>
          {loading && <div className="spinner-border spinner-border-sm text-primary mt-2"></div>}
        </div></div>
      ) : loading || !rapor ? (
        <div className="card shadow-sm"><div className="card-body text-center py-5 text-muted">
          <div className="spinner-border text-primary mb-2"></div><div>Menyiapkan dokumen rapor...</div>
        </div></div>
      ) : (
        <div className="card shadow-sm">
          <div className="card-header d-flex flex-wrap align-items-center gap-2">
            <h3 className="card-title fw-semibold mb-0 me-auto"><i className="bi bi-eye me-2"></i>Pratinjau A4 · {halaman.length} halaman</h3>
            {jenisDokumen !== "akademik" && rapor.proyek.length === 0 && (
              <span className="badge text-bg-light border text-wrap"><i className="bi bi-info-circle me-1"></i>Belum ada kegiatan kokurikuler untuk kelas & periode ini</span>
            )}
          </div>
          <div className="card-body bg-body-secondary">
            {jenisDokumen !== "p5" && <PenjelasanDeskripsi settings={data?.settings} />}
            <div className="rapor-preview" ref={previewRef} style={{ "--hal-total": `"${halaman.length}"` }}>
              {halaman.map((h, i) => {
                const pecah = i < halaman.length - 1;
                if (h.jenis === "sampul") return <Sampul key={h.key} r={rapor} pecah={pecah} />;
                if (h.jenis === "biodata") return <Biodata key={h.key} r={rapor} tanggal={tglTampil} pecah={pecah} />;
                if (h.jenis === "akademik") return <Akademik key={h.key} r={rapor} tanggal={tglTampil} pecah={pecah} />;
                if (h.jenis === "pbpm") return <RaporPbpm key={h.key} r={rapor} tema={h.tema} tanggal={tglTampil} pecah={pecah} />;
                return <RaporP5 key={h.key} r={rapor} proyek={h.proyek} urutan={h.urutan} tanggal={tglTampil} pecah={pecah} tampilan={tampilanTampil} />;
              })}
              {halaman.length === 0 && <div className="text-center text-muted py-5">Tidak ada halaman untuk jenis dokumen ini.</div>}
            </div>
          </div>
        </div>
      )}

      {/* MODAL CATATAN WALI KELAS */}
      <Modal show={showCatatan} title="Sintesis Catatan Wali Kelas (AI)" icon="bi-robot" onClose={() => setShowCatatan(false)} footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={() => setShowCatatan(false)}>Tutup</button>
          <button type="button" className="btn btn-success fw-semibold" onClick={simpanCatatan} disabled={simpanLoading || aiLoading}>
            {simpanLoading ? <span className="spinner-border spinner-border-sm me-2"></span> : <i className="bi bi-save me-2"></i>}Simpan Catatan Final
          </button>
        </>
      )}>
        <div className="alert alert-info small py-2"><i className="bi bi-info-circle me-1"></i>AI merangkum jurnal observasi siswa menjadi paragraf catatan rapor yang baku dan apresiatif. Hasilnya bisa diedit sebelum disimpan.</div>
        <div className="mb-3 p-2 px-3 bg-body rounded border">
          <label className="fw-semibold small d-block mb-1">Mesin AI:</label>
          <div className="d-flex flex-wrap gap-3">
            {AI_MODES.map((m) => (
              <div key={m.value} className="form-check">
                <input className="form-check-input" type="radio" name="ai_mode" id={`ai_${m.value}`} value={m.value} checked={aiMode === m.value} onChange={() => setAiMode(m.value)} />
                <label className="form-check-label small fw-semibold" htmlFor={`ai_${m.value}`}>{m.label}</label>
              </div>
            ))}
          </div>
        </div>
        <label className="fw-semibold text-primary mb-2">Evaluasi Siswa: <span className="text-body">{rapor?.siswa.nama_siswa}</span></label>
        <textarea className="form-control mb-3" rows="5" value={catatanDraft} disabled={aiLoading} maxLength={2000}
          onChange={(e) => setCatatanDraft(e.target.value)} placeholder="Catatan akhir rapor akan muncul di sini..."></textarea>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <button type="button" className="btn btn-outline-primary fw-semibold" onClick={generateCatatan} disabled={aiLoading}>
            {aiLoading ? <><span className="spinner-border spinner-border-sm me-2"></span>AI sedang merangkai kalimat...</> : <><i className="bi bi-magic me-2"></i>Generate Narasi via AI</>}
          </button>
          <div className="form-check form-switch m-0">
            <input className="form-check-input" type="checkbox" id="buka_wa" checked={bukaWaSetelahSimpan} onChange={(e) => setBukaWaSetelahSimpan(e.target.checked)} />
            <label className="form-check-label small fw-semibold text-success" htmlFor="buka_wa"><i className="bi bi-whatsapp me-1"></i>Buka panel WA setelah simpan</label>
          </div>
        </div>
      </Modal>

      {/* MODAL WHATSAPP */}
      <Modal show={showWA && !!wa} title="Distribusi Ringkasan Rapor (WA)" icon="bi-whatsapp" headerClass="bg-success text-white" onClose={tutupWA}
        footer={<button type="button" className="btn btn-success" onClick={tutupWA}>Selesai &amp; Tutup</button>}>
        {wa && (
          <>
            {dipulihkan && (
              <div className="alert alert-info small py-2"><i className="bi bi-arrow-counterclockwise me-1"></i>{PESAN_PULIH}</div>
            )}
            <div className="alert alert-secondary small py-2">
              <i className="bi bi-whatsapp text-success me-1"></i>Ringkasan berisi nilai mapel, indeks STNKM, kehadiran, dan Catatan Wali Kelas.
            </div>
            <div className="fw-bold text-primary mb-3"><i className="bi bi-person-badge me-1"></i>{rapor.siswa.nama_siswa} ({labelKelasResmi(rapor.kelas.nama_kelas || "-")})</div>

            <label className="fw-semibold small text-muted mb-1">1. Orang Tua / Wali {wa.nomorOrtu ? `(${wa.nomorOrtu})` : "(nomor belum diisi — pilih kontak di WA)"}</label>
            <div className="d-flex gap-2 mb-3">
              <button type="button" className="btn btn-success btn-sm flex-grow-1 fw-semibold" onClick={() => bukaChat(wa.nomorOrtu, wa.pesanOrtu)}><i className="bi bi-whatsapp me-1"></i>Chat WA Orang Tua / Wali</button>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => salin(wa.pesanOrtu)}><i className="bi bi-clipboard me-1"></i>Salin</button>
            </div>

            <label className="fw-semibold small text-muted mb-1">2. Kepala Sekolah / Grup Guru {wa.nomorKepsek ? `(Kepsek ${wa.nomorKepsek})` : ""}</label>
            <div className="d-flex gap-2 mb-3">
              <button type="button" className="btn btn-primary btn-sm flex-grow-1 fw-semibold" onClick={() => bukaChat(wa.nomorKepsek, wa.pesanGrup)}><i className="bi bi-whatsapp me-1"></i>WA Kepsek / Grup</button>
              <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => salin(wa.pesanGrup)}><i className="bi bi-clipboard me-1"></i>Salin Teks Grup</button>
            </div>

            <details className="mb-3">
              <summary className="small text-muted">Lihat isi pesan untuk orang tua</summary>
              <pre className="small bg-body border rounded p-2 mt-2 mb-0" style={{ whiteSpace: "pre-wrap" }}>{wa.pesanOrtu}</pre>
            </details>

            <div className="border-top pt-3">
              <button type="button" className="btn btn-dark btn-sm w-100 fw-semibold" onClick={kirimOtomatis} disabled={waLoading || !waApiAktif}>
                {waLoading ? <span className="spinner-border spinner-border-sm me-2"></span> : <i className="bi bi-robot me-1"></i>}Kirim Otomatis via API Gateway (Fonnte)
              </button>
              {!waApiAktif && (
                <small className="text-muted d-block mt-1">
                  <i className="bi bi-info-circle me-1"></i>Kirim otomatis belum aktif. Isi token Fonnte dan nyalakan di <Link href="/dashboard/pengaturan">Pengaturan Sekolah</Link>.
                </small>
              )}
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
