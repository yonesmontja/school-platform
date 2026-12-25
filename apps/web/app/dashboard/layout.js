"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { SIDEBAR_PREF_EVENT, bacaAccordion } from "@/app/lib/sidebarPrefs";
import ThemeMenu from "@/components/ThemeMenu";
import NotifikasiMenu from "@/components/NotifikasiMenu";
import PasangAplikasi from "@/components/PasangAplikasi";
import AntreanOffline, { PitaOffline } from "@/components/AntreanOffline";
import KunciAi from "@/components/KunciAi";
import Swal from "sweetalert2";
import { API_URL, AKSES_EVENT, PENINJAU, ROLE_LABEL, ROLE_WARNA, bacaUser, simpanUser, keluar, bolehBuka, halamanAwal, peranBoleh, KHUSUS } from "@/app/lib/akses";
import { catatAktivitas, pasangPelacakOutput } from "@/app/lib/logAktivitas";
import { hapusSalinanOffline, jumlahAntrean, kirimAntrean } from "@/app/lib/antrean";
import PencarianGlobal from "@/components/PencarianGlobal";
import PitaDarurat from "@/components/pengumuman/PitaDarurat";
import PitaUjiCoba from "@/components/PitaUjiCoba";
import { useSitusDemo } from "@/app/lib/situsDemo";

const DASHBOARD_ITEM = { href: "/dashboard", label: "Dashboard", icon: "bi-speedometer2" };
const PORTAL_ITEM = { href: "/dashboard/portal", label: "Portal Siswa", icon: "bi-house-heart" };
const UJIAN_ITEM = { href: "/dashboard/ujian", label: "Tes Online", icon: "bi-pencil-square", peran: ["siswa"] };
const AKUN_ITEM = { href: "/dashboard/akun", label: "Akun Saya", icon: "bi-person-gear" };
// Mode HP guru: jadwal hari ini, presensi cepat, pengingat
const HARI_INI_ITEM = { href: "/dashboard/hari-ini", label: "Hari Ini", icon: "bi-sun" };
const NOTIF_ITEM = { href: "/dashboard/notifikasi", label: "Perlu Tindakan", icon: "bi-bell" };
// Pengumuman sekolah/kelas/ekskul untuk staf & operator (orang tua/siswa membacanya di tab portal)
const PENGUMUMAN_ITEM = { href: "/dashboard/pengumuman", label: "Pengumuman", icon: "bi-megaphone" };
const PANDUAN_ITEM = { href: "/dashboard/panduan", label: "Panduan", icon: "bi-question-circle" };
// Administrasi Sekolah (Fase 26): tampil bila akun punya minimal satu submodul (admin/kepsek/peninjau semua; guru & operator yang ditunjuk)
const ADMINISTRASI_ITEM = { href: "/dashboard/administrasi", label: "Administrasi", icon: "bi-briefcase", syarat: (u) => (u?.administrasi || []).length > 0 };
const SPMB_ITEM = { href: "/dashboard/administrasi/spmb", label: "SPMB", icon: "bi-person-plus", syarat: (u) => (u?.administrasi || []).includes("SPMB") };
const KEUANGAN_ITEM = { href: "/dashboard/administrasi/keuangan", label: "Keuangan", icon: "bi-cash-coin", syarat: (u) => (u?.administrasi || []).includes("KEUANGAN") };
const SURAT_ITEM = { href: "/dashboard/administrasi/surat", label: "Surat & Arsip", icon: "bi-envelope-paper", syarat: (u) => (u?.administrasi || []).includes("SURAT") };
const MUTASI_ITEM = { href: "/dashboard/administrasi/mutasi", label: "Mutasi Siswa", icon: "bi-arrow-left-right", syarat: (u) => (u?.administrasi || []).includes("MUTASI") };
const INVENTARIS_ITEM = { href: "/dashboard/administrasi/inventaris", label: "Inventaris", icon: "bi-box-seam", syarat: (u) => (u?.administrasi || []).includes("INVENTARIS") };
// Disposisi surat yang diteruskan ke akun ini (semua staf, tanpa perlu submodul Surat)
// Kehadiran guru & staf: presensi Hadir/Pulang milik sendiri; pantauan & rekap untuk kepala sekolah/petugas Kepegawaian
const KEHADIRAN_ITEM = { href: "/dashboard/kehadiran-staf", label: "Kehadiran Staf", icon: "bi-person-badge" };
// Perpustakaan: petugas (submodul PERPUSTAKAAN) mengelola; wali kelas & guru melihat pinjaman kelas/miliknya
// Bimbingan & konseling: petugas BK (submodul BIMBINGAN) dan wali kelas (kasus siswa kelasnya); dicek di server
const BIMBINGAN_ITEM = { href: "/dashboard/bimbingan", label: "Bimbingan & Konseling", icon: "bi-life-preserver", syarat: (u) => (u?.administrasi || []).includes("BIMBINGAN") || ["admin", "kepsek"].includes(u?.role) || (u?.kelas_binaan || []).length > 0 };
// UKS: semua guru mencatat kunjungan; petugas UKS (submodul UKS) mengelola; dicek di server
const UKS_ITEM = { href: "/dashboard/uks", label: "UKS", icon: "bi-heart-pulse", syarat: (u) => ["admin", "kepsek", "guru"].includes(u?.role) || (u?.administrasi || []).includes("UKS") };
const PERPUSTAKAAN_ITEM = { href: "/dashboard/perpustakaan", label: "Perpustakaan", icon: "bi-book", syarat: (u) => (u?.administrasi || []).includes("PERPUSTAKAAN") || u?.role === "guru" };
const DISPOSISI_ITEM = { href: "/dashboard/disposisi", label: "Disposisi Surat", icon: "bi-envelope-check" };

