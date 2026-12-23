"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Swal from "sweetalert2";
import jsPDF from "jspdf";
import { ATAS_ISI, gayaTabelResmi, kopPdf, muatSekolah, selesaikanPdf, teksPdf, ttdPdf } from "@/utils/pdfResmi";
import autoTable from "jspdf-autotable";
import { API_URL, authHeaders, useAkses } from "@/app/lib/akses";
import {
  DIMENSI, RAPOR_CSS, PREVIEW_CSS, cssKakiRapor, hitungRapor, raporDariArsip, tanggalPanjang, todayYmd, deskripsiIndikator,
  Sampul, Biodata, Akademik, RaporP5, RaporPbpm,
} from "@/components/rapor/raporDokumen";
import { ChartCanvas } from "@/components/dashboard/ChartCard";
import PenjelasanDeskripsi from "@/components/rapor/PenjelasanDeskripsi";
import TemaPbpmPortal from "@/components/portal/TemaPbpmPortal";
import { FotoKecil } from "@/components/siswa/EditorFoto";
import { KartuPeringatanSiswa } from "@/components/siswa/PeringatanDini";
import UtasPesan from "@/components/siswa/UtasPesan";
import RaporBerjalan from "@/components/siswa/RaporBerjalan";
import PantauanKenaikanPortal from "@/components/siswa/PantauanKenaikanPortal";
import PortofolioSiswa from "@/components/siswa/Portofolio";
import KaldikPortal from "@/components/kaldik/KaldikPortal";
import EkskulPortal from "@/components/ekskul/EkskulPortal";
import TugasPortal from "@/components/tugas/TugasPortal";
import LiterasiPortal from "@/components/perpustakaan/LiterasiPortal";
import KarakterPortal from "@/components/karakter/KarakterPortal";
import UksPortal from "@/components/uks/UksPortal";
import MutasiPortal from "@/components/mutasi/MutasiPortal";
import DaftarPengumuman from "@/components/pengumuman/DaftarPengumuman";
import { unduhFoto } from "@/components/siswa/fotoSiswa";
import { OPSI_TINDAK_LANJUT } from "@/components/nilai/ModalTindakLanjut";
import { tingkatKktp, tingkatNilai } from "@/app/lib/kktp";

// Mode Hibrida (STNKM) dengan bobot rata, sama dengan bawaan halaman Cetak Rapor
const MODE_PORTAL = "2";
const BOBOT_RATA = { S: 1, T: 1, N: 1, K: 1, M: 1 };

const TAB = [
  { id: "ringkasan", label: "Ringkasan", icon: "bi-grid-1x2" },
  { id: "pengumuman", label: "Pengumuman", icon: "bi-megaphone" },
  { id: "tema", label: "Tema PBPM", icon: "bi-bezier2" },
  { id: "capaian", label: "Capaian TP", icon: "bi-bullseye" },
  { id: "nilai", label: "Nilai", icon: "bi-journal-check" },
  { id: "tugas", label: "Tugas", icon: "bi-journal-arrow-up" },
  { id: "literasi", label: "Membaca", icon: "bi-book-half" },
  { id: "tindak", label: "Tindak Lanjut", icon: "bi-life-preserver" },
  { id: "jadwal", label: "Jadwal", icon: "bi-calendar-week" },
  { id: "kalender", label: "Kalender", icon: "bi-calendar2-range" },
  { id: "presensi", label: "Kehadiran", icon: "bi-calendar-check" },
  { id: "jurnal", label: "Catatan Positif", icon: "bi-stars" },
  { id: "karakter", label: "Karakter", icon: "bi-award" },
  { id: "kesehatan", label: "Kesehatan", icon: "bi-heart-pulse" },
  { id: "ekskul", label: "Ekskul", icon: "bi-trophy" },
  { id: "rapor", label: "Rapor", icon: "bi-file-earmark-richtext" },
  { id: "portofolio", label: "Portofolio", icon: "bi-images" },
  { id: "pesan", label: "Pesan", icon: "bi-chat-dots" },
  { id: "mutasi", label: "Pindah Sekolah", icon: "bi-arrow-left-right", ortu: true },
];
const STATUS_WARNA = { HADIR: "success", SAKIT: "warning", IZIN: "info", ALPA: "danger" };
const PALET = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#64748b"];
const HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
// Cara orang tua mendampingi di rumah, per bentuk tindak lanjut (nama sama dengan OPSI_TINDAK_LANJUT)
const TIPS_RUMAH = {
  "Pengulangan Materi": "Ajak ananda menceritakan kembali apa yang dipelajari hari itu dengan kata-katanya sendiri.",
  "Tugas Tambahan": "Sediakan waktu dan tempat belajar yang tenang, lalu periksa bersama sebelum tugas dikumpulkan.",
  "Tes Ulang": "Bantu ananda mengulang latihan soal sedikit demi sedikit, dan pastikan istirahat cukup sebelum hari tes.",
  "Bimbingan Individual": "Tanyakan bagian mana yang masih sulit; sampaikan kepada guru bila ada kendala belajar di rumah.",
  "Tutor Sebaya": "Beri semangat agar ananda berani bertanya kepada teman, dan hargai setiap usahanya.",
  "Kelompok Kecil": "Tanyakan apa yang dikerjakan bersama kelompoknya dan apa yang sudah ia pahami.",
  "Media / Alat Peraga": "Gunakan benda sehari-hari untuk berlatih, misalnya potongan buah untuk belajar pecahan.",
};
const num = (v) => Number(v) || 0;
const rata = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const bulat = (v) => (v == null ? "-" : Number.isInteger(v) ? v : Number(v).toFixed(1));

