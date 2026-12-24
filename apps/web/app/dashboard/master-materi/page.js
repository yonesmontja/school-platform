"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import TableWrapper from "@/components/TableWrapper";
import { useTableLogic } from "@/hooks/useTableLogic";
import { generateProfessionalPDF } from "@/utils/pdfExport";
import { API_URL } from "@/app/lib/config";
import { aksesDari, bacaUser, useAkses } from "@/app/lib/akses";
import DaftarIndikator from "@/components/referensi/DaftarIndikator";
import { BOBOT, BantuTp, PilihAI, SaranIktp, TombolBikinAI, kelengkapanMateri } from "@/components/referensi/AsistenMateri";
import { bacaAiMode } from "@/components/banksoal/konstanta";
import { aksiHapus, aksiUbah, kolomAksi } from "@/components/dashboard/menuAksi";
import { minta } from "@/components/banksoal/api";
import { ambilTtd } from "@/app/lib/ttd";
import PenandaStesAset from "@/components/pbpm/PenandaStesAset";
import { teksPenanda } from "@/app/lib/stesAset";

// Admin & guru menambah dan mengubah materi (guru hanya mapel yang diampu); kepsek melihat saja; hapus khusus admin
const PENGUBAH = ["admin", "guru"];

const getToken = () => localStorage.getItem("token");

const MATRIX_LABELS = [
  { key: "mat_S", label: "Skill (S)", color: "primary" },
  { key: "mat_T", label: "Teori (T)", color: "success" },
  { key: "mat_N", label: "Nalar (N)", color: "info" },
  { key: "mat_K", label: "Karakter (K)", color: "warning" },
  { key: "mat_M", label: "Minat (M)", color: "danger" },
];

// Bobot 0 sah (aspek tidak dinilai); hanya nilai kosong/rusak yang jatuh ke bawaan 100%
const angkaBobot = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 1; };

