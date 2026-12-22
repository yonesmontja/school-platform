"use client";
// Asisten AI (roadmap baris 43, Tahap A–C): chat dengan Claude memakai key sekolah; B: alat baca data SAPrapor;
// C: unduh jawaban sebagai Word/PDF/Excel/Markdown dan Jadikan… soal/ATP/modul/peta tema lewat notebook "Asisten AI". Percakapan pribadi pemiliknya;
// kepala sekolah/admin hanya melihat pemakaian & biaya (tab Pemakaian), tidak pernah isi percakapan.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { API_URL, authHeaders, useAkses } from "@/app/lib/akses";
import { minta } from "@/components/banksoal/api";
import { markdownKeBlok, markdownKeHtml, tabelMarkdown } from "@/app/lib/markdownAman";
import { muatSekolah } from "@/app/lib/dokumenResmi";
import { namaBerkasAman, unduhDocx, unduhPdf } from "@/app/lib/eksporBlok";
import { bukaMenuAksi } from "@/components/dashboard/menuAksi";
import JadikanSoal from "@/components/pustaka/JadikanSoal";

const MODEL = {
  SONNET: { label: "Cepat", rinci: "Claude Sonnet 5.5: diskusi, ide, dan dokumen sehari-hari" },
  OPUS: { label: "Mendalam", rinci: "Claude Opus 5.5: analisis berat dan dokumen panjang (biaya ± 2×)" },
};
const TERIMA = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv";
const MAKS_LAMPIRAN = 3;
const MAKS_MB = 10;
const CONTOH = [
  "Bantu saya menyusun spider web tema \"Kebun Mama\" untuk kelas 4, lengkap dengan kaitan ke mapel.",
  "Buatkan 5 soal cerita pecahan berlatar pasar di Nabire, beserta kunci jawabannya.",
  "Bagaimana cara mengajak anak menceritakan Realita kehidupannya sebelum masuk ke tema?",
  "Siswa mana di kelas saya yang paling perlu perhatian minggu ini, dan apa langkah tindak lanjutnya?",
];
const NAMA_ALAT = { daftar_akses: "daftar kelas & mapel", ringkasan_kelas: "ringkasan kelas", ketuntasan_iktp: "ketuntasan IKTP", peta_tema: "peta tema" };
const usd = (v) => `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const jam = (s) => (s ? new Date(s).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const ukuran = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function unduhTeks(nama, isi) {
  const url = URL.createObjectURL(new Blob([isi], { type: "text/markdown;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nama });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function unduhLampiran(idPesan, n, nama) {
  const res = await fetch(`${API_URL}/asisten/lampiran/${idPesan}/${n}`, { headers: authHeaders(false) });
  if (!res.ok) return Swal.fire("Gagal", "Lampiran tidak bisa diunduh.", "error");
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: nama });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Tahap C: berkas dibuat di peramban dari jawaban yang sudah tersimpan (tanpa code execution di Anthropic)
const subBerkas = () => `Disusun bersama Asisten AI SAPrapor pada ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}; periksa kembali sebelum dipakai.`;
const lembarAman = (s, dipakai) => {
  let n = String(s || "Tabel").replace(/[\\/*?:[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Tabel";
  for (let k = 2; dipakai.has(n.toLowerCase()); k++) n = `${n.slice(0, 25)} ${k}`;
  dipakai.add(n.toLowerCase());
  return n;
};
const angka = (v) => (/^-?\d+(,\d+)?$/.test(v) ? Number(v.replace(",", ".")) : /^-?\d+\.\d+$/.test(v) ? Number(v) : v);

async function unduhXlsx(nama, tabel) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAPrapor · Asisten AI";
  const dipakai = new Set();
  for (const t of tabel) {
    const ws = wb.addWorksheet(lembarAman(t.judul, dipakai));
    const kepala = ws.addRow(t.kolom);
    kepala.font = { bold: true, color: { argb: "FFFFFFFF" } };
    kepala.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }; });
    t.baris.forEach((r) => ws.addRow(t.kolom.map((_, i) => angka(r[i] ?? ""))));
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.columns.forEach((c, i) => { c.width = Math.min(60, Math.max(8, ...[t.kolom[i], ...t.baris.map((r) => r[i])].map((x) => String(x ?? "").length + 2))); });
  }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${namaBerkasAman(nama)}.xlsx` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function Pesan({ m, judul, bolehTema }) {
  const html = useMemo(() => (m.peran === "assistant" ? markdownKeHtml(m.isi) : ""), [m]);
  const tabel = useMemo(() => (m.peran === "assistant" ? tabelMarkdown(m.isi) : []), [m]);
  const [idCatatan, setIdCatatan] = useState(m.id_catatan_notebook || null);
  const [soal, setSoal] = useState(null);
  const namaBerkas = (judul || "Asisten AI").replace(/[^\w\s-]/g, "").trim().slice(0, 60) || "Asisten AI";
  const unduh = (e) => bukaMenuAksi(e.currentTarget, [
    { label: "Word (.docx)", ikon: "bi-file-earmark-word", onClick: async () => unduhDocx(namaBerkas, markdownKeBlok(m.isi, { judul: judul || "Asisten AI", sub: subBerkas() }), await muatSekolah(null)) },
    { label: "PDF", ikon: "bi-file-earmark-pdf", onClick: async () => unduhPdf(namaBerkas, markdownKeBlok(m.isi, { judul: judul || "Asisten AI", sub: subBerkas() }), await muatSekolah(null)) },
    { label: `Excel (.xlsx) · ${tabel.length} tabel`, ikon: "bi-file-earmark-spreadsheet", tampil: tabel.length > 0, onClick: () => unduhXlsx(namaBerkas, tabel) },
    { label: "Markdown (.md)", ikon: "bi-markdown", onClick: () => unduhTeks(`${namaBerkas}.md`, m.isi) },
  ]);
  // Simpan jawaban ke notebook "Asisten AI" (sekali saja), lalu pakai alur Jadikan… Notebook
  const pastikanCatatan = async () => {
    if (idCatatan) return idCatatan;
    const r = await minta("POST", `/asisten/pesan/${m.id}/notebook`);
    setIdCatatan(r.data.id);
    return r.data.id;
  };
  const jadikan = (e) => {
    const ke = (aksi) => async () => {
      try { await aksi(await pastikanCatatan()); } catch (err) { Swal.fire("Gagal", err.message, "error"); }
    };
    const perangkat = (tab) => (id) => window.open(`/dashboard/perangkat-ajar?${tab ? `tab=${tab}&` : ""}notebook=${id}`, "_blank", "noopener");
    bukaMenuAksi(e.currentTarget, [
      { label: "Soal di Bank Soal", ikon: "bi-patch-question", onClick: ke((id) => setSoal({ id, judul: judul || "Jawaban Asisten AI" })) },
      { label: "ATP", ikon: "bi-diagram-3", onClick: ke(perangkat(null)) },
      { label: "Modul ajar", ikon: "bi-journal-richtext", onClick: ke(perangkat("modul")) },
      // Peta tema disusun kepala sekolah/admin: jawaban langsung diubah apa adanya menjadi peta tema baru
      { label: "Peta tema (langsung jadi)", ikon: "bi-bezier2", tampil: !!bolehTema, onClick: ke(perangkat("tema")) },
      { pemisah: true },
      { label: idCatatan ? "Sudah tersimpan di Notebook" : "Simpan ke Notebook saja", ikon: "bi-journal-bookmark", onClick: ke(() => Swal.fire({ toast: true, position: "top-end", icon: "success",
        title: "Tersimpan di notebook \"Asisten AI\" (menu Pustaka Dokumen → Notebook riset)", showConfirmButton: false, timer: 2500 })) },
    ]);
  };
  const salin = async () => {
    try { await navigator.clipboard.writeText(m.isi); Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Disalin", timer: 1200, showConfirmButton: false }); }
    catch { Swal.fire("Gagal", "Browser menolak menyalin.", "error"); }
  };
  if (m.peran === "user") {
    return (
      <div className="d-flex justify-content-end mb-3" data-asisten-pesan="user">
        <div className="asisten-gelembung-user">
          {!!m.lampiran?.length && (
            <div className="d-flex flex-wrap gap-1 mb-1">
              {m.lampiran.map((l, n) => (
                <button key={n} type="button" className="btn btn-sm btn-light border py-0" disabled={!m.id || m.sementara}
                  onClick={() => unduhLampiran(m.id, n, l.nama)} title="Unduh lampiran">
                  <i className={`bi ${l.mime?.startsWith("image/") ? "bi-image" : l.mime === "application/pdf" ? "bi-file-earmark-pdf" : "bi-file-earmark-text"} me-1`}></i>{l.nama}
                </button>
              ))}
            </div>
          )}
          <div style={{ whiteSpace: "pre-wrap" }}>{m.isi}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="mb-4" data-asisten-pesan="assistant">
      <div className="d-flex align-items-center gap-2 mb-1 small text-body-secondary">
        <span className="asisten-ikon"><i className="bi bi-stars"></i></span>
        <span>Asisten{m.model ? ` · ${m.model.includes("opus") ? "Mendalam" : "Cepat"}` : ""}</span>
      </div>
      {!!m.alat?.length && (
        <div className="d-flex flex-wrap gap-1 mb-2" data-asisten-alat>
          {[...new Map(m.alat.map((a) => [`${a.nama}|${a.kelas || ""}|${a.mapel || ""}`, a])).values()].map((a, i) => (
            <span key={i} className={`badge rounded-pill border fw-normal ${a.galat ? "text-danger-emphasis bg-danger-subtle" : "text-primary-emphasis bg-primary-subtle"}`}
              title={a.galat ? "Data tidak dapat dibaca (di luar hak akses atau tidak ditemukan)" : "Asisten membaca data ini dari SAPrapor; nama siswa disamarkan"}>
              <i className={`bi ${a.galat ? "bi-x-circle" : "bi-database-check"} me-1`}></i>
              Data SAPrapor: {NAMA_ALAT[a.nama] || a.nama}{a.kelas ? ` · ${a.nama_kelas || a.kelas}` : ""}{a.mapel ? ` · ${a.nama_mapel || a.mapel}` : ""}
            </span>
          ))}
        </div>
      )}
      <div className="asisten-md" dangerouslySetInnerHTML={{ __html: html }} />
      {m.terpotong && <div className="small text-warning-emphasis"><i className="bi bi-scissors me-1"></i>Jawaban terpotong karena terlalu panjang. Minta lanjutannya.</div>}
      <div className="d-flex gap-3 mt-1 small">
        <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none" onClick={salin}><i className="bi bi-clipboard me-1"></i>Salin</button>
        <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none" onClick={unduh} aria-haspopup="menu" data-asisten-unduh>
          <i className="bi bi-download me-1"></i>Unduh…</button>
        {!!m.id && !m.sementara && (
          <button type="button" className="btn btn-link btn-sm p-0 text-decoration-none text-success" onClick={jadikan} aria-haspopup="menu" data-asisten-jadikan>
            <i className="bi bi-magic me-1"></i>Jadikan…</button>
        )}
      </div>
      {soal && <JadikanSoal riset={{ jenis: "CATATAN", pertanyaan: soal.judul }} catatan={{ id: soal.id }} dokumen={{ judul: "Asisten AI", id_mapel: "" }} onTutup={() => setSoal(null)} />}
    </div>
  );
}

function Pemakaian() {
  const [d, setD] = useState(null);
  const [bulan, setBulan] = useState("");
  const [atur, setAtur] = useState(null);
  const muat = useCallback((b) => {
    minta("GET", `/asisten/pemakaian${b ? `?bulan=${b}` : ""}`).then((r) => { setD(r); setBulan(r.bulan); setAtur((a) => a || r.pengaturan); })
      .catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);
  useEffect(() => { muat(); }, [muat]);
  const simpan = async () => {
    try { const r = await minta("PUT", "/asisten/pengaturan", { aktif: atur.aktif, kuota_usd: Number(atur.kuota_usd) }); Swal.fire({ icon: "success", title: r.message, timer: 1400, showConfirmButton: false }); }
    catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  if (!d) return <div className="text-center py-5"><div className="spinner-border text-primary"></div></div>;
  return (
    <div className="row g-3">
      <div className="col-lg-4">
        <div className="card"><div className="card-body">
          <h3 className="h6">Pengaturan</h3>
          <div className="form-check form-switch mb-3">
            <input id="asisten-aktif" className="form-check-input" type="checkbox" checked={!!atur?.aktif} onChange={(e) => setAtur({ ...atur, aktif: e.target.checked })} />
            <label className="form-check-label" htmlFor="asisten-aktif">Asisten AI aktif</label>
          </div>
          <label className="form-label" htmlFor="asisten-kuota">Kuota per akun per bulan (USD)</label>
          <input id="asisten-kuota" type="number" min="0" max="500" step="0.5" className="form-control mb-1" value={atur?.kuota_usd ?? 5}
            onChange={(e) => setAtur({ ...atur, kuota_usd: e.target.value })} />
          <div className="form-text mb-3">Satu pertanyaan biasa ± $0,01–0,05. Dihitung dari tagihan Claude API sekolah.</div>
          <button type="button" className="btn btn-primary" onClick={simpan}>Simpan</button>
        </div></div>
        <div className="small text-body-secondary mt-2"><i className="bi bi-shield-lock me-1"></i>Isi percakapan bersifat pribadi; halaman ini hanya menampilkan jumlah dan biaya.</div>
      </div>
      <div className="col-lg-8">
        <div className="card"><div className="card-body">
          <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <h3 className="h6 mb-0 me-auto">Pemakaian {bulan}</h3>
            <select className="form-select form-select-sm w-auto" value={bulan} onChange={(e) => muat(e.target.value)} aria-label="Bulan">
              {d.bulan_tersedia.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          {!d.data.length ? <div className="text-body-secondary py-3">Belum ada pemakaian pada bulan ini.</div> : (
            <div className="table-responsive"><table className="table table-sm align-middle mb-0" data-tabel-pemakaian>
              <thead><tr><th>Pengguna</th><th className="text-end">Pertanyaan</th><th className="text-end">Token masuk / keluar</th><th className="text-end">Biaya</th></tr></thead>
              <tbody>{d.data.map((r) => (
                <tr key={r.id_user}><td>{r.name} <span className="badge text-bg-light border">{r.role}</span></td><td className="text-end">{r.jumlah_giliran}</td>
                  <td className="text-end small">{Number(r.token_masuk).toLocaleString("id-ID")} / {Number(r.token_keluar).toLocaleString("id-ID")}</td>
                  <td className="text-end">{usd(r.biaya_usd)}</td></tr>))}</tbody>
              <tfoot><tr><th colSpan={3} className="text-end">Total</th><th className="text-end">{usd(d.total_usd)}</th></tr></tfoot>
            </table></div>
          )}
        </div></div>
      </div>
      <div className="col-12"><AksesMcp /></div>
    </div>
  );
}

async function unduhKamus() {
  const res = await fetch(`${API_URL}/asisten/mcp/kamus`, { headers: authHeaders(false) });
  if (!res.ok) return Swal.fire("Gagal", "Kamus samaran tidak bisa diunduh.", "error");
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: "kamus-samaran-mcp.csv" });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const escHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Tahap D: kepala sekolah/admin menunjuk SATU pengguna server MCP SAPrapor (Claude Code / connector claude.ai). */
function AksesMcp() {
  const [d, setD] = useState(null);
  const [pilih, setPilih] = useState("");
  const muat = useCallback(() => minta("GET", "/asisten/mcp").then((r) => { setD(r); setPilih(String(r.data?.id_user || "")); })
    .catch((e) => Swal.fire("Gagal memuat", e.message, "error")), []);
  useEffect(() => { muat(); }, [muat]);
  const alamat = typeof window !== "undefined" ? `${window.location.origin}${API_URL.startsWith("http") ? new URL(API_URL).pathname : API_URL}/mcp` : "/api/mcp";

  const buatToken = async () => {
    const calon = d.calon.find((c) => String(c.id) === pilih);
    if (!calon) return;
    const ok = await Swal.fire({ icon: "question", title: `Buat token MCP untuk ${calon.name}?`, showCancelButton: true, confirmButtonText: "Buat token", cancelButtonText: "Batal",
      text: d.data ? "Token lama tidak berlaku lagi. Hanya satu pengguna yang bisa memakai MCP." : "Token ditampilkan sekali; simpan di tempat aman." });
    if (!ok.isConfirmed) return;
    try {
      const r = await minta("POST", "/asisten/mcp", { id_user: Number(pilih) });
      const perintah = `claude mcp add --transport http saprapor ${alamat} --header "Authorization: Bearer ${r.token}"`;
      const baris = (label, isi, id) => `<label class="form-label small fw-semibold mt-2 mb-1" for="${id}">${label}</label>`
        + `<textarea id="${id}" class="form-control form-control-sm font-monospace" rows="2" readonly data-pilih-semua>${escHtml(isi)}</textarea>`;
      await Swal.fire({ icon: "success", title: "Token MCP dibuat", width: 720, confirmButtonText: "Sudah saya simpan",
        html: `<div class="text-start small"><p class="mb-1">Salin sekarang: token <b>tidak ditampilkan lagi</b>. Siapa pun yang memegangnya bisa membaca data dengan hak akses ${escHtml(calon.name)}.</p>`
          + baris("Claude Code (terminal)", perintah, "mcpPerintah")
          + baris("claude.ai → Settings → Connectors → Add custom connector → URL", `${alamat}/${r.token}`, "mcpUrl")
          + baris("Token saja", r.token, "mcpToken") + "</div>",
        didOpen: (el) => el.querySelectorAll("[data-pilih-semua]").forEach((t) => t.addEventListener("click", () => t.select())) });
      muat();
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const cabut = async () => {
    const ok = await Swal.fire({ icon: "warning", title: "Cabut akses MCP?", text: "Claude Code / claude.ai tidak bisa lagi membaca data SAPrapor sampai token baru dibuat.",
      showCancelButton: true, confirmButtonText: "Cabut", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { await minta("DELETE", "/asisten/mcp"); muat(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  if (!d) return null;
  return (
    <div className="card" data-akses-mcp><div className="card-body">
      <h3 className="h6"><i className="bi bi-plug me-1"></i>Akses MCP: data SAPrapor di Claude Code / claude.ai</h3>
      <p className="small text-body-secondary mb-2">Satu pengguna yang ditunjuk bisa membaca data SAPrapor (daftar kelas, ringkasan kelas, ketuntasan IKTP, peta tema) dari Claude Code atau
        claude.ai, dengan hak aksesnya sendiri. Hanya membaca; nama siswa selalu disamarkan Siswa-01, Siswa-02, … Biaya Claude ditanggung akun Claude pengguna itu, bukan kuota sekolah.</p>
      {d.data ? (
        <div className="alert alert-light border small py-2" data-mcp-status>
          <b>{d.data.nama}</b> <span className="badge text-bg-light border">{d.data.peran}</span> · token <code>{d.data.awalan}…</code> dibuat {jam(d.data.dibuat)}
          {" · "}{d.data.jumlah_panggilan} panggilan{d.data.terakhir_dipakai ? `, terakhir ${jam(d.data.terakhir_dipakai)}` : ", belum dipakai"} · {d.data.jumlah_samaran} siswa tersamar
        </div>
      ) : <div className="small text-body-secondary mb-2">Belum ada pengguna MCP.</div>}
      <div className="d-flex flex-wrap gap-2 align-items-center">
        <select className="form-select form-select-sm w-auto" value={pilih} onChange={(e) => setPilih(e.target.value)} aria-label="Pengguna MCP">
          <option value="">Pilih pengguna…</option>
          {d.calon.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.role})</option>)}
        </select>
        <button type="button" className="btn btn-sm btn-primary" onClick={buatToken} disabled={!pilih}><i className="bi bi-key me-1"></i>{d.data ? "Buat token baru" : "Tunjuk & buat token"}</button>
        {d.data && <button type="button" className="btn btn-sm btn-outline-danger" onClick={cabut}>Cabut akses</button>}
      </div>
    </div></div>
  );
}

export default function AsistenAI() {
  const akses = useAkses();
  const [tab, setTab] = useState("chat");
  const [info, setInfo] = useState(null);
  const [aktif, setAktif] = useState(null);        // percakapan yang dibuka (null = baru)
  const [pesan, setPesan] = useState([]);
  const [teks, setTeks] = useState("");
  const [lampiran, setLampiran] = useState([]);
  const [model, setModel] = useState("SONNET");
  const [kirim, setKirim] = useState(false);
  const [detik, setDetik] = useState(0);
  const [daftarHp, setDaftarHp] = useState(false);
  const bawah = useRef(null);
  const berkas = useRef(null);
  const kotak = useRef(null);

  const muatDaftar = useCallback(() => minta("GET", "/asisten").then(setInfo).catch((e) => Swal.fire("Gagal memuat", e.message, "error")), []);
  useEffect(() => { muatDaftar(); }, [muatDaftar]);
  useEffect(() => { bawah.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [pesan, kirim]);
  useEffect(() => {
    if (!kirim) return undefined;
    setDetik(0);
    const t = setInterval(() => setDetik((d) => d + 1), 1000);
    return () => clearInterval(t);
  }, [kirim]);

  const buka = async (p) => {
    setDaftarHp(false);
    try {
      const r = await minta("GET", `/asisten/${p.id}`);
      setAktif(r.data);
      setPesan(r.data.pesan);
      setModel(r.data.model || "SONNET");
    } catch (e) { Swal.fire("Gagal membuka", e.message, "error"); }
  };
  const baru = () => { setAktif(null); setPesan([]); setTeks(""); setLampiran([]); setDaftarHp(false); setTimeout(() => kotak.current?.focus(), 50); };

  const pilihBerkas = (e) => {
    const masuk = [...e.target.files];
    e.target.value = "";
    const besar = masuk.find((f) => f.size > MAKS_MB * 1048576);
    if (besar) return Swal.fire("Berkas terlalu besar", `${besar.name} melebihi ${MAKS_MB} MB.`, "warning");
    const gabung = [...lampiran, ...masuk];
    if (gabung.length > MAKS_LAMPIRAN) Swal.fire("Terlalu banyak lampiran", `Maksimal ${MAKS_LAMPIRAN} berkas per pesan.`, "warning");
    setLampiran(gabung.slice(0, MAKS_LAMPIRAN));
  };

  const kirimPesan = async (isi = teks) => {
    const t = isi.trim();
    if (!t || kirim) return;
    const sementara = { id: `s-${Date.now()}`, peran: "user", isi: t, sementara: true, lampiran: lampiran.map((f) => ({ nama: f.name, mime: f.type, ukuran: f.size })) };
    const sebelum = pesan;
    setPesan([...pesan, sementara]);
    setTeks("");
    const berkasKirim = lampiran;
    setLampiran([]);
    setKirim(true);
    const fd = new FormData();
    fd.append("pesan", t);
    fd.append("model", model);
    if (aktif?.id) fd.append("id_percakapan", aktif.id);
    berkasKirim.forEach((f) => fd.append("lampiran[]", f));
    try {
      const res = await fetch(`${API_URL}/asisten/kirim`, { method: "POST", headers: authHeaders(false), body: fd });
      if (res.status === 401) { window.location.href = "/login"; return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.errors && Object.values(data.errors)[0]?.[0]) || data.message || `Gagal (status ${res.status}).`);
      const [tanya, jawab] = data.pesan;
      setPesan([...sebelum, tanya, { ...jawab, terpotong: data.terpotong }]);
      setAktif((a) => ({ ...(a || {}), ...data.percakapan }));
      setInfo((i) => i && ({
        ...i, kuota: data.kuota,
        data: [data.percakapan, ...i.data.filter((p) => p.id !== data.percakapan.id)].sort((a, b) => Number(b.disematkan) - Number(a.disematkan)),
      }));
    } catch (e) {
      // Pesan dikembalikan ke kotak agar tidak perlu diketik ulang
      setPesan(sebelum);
      setTeks(t);
      setLampiran(berkasKirim);
      Swal.fire("Belum terkirim", e.message, "warning");
    } finally {
      setKirim(false);
    }
  };

  const ubah = async (p, isian, catatan) => {
    try {
      const r = await minta("PUT", `/asisten/${p.id}`, isian);
      setInfo((i) => ({ ...i, data: i.data.map((x) => (x.id === p.id ? { ...x, ...r.data } : x)).sort((a, b) => Number(b.disematkan) - Number(a.disematkan)) }));
      if (aktif?.id === p.id) setAktif((a) => ({ ...a, ...r.data }));
      if (catatan) Swal.fire({ toast: true, position: "top-end", icon: "success", title: catatan, timer: 1200, showConfirmButton: false });
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const gantiNama = async (p) => {
    const { value } = await Swal.fire({ title: "Ganti judul", input: "text", inputValue: p.judul, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      inputValidator: (v) => (!v.trim() ? "Judul tidak boleh kosong." : undefined) });
    if (value) ubah(p, { judul: value.trim() });
  };
  const hapus = async (p) => {
    const ok = await Swal.fire({ title: "Hapus percakapan?", text: p.judul, icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try {
      await minta("DELETE", `/asisten/${p.id}`);
      setInfo((i) => ({ ...i, data: i.data.filter((x) => x.id !== p.id) }));
      if (aktif?.id === p.id) baru();
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  const pengelola = akses.isAdmin || akses.isKepsek;
  const kuota = info?.kuota;
  const habis = kuota && kuota.sisa_usd <= 0;
  const bisaKirim = info?.siap && info?.aktif && !habis;

  const daftar = (
    <div className="d-flex flex-column h-100">
      <button type="button" className="btn btn-primary w-100 mb-2" onClick={baru}><i className="bi bi-plus-lg me-1"></i>Percakapan baru</button>
      <div className="small text-body-secondary mb-1">{info?.data?.length || 0} dari {info?.maks_percakapan || 30} percakapan</div>
      <div className="flex-grow-1 overflow-auto" data-daftar-percakapan>
        {(info?.data || []).map((p) => (
          <div key={p.id} className={`asisten-item d-flex align-items-center gap-1 rounded px-2 py-1 ${aktif?.id === p.id ? "aktif" : ""}`}>
            <button type="button" className="btn btn-link text-start text-truncate flex-grow-1 p-0 text-body text-decoration-none" onClick={() => buka(p)} title={p.judul}>
              {p.disematkan && <i className="bi bi-pin-angle-fill text-warning me-1"></i>}{p.judul}
            </button>
            <div className="dropdown">
              <button type="button" className="btn btn-sm btn-link text-body-secondary p-0" data-bs-toggle="dropdown" aria-label={`Menu ${p.judul}`}><i className="bi bi-three-dots-vertical"></i></button>
              <ul className="dropdown-menu dropdown-menu-end">
                <li><button type="button" className="dropdown-item" onClick={() => ubah(p, { disematkan: !p.disematkan }, p.disematkan ? "Sematan dilepas" : "Disematkan")}>
                  <i className="bi bi-pin-angle me-2"></i>{p.disematkan ? "Lepas sematan" : "Sematkan"}</button></li>
                <li><button type="button" className="dropdown-item" onClick={() => gantiNama(p)}><i className="bi bi-pencil me-2"></i>Ganti judul</button></li>
                <li><button type="button" className="dropdown-item text-danger" onClick={() => hapus(p)}><i className="bi bi-trash me-2"></i>Hapus</button></li>
              </ul>
            </div>
          </div>
        ))}
      </div>
      <div className="small text-body-secondary border-top pt-2 mt-2">
        <i className="bi bi-info-circle me-1"></i>Percakapan yang tidak dibuka ± 1 semester terhapus otomatis, kecuali disematkan.
      </div>
    </div>
  );

  return (
    <div className="container-fluid mt-3 mb-3 asisten-halaman">
      <style>{`
        .asisten-halaman .asisten-tinggi { height: calc(100vh - 190px); min-height: 460px; }
        .asisten-item.aktif, .asisten-item:hover { background: var(--bs-tertiary-bg); }
        .asisten-gelembung-user { max-width: 80%; background: var(--bs-primary-bg-subtle); border-radius: 1rem 1rem .25rem 1rem; padding: .6rem .9rem; }
        .asisten-ikon { display: inline-flex; width: 24px; height: 24px; border-radius: 50%; align-items: center; justify-content: center; background: var(--bs-primary); color: #fff; font-size: .8rem; }
        .asisten-md { line-height: 1.6; overflow-wrap: anywhere; }
        .asisten-md h3, .asisten-md h4, .asisten-md h5, .asisten-md h6 { margin: 1rem 0 .5rem; font-weight: 600; }
        .asisten-md h3 { font-size: 1.15rem; } .asisten-md h4 { font-size: 1.05rem; } .asisten-md h5, .asisten-md h6 { font-size: 1rem; }
        .asisten-md p, .asisten-md ul, .asisten-md ol { margin-bottom: .6rem; }
        .asisten-md .md-kode { background: var(--bs-tertiary-bg); border: 1px solid var(--bs-border-color); border-radius: .4rem; padding: .6rem; white-space: pre-wrap; font-size: .85rem; }
        .asisten-md code { font-size: .875em; }
        .asisten-md .md-kutip { border-left: 3px solid var(--bs-border-color); padding-left: .8rem; color: var(--bs-secondary-color); }
        .asisten-md .md-tabel { width: auto; min-width: 50%; }
        .asisten-kotak textarea { resize: none; max-height: 220px; }
      `}</style>

      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <h1 className="h4 mb-0 me-auto"><i className="bi bi-stars me-2 text-primary"></i>Asisten AI</h1>
        {kuota && <span className={`small ${habis ? "text-danger" : "text-body-secondary"}`} data-kuota>Kuota bulan ini: {usd(kuota.terpakai_usd)} dari {usd(kuota.batas_usd)}</span>}
        {pengelola && (
          <div className="btn-group btn-group-sm" role="group">
            <button type="button" className={`btn btn-outline-primary ${tab === "chat" ? "active" : ""}`} onClick={() => setTab("chat")}>Percakapan</button>
            <button type="button" className={`btn btn-outline-primary ${tab === "pakai" ? "active" : ""}`} onClick={() => setTab("pakai")}>Pemakaian & kuota</button>
          </div>
        )}
      </div>

      {tab === "pakai" && pengelola ? <Pemakaian /> : (
        <>
          {info && !info.siap && <div className="alert alert-warning py-2">API key Claude belum diisi. Admin dapat mengisinya di Pengaturan Sekolah → AI.</div>}
          {info && info.siap && !info.aktif && <div className="alert alert-secondary py-2">Asisten AI sedang dinonaktifkan oleh kepala sekolah atau admin.</div>}
          {habis && <div className="alert alert-danger py-2">Kuota Asisten AI Anda bulan ini sudah habis. Hubungi kepala sekolah atau admin bila perlu tambahan.</div>}

          <div className="row g-3">
            <div className="col-lg-3 d-none d-lg-block"><div className="card"><div className="card-body asisten-tinggi">{daftar}</div></div></div>
            <div className="col-lg-9">
              <div className="card"><div className="card-body d-flex flex-column asisten-tinggi">
                <div className="d-flex align-items-center gap-2 border-bottom pb-2 mb-2">
                  <button type="button" className="btn btn-sm btn-outline-secondary d-lg-none" onClick={() => setDaftarHp(!daftarHp)} aria-label="Daftar percakapan"><i className="bi bi-list"></i></button>
                  <div className="fw-semibold text-truncate me-auto" data-judul-percakapan>{aktif?.judul || "Percakapan baru"}</div>
                </div>
                {daftarHp ? <div className="flex-grow-1 overflow-hidden d-lg-none">{daftar}</div> : (
                  <>
                    <div className="flex-grow-1 overflow-auto px-1" data-area-pesan>
                      {!pesan.length && !kirim && (
                        <div className="text-center text-body-secondary py-4">
                          <i className="bi bi-stars fs-1 text-primary"></i>
                          <p className="mt-2 mb-3">Diskusikan rencana pembelajaran PBPM, minta draf soal atau perangkat ajar, atau lampirkan berkas untuk dibahas.</p>
                          <div className="row g-2 justify-content-center">
                            {CONTOH.map((c) => (
                              <div key={c} className="col-md-6"><button type="button" className="btn btn-outline-secondary btn-sm w-100 h-100 text-start" disabled={!bisaKirim} onClick={() => setTeks(c)}>{c}</button></div>
                            ))}
                          </div>
                        </div>
                      )}
                      {pesan.map((m) => <Pesan key={m.id} m={m} judul={aktif?.judul} bolehTema={pengelola} />)}
                      {kirim && (
                        <div className="d-flex align-items-center gap-2 text-body-secondary small mb-3" data-asisten-menulis>
                          <span className="spinner-grow spinner-grow-sm text-primary"></span>Asisten sedang menulis… {detik} detik
                          {detik > 25 && <span>· pertanyaan panjang atau lampiran besar bisa memakan waktu hingga 2 menit</span>}
                        </div>
                      )}
                      <div ref={bawah}></div>
                    </div>

                    <div className="asisten-kotak border-top pt-2">
                      {!!lampiran.length && (
                        <div className="d-flex flex-wrap gap-1 mb-2">
                          {lampiran.map((f, n) => (
                            <span key={n} className="badge text-bg-light border d-inline-flex align-items-center gap-1 fw-normal">
                              <i className="bi bi-paperclip"></i>{f.name} <span className="text-body-secondary">({ukuran(f.size)})</span>
                              <button type="button" className="btn-close btn-close-sm ms-1" style={{ fontSize: ".6rem" }} aria-label={`Lepas ${f.name}`}
                                onClick={() => setLampiran(lampiran.filter((_, i) => i !== n))}></button>
                            </span>
                          ))}
                        </div>
                      )}
                      <textarea ref={kotak} className="form-control mb-2" rows={3} placeholder="Tulis pesan… (Enter untuk kirim, Shift+Enter untuk baris baru)"
                        value={teks} disabled={!bisaKirim} maxLength={20000} aria-label="Pesan untuk Asisten AI"
                        onChange={(e) => setTeks(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); kirimPesan(); } }} />
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <input ref={berkas} type="file" accept={TERIMA} multiple hidden onChange={pilihBerkas} />
                        <button type="button" className="btn btn-sm btn-outline-secondary" disabled={!bisaKirim || lampiran.length >= MAKS_LAMPIRAN} onClick={() => berkas.current?.click()}
                          title="PDF, gambar, atau teks (txt/md/csv), maks. 3 berkas × 10 MB"><i className="bi bi-paperclip me-1"></i>Lampiran</button>
                        <select className="form-select form-select-sm w-auto" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model" title={MODEL[model].rinci}>
                          {Object.entries(MODEL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                        </select>
                        <span className="small text-body-secondary d-none d-md-inline">{MODEL[model].rinci}</span>
                        <button type="button" className="btn btn-primary btn-sm ms-auto" disabled={!bisaKirim || kirim || !teks.trim()} onClick={() => kirimPesan()}>
                          {kirim ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-send me-1"></i>}Kirim</button>
                      </div>
                      <div className="form-text mt-1"><i className="bi bi-shield-lock me-1"></i>Percakapan hanya bisa dibaca Anda. Asisten boleh membaca data kelas & mapel sesuai hak akses Anda; nama siswa dikirim sebagai Siswa-01, Siswa-02, … dan dikembalikan ke nama asli hanya di layar ini. Jawaban AI tetap perlu Anda periksa.</div>
                      {info?.mcp_saya && (
                        <div className="form-text" data-mcp-saya><i className="bi bi-plug me-1"></i>Anda pengguna MCP SAPrapor (Claude Code / claude.ai). Di sana nama siswa tampil sebagai samaran;{" "}
                          <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={unduhKamus}>unduh kamus samaran</button> untuk mencocokkannya.</div>
                      )}
                    </div>
                  </>
                )}
              </div></div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