// Grup menu sidebar staf, disusun menurut alur kerja guru; setiap grup bisa dilipat/dibuka.
// Item ber-"peran" hanya tampil untuk peran tsb. Id grup lama (master, referensi, laporan, pengaturan) dipertahankan
// agar status buka/tutup yang tersimpan di browser tetap berlaku.
const PENGELOLA = ["admin", "kepsek"];
// Label singkat di samping logo, mengikuti peran akun yang sedang masuk
const PERAN_MEREK = { admin: "Admin", kepsek: "Kepsek", guru: "Guru", siswa: "Siswa", ortu: "Orang Tua", wakakur: "Wakakur", wakasis: "Wakasis", yayasan: "Yayasan", operator: "Operator" };
const MENU_GROUPS = [
  {
    id: "harian", label: "Kegiatan Harian", icon: "bi-calendar-day",
    items: [
      { href: "/dashboard/jadwal", label: "Jadwal", icon: "bi-calendar3-week" },
      { href: "/dashboard/presensi", label: "Presensi", icon: "bi-calendar-check" },
      KEHADIRAN_ITEM,
      { href: "/dashboard/jurnal", label: "Jurnal", icon: "bi-journal-text" },
      { href: "/dashboard/karakter", label: "Poin Karakter", icon: "bi-award", peran: ["admin", "kepsek", "guru"] },
      UKS_ITEM,
      { href: "/dashboard/nilai", label: "Input Nilai", icon: "bi-pencil-square" },
      { href: "/dashboard/import-excel", label: "Import Excel", icon: "bi-file-earmark-arrow-up" },
      { href: "/dashboard/pesan", label: "Pesan Orang Tua", icon: "bi-chat-dots", syarat: (u) => ["admin", "kepsek"].includes(u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
    ],
  },
  {
    id: "perencanaan", label: "Perencanaan Ajar", icon: "bi-diagram-3",
    items: [
      // Asisten AI (baris 43): chat Claude pribadi; peninjau tidak
      { href: "/dashboard/asisten", label: "Asisten AI", icon: "bi-stars", peran: ["admin", "kepsek", "guru", KHUSUS] },
      { href: "/dashboard/kaldik", label: "Kalender Akademik", icon: "bi-calendar2-range" },
      { href: "/dashboard/perangkat-ajar", label: "Perangkat Ajar", icon: "bi-journal-richtext" },
      { href: "/dashboard/program-ajar", label: "Prota & Promes", icon: "bi-bar-chart-steps" },
      { href: "/dashboard/supervisi", label: "Supervisi Akademik", icon: "bi-clipboard2-check", peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/master-materi", label: "Materi", icon: "bi-journal-bookmark" },
      { href: "/dashboard/iktp", label: "IKTP & Ketuntasan", icon: "bi-list-check" },
      // STES × Aset (PBPM): heatmap cakupan & capaian + Filosofi lembaga; guru = kelas diampu & binaan (server)
      { href: "/dashboard/stes-aset", label: "STES × Aset", icon: "bi-grid-3x3-gap" },
      { href: "/dashboard/peta-pengetahuan", label: "Peta Pengetahuan", icon: "bi-diagram-3" },
      { href: "/dashboard/atlas-papua", label: "Atlas Papua", icon: "bi-map" },
      { href: "/dashboard/pustaka-dokumen", label: "Pustaka Dokumen", icon: "bi-folder2-open" },
    ],
  },
  {
    id: "asesmen", label: "Asesmen", icon: "bi-clipboard2-check",
    items: [
      { href: "/dashboard/bank-soal", label: "Bank Soal", icon: "bi-patch-question" },
      { href: "/dashboard/sesi-ujian", label: "Sesi Ujian (CBT)", icon: "bi-pc-display" },
      { href: "/dashboard/diagnostik", label: "Asesmen Diagnostik", icon: "bi-clipboard2-pulse" },
      { href: "/dashboard/tugas", label: "Tugas & PR", icon: "bi-journal-arrow-up", peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/penilaian-karya", label: "Penilaian Karya (AI)", icon: "bi-camera", peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/p5", label: "Proyek (P5)", icon: "bi-stars" },
      { href: "/dashboard/ekskul", label: "Ekstrakurikuler", icon: "bi-trophy", peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/portofolio", label: "Portofolio Siswa", icon: "bi-images", syarat: (u) => ["admin", "kepsek"].includes(u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
    ],
  },
  {
    id: "media", label: "Media Belajar", icon: "bi-collection-play",
    items: [
      { href: "/dashboard/video-belajar", label: "Video Belajar", icon: "bi-play-btn" },
      { href: "/dashboard/studio-video", label: "Studio Rakit Video", icon: "bi-easel3", syarat: (u) => !!u?.studio_video || u?.role === "admin" },
    ],
  },
  {
    id: "laporan", label: "Laporan", icon: "bi-bar-chart-line",
    items: [
      { href: "/dashboard/peringatan-dini", label: "Peringatan Dini", icon: "bi-activity", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
      { href: "/dashboard/analitik", label: "Analitik Lintas Semester", icon: "bi-graph-up", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || u?.role === "guru" },
      { href: "/dashboard/laporan-stnkm", label: "STNKM", icon: "bi-graph-up-arrow" },
      { href: "/dashboard/rapor", label: "Rapor", icon: "bi-file-earmark-richtext" },
      { href: "/dashboard/pantauan-kenaikan", label: "Pantauan Kenaikan", icon: "bi-signpost-split", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
      { href: "/dashboard/kenaikan", label: "Kenaikan Kelas", icon: "bi-mortarboard", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
      { href: "/dashboard/pemakaian", label: "Pemakaian Aplikasi", icon: "bi-activity", peran: ["admin", "kepsek"] },
    ],
  },
  {
    id: "master", label: "Data Sekolah", icon: "bi-database",
    items: [
      { href: "/dashboard/master-siswa", label: "Siswa", icon: "bi-people-fill", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || (u?.role === "guru" && (u?.kelas_binaan || []).length > 0) },
      { href: "/dashboard/master-keluarga", label: "Orang Tua & Wali", icon: "bi-house-heart", peran: PENGELOLA },
      { href: "/dashboard/master-guru", label: "Guru", icon: "bi-person-video3", peran: PENGELOLA },
      { href: "/dashboard/master-kelas", label: "Kelas", icon: "bi-door-open-fill", peran: PENGELOLA },
      { href: "/dashboard/master-mapel", label: "Mata Pelajaran", icon: "bi-book-half", peran: PENGELOLA },
      // Mapel gabungan (PJOK): lembar verifikasi oleh pengelola; guru membuka untuk melihat nilai proses
      { href: "/dashboard/mapel-gabungan", label: "Mapel Gabungan (PJOK)", icon: "bi-diagram-2", syarat: (u) => peranBoleh(PENGELOLA, u?.role) || u?.role === "guru" },
      { href: "/dashboard/pengampu", label: "Pembagian Mengajar", icon: "bi-person-workspace", peran: PENGELOLA },
      { href: "/dashboard/pemetaan-rombel", label: "Pemetaan Rombel", icon: "bi-diagram-3", peran: PENGELOLA },
    ],
  },
  {
    id: "referensi", label: "Referensi", icon: "bi-sliders2",
    items: [
      { href: "/dashboard/master-periode", label: "Semester", icon: "bi-calendar-week", peran: PENGELOLA },
      { href: "/dashboard/gladi-semester", label: "Gladi Tutup Semester", icon: "bi-clipboard2-check", peran: ["admin", "kepsek"] },
      { href: "/dashboard/hari-libur", label: "Hari Libur", icon: "bi-calendar-x" },
      { href: "/dashboard/master-kategori", label: "High Level", icon: "bi-tags" },
      { href: "/dashboard/master-mbk", label: "Aktivitas", icon: "bi-list-check" },
    ],
  },
  {
    // Terpisah dari menu pembelajaran: tata usaha sekolah
    id: "administrasi", label: "Administrasi Sekolah", icon: "bi-building-gear",
    items: [ADMINISTRASI_ITEM, SPMB_ITEM, MUTASI_ITEM, KEUANGAN_ITEM, SURAT_ITEM, INVENTARIS_ITEM, PERPUSTAKAAN_ITEM, BIMBINGAN_ITEM],
  },
  {
    id: "pengaturan", label: "Akun & Sistem", icon: "bi-gear",
    items: [
      AKUN_ITEM,
      { href: "/dashboard/tanda-tangan", label: "Tanda Tangan Digital", icon: "bi-pen", peran: ["admin", "kepsek", "guru"] },
      { ...DISPOSISI_ITEM, peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/pengguna", label: "Manajemen Pengguna", icon: "bi-people", peran: ["admin"] },
      { href: "/dashboard/pengaturan", label: "Pengaturan Sekolah", icon: "bi-gear-fill", peran: ["admin"] },
      { href: "/dashboard/log-aktivitas", label: "Log Aktivitas", icon: "bi-shield-check", peran: ["admin", "kepsek", "guru"] },
      { href: "/dashboard/dokumentasi-api", label: "Dokumentasi API", icon: "bi-braces", peran: ["admin"] },
      { href: "/dashboard/dokumen-teknis", label: "Dokumen Teknis", icon: "bi-journal-richtext", peran: ["admin", "khusus"] },
      { href: "/dashboard/api-render", label: "API Render", icon: "bi-broadcast", peran: ["admin"] },
      // Situs uji coba demo.saprapor.com dikendalikan dari situs asli (tidak tampil di situs demo itu sendiri)
      { href: "/dashboard/uji-coba", label: "Uji Coba (Demo)", icon: "bi-flask", peran: ["admin"], asliSaja: true },
      PANDUAN_ITEM,
    ],
  },
];

// Portal siswa & orang tua hanya berisi halaman baca miliknya
const PORTAL_GROUPS = [
  { id: "belajar", label: "Belajar", icon: "bi-journal-check", items: [UJIAN_ITEM] },
  { id: "akun", label: "Akun", icon: "bi-person-circle", items: [NOTIF_ITEM, AKUN_ITEM, PANDUAN_ITEM] },
];

// Operator Sekolah (staf TU) hanya melihat Administrasi dan akunnya sendiri
const OPERATOR_GROUPS = [
  { id: "administrasi", label: "Administrasi Sekolah", icon: "bi-building-gear", items: [ADMINISTRASI_ITEM, SPMB_ITEM, MUTASI_ITEM, KEUANGAN_ITEM, SURAT_ITEM, INVENTARIS_ITEM, PERPUSTAKAAN_ITEM, BIMBINGAN_ITEM, UKS_ITEM] },
  { id: "akun", label: "Akun", icon: "bi-person-circle", items: [KEHADIRAN_ITEM, AKUN_ITEM, DISPOSISI_ITEM, PANDUAN_ITEM] },
];

const bolehItem = (it, role, user) => (!it.peran || peranBoleh(it.peran, role)) && (!it.syarat || it.syarat(user));
const menuUntuk = (role, user) => role === "operator"
  ? OPERATOR_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => !it.syarat || it.syarat(user)) }))
  : (role === "siswa" || role === "ortu")
  ? PORTAL_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => bolehItem(it, role, user)) })).filter((g) => g.items.length)
  : MENU_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => bolehItem(it, role, user)) })).filter((g) => g.items.length);