async function ambil(path) {
  const res = await fetch(`${API_URL}${path}`, { headers: authHeaders(false) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Gagal memuat (status ${res.status}).`);
  return data;
}

// Status satu rencana tindak lanjut untuk label, warna, dan filter
const statusTindak = (r) => {
  if (r.nilai_remedial == null) return { kunci: "jadwal", t: "Dijadwalkan", w: "warning", i: "bi-hourglass-split" };
  return r.nilai_remedial >= r.kkm ? { kunci: "tuntas", t: "Tuntas", w: "success", i: "bi-patch-check" } : { kunci: "belum", t: "Belum tuntas", w: "danger", i: "bi-arrow-repeat" };
};
const cocok = (teks, ...isi) => !teks || isi.some((v) => String(v ?? "").toLowerCase().includes(teks.toLowerCase()));

/** Daftar portal sebagai PDF resmi: kop sekolah, identitas siswa, tabel, tanda tangan, kaki halaman. */
async function unduhPdf({ judul, siswa, periode, head, body }) {
  const sek = await muatSekolah();
  const doc = new jsPDF("portrait", "mm", "a4");
  const sub = `${siswa?.nama_siswa || "-"} · Kelas ${siswa?.kelas?.nama_kelas || "-"} · ${periode}`;
  kopPdf(doc, sek, { judul, sub });
  autoTable(doc, { ...gayaTabelResmi, head: [head.map(teksPdf)], body: body.map((b) => b.map(teksPdf)), startY: ATAS_ISI, styles: { ...gayaTabelResmi.styles, fontSize: 9 } });
  ttdPdf(doc, sek, doc.lastAutoTable.finalY + 12);
  selesaikanPdf(doc, sek, { judul, sub });
  doc.save(`${judul}_${siswa?.nama_siswa || "siswa"}.pdf`.replace(/[^\w.\-]+/g, "_"));
}

const warnaNilai = (nilai, kkm) => (nilai == null ? "secondary" : nilai >= 90 ? "success" : nilai >= kkm ? "primary" : "danger");

/** Pustaka Video Belajar untuk kelas anak; bisa ditonton atau diunduh untuk ditonton tanpa sinyal. */
function VideoPortal() {
  const [data, setData] = useState([]);
  const [buka, setBuka] = useState(false);
  useEffect(() => {
    fetch(`${API_URL}/portal/video`, { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: [] })).then((r) => setData(r.data || [])).catch(() => {});
  }, []);
  if (!data.length) return null;
  const src = (u) => (/^\/(storage|api\/berkas-privat)\//.test(u || "") ? `${API_URL.replace(/\/api$/, "")}${u}` : u);
  return (
    <div className="card border-0 shadow-sm mb-4 video-portal">
      <button type="button" className="btn text-start p-3 d-flex align-items-center gap-2" onClick={() => setBuka((b) => !b)} aria-expanded={buka}>
        <i className="bi bi-play-btn-fill fs-3 text-danger"></i>
        <span className="me-auto"><b>Video Belajar</b> <span className="text-muted small">({data.length} video)</span></span>
        <i className={`bi ${buka ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
      </button>
      {buka && (
        <div className="px-3 pb-3 d-flex flex-wrap gap-3">
          {data.map((v) => (
            <div key={v.id_video} style={{ width: 300, maxWidth: "100%" }}>
              <video controls preload="none" playsInline src={src(v.file_url)} poster={v.poster_url ? src(v.poster_url) : undefined} className="w-100 rounded bg-black" aria-label={`Video: ${v.judul}`} />
              <div className="small fw-semibold mt-1">{v.judul}</div>
              <div className="small text-muted d-flex gap-2">
                <span className="me-auto">{v.mapel?.nama_mapel || "Umum"}{v.durasi_detik ? ` · ${Math.floor(v.durasi_detik / 60)}:${String(v.durasi_detik % 60).padStart(2, "0")}` : ""}</span>
                <a href={src(v.file_url)} download title="Unduh untuk ditonton tanpa sinyal"><i className="bi bi-download me-1"></i>{v.ukuran_kb ? `${(v.ukuran_kb / 1024).toFixed(1)} MB` : "Unduh"}</a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const rupiah = (n) => `Rp${Number(n || 0).toLocaleString("id-ID")}`;
const tglPendek = (t) => new Date(`${String(t).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Tagihan sekolah anak dan riwayat pembayarannya (Keuangan); tidak tampil bila belum ada tagihan. */
function TagihanPortal({ idSiswa }) {
  const [d, setD] = useState(null);
  const [buka, setBuka] = useState(false);
  useEffect(() => {
    setD(null);
    fetch(`${API_URL}/portal/tagihan?id_siswa=${encodeURIComponent(idSiswa)}`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : { data: null })).then((r) => setD(r.data)).catch(() => {});
  }, [idSiswa]);
  if (!d?.tagihan?.length) return null;
  const sisa = (t) => (t.status === "LUNAS" ? 0 : Math.max(0, t.nominal - t.potongan - t.terbayar));
  const belum = d.tagihan.filter((t) => sisa(t) > 0);
  const total = belum.reduce((a, t) => a + sisa(t), 0);
  const lewat = belum.some((t) => String(t.jatuh_tempo).slice(0, 10) < d.hari_ini);
  return (
    <div className="card border-0 shadow-sm mb-4" data-tagihan-portal>
      <button type="button" className="btn text-start p-3 d-flex align-items-center gap-2" onClick={() => setBuka((b) => !b)} aria-expanded={buka}>
        <i className={`bi bi-receipt fs-3 ${lewat ? "text-danger" : "text-success"}`}></i>
        <span className="me-auto"><b>Tagihan Sekolah</b> <span className="text-muted small">{total ? `belum dibayar ${rupiah(total)}` : "semua lunas"}</span></span>
        <i className={`bi ${buka ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
      </button>
      {buka && (
        <div className="px-3 pb-3">
          <ul className="list-group mb-2">
            {d.tagihan.map((t) => (
              <li key={t.id} className="list-group-item d-flex align-items-center gap-2 small">
                <span className="me-auto">{t.judul}<br /><span className="text-muted">Jatuh tempo {tglPendek(t.jatuh_tempo)}{t.potongan > 0 ? ` · potongan ${rupiah(t.potongan)}` : ""}</span></span>
                {sisa(t) > 0 ? <span className={`badge text-bg-${String(t.jatuh_tempo).slice(0, 10) < d.hari_ini ? "danger" : "warning"}`}>{rupiah(sisa(t))}</span> : <span className="badge text-bg-success">Lunas</span>}
              </li>
            ))}
          </ul>
          {d.pembayaran.length > 0 && <div className="small text-muted">Pembayaran terakhir: {d.pembayaran.slice(0, 3).map((p) => `${rupiah(p.jumlah)} (${tglPendek(p.tanggal)}, ${p.nomor_kuitansi})`).join(" · ")}</div>}
          {d.tujuan_bayar?.length > 0 ? (
            <div className="border rounded p-2 mt-2 small" data-tujuan-portal>
              <div className="fw-semibold mb-1">Bayar di bagian keuangan sekolah, atau transfer ke:</div>
              {d.tujuan_bayar.map((t) => (
                <div key={`${t.penyedia}-${t.nomor}`} className="d-flex align-items-center gap-2 mb-1">
                  <i className={`bi ${t.jenis === "BANK" ? "bi-bank" : "bi-phone"}`}></i>
                  <span className="me-auto"><b>{t.penyedia}</b> {t.nomor}{t.atas_nama ? ` a.n. ${t.atas_nama}` : ""}{t.catatan && <span className="text-muted"> · {t.catatan}</span>}</span>
                  <button type="button" className="btn btn-sm btn-outline-secondary py-0" onClick={() => navigator.clipboard?.writeText(t.nomor)} aria-label={`Salin nomor ${t.penyedia}`}><i className="bi bi-copy"></i></button>
                </div>
              ))}
              <div className="text-muted">Setelah membayar, kirim bukti ke petugas keuangan sekolah agar dicatat.</div>
            </div>
          ) : <div className="small text-muted mt-1"><i className="bi bi-info-circle me-1"></i>Pembayaran dilakukan di bagian keuangan sekolah.</div>}
        </div>
      )}
    </div>
  );
}

/** Pengingat tes online yang bisa dikerjakan siswa sekarang. */
function TesTersedia() {
  const [daftar, setDaftar] = useState([]);
  useEffect(() => {
    fetch(`${API_URL}/ujian`, { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: [] }))
      .then((r) => setDaftar((r.data || []).filter((u) => u.status === "TERSEDIA" || u.status === "MENGERJAKAN"))).catch(() => {});
  }, []);
  if (!daftar.length) return null;
  return (
    <div className="alert alert-primary d-flex flex-wrap align-items-center gap-2 shadow-sm tes-tersedia">
      <i className="bi bi-pencil-square fs-4"></i>
      <div className="me-auto"><b>{daftar.length} tes online</b> bisa kamu kerjakan: {daftar.map((u) => u.judul).join(", ")}</div>
      <a href="/dashboard/ujian" className="btn btn-primary">Buka Tes Online</a>
    </div>
  );
}

export default function PortalPageBungkus() {
  // useSearchParams perlu Suspense; tautan "Buka" dari Perlu Tindakan membawa ?tab=&siswa=&periode=&rencana=
  return <Suspense fallback={null}><PortalPage /></Suspense>;
}

function PortalPage() {
  const { role, user } = useAkses();
  const params = useSearchParams();
  // Lencana tab Pengumuman: jumlah pengumuman tayang yang belum dibaca akun portal ini
  const [belumPengumuman, setBelumPengumuman] = useState(0);
  const [perluKonfirmasi, setPerluKonfirmasi] = useState(0);
  const [anak, setAnak] = useState([]);
  const [periodes, setPeriodes] = useState([]);
  const [idSiswa, setIdSiswa] = useState("");
  const [idPeriode, setIdPeriode] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState("");
  const [tab, setTab] = useState("ringkasan");
  const [sorot, setSorot] = useState(null); // id_rencana yang dibuka dari Perlu Tindakan
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState("semua");
  const previewRef = useRef(null);

  const gantiTab = (t) => { setTab(t); setCari(""); setSaring("semua"); };

  // Staf (admin, kepsek, wali kelas) membuka portal sebagai "dashboard pribadi siswa" untuk satu siswa: lihat & unduh saja,
  // tanpa video pembelajaran, tes online, dan tagihan sekolah
  const staf = Boolean(role) && !["siswa", "ortu"].includes(role);
  const siswaStaf = staf ? params.get("siswa") : null;

  // Pengumuman hanya untuk akun portal sendiri (staf membacanya di menu Pengumuman); muat ulang saat tab berganti
  useEffect(() => {
    if (!role || staf) return;
    ambil("/pengumuman/belum").then((d) => { setBelumPengumuman(d.jumlah || 0); setPerluKonfirmasi(d.konfirmasi || 0); }).catch(() => {});
  }, [role, staf, tab]);

  useEffect(() => {
    if (!role) return;
    if (staf && !siswaStaf) {
      setGalat("Buka dashboard pribadi siswa dari menu Siswa (menu ⋮ pada baris siswa).");
      setLoading(false);
      return;
    }
    ambil(staf ? `/portal/anak?id_siswa=${encodeURIComponent(siswaStaf)}` : "/portal/anak").then((d) => {
      setAnak(d.siswa || []);
      setPeriodes(d.periodes || []);
      if (d.siswa?.[0]) setIdSiswa(d.siswa[0].id_siswa);
      const aktif = (d.periodes || []).find((p) => p.status_aktif === "AKTIF") || d.periodes?.[0];
      if (aktif) setIdPeriode(aktif.id_periode);
      if (!d.siswa?.length) setLoading(false);
    }).catch((e) => { setGalat(e.message); setLoading(false); });
  }, [role, staf, siswaStaf]);

  // Tautan langsung: pilih anak, periode, dan tab yang dituju (juga saat sudah berada di portal)
  useEffect(() => {
    if (!anak.length) return;
    const siswaTuju = params.get("siswa");
    const periodeTuju = params.get("periode");
    const tabTuju = params.get("tab");
    if (siswaTuju && anak.some((s) => s.id_siswa === siswaTuju)) setIdSiswa(siswaTuju);
    if (periodeTuju && periodes.some((p) => p.id_periode === periodeTuju)) setIdPeriode(periodeTuju);
    if (tabTuju && TAB.some((t) => t.id === tabTuju)) gantiTab(tabTuju);
    setSorot(params.get("rencana"));
  }, [params, anak, periodes]);

  // Di HP deretan tab bisa digeser: tab yang aktif selalu terlihat
  const tabRef = useRef(null);
  useEffect(() => {
    const ul = tabRef.current;
    const aktif = ul?.querySelector(".nav-link.active");
    if (!aktif) return;
    const geser = aktif.getBoundingClientRect().left - ul.getBoundingClientRect().left - (ul.clientWidth - aktif.offsetWidth) / 2;
    ul.scrollTo({ left: ul.scrollLeft + geser, behavior: "smooth" });
  }, [tab]);

  // Gulir ke kartu tindak lanjut yang dibuka
  useEffect(() => {
    if (!sorot || loading || tab !== "tindak") return;
    document.getElementById(`rencana-${sorot}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [sorot, loading, tab]);

  useEffect(() => {
    if (!idSiswa || !idPeriode) return;
    setLoading(true);
    setGalat("");
    ambil(`/portal/rapor?${new URLSearchParams({ id_siswa: idSiswa, id_periode: idPeriode })}`)
      // Stempel sekolah pada pengesahan elektronik kepala sekolah (goresan tidak dikirim ke portal)
      .then(async (d) => ({ ...d, terbit: await import("@/components/tte/gambarTte").then((m) => m.lengkapiTteRapor(d.terbit, d.settings)).catch(() => d.terbit) }))
      .then(setData)
      .catch((e) => { setData(null); setGalat(e.message); })
      .finally(() => setLoading(false));
  }, [idSiswa, idPeriode]);

  // Bila rapor resmi sudah terbit, portal memakai pengaturan saat terbit agar isinya sama dengan rapor bertanda tangan
  const terbit = useMemo(() => (data?.terbit || []).find((t) => t.id_siswa === idSiswa) || null, [data, idSiswa]);
  // Sebelum terbit: pengaturan rapor resmi semester (ditetapkan kepala sekolah/admin), bukan tebakan
  const atur = data?.pengaturan;
  // Semester yang pengaturannya sudah tetap: rapor dari arsip rapor resmi (isi persis seperti saat dibagikan)
  const arsip = useMemo(() => (atur?.tertutup && terbit?.arsip ? raporDariArsip(terbit, data?.students?.find((x) => x.id_siswa === idSiswa)?.foto_url || null, data?.settings) : null), [atur, terbit, data, idSiswa]);
  const tanggalRapor = arsip?.meta?.tanggal || terbit?.tanggal_rapor || atur?.tanggal_rapor || todayYmd();
  const tampilanKoku = (arsip ? arsip.meta?.tampilan_kokurikuler : atur?.tampilan_kokurikuler) || "deskripsi";
  // elektronik: rapor di profil siswa memakai tanda pengesahan elektronik, bukan gambar tanda tangan kepala sekolah
  const rapor = useMemo(() => {
    if (!data) return null;
    if (arsip) return { ...arsip, proyek: tampilanKoku === "tidak" ? [] : arsip.proyek };
    const mode = terbit?.mode_kalkulasi || atur?.mode_kalkulasi || MODE_PORTAL;
    const bobot = { ...BOBOT_RATA, ...((terbit ? terbit.bobot : atur?.bobot) || {}) };
    const r = hitungRapor(data, idSiswa, mode, bobot);
    return r ? { ...r, proyek: tampilanKoku === "tidak" ? [] : r.proyek, elektronik: true } : null;
  }, [data, idSiswa, terbit, atur, tampilanKoku, arsip]);
  // Perjalanan Tema PBPM (UR-43): pengaturan saat terbit bila dari arsip, selain itu pengaturan semester
  const temaPbpm = useMemo(() => ((arsip ? arsip.meta?.tampilkan_pbpm !== false : atur?.tampilkan_pbpm !== false) ? rapor?.pbpm || [] : []), [arsip, atur, rapor]);
  const tandaiTerima = (hasil) => setData((d) => ({ ...d, terbit: (d.terbit || []).map((t) => (t.id_siswa === idSiswa ? { ...t, ...hasil } : t)) }));
  const siswa = anak.find((s) => s.id_siswa === idSiswa);

  // Rincian per penilaian (terbaru dulu) untuk tab Nilai
  const rincianNilai = useMemo(() => {
    if (!data) return [];
    const namaMapel = Object.fromEntries((data.subjects || []).map((m) => [m.id_mapel, m.nama_mapel]));
    return (data.nilai || []).filter((n) => n.id_siswa === idSiswa)
      .map((n) => ({ ...n, mapel: namaMapel[n.id_mapel] || "-" }))
      .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
  }, [data, idSiswa]);
  const presensiList = useMemo(() => (data?.presensi || []).filter((p) => p.id_siswa === idSiswa).sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))), [data, idSiswa]);
  const jurnalPositif = useMemo(() => (data?.jurnal || []).filter((j) => j.id_siswa === idSiswa && j.positif && j.narasi_kejadian).sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))), [data, idSiswa]);

  const tingkat = useMemo(() => tingkatKktp(data?.settings), [data]);
  const kkmMapel = useMemo(() => Object.fromEntries((data?.subjects || []).map((m) => [m.id_mapel, Number(m.kkm) || 75])), [data]);

  // Capaian per indikator (TP): nilai efektif = remedial terbaru, atau rata-rata nilai reguler; dikelompokkan mapel → materi
  const capaian = useMemo(() => {
    if (!data) return [];
    const namaMapel = Object.fromEntries((data.subjects || []).map((m) => [m.id_mapel, m.nama_mapel]));
    const baris = (data.nilai_indikator || []).filter((b) => b.id_siswa === idSiswa);
    const perMapel = new Map();
    baris.forEach((b) => {
      const m = perMapel.get(b.id_mapel) || { id_mapel: b.id_mapel, nama: namaMapel[b.id_mapel] || "-", kkm: kkmMapel[b.id_mapel] ?? 75, baris: [], ind: new Map() };
      m.baris.push(b);
      const i = m.ind.get(b.id_indikator) || { deskripsi: b.deskripsi, urutan: b.urutan, materi: b.nama_materi || "-", reguler: [], remedial: null };
      if (b.tipe_nilai === "REMEDIAL") i.remedial = num(b.nilai); else i.reguler.push(num(b.nilai));
      m.ind.set(b.id_indikator, i);
      perMapel.set(b.id_mapel, m);
    });
    return [...perMapel.values()].map((m) => {
      const indikator = [...m.ind.values()].map((i) => ({ ...i, nilai: i.remedial ?? rata(i.reguler), dariRemedial: i.remedial != null }))
        .sort((a, b) => a.materi.localeCompare(b.materi) || (a.urutan ?? 0) - (b.urutan ?? 0));
      return { ...m, indikator, total: indikator.length, dikuasai: indikator.filter((i) => i.nilai >= m.kkm).length, deskripsi: deskripsiIndikator(m.baris, m.kkm, tingkat) };
    }).sort((a, b) => a.nama.localeCompare(b.nama));
  }, [data, idSiswa, kkmMapel, tingkat]);
  const totalInd = capaian.reduce((a, m) => a + m.indikator.length, 0);
  const totalDikuasai = capaian.reduce((a, m) => a + m.dikuasai, 0);

  const remedial = data?.remedial || [];
  const remedialAktif = remedial.filter((r) => r.status === "DIRENCANAKAN");
  const jadwal = data?.jadwal_pekan || [];
  const periodeTerpilih = periodes.find((p) => p.id_periode === idPeriode);
  const labelPeriode = periodeTerpilih ? `${periodeTerpilih.tahun_ajaran} (${periodeTerpilih.semester})` : "-";

  // Daftar setelah dicari & difilter
  const capaianTampil = capaian.map((m) => ({
    ...m,
    indikator: m.indikator.filter((i) => (saring === "semua" || (saring === "belum") === (i.nilai < m.kkm)) && cocok(cari, m.nama, i.materi, i.deskripsi)),
  })).filter((m) => m.indikator.length);
  const remedialTampil = remedial.filter((r) => (saring === "semua" || statusTindak(r).kunci === saring) && cocok(cari, r.mapel, r.materi, r.opsi_tindakan, r.catatan));
  const mapelNilai = [...new Set(rincianNilai.map((n) => n.mapel))].sort();
  const nilaiTampil = rincianNilai.filter((n) => (saring === "semua" || n.mapel === saring) && cocok(cari, n.mapel, n.materi?.nama_materi));
  const jumlahTab = { capaian: totalInd - totalDikuasai, tindak: remedialAktif.length, pengumuman: belumPengumuman + perluKonfirmasi };

  const pdfCapaian = () => unduhPdf({
    judul: "Capaian TP", siswa, periode: labelPeriode,
    head: ["Mapel", "Materi", "Indikator (TP)", "Nilai", "Keterangan"],
    body: capaianTampil.flatMap((m) => m.indikator.map((i) => [m.nama, i.materi, i.deskripsi, bulat(Math.round(i.nilai)),
      `${i.nilai >= m.kkm ? "Dikuasai" : "Belum dikuasai"}${i.dariRemedial ? " (setelah remedial)" : ""}`])),
  });
  const pdfTindak = () => unduhPdf({
    judul: "Tindak Lanjut", siswa, periode: labelPeriode,
    head: ["Mapel", "Materi", "Bentuk", "Tanggal", "Nilai awal", "Remedial", "Status"],
    body: remedialTampil.map((r) => [r.mapel, r.materi, r.opsi_tindakan, `${tanggalPanjang(r.tanggal_rencana)}${r.jam ? `, ${r.jam}` : ""}`,
      bulat(r.nilai_asal), r.nilai_remedial != null ? bulat(r.nilai_remedial) : "belum", statusTindak(r).t]),
  });
  const pdfNilai = () => unduhPdf({
    judul: "Riwayat Penilaian", siswa, periode: labelPeriode,
    head: ["Tanggal", "Mapel", "Materi", "Nilai"],
    body: nilaiTampil.map((n) => [tanggalPanjang(n.tanggal), n.mapel, n.materi?.nama_materi, Math.round(n.nilai)]),
  });

  // Tren nilai per mapel (urut tanggal)
  const grafikTren = useMemo(() => {
    if (rincianNilai.length < 2) return null;
    const tanggal = [...new Set(rincianNilai.map((n) => String(n.tanggal).slice(0, 10)))].sort();
    const mapel = [...new Set(rincianNilai.map((n) => n.mapel))];
    return {
      type: "line",
      data: {
        labels: tanggal.map((t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" })),
        datasets: mapel.map((m, i) => ({
          label: m, borderColor: PALET[i % PALET.length], backgroundColor: PALET[i % PALET.length], tension: 0.3, spanGaps: true, pointRadius: 4,
          data: tanggal.map((t) => { const v = rincianNilai.filter((n) => n.mapel === m && String(n.tanggal).slice(0, 10) === t).map((n) => num(n.nilai)); return v.length ? Math.round(rata(v)) : null; }),
        })),
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { usePointStyle: true, boxWidth: 8 } } },
        scales: { y: { min: 0, max: 100, ticks: { stepSize: 20 } } } },
    };
  }, [rincianNilai]);

  // Kalender kehadiran per bulan (Senin di kolom pertama)
  const kalender = useMemo(() => {
    const peta = Object.fromEntries(presensiList.map((p) => [String(p.tanggal).slice(0, 10), p.status_kehadiran]));
    const bulan = [...new Set(Object.keys(peta).map((t) => t.slice(0, 7)))].sort().reverse();
    return bulan.map((b) => {
      const [y, m] = b.split("-").map(Number);
      const awal = (new Date(y, m - 1, 1).getDay() + 6) % 7;
      const jumlahHari = new Date(y, m, 0).getDate();
      const sel = [...Array(awal).fill(null), ...Array.from({ length: jumlahHari }, (_, i) => {
        const t = `${b}-${String(i + 1).padStart(2, "0")}`;
        return { hari: i + 1, tanggal: t, status: peta[t] };
      })];
      return { kunci: b, judul: new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" }), sel };
    });
  }, [presensiList]);

  const totalHari = rapor ? Object.values(rapor.presensi).reduce((a, b) => a + b, 0) : 0;
  const persenHadir = totalHari ? Math.round((rapor.presensi.hadir / totalHari) * 100) : null;

  const cetak = () => {
    if (!previewRef.current || !rapor) return;
    const win = window.open("", "_blank", "width=1024,height=768");
    if (!win) return Swal.fire("Pop-up Diblokir", "Izinkan pop-up untuk situs ini agar jendela cetak bisa dibuka.", "warning");
    const judul = `Rapor_${rapor.siswa.nama_siswa}`.replace(/[^\w\-]+/g, "_");
    win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>${judul}</title><style>
      @page { size: A4 portrait; margin: 15mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { margin: 0; }
      ${RAPOR_CSS}
      ${cssKakiRapor(rapor)}
    </style></head><body>${previewRef.current.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    import("@/components/rapor/KartuCetakRapor").then((m) => m.catatCetakRapor({ portal: true, idSiswa, idPeriode, idTerbit: rapor.terbit?.id || terbit?.id, jenis: "lengkap" }));
    setTimeout(() => { win.print(); win.close(); }, 800);
  };

  if (!loading && !galat && anak.length === 0) {
    return (
      <div className="container-fluid mt-4">
        <div className="card border-0 shadow-sm p-5 text-center">
          <i className="bi bi-person-x fs-1 text-muted mb-2"></i>
          <h5 className="fw-bold">Akun belum terhubung dengan data siswa</h5>
          <p className="text-muted mb-0">Hubungi admin sekolah agar akun Anda dikaitkan dengan data {role === "ortu" ? "anak Anda" : "siswa Anda"}.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid mt-4 mb-5">
      <style>{RAPOR_CSS + PREVIEW_CSS}</style>
      {role === "siswa" && <TesTersedia />}
      {!staf && <VideoPortal />}
      {!staf && idSiswa && <TagihanPortal idSiswa={idSiswa} />}

      {/* SAMBUTAN & PILIHAN */}
      <div className="card border-0 shadow-sm mb-4 overflow-hidden">
        <div className="p-4 text-white" style={{ background: "linear-gradient(135deg, var(--app-accent), var(--app-accent-2))" }}>
          <div className="d-flex align-items-center gap-3">
            {siswa && <FotoKecil siswa={siswa} ukuran={staf ? 66 : 54} className="border-2 border-white shadow-sm flex-shrink-0" />}
            <div>
              <div className="small opacity-75">{staf ? <><i className="bi bi-person-vcard me-1"></i>Dashboard Pribadi Siswa · lihat saja</> : role === "ortu" ? "Portal Orang Tua" : "Portal Siswa"}</div>
              <h4 className="fw-bold mb-1" data-judul-portal>{staf ? (siswa?.nama_siswa || "Memuat…") : `Halo, ${user?.name || ""}`}</h4>
              <div className="small opacity-75">
                {staf
                  ? "Tampilan yang sama dengan portal siswa (tanpa video pembelajaran dan tagihan): capaian tujuan pembelajaran, nilai, tindak lanjut, jadwal, kehadiran, catatan positif, dan rapor. Data bisa diunduh dari tiap tab."
                  : `Pantau perkembangan belajar ${role === "ortu" ? "ananda" : "Anda"}: capaian tujuan pembelajaran, nilai, tindak lanjut, jadwal, kehadiran, catatan positif, dan rapor.`}
              </div>
            </div>
          </div>
        </div>
        <div className="p-3 d-flex flex-wrap gap-3 align-items-end">
          {anak.length > 1 && (
            <div>
              <label className="form-label small fw-semibold mb-1">Anak</label>
              <select className="form-select form-select-sm" value={idSiswa} onChange={(e) => setIdSiswa(e.target.value)}>
                {anak.map((s) => <option key={s.id_siswa} value={s.id_siswa}>{s.nama_siswa}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="form-label small fw-semibold mb-1">Periode</label>
            <select className="form-select form-select-sm" value={idPeriode} onChange={(e) => setIdPeriode(e.target.value)}>
              {periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester}){p.status_aktif === "AKTIF" ? " • Aktif" : ""}</option>)}
            </select>
          </div>
          {siswa && (
            <div className="ms-auto text-end small">
              <div className="fw-bold">{siswa.nama_siswa}</div>
              <div className="text-muted">{siswa.kelas?.nama_kelas || "Belum ada kelas"}{siswa.nisn ? ` · NISN ${siswa.nisn}` : ""}</div>
              {siswa.foto_url && (
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => unduhFoto(siswa).catch((e) => Swal.fire("Gagal", e.message, "error"))}>
                  <i className="bi bi-download me-1"></i>Unduh pas foto
                </button>
              )}
              <div>
                <Link href={`/dashboard/rekam-jejak?siswa=${encodeURIComponent(siswa.id_siswa)}`} className="btn btn-link btn-sm p-0">
                  <i className="bi bi-clock-history me-1" aria-hidden="true"></i>Rekam jejak semua semester
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {staf && idSiswa && <KartuPeringatanSiswa idSiswa={idSiswa} />}

      <ul ref={tabRef} className="nav nav-pills mb-3 gap-1 flex-nowrap overflow-auto">
        {TAB.filter((t) => !(staf && t.id === "pengumuman") && !(t.ortu && role !== "ortu")).map((t) => (
          <li className="nav-item" key={t.id}>
            <button type="button" className={`nav-link text-nowrap ${tab === t.id ? "active" : ""}`} onClick={() => gantiTab(t.id)}>
              <i className={`bi ${t.icon} me-1`}></i>{t.label}
              {jumlahTab[t.id] > 0 && (
                <span className="badge rounded-pill text-bg-danger ms-1" title={t.id === "capaian" ? "TP belum dikuasai" : t.id === "pengumuman" ? "Pengumuman belum dibaca" : "Tindak lanjut dijadwalkan"}>{jumlahTab[t.id]}</span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {galat && <div className="alert alert-warning"><i className="bi bi-exclamation-triangle me-2"></i>{galat}</div>}
      {loading ? (
        <div className="text-center text-muted py-5"><span className="spinner-border spinner-border-sm me-2"></span>Memuat data...</div>
      ) : rapor && (
        <>
          {tab === "ringkasan" && (
            <div className="row g-3">
              <div className="col-12">
                <PantauanKenaikanPortal idSiswa={idSiswa} sebutan={role === "ortu" ? "Ananda" : staf ? "Siswa" : "Anda"} />
                <RaporBerjalan idSiswa={idSiswa} staf={staf} />
                <PerluPerhatian rapor={rapor} capaian={capaian} remedialAktif={remedialAktif} keTab={(t, rencana) => { gantiTab(t); setSorot(rencana || null); }} sebutan={role === "ortu" ? "Ananda" : staf ? "Siswa" : "Anda"} />
              </div>
              <div className="col-6 col-lg-3"><Stat label="Rata-rata nilai" nilai={rapor.rataUmum} icon="bi-graph-up" warna="primary" /></div>
              <div className="col-6 col-lg-3"><Stat label="Kehadiran" nilai={persenHadir == null ? "-" : `${persenHadir}%`} icon="bi-calendar-check" warna="success" sub={`${rapor.presensi.hadir} dari ${totalHari} hari`} /></div>
              <div className="col-6 col-lg-3"><Stat label="Catatan positif" nilai={jurnalPositif.length} icon="bi-stars" warna="warning" /></div>
              <div className="col-6 col-lg-3"><Stat label="TP dikuasai" nilai={totalInd ? `${totalDikuasai}/${totalInd}` : "-"} icon="bi-bullseye" warna="info" sub="indikator capaian" /></div>

              {grafikTren && (
                <div className="col-12">
                  <div className="card border-0 shadow-sm p-3">
                    <h6 className="fw-bold mb-2"><i className="bi bi-graph-up-arrow text-primary me-1"></i>Perkembangan nilai</h6>
                    <ChartCanvas config={grafikTren} height={240} />
                  </div>
                </div>
              )}

              <div className="col-lg-6">
                <div className="card border-0 shadow-sm h-100 p-4">
                  <h6 className="fw-bold mb-3">Profil STNKM</h6>
                  {DIMENSI.map((d) => (
                    <div key={d.key} className="mb-3">
                      <div className="d-flex justify-content-between small mb-1"><span className="fw-semibold">{d.label} <span className="text-muted">({d.key})</span></span><span className="fw-bold">{rapor.poinSTNKM[d.key]}</span></div>
                      <div className="progress" style={{ height: 8 }}><div className={`progress-bar bg-${d.color}`} style={{ width: `${Math.min(rapor.poinSTNKM[d.key], 100)}%` }}></div></div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="col-lg-6">
                <div className="card border-0 shadow-sm h-100 p-4">
                  <h6 className="fw-bold mb-3">Catatan Wali Kelas</h6>
                  <blockquote className="fst-italic text-body-secondary border-start border-4 ps-3 mb-3">{rapor.catatanTersimpan ? rapor.catatan : "Catatan wali kelas belum diisi untuk periode ini."}</blockquote>
                  <div className="small text-muted">Wali kelas: <b>{rapor.waliKelas?.nama_guru || "-"}</b></div>
                  {jurnalPositif[0] && (
                    <div className="mt-3 p-3 rounded bg-success-subtle small">
                      <div className="fw-semibold mb-1"><i className="bi bi-stars me-1"></i>Catatan positif terbaru · {tanggalPanjang(jurnalPositif[0].tanggal)}</div>
                      {jurnalPositif[0].narasi_kejadian}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "capaian" && (
            capaian.length === 0 ? (
              <Kosong ikon="bi-bullseye" teks="Belum ada penilaian per indikator (tujuan pembelajaran) pada periode ini." />
            ) : (
              <>
                <AlatDaftar cari={cari} setCari={setCari} saring={saring} setSaring={setSaring} onPdf={pdfCapaian} kosong={!capaianTampil.length}
                  opsi={[["semua", "Semua TP"], ["belum", `Belum dikuasai (${totalInd - totalDikuasai})`], ["sudah", "Sudah dikuasai"]]} placeholder="Cari mapel, materi, atau indikator" />
                <div className="d-flex flex-wrap gap-2 mb-3 small">
                  {tingkat.map((t) => <span key={t.key} className={`badge bg-${t.color}-subtle text-${t.color}-emphasis border border-${t.color}-subtle fw-normal`}>{t.label} {t.range}</span>)}
                </div>
                {!capaianTampil.length && <Kosong ikon="bi-search" teks="Tidak ada indikator yang cocok dengan pencarian atau filter." />}
                <div className="row g-3">
                  {capaianTampil.map((m) => (
                    <div key={m.id_mapel} className="col-lg-6">
                      <div className="card border-0 shadow-sm h-100">
                        <div className="card-body">
                          <div className="d-flex align-items-start gap-2 mb-2">
                            <h6 className="fw-bold mb-0 me-auto">{m.nama}</h6>
                            <span className={`badge ${m.dikuasai === m.total ? "text-bg-success" : "text-bg-light border"}`}>{m.dikuasai}/{m.total} dikuasai</span>
                          </div>
                          <div className="progress mb-2" style={{ height: 6 }}><div className="progress-bar bg-success" style={{ width: `${(m.dikuasai / m.total) * 100}%` }}></div></div>
                          {m.deskripsi && (
                            <p className="small text-body-secondary mb-3">{m.deskripsi.map((s, i) => (s.b ? <b key={i}>{s.t}</b> : <span key={i}>{s.t}</span>))}</p>
                          )}
                          {[...new Set(m.indikator.map((i) => i.materi))].map((materi) => (
                            <div key={materi} className="mb-2">
                              <div className="small fw-semibold text-body-secondary mb-1"><i className="bi bi-journal-bookmark me-1"></i>{materi}</div>
                              {m.indikator.filter((i) => i.materi === materi).map((i) => {
                                const lv = tingkatNilai(i.nilai, tingkat);
                                const ok = i.nilai >= m.kkm;
                                return (
                                  <div key={i.deskripsi} className="d-flex align-items-center gap-2 py-1 border-bottom small">
                                    <i className={`bi ${ok ? "bi-check-circle-fill text-success" : "bi-exclamation-circle-fill text-danger"}`} title={ok ? "Sudah dikuasai" : "Belum dikuasai"}></i>
                                    <span className="me-auto">{i.deskripsi}{!ok && <span className="badge text-bg-danger ms-1 fw-normal">belum dikuasai</span>}{i.dariRemedial && <span className="badge text-bg-light border ms-1 fw-normal">setelah remedial</span>}</span>
                                    <span className={`badge bg-${lv.color}-subtle text-${lv.color}-emphasis border border-${lv.color}-subtle fw-normal text-nowrap`}>{lv.label}</span>
                                    <b className="text-nowrap" style={{ minWidth: 28, textAlign: "right" }}>{bulat(Math.round(i.nilai))}</b>
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3"><PenjelasanDeskripsi settings={data?.settings} untukOrtu={role === "ortu"} /></div>
                <div className="small text-muted mt-2"><i className="bi bi-info-circle me-1"></i>Tanda <i className="bi bi-check-circle-fill text-success"></i> berarti sudah mencapai KKM mapel; <i className="bi bi-exclamation-circle-fill text-danger"></i> berarti belum dikuasai dan perlu didampingi. Nilai setelah remedial menggantikan nilai sebelumnya.</div>
              </>
            )
          )}

          {tab === "tindak" && (
            remedial.length === 0 ? (
              <Kosong ikon="bi-emoji-smile" teks="Tidak ada tindak lanjut (remedial) pada periode ini." />
            ) : (
              <>
              <AlatDaftar cari={cari} setCari={setCari} saring={saring} setSaring={setSaring} onPdf={pdfTindak} kosong={!remedialTampil.length}
                opsi={[["semua", "Semua"], ["jadwal", "Dijadwalkan"], ["tuntas", "Tuntas"], ["belum", "Belum tuntas"]]} placeholder="Cari mapel, materi, atau bentuk" />
              {!remedialTampil.length && <Kosong ikon="bi-search" teks="Tidak ada tindak lanjut yang cocok dengan pencarian atau filter." />}
              <div className="row g-3">
                {remedialTampil.map((r) => {
                  const selesai = r.nilai_remedial != null;
                  const tuntas = selesai && r.nilai_remedial >= r.kkm;
                  const st = statusTindak(r);
                  const opsi = OPSI_TINDAK_LANJUT.find((o) => o.nama === r.opsi_tindakan);
                  return (
                    <div key={r.id_rencana} id={`rencana-${r.id_rencana}`} className="col-lg-6" style={{ scrollMarginTop: "5rem" }}>
                      <div className={`card border-0 shadow-sm h-100 portal-tindak${sorot === r.id_rencana ? " portal-sorot" : ""}`} style={{ borderLeft: `4px solid var(--bs-${st.w})` }}>
                        <div className="card-body">
                          <div className="d-flex align-items-start gap-2 mb-2">
                            <div className="me-auto">
                              <div className="fw-bold">{r.mapel}</div>
                              <div className="small text-muted">{r.materi || "-"}</div>
                            </div>
                            <span className={`badge text-bg-${st.w}`}><i className={`bi ${st.i} me-1`}></i>{st.t}</span>
                          </div>
                          <div className="d-flex flex-wrap gap-3 small mb-2">
                            <span><i className={`bi ${opsi?.ikon || "bi-signpost-split"} text-primary me-1`}></i><b>{r.opsi_tindakan}</b></span>
                            <span><i className="bi bi-calendar-event me-1"></i>{tanggalPanjang(r.tanggal_rencana)}{r.jam && `, ${r.jam}`}</span>
                            {r.ruangan && <span><i className="bi bi-geo-alt me-1"></i>{r.ruangan}</span>}
                          </div>
                          <div className="d-flex align-items-center gap-2 small mb-2">
                            <span>Nilai awal <b className="text-danger">{bulat(r.nilai_asal)}</b></span>
                            <i className="bi bi-arrow-right text-muted"></i>
                            <span>Remedial <b className={selesai ? (tuntas ? "text-success" : "text-danger") : "text-muted"}>{selesai ? bulat(r.nilai_remedial) : "belum"}</b></span>
                            <span className="text-muted">· KKM {bulat(r.kkm)}</span>
                          </div>
                          {r.catatan && <div className="small bg-body-tertiary rounded p-2 mb-2"><i className="bi bi-chat-left-quote me-1"></i>{r.catatan}</div>}
                          {!selesai && TIPS_RUMAH[r.opsi_tindakan] && (
                            <div className="small p-2 rounded bg-primary-subtle text-primary-emphasis"><i className="bi bi-house-heart me-1"></i><b>Di rumah:</b> {TIPS_RUMAH[r.opsi_tindakan]}</div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              </>
            )
          )}

          {tab === "jadwal" && (
            jadwal.length === 0 ? (
              <Kosong ikon="bi-calendar-week" teks="Belum ada jadwal kelas untuk 7 hari ke depan." />
            ) : (
              <div className="card border-0 shadow-sm p-3">
                <h6 className="fw-bold mb-3">Jadwal 7 hari ke depan · {siswa?.kelas?.nama_kelas}</h6>
                {[...new Set(jadwal.map((j) => j.tanggal))].map((t) => (
                  <div key={t} className="mb-3">
                    <div className="small fw-bold text-primary mb-1">{tanggalPanjang(t)}{t === todayYmd() && <span className="badge text-bg-primary ms-2">Hari ini</span>}</div>
                    <div className="list-group">
                      {jadwal.filter((j) => j.tanggal === t).map((j, i) => (
                        <div key={i} className={`list-group-item d-flex align-items-center gap-3 ${j.remedial ? "list-group-item-warning" : ""}`}>
                          <span className="small fw-semibold text-nowrap" style={{ minWidth: 92 }}>{j.jam}</span>
                          <div className="min-w-0">
                            <div className="fw-semibold small">{j.remedial && <i className="bi bi-life-preserver me-1"></i>}{j.judul}</div>
                            <div className="small text-muted">{[j.guru, j.ruangan].filter(Boolean).join(" · ") || "-"}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === "nilai" && (
            <div className="row g-3">
              <div className="col-lg-6">
                <div className="card border-0 shadow-sm p-3 h-100">
                  <h6 className="fw-bold mb-3">Nilai akhir per mata pelajaran</h6>
                  <table className="table table-sm align-middle mb-0">
                    <thead className="table-light"><tr><th>Mata pelajaran</th><th className="text-center">KKM</th><th className="text-center">Nilai</th></tr></thead>
                    <tbody>
                      {rapor.mapelRows.map((m) => (
                        <tr key={m.no}><td>{m.nama}</td><td className="text-center text-muted">{m.kkm}</td>
                          <td className="text-center"><span className={`badge text-bg-${warnaNilai(m.nilai, m.kkm)}`}>{m.nilai ?? "-"}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="small text-muted mt-2">Nilai akhir sementara; nilai resmi tercantum pada rapor yang dibagikan sekolah.</div>
                </div>
              </div>
              <div className="col-lg-6">
                <div className="card border-0 shadow-sm p-3 h-100">
                  <h6 className="fw-bold mb-3">Riwayat penilaian</h6>
                  {rincianNilai.length > 0 && (
                    <AlatDaftar cari={cari} setCari={setCari} saring={saring} setSaring={setSaring} onPdf={pdfNilai} kosong={!nilaiTampil.length}
                      opsi={[["semua", "Semua mapel"], ...mapelNilai.map((m) => [m, m])]} placeholder="Cari mapel atau materi" />
                  )}
                  {rincianNilai.length === 0 ? <div className="text-muted small">Belum ada penilaian.</div>
                    : nilaiTampil.length === 0 ? <div className="text-muted small">Tidak ada penilaian yang cocok.</div> : (
                    <div className="list-group list-group-flush" style={{ maxHeight: 460, overflowY: "auto" }}>
                      {nilaiTampil.map((n) => (
                        <div key={n.id_nilai} className="list-group-item px-0 d-flex justify-content-between align-items-center">
                          <div className="small">
                            <div className="fw-semibold">{n.mapel}</div>
                            <div className="text-muted">{n.materi?.nama_materi || "-"} · {tanggalPanjang(n.tanggal)}</div>
                          </div>
                          <span className="badge text-bg-light border fs-6">{Math.round(n.nilai)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "presensi" && (
            <div className="row g-3">
              {["hadir", "sakit", "izin", "alpa"].map((k) => (
                <div className="col-6 col-lg-3" key={k}>
                  <Stat label={k[0].toUpperCase() + k.slice(1)} nilai={rapor.presensi[k]} icon="bi-calendar-event" warna={STATUS_WARNA[k.toUpperCase()]} sub="hari" />
                </div>
              ))}
              <div className="col-12">
                <div className="card border-0 shadow-sm p-3">
                  <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                    <h6 className="fw-bold mb-0 me-auto">Kalender kehadiran</h6>
                    {Object.entries(STATUS_WARNA).map(([s, w]) => <span key={s} className="small"><span className={`portal-kal-titik bg-${w}`}></span>{s[0] + s.slice(1).toLowerCase()}</span>)}
                  </div>
                  {kalender.length === 0 ? <div className="text-muted small">Belum ada data kehadiran pada periode ini.</div> : (
                    <div className="row g-3">
                      {kalender.map((b) => (
                        <div key={b.kunci} className="col-md-6 col-xl-4">
                          <div className="fw-semibold small mb-1 text-capitalize">{b.judul}</div>
                          <div className="portal-kal">
                            {HARI.map((h) => <div key={h} className="portal-kal-hari">{h}</div>)}
                            {b.sel.map((c, i) => (
                              <div key={i} className={`portal-kal-sel${c?.status ? ` text-bg-${STATUS_WARNA[c.status]}` : ""}`} title={c?.status ? `${tanggalPanjang(c.tanggal)}: ${c.status}` : undefined}>
                                {c?.hari}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "jurnal" && (
            <div className="card border-0 shadow-sm p-3">
              <h6 className="fw-bold mb-1">Catatan positif dari guru</h6>
              <p className="small text-muted">Catatan perilaku dan prestasi baik yang dicatat guru di sekolah.</p>
              {jurnalPositif.length === 0 ? <div className="text-muted small">Belum ada catatan positif.</div> : (
                <div className="d-flex flex-column gap-2">
                  {jurnalPositif.map((j) => (
                    <div key={j.id_jurnal} className="p-3 rounded border-start border-4 border-success bg-body-tertiary">
                      <div className="small text-muted mb-1"><i className="bi bi-calendar3 me-1"></i>{tanggalPanjang(j.tanggal)}</div>
                      <div>{j.narasi_kejadian}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "kalender" && <KaldikPortal />}

          {tab === "tema" && <TemaPbpmPortal tema={rapor?.pbpm} />}

          {tab === "ekskul" && <EkskulPortal idSiswa={idSiswa} idPeriode={idPeriode} />}

          {tab === "pengumuman" && <DaftarPengumuman portal idBuka={params.get("id")} />}

          {tab === "tugas" && <TugasPortal idSiswa={idSiswa} idPeriode={idPeriode} />}

          {tab === "literasi" && <LiterasiPortal idSiswa={idSiswa} idPeriode={idPeriode} />}

          {tab === "karakter" && <KarakterPortal idSiswa={idSiswa} idPeriode={idPeriode} />}

          {tab === "kesehatan" && <UksPortal idSiswa={idSiswa} />}
          {tab === "mutasi" && role === "ortu" && <MutasiPortal idSiswa={idSiswa} />}

          {tab === "portofolio" && <PortofolioSiswa idSiswa={idSiswa} portal={!staf} idPengguna={user?.id ?? null} />}

          {tab === "pesan" && (
            <div className="card shadow-sm border-0"><div className="card-body">
              <UtasPesan idSiswa={idSiswa} tinggi={380} />
            </div></div>
          )}

          {tab === "rapor" && (
            <>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div className="small text-muted">
                  {terbit
                    ? <><i className="bi bi-patch-check-fill text-success me-1"></i>Rapor resmi, ditandatangani elektronik oleh wali kelas{terbit.disahkan_pada ? " dan disahkan kepala sekolah" : ""}. Keasliannya bisa dicek dari kode QR di rapor.</>
                    : <><i className="bi bi-info-circle me-1"></i>Pratinjau rapor berdasarkan data terkini. Rapor resmi bertanda tangan dibagikan oleh sekolah.</>}
                </div>
                <button className="btn btn-primary btn-sm fw-bold" onClick={cetak}><i className="bi bi-printer me-1"></i>Cetak / Simpan PDF</button>
              </div>
              {terbit && <KonfirmasiRapor terbit={terbit} idSiswa={idSiswa} idPeriode={idPeriode} bolehIsi={!staf} onTerima={tandaiTerima} />}
              <PenjelasanDeskripsi settings={data?.settings} untukOrtu={role === "ortu"} />
              <div className="rapor-preview" ref={previewRef} style={{ "--hal-total": `"${3 + temaPbpm.length + rapor.proyek.length}"` }}>
                <Sampul r={rapor} pecah />
                <Biodata r={rapor} tanggal={tanggalRapor} pecah />
                <Akademik r={rapor} tanggal={tanggalRapor} pecah={temaPbpm.length + rapor.proyek.length > 0} />
                {temaPbpm.map((t, i) => <RaporPbpm key={t.id_peta} r={rapor} tema={t} tanggal={tanggalRapor} pecah={i < temaPbpm.length - 1 || rapor.proyek.length > 0} />)}
                {rapor.proyek.map((p, i) => <RaporP5 key={p.id_proyek} r={rapor} proyek={p} urutan={i + 1} tanggal={tanggalRapor} pecah={i < rapor.proyek.length - 1} tampilan={tampilanKoku} />)}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

// Tanda terima rapor resmi: orang tua/siswa menyatakan sudah menerima & membaca, dengan tanggapan opsional untuk wali kelas
function KonfirmasiRapor({ terbit, idSiswa, idPeriode, bolehIsi, onTerima }) {
  const [tanggapan, setTanggapan] = useState(terbit.tanggapan_ortu || "");
  const [sibuk, setSibuk] = useState(false);
  const kirim = async () => {
    setSibuk(true);
    try {
      const res = await fetch(`${API_URL}/portal/rapor/terima`, { method: "POST", headers: authHeaders(true), body: JSON.stringify({ id_siswa: idSiswa, id_periode: idPeriode, tanggapan: tanggapan.trim() || null }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "Gagal menyimpan tanda terima.");
      onTerima(d.data);
      Swal.fire({ icon: "success", title: "Terima kasih", text: d.message, timer: 2200, showConfirmButton: false });
    } catch (e) {
      Swal.fire("Gagal", e.message, "error");
    } finally {
      setSibuk(false);
    }
  };
  const tgl = (v) => new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className={`card border-0 shadow-sm mb-3 ${terbit.diterima_pada ? "" : "border-start border-4 border-primary"}`}>
      <div className="card-body py-2">
        {terbit.diterima_pada ? (
          <div className="small"><i className="bi bi-check-circle-fill text-success me-1"></i>Rapor sudah dinyatakan diterima & dibaca pada {tgl(terbit.diterima_pada)}.
            {terbit.tanggapan_ortu && <div className="fst-italic mt-1">Tanggapan: “{terbit.tanggapan_ortu}”</div>}</div>
        ) : !terbit.disahkan_pada ? (
          <div className="small text-muted" data-tunggu-sah><i className="bi bi-hourglass-split me-1"></i>Rapor sudah diterbitkan wali kelas dan sedang menunggu pengesahan kepala sekolah. Tanda terima bisa diisi setelah rapor disahkan.</div>
        ) : bolehIsi ? (
          <>
            <div className="fw-semibold small mb-1"><i className="bi bi-file-earmark-check me-1 text-primary"></i>Sudah membaca rapor ini?</div>
            <textarea className="form-control form-control-sm mb-2" rows={2} maxLength={1000} placeholder="Tanggapan atau pertanyaan untuk wali kelas (boleh dikosongkan)" aria-label="Tanggapan untuk wali kelas" value={tanggapan} onChange={(e) => setTanggapan(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm fw-semibold" disabled={sibuk} onClick={kirim}>
              {sibuk ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-check2-circle me-1"></i>}Sudah menerima & membaca
            </button>
          </>
        ) : <div className="small text-muted"><i className="bi bi-hourglass me-1"></i>Orang tua/siswa belum menyatakan menerima rapor ini.</div>}
      </div>
    </div>
  );
}

// Cari, filter, dan unduh PDF untuk daftar di portal
function AlatDaftar({ cari, setCari, saring, setSaring, opsi, placeholder, onPdf, kosong }) {
  return (
    <div className="d-flex flex-wrap gap-2 mb-3">
      <div className="input-group input-group-sm flex-grow-1" style={{ maxWidth: 360 }}>
        <span className="input-group-text"><i className="bi bi-search"></i></span>
        <input type="search" className="form-control" placeholder={placeholder} aria-label={placeholder} value={cari} onChange={(e) => setCari(e.target.value)} />
      </div>
      <select className="form-select form-select-sm w-auto" aria-label="Filter daftar" value={saring} onChange={(e) => setSaring(e.target.value)}>
        {opsi.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <button type="button" className="btn btn-outline-primary btn-sm ms-auto" onClick={onPdf} disabled={kosong}>
        <i className="bi bi-file-earmark-pdf me-1"></i>Unduh PDF
      </button>
    </div>
  );
}

function Kosong({ ikon, teks }) {
  return (
    <div className="card border-0 shadow-sm p-5 text-center text-muted">
      <i className={`bi ${ikon} fs-1 d-block mb-2`}></i>{teks}
    </div>
  );
}

// Hal yang perlu didampingi: mapel di bawah KKM, tindak lanjut yang dijadwalkan, TP belum dikuasai, tidak hadir tanpa keterangan
function PerluPerhatian({ rapor, capaian, remedialAktif, keTab, sebutan }) {
  const bawahKkm = rapor.mapelRows.filter((m) => m.nilai != null && m.nilai < m.kkm);
  const belumTp = capaian.flatMap((m) => m.indikator.filter((i) => i.nilai < m.kkm).map((i) => `${i.deskripsi} (${m.nama})`));
  const item = [
    ...remedialAktif.map((r) => ({
      ikon: "bi-life-preserver", warna: "warning", tab: "tindak", rencana: r.id_rencana,
      teks: `Remedial ${r.mapel}${r.materi ? ` (${r.materi})` : ""}: ${r.opsi_tindakan}, ${tanggalPanjang(r.tanggal_rencana)}${r.jam ? `, ${r.jam}` : ""}.`,
      saran: TIPS_RUMAH[r.opsi_tindakan],
    })),
    bawahKkm.length && { ikon: "bi-graph-down-arrow", warna: "danger", teks: `Nilai sementara di bawah KKM: ${bawahKkm.map((m) => `${m.nama} ${m.nilai}`).join(", ")}.`, tab: "nilai" },
    belumTp.length && { ikon: "bi-bullseye", warna: "info", teks: `Belum dikuasai: ${belumTp.slice(0, 3).join("; ")}${belumTp.length > 3 ? `; dan ${belumTp.length - 3} lainnya` : ""}.`, tab: "capaian" },
    rapor.presensi.alpa > 0 && { ikon: "bi-person-x", warna: "danger", teks: `${rapor.presensi.alpa} hari tidak hadir tanpa keterangan.`, tab: "presensi" },
  ].filter(Boolean);

  return (
    <div className={`card shadow-sm p-3 ${item.length ? "border-warning border-2" : "border-0"}`}>
      <h6 className="fw-bold mb-1"><i className="bi bi-flag-fill text-warning me-1"></i>Perlu didampingi{item.length > 0 && <span className="badge rounded-pill text-bg-warning ms-2">{item.length}</span>}</h6>
      {item.length > 0 && <div className="small text-muted mb-2">Ketuk salah satu untuk melihat rinciannya.</div>}
      {item.length === 0 ? (
        <div className="small text-success"><i className="bi bi-emoji-smile me-1"></i>Semua baik! {sebutan} sudah mencapai KKM dan tidak ada tindak lanjut yang menunggu.</div>
      ) : (
        <div className="d-flex flex-column gap-2">
          {item.map((x, i) => (
            <button key={i} type="button" className="btn btn-light border text-start d-flex align-items-start gap-2 small" onClick={() => keTab(x.tab, x.rencana)}>
              <i className={`bi ${x.ikon} text-${x.warna} mt-1`}></i>
              <span className="me-auto">
                {x.teks}
                {x.saran && <span className="d-block text-primary-emphasis mt-1"><i className="bi bi-house-heart me-1"></i><b>Di rumah:</b> {x.saran}</span>}
              </span>
              <i className="bi bi-chevron-right text-muted mt-1"></i>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, nilai, icon, warna, sub }) {
  return (
    <div className="card border-0 shadow-sm p-3 h-100">
      <div className="d-flex justify-content-between align-items-start">
        <div>
          <div className="small text-muted fw-semibold">{label}</div>
          <div className={`fs-3 fw-bold text-${warna}`}>{nilai}</div>
          {sub && <div className="small text-muted">{sub}</div>}
        </div>
        <span className={`rounded-3 p-2 bg-${warna}-subtle text-${warna}`}><i className={`bi ${icon} fs-5`}></i></span>
      </div>
    </div>
  );
}