const getMatrixBadges = (data) => {
  const toPercent = (v) => Math.round((parseFloat(v) || 0) * 100);
  return `<div class="d-flex flex-wrap gap-1 justify-content-center">
    <span class="badge bg-primary" title="Skill">${toPercent(data.mat_S)}%S</span>
    <span class="badge bg-success" title="Teori">${toPercent(data.mat_T)}%T</span>
    <span class="badge bg-info text-dark" title="Nalar">${toPercent(data.mat_N)}%N</span>
    <span class="badge bg-warning text-dark" title="Karakter">${toPercent(data.mat_K)}%K</span>
    <span class="badge bg-danger" title="Minat">${toPercent(data.mat_M)}%M</span>
  </div>`;
};

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const tglPendek = (t) => (t ? new Date(`${String(t).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "");

/**
 * Status penilaian materi dari ringkasan server (row.penilaian):
 * belum (belum ada lembar), tanpa_iktp (ber-IKTP tetapi belum satu pun siswa dinilai per IKTP),
 * iktp_kurang (ada IKTP yang belum dinilai, atau sebagian siswa yang dinilai belum punya nilai IKTP),
 * siswa_kurang (belum semua siswa rombel dinilai), lengkap.
 */
const statusPenilaian = (p) => {
  if (!p?.lembar) return "belum";
  const iktp = p.iktp || [];
  if (iktp.length) {
    if (!p.siswa_iktp) return "tanpa_iktp";
    if (iktp.some((i) => !i.siswa) || p.siswa_iktp < p.siswa_dinilai) return "iktp_kurang";
  }
  if (p.jumlah_siswa && p.siswa_dinilai < p.jumlah_siswa) return "siswa_kurang";
  return "lengkap";
};
const URUTAN_STATUS = { belum: 0, tanpa_iktp: 1, iktp_kurang: 2, siswa_kurang: 3, lengkap: 4 };

const SARINGAN_PENILAIAN = [
  { v: "", label: "Semua penilaian" },
  { v: "belum", label: "Belum dinilai", cocok: (r) => statusPenilaian(r.penilaian) === "belum" },
  { v: "iktp", label: "IKTP belum dinilai lengkap", cocok: (r) => ["tanpa_iktp", "iktp_kurang"].includes(statusPenilaian(r.penilaian)) },
  { v: "siswa", label: "Cakupan siswa belum penuh", cocok: (r) => { const p = r.penilaian; return !!p?.lembar && p.siswa_dinilai < p.jumlah_siswa; } },
  { v: "remedial", label: "Ada rencana remedial terbuka", cocok: (r) => r.penilaian?.rencana_terbuka > 0 },
  { v: "kembar", label: "Nama materi kembar", cocok: (r) => r.kembar > 0 },
];

/** Teks ringkas penilaian untuk ekspor dan tooltip. */
const teksPenilaian = (p) => {
  if (!p?.lembar) return "Belum dinilai";
  const iktp = p.iktp || [];
  return [
    `Terakhir ${tglPendek(p.terakhir?.tanggal)}${p.terakhir?.jenis ? ` (${p.terakhir.jenis})` : ""}`,
    p.lembar > 1 ? `${p.lembar} lembar` : "",
    `${p.siswa_dinilai}/${p.jumlah_siswa} siswa`,
    iktp.length ? `IKTP ${iktp.filter((i) => i.siswa).length}/${iktp.length} dinilai, ${p.siswa_iktp}/${p.siswa_dinilai} siswa ber-IKTP` : "",
    p.remedial ? `${p.remedial} remedial` : "",
    p.rencana_terbuka ? `${p.rencana_terbuka} rencana remedial terbuka` : "",
  ].filter(Boolean).join(" · ");
};

const formatPenilaian = (row) => {
  const p = row.penilaian;
  const kembar = row.kembar ? `<div class="small text-danger-emphasis mt-1" data-materi-kembar title="Ada ${row.kembar} materi lain bernama sama di kelas, mapel, dan semester ini"><i class="bi bi-files me-1"></i>Nama kembar (${row.kembar + 1})</div>` : "";
  if (!p?.lembar) return `<div data-penilaian="belum"><span class="badge text-bg-secondary">Belum dinilai</span>${kembar}</div>`;
  const status = statusPenilaian(p);
  const iktp = p.iktp || [];
  const dinilaiIktp = iktp.filter((i) => i.siswa).length;
  const rincianIktp = iktp.map((i) => `IKTP ${i.nomor}: ${i.siswa} siswa`).join(", ");
  let barisIktp = "";
  if (iktp.length) {
    const ok = status !== "tanpa_iktp" && status !== "iktp_kurang";
    const isi = status === "tanpa_iktp"
      ? `IKTP 0/${iktp.length} · nilai tanpa IKTP`
      : `IKTP ${dinilaiIktp}/${iktp.length}${p.siswa_iktp < p.siswa_dinilai ? ` · ${p.siswa_iktp}/${p.siswa_dinilai} siswa` : ""}`;
    barisIktp = `<div><span class="badge ${ok ? "bg-success-subtle text-success-emphasis" : "bg-warning-subtle text-warning-emphasis"} border" data-penilaian-iktp="${status === "tanpa_iktp" ? "tanpa" : ok ? "lengkap" : "kurang"}" title="${esc(rincianIktp)}">${isi}</span></div>`;
  }
  const t = p.terakhir || {};
  const tautan = `/dashboard/nilai?${new URLSearchParams(Object.fromEntries(Object.entries({ id_kelas: row.id_kelas, id_mapel: row.id_mapel, id_periode: row.id_periode, id_jenis: t.id_jenis, id_materi: row.id_materi, tanggal: String(t.tanggal || "").slice(0, 10) }).filter(([, v]) => v)))}`;
  const siswaPenuh = p.siswa_dinilai >= p.jumlah_siswa;
  const remedial = [p.remedial ? `${p.remedial} remedial` : "", p.rencana_terbuka ? `<span class="text-danger-emphasis">${p.rencana_terbuka} rencana terbuka</span>` : ""].filter(Boolean).join(" · ");
  return `<div class="text-start lh-sm" data-penilaian="${status}" title="${esc(teksPenilaian(p))}">
    <a href="${tautan}" class="small fw-semibold text-decoration-none" data-penilaian-terakhir><i class="bi bi-check2-circle text-success me-1"></i>${esc(tglPendek(t.tanggal))}</a>
    <div class="small text-muted">${esc(t.jenis || "")}${p.lembar > 1 ? ` · ${p.lembar} lembar` : ""}</div>
    <div class="small ${siswaPenuh ? "text-success-emphasis" : "text-warning-emphasis"}" data-penilaian-siswa>${p.siswa_dinilai}/${p.jumlah_siswa} siswa</div>
    ${barisIktp}
    ${remedial ? `<div class="small text-muted">${remedial}</div>` : ""}
    ${kembar}
  </div>`;
};

export default function MasterMateriPage() {
  const [schoolSettings, setSchoolSettings] = useState(null);
  const [mapels, setMapels] = useState([]);
  const [kelas, setKelas] = useState([]);
  const [periodes, setPeriodes] = useState([]);
  const [kategoris, setKategoris] = useState([]);

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiMode, setAiMode] = useState("GEMINI");
  const [alasanAI, setAlasanAI] = useState("");
  useEffect(() => { setAiMode(bacaAiMode()); }, []);
  // High Level dari Peta Tema kelas ini (peta tema ditentukan lebih dulu, lalu materi memakai High Level-nya)
  const [hlTema, setHlTema] = useState(null);
  useEffect(() => {
    if (!showModal || !formData.id_kelas) { setHlTema(null); return; }
    let batal = false;
    const q = new URLSearchParams({ id_kelas: formData.id_kelas, ...(formData.id_mapel ? { id_mapel: formData.id_mapel } : {}), ...(formData.id_periode ? { id_periode: formData.id_periode } : {}) });
    minta("GET", `/perangkat-ajar/tema/high-level?${q}`).then((r) => {
      if (batal) return;
      setHlTema(r.data);
      // Isi otomatis bila High Level belum dipilih
      setFormData((f) => (!f.id_kategori && r.data[0] ? { ...f, id_kategori: r.data[0].id_kategori } : f));
    }).catch(() => { if (!batal) setHlTema([]); });
    return () => { batal = true; };
  }, [showModal, formData.id_kelas, formData.id_mapel, formData.id_periode]);

  const safeFetch = async (url, options = {}) => {
    const res = await fetch(url, options);
    const textData = await res.text();
    let data = {};
    try {
      data = textData ? JSON.parse(textData) : {};
    } catch (e) {
      throw new Error(`Respon server tidak valid.`);
    }
    if (!res.ok)
      throw new Error(
        data.message || data.error || "Terjadi kesalahan pada server",
      );
    return data;
  };

  const fetchMateriData = useCallback(async () => {
    const [
      resMateri,
      resMapel,
      resKelas,
      resPeriode,
      resKategori,
      resSettings,
    ] = await Promise.all([
      safeFetch(`${API_URL}/materi`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
      safeFetch(`${API_URL}/subjects`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
      safeFetch(`${API_URL}/classes`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
      safeFetch(`${API_URL}/periodes`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
      safeFetch(`${API_URL}/kategori-penilaian`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
      safeFetch(`${API_URL}/settings`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      }),
    ]);
    setMapels(resMapel.data || []);
    setKelas(resKelas.data || []);
    setPeriodes(resPeriode.data || []);
    setKategoris(resKategori.data || []);
    setSchoolSettings(resSettings || null);
    // Tandai materi bernama sama (abaikan huruf besar/spasi) di kelas, mapel, dan semester yang sama
    const daftar = resMateri.data || [];
    const kunci = (m) => [m.nama_materi?.trim().toLowerCase(), m.id_mapel, m.id_kelas, m.id_periode].join("|");
    const jumlah = {};
    daftar.forEach((m) => { jumlah[kunci(m)] = (jumlah[kunci(m)] || 0) + 1; });
    return daftar.map((m) => ({ ...m, kembar: jumlah[kunci(m)] - 1 }));
  }, []);

  // Saring tabel menurut status penilaian (review cepat: belum dinilai, IKTP belum lengkap, dst.)
  const [saringPenilaian, setSaringPenilaian] = useState("");
  const saringFn = useMemo(() => SARINGAN_PENILAIAN.find((o) => o.v === saringPenilaian)?.cocok || null, [saringPenilaian]);

  const COLUMNS_DEF = [
    {
      title: "Nama Materi",
      field: "nama_materi",
      minWidth: 180,
      widthGrow: 2,
      headerHozAlign: "center",
      formatter: (cell) => {
        const { lengkap } = kelengkapanMateri(cell.getRow().getData());
        const bintang = lengkap ? `<i class="bi bi-star-fill text-warning me-1" title="Lengkap: TP, IKTP, dan bobot STNKM sudah diisi"></i>` : "";
        return `${bintang}<strong class="text-dark">${cell.getValue()}</strong>`;
      },
    },
    {
      title: "PBPM",
      field: "tag_stes",
      width: 150,
      headerHozAlign: "center",
      headerTooltip: "Penanda STES × Aset materi ini (kosong = ikut cabang Peta Tema kelasnya)",
      formatter: (cell) => {
        const d = cell.getRow().getData();
        const t = teksPenanda(d.tag_stes, d.tag_aset);
        return t ? `<span class="small" data-kolom-pbpm title="${esc(t)}">${esc(t)}</span>` : `<span class="small text-muted fst-italic" data-kolom-pbpm>ikut tema</span>`;
      },
    },
    {
      title: "Mapel",
      field: "mapel.nama_mapel",
      width: 130,
      headerHozAlign: "center",
      formatter: (cell) => cell.getValue() || "-",
    },
    {
      title: "Kelas",
      field: "kelas.nama_kelas",
      width: 100,
      headerHozAlign: "center",
      hozAlign: "center",
      formatter: (cell) =>
        cell.getValue()
          ? `<span class="badge bg-light text-dark border">${cell.getValue()}</span>`
          : "-",
    },
    {
      title: "High Level",
      field: "kategori.nama_kategori",
      width: 120,
      headerHozAlign: "center",
      hozAlign: "center",
      formatter: (cell) =>
        cell.getValue()
          ? `<span class="badge bg-secondary">${cell.getValue()}</span>`
          : "-",
    },
    {
      title: "Indikator",
      field: "indikator",
      width: 100,
      headerHozAlign: "center",
      hozAlign: "center",
      headerSort: false,
      formatter: (cell) => {
        const aktif = (cell.getValue() || []).filter((i) => i.aktif).length;
        return aktif ? `<span class="badge bg-primary-subtle text-primary-emphasis border">${aktif} IKTP</span>` : `<span class="text-muted small">-</span>`;
      },
    },
    {
      title: "Kelengkapan",
      field: "kelengkapan",
      width: 140,
      headerHozAlign: "center",
      hozAlign: "center",
      sorter: (a, b, ra, rb) => kelengkapanMateri(ra.getData()).kurang.length - kelengkapanMateri(rb.getData()).kurang.length,
      formatter: (cell) => {
        const { lengkap, kurang } = kelengkapanMateri(cell.getRow().getData());
        return lengkap
          ? `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle"><i class="bi bi-star-fill me-1"></i>Lengkap</span>`
          : `<span class="small text-danger-emphasis" title="Belum lengkap">Belum: ${kurang.join(", ")}</span>`;
      },
    },
    {
      title: "Penilaian",
      field: "penilaian",
      width: 190,
      headerHozAlign: "center",
      sorter: (a, b, ra, rb) => {
        const pa = ra.getData().penilaian, pb = rb.getData().penilaian;
        return (URUTAN_STATUS[statusPenilaian(pa)] - URUTAN_STATUS[statusPenilaian(pb)])
          || String(pa?.terakhir?.tanggal || "").localeCompare(String(pb?.terakhir?.tanggal || ""));
      },
      formatter: (cell) => formatPenilaian(cell.getRow().getData()),
    },
    {
      title: "Matriks STNKM",
      field: "matrix_display",
      width: 200,
      headerHozAlign: "center",
      hozAlign: "center",
      formatter: (cell) => getMatrixBadges(cell.getRow().getData()),
    },
    kolomAksi((r) => {
      const akses = aksesDari(bacaUser());
      return [aksiUbah(() => openModal(r), akses.bolehNilaiMapel(r.id_mapel)), aksiHapus(() => handleDelete(r.id_materi), akses.isAdmin)];
    }),
  ];

  const {
    tableRef,
    loading,
    searchQuery,
    setSearchQuery,
    visibleColumns,
    toggleColumn,
    getFilteredData,
    refresh,
  } = useTableLogic(fetchMateriData, COLUMNS_DEF, [
    "nama_materi",
    "deskripsi_kompetensi",
  ], { pengubah: PENGUBAH, saring: saringFn });
  const { bolehNilaiMapel } = useAkses();

  const getBase64ImageFromUrl = async (imageUrl) => {
    if (!imageUrl) return null;
    try {
      const fileName = imageUrl.split("/").pop();
      const response = await ambilTtd(fileName);
      if (!response.ok) return null;
      const blob = await response.blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    } catch (error) {
      return null;
    }
  };

  const handleExportExcel = () => {
    const data = getFilteredData().map((row) => ({
      "Nama Materi": row.nama_materi,
      Mapel: row.mapel?.nama_mapel || "-",
      Kelas: row.kelas?.nama_kelas || "-",
      Kategori: row.kategori?.nama_kategori || "-",
      "Penanda PBPM": teksPenanda(row.tag_stes, row.tag_aset) || "ikut tema",
      Penilaian: teksPenilaian(row.penilaian),
      S: row.mat_S,
      T: row.mat_T,
      N: row.mat_N,
      K: row.mat_K,
      M: row.mat_M,
    }));
    if (data.length === 0)
      return Swal.fire("Kosong", "Tidak ada data", "warning");
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Materi");
    XLSX.writeFile(wb, `Data_Materi_${new Date().getTime()}.xlsx`);
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: "Excel diunduh",
      showConfirmButton: false,
      timer: 2000,
    });
  };

  const handleExportCSV = () => {
    const data = getFilteredData().map((row) => ({
      "Nama Materi": row.nama_materi,
      Mapel: row.mapel?.nama_mapel || "-",
      Kelas: row.kelas?.nama_kelas || "-",
      Kategori: row.kategori?.nama_kategori || "-",
      "Penanda PBPM": teksPenanda(row.tag_stes, row.tag_aset) || "ikut tema",
      Penilaian: teksPenilaian(row.penilaian),
      S: row.mat_S,
      T: row.mat_T,
      N: row.mat_N,
      K: row.mat_K,
      M: row.mat_M,
    }));
    if (data.length === 0)
      return Swal.fire("Kosong", "Tidak ada data", "warning");
    const ws = XLSX.utils.json_to_sheet(data);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Data_Materi_${new Date().getTime()}.csv`;
    link.click();
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: "CSV diunduh",
      showConfirmButton: false,
      timer: 2000,
    });
  };

  const handleExportPDF = async () => {
    const data = getFilteredData().map((row) => ({
      "Nama Materi": row.nama_materi,
      Mapel: row.mapel?.nama_mapel || "-",
      Kelas: row.kelas?.nama_kelas || "-",
      Kategori: row.kategori?.nama_kategori || "-",
      "Penanda PBPM": teksPenanda(row.tag_stes, row.tag_aset) || "ikut tema",
      Penilaian: teksPenilaian(row.penilaian),
      S: row.mat_S,
      T: row.mat_T,
      N: row.mat_N,
      K: row.mat_K,
      M: row.mat_M,
    }));
    if (data.length === 0)
      return Swal.fire("Kosong", "Tidak ada data", "warning");
    Swal.fire({
      title: "Menyiapkan PDF...",
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });
    await generateProfessionalPDF(
      data,
      "Laporan Data Materi Pembelajaran",
      schoolSettings,
      getBase64ImageFromUrl,
    );
    Swal.close();
  };

  const openModal = (materi = null) => {
    const defaults = { mat_S: 1, mat_T: 1, mat_N: 1, mat_K: 1, mat_M: 1 };
    const data = materi
      ? { ...defaults, ...materi }
      : {
          ...defaults,
          id_periode:
            periodes.find((p) => p.status_aktif === "AKTIF")?.id_periode || "",
        };
    setAlasanAI("");
    setFormData({
      ...data,
      mat_S: angkaBobot(data.mat_S),
      mat_T: angkaBobot(data.mat_T),
      mat_N: angkaBobot(data.mat_N),
      mat_K: angkaBobot(data.mat_K),
      mat_M: angkaBobot(data.mat_M),
      indikator: (data.indikator || []).map(({ id_indikator, deskripsi, aktif }) => ({ id_indikator, deskripsi, aktif })),
      // Penanda PBPM; kosong = ikut cabang Peta Tema kelasnya
      tag_stes: data.tag_stes || [],
      tag_aset: data.tag_aset || [],
    });
    setShowModal(true);
  };

  // Bobot dari AI (0..1 per huruf STNKM); huruf yang tidak dijawab dibiarkan
  const bobotDariAI = (bobot) => Object.fromEntries(BOBOT.filter((b) => bobot?.[b.k] != null).map((b) => [b.key, bobot[b.k]]));
  const tambahIktp = (teks) => (lama) => {
    const ada = new Set(lama.map((i) => i.deskripsi.trim().toLowerCase()));
    return [...lama, ...teks.filter((t) => !ada.has(t.trim().toLowerCase())).map((deskripsi) => ({ deskripsi, aktif: true }))];
  };
  const terapkanBikinAI = (d) => {
    setFormData((f) => ({
      ...f,
      nama_materi: f.nama_materi?.trim() ? f.nama_materi : d.nama_materi || f.nama_materi,
      deskripsi_kompetensi: d.tp || f.deskripsi_kompetensi,
      indikator: tambahIktp((d.iktp || []).map((x) => x.deskripsi))(f.indikator || []),
      ...bobotDariAI(d.bobot),
      // Saran penanda STES × Aset hanya mengisi yang masih kosong
      ...(!(f.tag_stes || []).length && d.stes?.length ? { tag_stes: d.stes } : {}),
      ...(!(f.tag_aset || []).length && d.aset?.length ? { tag_aset: d.aset } : {}),
    }));
    setAlasanAI([d.alasan, d.sumber?.length ? `Dasar: ${d.sumber.join(", ")}.` : ""].filter(Boolean).join(" "));
  };

  const handleSliderChange = (key, percentValue) => {
    setFormData({ ...formData, [key]: parseInt(percentValue) / 100 });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    Swal.fire({
      title: "Menyimpan...",
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });
    const method = formData.id_materi ? "PUT" : "POST";
    const url = formData.id_materi
      ? `${API_URL}/materi/${formData.id_materi}`
      : `${API_URL}/materi`;
    try {
      await safeFetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          ...formData,
          indikator: (formData.indikator || []).filter((i) => i.deskripsi?.trim()),
        }),
      });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Data Disimpan!",
        showConfirmButton: false,
        timer: 2000,
      });
      setShowModal(false);
      refresh();
    } catch (err) {
      Swal.fire("Gagal", err.message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    const confirm = await Swal.fire({
      title: "Hapus Materi?",
      text: "Data ini akan dihapus permanen.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      confirmButtonText: "Ya, Hapus!",
    });
    if (confirm.isConfirmed) {
      try {
        await safeFetch(`${API_URL}/materi/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        Swal.fire({
          toast: true,
          position: "top-end",
          icon: "success",
          title: "Dihapus!",
          showConfirmButton: false,
          timer: 2000,
        });
        refresh();
      } catch (err) {
        Swal.fire("Gagal", err.message, "error");
      }
    }
  };

  return (
    <>
      <TableWrapper
        title="Materi"
        icon="bi-journal-bookmark"
        loading={loading}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        tableRef={tableRef}
        columns={COLUMNS_DEF}
        visibleColumns={visibleColumns}
        toggleColumn={toggleColumn}
        onAdd={() => openModal()}
        pengubah={PENGUBAH}
        onExportExcel={handleExportExcel}
        onExportCSV={handleExportCSV}
        onExportPDF={handleExportPDF}
        saringan={
          <div className="d-flex gap-2">
          <a href="/dashboard/iktp" className="btn btn-sm btn-outline-primary text-nowrap" data-buka-iktp><i className="bi bi-list-check me-1"></i>IKTP & Ketuntasan</a>
          <select className="form-select form-select-sm border-primary" aria-label="Saring penilaian" data-saring-penilaian
            value={saringPenilaian} onChange={(e) => setSaringPenilaian(e.target.value)}>
            {SARINGAN_PENILAIAN.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
          </div>
        }
      />

      {showModal && (
        <div
          className="modal fade show d-block"
          style={{ backgroundColor: "rgba(0,0,0,0.5)", zIndex: 1050 }}
        >
          <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content border-0 shadow-lg">
              <div className="modal-header bg-primary text-white">
                <h5 className="modal-title fw-bold">
                  <i className="bi bi-journal-bookmark me-2"></i>
                  {formData.id_materi ? "Edit Materi" : "Tambah Materi Baru"}
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowModal(false)}
                ></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="modal-body p-4 bg-white">
                  <h6 className="fw-bold text-secondary mb-3">
                    <i className="bi bi-info-circle me-2"></i>Identitas Materi
                  </h6>
                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label fw-bold small text-muted">
                        Mata Pelajaran *
                      </label>
                      <select
                        className="form-select"
                        required
                        value={formData.id_mapel || ""}
                        onChange={(e) => {
                          const id_mapel = e.target.value;
                          const kategori = kategoris.find((k) => k.id_kategori === formData.id_kategori);
                          // High Level khusus mapel lain tidak berlaku lagi setelah mapel diganti
                          const tetap = kategori && (!kategori.id_mapel || kategori.id_mapel === id_mapel);
                          setFormData({ ...formData, id_mapel, id_kategori: tetap ? formData.id_kategori : "" });
                        }}
                      >
                        <option value="">-- Pilih Mapel --</option>
                        {mapels.filter((m) => bolehNilaiMapel(m.id_mapel)).map((m) => (
                          <option key={m.id_mapel} value={m.id_mapel}>
                            {m.nama_mapel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-bold small text-muted">
                        Kelas *
                      </label>
                      <select
                        className="form-select"
                        required
                        value={formData.id_kelas || ""}
                        onChange={(e) =>
                          setFormData({ ...formData, id_kelas: e.target.value })
                        }
                      >
                        <option value="">-- Pilih Kelas --</option>
                        {kelas.map((k) => (
                          <option key={k.id_kelas} value={k.id_kelas}>
                            {k.nama_kelas}{k.aktif_semester === false ? " (nonaktif semester ini)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-bold small text-muted">
                        Periode *
                      </label>
                      <select
                        className="form-select"
                        required
                        value={formData.id_periode || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            id_periode: e.target.value,
                          })
                        }
                      >
                        <option value="">-- Pilih Periode --</option>
                        {periodes.map((p) => (
                          <option key={p.id_periode} value={p.id_periode}>
                            {p.tahun_ajaran} ({p.semester}){" "}
                            {p.status_aktif === "AKTIF" ? "⭐" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-bold small text-muted">
                        High Level *
                      </label>
                      <select
                        className="form-select"
                        required
                        value={formData.id_kategori || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            id_kategori: e.target.value,
                          })
                        }
                      >
                        <option value="">-- Pilih High Level --</option>
                        {kategoris
                          .filter((k) => !k.id_mapel || k.id_mapel === formData.id_mapel)
                          .map((k) => (
                            <option key={k.id_kategori} value={k.id_kategori}>
                              {k.nama_kategori}{k.id_mapel ? "" : " (semua mapel)"}
                            </option>
                          ))}
                      </select>
                      {hlTema && (hlTema.length ? (
                        <div className="form-text" data-hl-tema>
                          <i className="bi bi-bezier2 text-primary me-1"></i>
                          {hlTema.find((t) => t.id_kategori === formData.id_kategori)
                            ? <>Dari Peta Tema «{hlTema.find((t) => t.id_kategori === formData.id_kategori).judul}»{hlTema.find((t) => t.id_kategori === formData.id_kategori).status !== "DISETUJUI" && " (masih disusun)"}.</>
                            : <span className="text-warning-emphasis">Berbeda dari High Level Peta Tema kelas ini.</span>}
                          {hlTema.length > 1 && <> Tema lain: {hlTema.filter((t) => t.id_kategori !== formData.id_kategori).map((t) => (
                            <button key={t.id_peta} type="button" className="btn btn-link btn-sm p-0 ms-1 align-baseline" onClick={() => setFormData((f) => ({ ...f, id_kategori: t.id_kategori }))}>{t.nama_kategori} («{t.judul}»)</button>
                          ))}</>}
                        </div>
                      ) : (
                        <div className="form-text text-warning-emphasis" data-hl-tema><i className="bi bi-exclamation-triangle me-1"></i>Belum ada Peta Tema dengan High Level untuk kelas ini. Kepala sekolah menentukan tema & High Level lebih dulu; sementara pilih manual.</div>
                      ))}
                    </div>
                  </div>

                  <div className="mb-3 p-2 rounded border bg-light-subtle" data-penanda-materi>
                    <div className="fw-bold small text-muted mb-1">
                      <i className="bi bi-diagram-3 me-1"></i>Penanda PBPM (STES × Aset)
                      <span className="fw-normal ms-1">— aset daerah apa yang dikaji, dan dikembangkan lewat apa</span>
                    </div>
                    <PenandaStesAset id="materi" stes={formData.tag_stes} aset={formData.tag_aset}
                      onChange={({ stes, aset }) => setFormData((f) => ({ ...f, tag_stes: stes, tag_aset: aset }))}
                      warisan={(() => {
                        const t = (hlTema || []).find((x) => x.memuat_mapel && (x.stes?.length || x.aset?.length));
                        return t ? { stes: t.stes, aset: t.aset, sumber: `tema «${t.judul}»` } : null;
                      })()} />
                  </div>

                  <div className="d-flex flex-wrap justify-content-end align-items-center gap-2 mb-3" id="bikin-ai">
                    <span className="small text-muted me-auto">
                      <i className="bi bi-stars text-success me-1"></i>AI merujuk alur ATP, Peta Tema, CP, dan materi lain mapel–kelas ini.
                    </span>
                    <PilihAI aiMode={aiMode} setAiMode={setAiMode} />
                    <TombolBikinAI form={formData} aiMode={aiMode} onHasil={terapkanBikinAI} />
                  </div>
                  {alasanAI && (
                    <div className="alert alert-success py-2 small d-flex gap-2 align-items-start">
                      <i className="bi bi-lightbulb"></i><div className="flex-grow-1">{alasanAI}</div>
                      <button type="button" className="btn-close btn-sm" aria-label="Tutup" onClick={() => setAlasanAI("")}></button>
                    </div>
                  )}

                  <div className="mb-3">
                    <label className="form-label fw-bold small text-muted">
                      Nama Materi *
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      required
                      value={formData.nama_materi || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nama_materi: e.target.value,
                        })
                      }
                      placeholder="Contoh: Sistem Tata Surya"
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-bold small text-muted">
                      Tujuan Pembelajaran (TP)
                    </label>
                    <textarea
                      className="form-control"
                      rows="2"
                      value={formData.deskripsi_kompetensi || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          deskripsi_kompetensi: e.target.value,
                        })
                      }
                      placeholder="Contoh: Peserta didik mampu membandingkan dan mengurutkan pecahan."
                    ></textarea>
                    <BantuTp
                      form={formData}
                      aiMode={aiMode}
                      onPakai={(daftar) => setFormData((f) => {
                        const lama = (f.deskripsi_kompetensi || "").trim();
                        const baru = daftar.filter((t) => !lama.includes(t.trim()));
                        return { ...f, deskripsi_kompetensi: [lama, ...baru].filter(Boolean).join("\n") };
                      })}
                    />
                  </div>

                  <DaftarIndikator
                    daftar={formData.indikator || []}
                    onChange={(indikator) => setFormData((f) => ({ ...f, indikator }))}
                    asisten={
                      <SaranIktp
                        form={formData}
                        aiMode={aiMode}
                        onTambah={(teks, bobot) => setFormData((f) => ({ ...f, indikator: tambahIktp(teks)(f.indikator || []), ...bobotDariAI(bobot) }))}
                      />
                    }
                  />

                  <div className="border-top pt-3">
                    <h6 className="fw-bold text-secondary mb-3">
                      <i className="bi bi-sliders me-2"></i>Matriks Bobot STNKM
                    </h6>
                    <p className="small text-muted mb-3">
                      Bobot 0-100%. Nilai akhir akan dikalikan dengan matriks
                      ini saat kalkulasi otomatis.
                    </p>

                    <div className="row">
                      {MATRIX_LABELS.map((m) => (
                        <div key={m.key} className="col-md-6 mb-3">
                          <div className="d-flex justify-content-between align-items-center mb-1">
                            <label
                              className={`fw-bold small text-${m.color} mb-0`}
                            >
                              {m.label}
                            </label>
                            <span className={`badge bg-${m.color}`}>
                              {Math.round((formData[m.key] || 0) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            className="form-range"
                            min="0"
                            max="100"
                            step="5"
                            value={Math.round((formData[m.key] || 0) * 100)}
                            onChange={(e) =>
                              handleSliderChange(m.key, e.target.value)
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-white border-top">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowModal(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success fw-bold px-4"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Menyimpan..." : "Simpan"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