// Status sidebar disimpan per browser
const KEY_OPEN = "sidebar_open_groups";
const KEY_MINI = "sidebar_mini";
const DESKTOP_QUERY = "(min-width: 992px)";

// Nama halaman untuk audit trail (Log Aktivitas)
const SEMUA_HALAMAN = [DASHBOARD_ITEM, PORTAL_ITEM, UJIAN_ITEM, NOTIF_ITEM, PENGUMUMAN_ITEM, ...MENU_GROUPS.flatMap((g) => g.items)];
const namaHalaman = (pathname) =>
  [...SEMUA_HALAMAN].sort((a, b) => b.href.length - a.href.length)
    .find((it) => pathname === it.href || pathname.startsWith(`${it.href}/`))?.label || pathname;

const isActivePath = (pathname, href) =>
  href === "/dashboard" || href === "/dashboard/administrasi" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
const normalisasi = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const bacaStorage = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
};
const tulisStorage = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage penuh/diblokir */ }
};

// Tebalkan bagian label yang cocok dengan kata kunci pencarian
const Sorot = ({ teks, kata }) => {
  if (!kata) return teks;
  const i = normalisasi(teks).indexOf(normalisasi(kata));
  if (i < 0) return teks;
  return <>{teks.slice(0, i)}<mark className="nav-search-mark">{teks.slice(i, i + kata.length)}</mark>{teks.slice(i + kata.length)}</>;
};

export default function DashboardLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [siap, setSiap] = useState(false);

  // Desktop: sidebar penuh atau mini (ikon saja). HP/tablet: sidebar melayang yang dibuka-tutup.
  const [isDesktop, setIsDesktop] = useState(true);
  const [isMini, setIsMini] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accordion, setAccordion] = useState(true);
  const [openGroups, setOpenGroups] = useState([]);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  const [query, setQuery] = useState("");
  const [pilihanCari, setPilihanCari] = useState(0);
  const searchRef = useRef(null);

  // Menu melayang untuk grup saat sidebar mini
  const [flyout, setFlyout] = useState(null);
  const flyoutTimer = useRef(null);

  const mini = isDesktop && isMini;
  const role = user?.role;
  const isPortal = role === "siswa" || role === "ortu";
  const isOperator = role === "operator";
  const homeItem = isPortal ? PORTAL_ITEM : isOperator ? ADMINISTRASI_ITEM : DASHBOARD_ITEM;
  // Item teratas di luar grup: beranda, dan untuk staf juga "Perlu Tindakan"
  // Staf: Hari Ini, Perlu Tindakan, dan Pengumuman jadi tab di dalam Dashboard (alamat halamannya tetap)
  const tabDasbor = useMemo(() => (isPortal || isOperator || !role ? [] : ["admin", "kepsek", "guru"].includes(role)
    ? [DASHBOARD_ITEM, HARI_INI_ITEM, NOTIF_ITEM, PENGUMUMAN_ITEM] : [DASHBOARD_ITEM, NOTIF_ITEM, PENGUMUMAN_ITEM]), [isPortal, isOperator, role]);
  const diTabDasbor = tabDasbor.some((it) => it.href === pathname);
  const itemAtas = useMemo(() => (isPortal ? [PORTAL_ITEM] : isOperator ? [NOTIF_ITEM, PENGUMUMAN_ITEM] : [DASHBOARD_ITEM]), [isPortal, isOperator]);
  // Pencarian menu tetap menemukan tab-tab Dashboard
  const itemAtasCari = tabDasbor.length ? tabDasbor : itemAtas;
  const situsDemo = useSitusDemo();
  const diDemo = !!situsDemo?.demo;
  const menuGroups = useMemo(() => menuUntuk(role, user)
    .map((g) => ({ ...g, items: g.items.filter((it) => !(it.asliSaja && diDemo)) }))
    .filter((g) => g.items.length), [role, user, diDemo]);
  // Pencarian global (Ctrl+K): menu + data sekolah sesuai hak akses
  const [cariBuka, setCariBuka] = useState(false);
  const menuDatar = useMemo(() => [
    ...itemAtasCari.map((it) => ({ ...it, grup: "" })),
    ...menuGroups.flatMap((g) => g.items.map((it) => ({ ...it, grup: g.label }))),
  ], [itemAtasCari, menuGroups]);
  const bolehCariData = ["admin", "kepsek", "guru", "wakakur", "wakasis", "yayasan"].includes(role);

  // Audit trail: catat setiap halaman yang dibuka dan setiap output (unduh, cetak, chat WA, salin)
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  useEffect(() => pasangPelacakOutput(() => ({ modul: namaHalaman(pathRef.current) })), []);
  const halamanTercatat = useRef("");
  useEffect(() => {
    if (!user || halamanTercatat.current === pathname) return;
    halamanTercatat.current = pathname;
    catatAktivitas({ aksi: "BUKA_HALAMAN", modul: namaHalaman(pathname), deskripsi: `Membuka halaman ${namaHalaman(pathname)}`, rute: pathname });
  }, [pathname, user]);
  const activeGroupId = menuGroups.find((g) => g.items.some((it) => isActivePath(pathname, it.href)))?.id;

  useEffect(() => {
    if (!localStorage.getItem("token")) { router.replace("/login"); return; }
    setUser(bacaUser());

    // Segarkan profil akses (peran, kelas binaan, mapel) agar perubahan dari admin langsung berlaku
    fetch(`${API_URL}/me`, { headers: { Accept: "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then(async (res) => {
        if (res.status === 401) { keluar(); router.replace("/login"); return; }
        if (res.ok) { const d = await res.json(); if (d?.data) simpanUser(d.data); }
      })
      .catch(() => { /* API belum siap: pakai profil tersimpan */ });
    const onAkses = () => setUser(bacaUser());
    window.addEventListener(AKSES_EVENT, onAkses);

    setIsMini(bacaStorage(KEY_MINI, false) === true);
    setAccordion(bacaAccordion());
    const saved = bacaStorage(KEY_OPEN, []);
    if (Array.isArray(saved)) setOpenGroups(saved);
    setPrefsLoaded(true);

    const mq = window.matchMedia(DESKTOP_QUERY);
    const onMq = () => { setIsDesktop(mq.matches); setMobileOpen(false); };
    onMq();
    mq.addEventListener("change", onMq);

    const onPref = () => setAccordion(bacaAccordion());
    window.addEventListener(SIDEBAR_PREF_EVENT, onPref);
    window.addEventListener("storage", onPref);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener(SIDEBAR_PREF_EVENT, onPref);
      window.removeEventListener("storage", onPref);
      window.removeEventListener(AKSES_EVENT, onAkses);
    };
  }, []);

  // Penjaga halaman: arahkan ke halaman awal peran bila halaman ini bukan haknya,
  // dan paksa ganti password bila akun masih memakai password awal.
  useEffect(() => {
    if (!user) return;
    const wajibGanti = user.wajib_ganti_password && pathname !== "/dashboard/akun";
    if (wajibGanti || !bolehBuka(user.role, pathname)) {
      setSiap(false);
      router.replace(halamanAwal(user));
    } else setSiap(true);
  }, [user, pathname]);

  // Class body dipakai AdminLTE untuk lebar sidebar (mini) dan sidebar melayang di HP
  useEffect(() => {
    const b = document.body.classList;
    b.toggle("sidebar-mini", mini);
    b.toggle("sidebar-collapse", mini);
    b.toggle("sidebar-without-hover", mini);
    b.toggle("sidebar-open", !isDesktop && mobileOpen);
  }, [mini, isDesktop, mobileOpen]);

  useEffect(() => { if (prefsLoaded) tulisStorage(KEY_MINI, isMini); }, [isMini, prefsLoaded]);
  useEffect(() => { if (prefsLoaded) tulisStorage(KEY_OPEN, openGroups); }, [openGroups, prefsLoaded]);

  // Saat accordion dinyalakan, sisakan satu grup terbuka
  useEffect(() => {
    if (accordion) setOpenGroups((prev) => (prev.length > 1 ? [activeGroupId && prev.includes(activeGroupId) ? activeGroupId : prev[0]] : prev));
  }, [accordion]);

  // Grup yang berisi halaman aktif selalu dibuka saat berpindah halaman
  useEffect(() => {
    if (!activeGroupId) return;
    setOpenGroups((prev) => (prev.includes(activeGroupId) ? prev : accordion ? [activeGroupId] : [...prev, activeGroupId]));
  }, [activeGroupId]);

  // Pindah halaman: tutup sidebar HP, menu melayang, dan pencarian
  useEffect(() => { setMobileOpen(false); setFlyout(null); setQuery(""); }, [pathname]);

  const toggleGroup = (id) =>
    setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : accordion ? [id] : [...prev, id]));

  const toggleSidebar = () => {
    if (isDesktop) { setIsMini((m) => !m); setFlyout(null); }
    else setMobileOpen((o) => !o);
  };

  // --- PENCARIAN MENU ---
  const hasilCari = useMemo(() => {
    const q = normalisasi(query.trim());
    if (!q) return null;
    const atasCocok = itemAtasCari.filter((it) => normalisasi(it.label).includes(q));
    const grup = menuGroups.map((g) => {
      const grupCocok = normalisasi(g.label).includes(q);
      return { ...g, items: g.items.filter((it) => grupCocok || normalisasi(it.label).includes(q)) };
    }).filter((g) => g.items.length);
    const datar = [...atasCocok, ...grup.flatMap((g) => g.items)];
    return { atasCocok, grup, datar };
  }, [query, menuGroups, itemAtasCari]);

  useEffect(() => { setPilihanCari(0); }, [query]);

  const fokusCari = () => {
    if (isDesktop) setIsMini(false);
    else setMobileOpen(true);
    setFlyout(null);
    // Tunggu sidebar melebar sebelum fokus
    setTimeout(() => searchRef.current?.focus(), 60);
  };

  // Ctrl/Cmd+K atau "/" di luar kolom isian membuka pencarian global
  useEffect(() => {
    const onKey = (e) => {
      const mengetik = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !mengetik)) {
        e.preventDefault();
        setFlyout(null);
        setMobileOpen(false);
        setCariBuka(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDesktop]);

  const onKeyCari = (e) => {
    const daftar = hasilCari?.datar || [];
    if (e.key === "ArrowDown") { e.preventDefault(); setPilihanCari((i) => Math.min(i + 1, daftar.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setPilihanCari((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && daftar[pilihanCari]) { e.preventDefault(); router.push(daftar[pilihanCari].href); searchRef.current?.blur(); }
    else if (e.key === "Escape") { setQuery(""); searchRef.current?.blur(); }
  };

  // --- MENU MELAYANG (MODE MINI) ---
  const bukaFlyout = (group, el) => {
    clearTimeout(flyoutTimer.current);
    const r = el.getBoundingClientRect();
    // Jaga agar panel tidak keluar dari bawah layar
    const tinggi = 56 + group.items.length * 40;
    setFlyout({ id: group.id, top: Math.max(8, Math.min(r.top, window.innerHeight - tinggi - 8)), left: r.right + 10 });
  };
  const tutupFlyoutNanti = () => {
    clearTimeout(flyoutTimer.current);
    flyoutTimer.current = setTimeout(() => setFlyout(null), 180);
  };
  const batalTutupFlyout = () => clearTimeout(flyoutTimer.current);
  const flyoutGroup = flyout ? menuGroups.find((g) => g.id === flyout.id) : null;

  const handleLogout = async () => {
    // Kiriman offline perlu token untuk dikirim: coba kirim dulu, lalu tanyakan bila masih ada sisa
    await kirimAntrean().catch(() => {});
    if (await jumlahAntrean().catch(() => 0)) {
      const ok = await Swal.fire({
        title: "Masih ada kiriman offline", icon: "warning",
        text: "Nilai, jurnal, atau presensi yang disimpan di HP ini belum terkirim. Bila keluar sekarang, kiriman itu baru dikirim setelah Anda masuk lagi di HP ini.",
        showCancelButton: true, confirmButtonText: "Tetap keluar", cancelButtonText: "Batal",
      });
      if (!ok.isConfirmed) return;
    }
    hapusSalinanOffline();
    // Cabut token di server; tetap keluar walau API tidak terjangkau
    const token = localStorage.getItem("token");
    if (token) fetch(`${API_URL}/logout`, { method: "POST", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }).catch(() => {});
    keluar();
    router.push("/login");
  };

  // Tandai menu aktif; "/dashboard" harus sama persis agar tidak aktif di semua halaman
  const navLinkClass = (href, extra = "") => `nav-link${isActivePath(pathname, href) || (href === "/dashboard" && diTabDasbor) ? " active" : ""}${extra}`;
  const idxCari = (href) => hasilCari?.datar.findIndex((it) => it.href === href) ?? -1;

  const renderItem = (item, i, fokusable = true) => {
    const terpilih = hasilCari && idxCari(item.href) === pilihanCari;
    return (
      <li key={item.href} className="nav-item" style={{ "--i": i }}>
        <Link href={item.href} prefetch={false} className={navLinkClass(item.href, terpilih ? " is-search-focus" : "")} tabIndex={fokusable ? undefined : -1} title={mini ? item.label : undefined}>
          <i className={`nav-icon bi ${item.icon}`}></i>
          <p><Sorot teks={item.label} kata={query.trim()} /></p>
        </Link>
      </li>
    );
  };

  return (
    <div className="app-wrapper">
      {/* NAVBAR ATAS */}
      <nav className="app-header navbar navbar-expand bg-body shadow-sm mb-4">
        <div className="container-fluid">
          <ul className="navbar-nav">
            <li className="nav-item">
              <button
                className="nav-link btn btn-link"
                onClick={toggleSidebar}
                style={{ border: "none", background: "transparent" }}
                title={isDesktop ? (isMini ? "Lebarkan sidebar" : "Ciutkan sidebar") : "Buka menu"}
                aria-label="Buka/tutup sidebar"
              >
                <i className="bi bi-list fs-5"></i>
              </button>
            </li>
            <li className="nav-item d-none d-md-block">
              <span className="nav-link fw-bold text-body-emphasis">
                <i className="bi bi-mortarboard-fill text-primary me-2"></i>
                Sistem Informasi Akademik & Analitik STNKM
              </span>
            </li>
          </ul>
          <ul className="navbar-nav ms-auto align-items-center">
            {/* PENCARIAN GLOBAL */}
            {user && (
              <li className="nav-item">
                <button type="button" className="nav-link btn btn-link px-2" onClick={() => setCariBuka(true)} title="Cari (Ctrl+K)" aria-label="Cari" data-tombol-cari>
                  <i className="bi bi-search"></i>
                </button>
              </li>
            )}
            {/* PWA: PASANG APLIKASI (tampil bila bisa dipasang) */}
            <li className="nav-item">
              <PasangAplikasi />
            </li>
            {/* OFFLINE: kiriman nilai/jurnal yang menunggu sinyal */}
            {user && (
              <li className="nav-item">
                <AntreanOffline />
              </li>
            )}
            {/* NOTIFIKASI: PERLU TINDAKAN */}
            {user && (
              <li className="nav-item">
                <NotifikasiMenu />
              </li>
            )}
            {/* TAMPILAN: TEMA & WARNA AKSEN */}
            <li className="nav-item me-2">
              <ThemeMenu />
            </li>
            {/* BADGE USER */}
            {user && (
              <li className="nav-item me-3 d-none d-md-block">
                <Link href="/dashboard/akun" className="badge bg-body-tertiary text-body-emphasis border px-3 py-2 rounded-pill shadow-sm text-decoration-none" title="Akun Saya">
                  <i className="bi bi-person-circle text-primary me-1"></i>
                  {user.name}
                  <span className={`badge rounded-pill ms-2 text-bg-${ROLE_WARNA[user.role] || "secondary"}`}>{ROLE_LABEL[user.role] || "Pengguna"}</span>
                </Link>
              </li>
            )}
            {/* TOMBOL LOGOUT */}
            <li className="nav-item">
              <button
                onClick={handleLogout}
                className="btn btn-danger btn-sm rounded-pill px-3 fw-bold btn-keluar"
                title="Keluar"
              >
                <i className="bi bi-power me-1"></i><span className="label-keluar"> Keluar</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      {/* SIDEBAR KIRI */}
      <aside className={`app-sidebar bg-body-secondary shadow${mini ? " is-mini" : ""}`} data-bs-theme="dark">
        <div className="sidebar-brand">
          <Link href={homeItem.href} className="brand-link">
            <img src="/api/ikon-aplikasi/icon-192.png" alt="" className="brand-ikon" width="28" height="28" /><span className="brand-text fw-light text-truncate">SAPrapor{PERAN_MEREK[role] ? ` ${PERAN_MEREK[role]}` : ""}</span>
          </Link>
        </div>
        <div className="sidebar-wrapper">
          {/* PENCARIAN MENU */}
          <div className="nav-search">
            {mini ? (
              <button type="button" className="nav-search-mini" onClick={fokusCari} title="Cari menu (Ctrl+K)" aria-label="Cari menu">
                <i className="bi bi-search"></i>
              </button>
            ) : (
              <div className="nav-search-box">
                <i className="bi bi-search nav-search-icon"></i>
                <input
                  ref={searchRef}
                  type="search"
                  className="nav-search-input"
                  placeholder="Cari menu..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={onKeyCari}
                  aria-label="Cari menu"
                />
                {query ? (
                  <button type="button" className="nav-search-clear" onClick={() => { setQuery(""); searchRef.current?.focus(); }} aria-label="Hapus pencarian">
                    <i className="bi bi-x-lg"></i>
                  </button>
                ) : (
                  <kbd className="nav-search-kbd">Ctrl K</kbd>
                )}
              </div>
            )}
          </div>

          <nav className="mt-1">
            <ul className="nav sidebar-menu flex-column" role="menu">
              {hasilCari ? (
                /* --- HASIL PENCARIAN: semua grup yang cocok ditampilkan terbuka --- */
                <>
                  {hasilCari.atasCocok.map((it, i) => renderItem(it, i))}
                  {hasilCari.grup.map((group) => (
                    <li key={group.id} className="nav-group is-open is-search">
                      <div className="nav-search-group"><i className={`bi ${group.icon} me-2`}></i><Sorot teks={group.label} kata={query.trim()} /></div>
                      <ul className="nav flex-column nav-group-items">{group.items.map((it, i) => renderItem(it, i))}</ul>
                    </li>
                  ))}
                  {hasilCari.datar.length === 0 ? (
                    <li className="nav-search-empty"><i className="bi bi-emoji-neutral d-block fs-4 mb-1"></i>Menu &quot;{query}&quot; tidak ditemukan</li>
                  ) : (
                    <li className="nav-search-hint"><kbd>↑</kbd><kbd>↓</kbd> pilih · <kbd>Enter</kbd> buka · <kbd>Esc</kbd> batal</li>
                  )}
                </>
              ) : (
                <>
                  {itemAtas.map((it, i) => renderItem(it, i))}

                  {/* --- GRUP MENU (bisa dilipat; mode mini memakai menu melayang) --- */}
                  {menuGroups.map((group) => {
                    const open = !mini && openGroups.includes(group.id);
                    const hasActive = group.id === activeGroupId;
                    return (
                      <li
                        key={group.id}
                        className={`nav-group${open ? " is-open" : ""}${hasActive ? " has-active" : ""}${flyout?.id === group.id ? " is-flyout" : ""}`}
                        onMouseEnter={mini ? (e) => bukaFlyout(group, e.currentTarget) : undefined}
                        onMouseLeave={mini ? tutupFlyoutNanti : undefined}
                      >
                        <button
                          type="button"
                          className="nav-group-toggle"
                          onClick={(e) => (mini
                            ? (flyout?.id === group.id ? setFlyout(null) : bukaFlyout(group, e.currentTarget.parentElement))
                            : toggleGroup(group.id))}
                          aria-expanded={mini ? flyout?.id === group.id : open}
                          aria-controls={mini ? "sidebar-flyout" : `grup-${group.id}`}
                          title={mini ? group.label : undefined}
                        >
                          <span className="nav-group-icon"><i className={`bi ${group.icon}`}></i></span>
                          <span className="nav-group-label">{group.label}</span>
                          <span className="nav-group-count">{group.items.length}</span>
                          <i className="bi bi-chevron-right nav-group-chevron"></i>
                        </button>
                        {!mini && (
                          <div className="nav-group-panel" id={`grup-${group.id}`} inert={!open}>
                            <ul className="nav flex-column nav-group-items">{group.items.map((it, i) => renderItem(it, i, open))}</ul>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </>
              )}
            </ul>
          </nav>
        </div>
      </aside>

      {/* LATAR GELAP SAAT SIDEBAR TERBUKA DI HP */}
      {!isDesktop && mobileOpen && <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true"></div>}

      {/* MENU MELAYANG MODE MINI */}
      {mini && flyoutGroup && (
        <div
          id="sidebar-flyout"
          className="sidebar-flyout"
          data-bs-theme="dark"
          style={{ top: flyout.top, left: flyout.left }}
          onMouseEnter={batalTutupFlyout}
          onMouseLeave={tutupFlyoutNanti}
          role="menu"
        >
          <div className="sidebar-flyout-title"><i className={`bi ${flyoutGroup.icon} me-2`}></i>{flyoutGroup.label}</div>
          <ul className="nav flex-column">
            {flyoutGroup.items.map((item, i) => (
              <li key={item.href} className="nav-item" style={{ "--i": i }}>
                <Link href={item.href} prefetch={false} className={navLinkClass(item.href)}>
                  <i className={`bi ${item.icon}`}></i><span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* KONTEN UTAMA */}
      <main className="app-main">
        <div className="app-content">
          <div className="container-fluid">
            <PitaOffline />
            <PitaUjiCoba />
            <PitaDarurat portal={isPortal} />
            {PENINJAU.includes(user?.role) && (
              <div className="alert alert-secondary d-flex align-items-center gap-2 py-2 px-3 small mb-3" role="status">
                <i className="bi bi-eye fs-5"></i>
                <span><b>Mode peninjau ({ROLE_LABEL[user.role]}).</b> Anda dapat membuka semua menu dan melihat seluruh data,
                  tetapi tidak dapat menambah, mengubah, atau menghapus data. Mengganti kata sandi akun sendiri tetap bisa.</span>
              </div>
            )}
            {siap && diTabDasbor && (
              <nav className="nav nav-tabs flex-nowrap overflow-x-auto overflow-y-hidden mb-3 tab-dasbor" aria-label="Tab Dashboard" data-tab-dasbor>
                {tabDasbor.map((it) => (
                  <Link key={it.href} href={it.href} prefetch={false} className={`nav-link text-nowrap${pathname === it.href ? " active" : ""}`} aria-current={pathname === it.href ? "page" : undefined}>
                    <i className={`bi ${it.icon} me-1`}></i>{it.label}
                  </Link>
                ))}
              </nav>
            )}
            {siap ? children : (
              <div className="text-center text-muted py-5"><span className="spinner-border spinner-border-sm me-2"></span>Memeriksa akses...</div>
            )}
          </div>
        </div>
      </main>
      <KunciAi />
      <PencarianGlobal buka={cariBuka} onTutup={() => setCariBuka(false)} menu={menuDatar} bolehData={bolehCariData} />
    </div>
  );
}
