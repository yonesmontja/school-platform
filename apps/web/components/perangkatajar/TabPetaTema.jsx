"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { AI_MODES, STATUS, bacaAiMode, simpanAiMode } from "@/components/banksoal/konstanta";
import { bacaPilihanNotebook, catatanDariUrl, muatCatatanNotebook, pilihanNotebookHtml } from "@/components/pustaka/bahanNotebook";
import { minta } from "@/components/banksoal/api";
import { MenuAksi, aksiHapus } from "@/components/dashboard/menuAksi";
import { hapusDariKartu, tombolKartu } from "@/components/dashboard/aksiKartu";
import { WARNA_CABANG, diagramPeta } from "./jaring";
import { cetakPetaTema, unduhPngPetaTema, unduhWordPetaTema } from "./cetakPetaTema";
import Pengisi from "@/components/dashboard/Pengisi";
import PolaJadwalTema, { CekKeselarasan, FREKUENSI, HARI_SLOT, jpDariSlot, targetJp } from "./PolaJadwalTema";
import KeselarasanNasional from "./KeselarasanNasional";
import PohonSimpul from "./PohonSimpul";
import PenandaStesAset from "@/components/pbpm/PenandaStesAset";
import { MAKS_ANAK, MAKS_LAYER, MAKS_SIMPUL, ambil, layerJaring, pangkasTp, totalSimpul, ubahSimpul } from "./pohonJaring";

const HARI = [["senin", "Senin"], ["selasa", "Selasa"], ["rabu", "Rabu"], ["kamis", "Kamis"], ["jumat", "Jumat"], ["sabtu", "Sabtu"]];
const KOLOM_MINGGU = [
  ["realita", "Realita", "Yang dialami anak"],
  ["imajinasi", "Imajinasi", "Yang dibuat anak"],
  ["makna", "Makna", "Nilai yang ditemukan anak"],
  ["produk", "Produk anak", "Tanpa peringkat"],
];
const idAcak = () => Math.random().toString(36).slice(2, 10);
// Pilihan kedalaman spider web dari AI: layer di bawah tema (cabang = layer 1)
const KEDALAMAN = [[1, "1 layer: cabang saja"], [2, "2 layer: cabang + sub-cabang"], [3, "3 layer: + rincian kegiatan"], [4, "4 layer: + butir (bahan, langkah, pertanyaan)"]];
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const mingguKosong = (ke) => ({ ke, judul: "", realita: "", imajinasi: "", makna: "", produk: "", tp: [] });

/**
 * Bagi TP tiap cabang ke minggu tema secara berurutan (TP ke-k dari n TP cabang → minggu floor(k·M/n)+1), tanpa AI.
 * TP yang sudah ditandai di minggu mana pun dibiarkan; hanya TP cabang yang belum punya minggu yang dibagikan.
 */
export function bagiTpKeMinggu(jaring, minggu) {
  const sudah = new Set(minggu.flatMap((m) => m.tp || []));
  const hasil = minggu.map((m) => ({ ...m, tp: [...(m.tp || [])] }));
  const M = hasil.length;
  (jaring.mapel || []).forEach((c) => {
    const sisa = (c.tp || []).filter((t) => !sudah.has(t));
    sisa.forEach((t, k) => {
      const ke = Math.min(M - 1, Math.floor((k * M) / sisa.length));
      hasil[ke].tp.push(t);
      sudah.add(t);
    });
  });
  return hasil;
}
// Peta tema tidak "disetujui" tetapi ditetapkan kepala sekolah
const statusTema = (s) => (s === "DISETUJUI" ? { ...STATUS.DISETUJUI, label: "Ditetapkan" } : STATUS[s] || STATUS.DRAF);
const bolehSusun = (akses) => akses.isAdmin || akses.isKepsek;

/** Peta Tema / spider web kurikulum PBPM: tema lintas mapel per kelas yang menggerakkan Jadwal; disusun & ditetapkan kepala sekolah, guru melihat. */
export default function TabPetaTema({ referensi, akses, statusAwal, temaAwal }) {
  const [daftar, setDaftar] = useState(null);
  const [status, setStatus] = useState(statusAwal || "");
  const [buka, setBuka] = useState(temaAwal || null);
  const [baru, setBaru] = useState(false);
  const [selaras, setSelaras] = useState(false);
  // Dari Asisten AI / Notebook (Jadikan… → Peta tema): langsung buat peta tema baru dari isi catatan itu
  const [dariCatatan, setDariCatatan] = useState(null);
  const [konversi, setKonversi] = useState(null);
  useEffect(() => {
    const idCatatan = catatanDariUrl();
    if (!idCatatan) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("notebook");
    window.history.replaceState(null, "", url.toString());
    if (bolehSusun(akses)) setDariCatatan(idCatatan);
    else Swal.fire("Disusun kepala sekolah", "Peta tema disusun dan ditetapkan kepala sekolah atau admin. Jawaban sudah tersimpan di notebook Asisten AI (Pustaka Dokumen → Notebook riset).", "info");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const muat = useCallback(() => {
    minta("GET", `/perangkat-ajar/tema${status ? `?status=${status}` : ""}`).then((r) => setDaftar(r.data)).catch((err) => Swal.fire("Gagal memuat", err.message, "error"));
  }, [status]);
  useEffect(() => { muat(); }, [muat]);

  if (buka) return <EditorTema id={buka} referensi={referensi} akses={akses} konversiAwal={konversi} onKembali={() => { setBuka(null); setKonversi(null); muat(); }} />;

  const tetapkan = async (t) => {
    const ok = await Swal.fire({ title: "Tetapkan peta tema ini?", text: "Guru dan wali kelas akan melihatnya; lanjutkan dengan Buat Jadwal di bagian Pola mingguan.", icon: "question", showCancelButton: true, confirmButtonText: "Tetapkan", cancelButtonText: "Batal" });
    if (!ok.isConfirmed) return;
    try { const r = await minta("POST", `/perangkat-ajar/tema/${t.id_peta}/tetapkan`); Swal.fire({ icon: "success", title: r.message, timer: 2500, showConfirmButton: false }); muat(); }
    catch (err) { Swal.fire("Belum bisa", err.message, "warning"); }
  };
  const itemTema = (t) => {
    const bisaUbah = bolehSusun(akses);
    return [
      { label: "Buka", ikon: "bi-box-arrow-up-right", onClick: () => setBuka(t.id_peta) },
      ...(bisaUbah && t.status !== "DISETUJUI" ? [{ label: "Tetapkan", ikon: "bi-patch-check", onClick: () => tetapkan(t) }] : []),
      aksiHapus(() => hapusDariKartu(`/perangkat-ajar/tema/${t.id_peta}`, { judul: "Hapus peta tema ini?", teks: "Sesi tema yang belum dimulai ikut dihapus dari Jadwal.", selesai: muat }), bisaUbah),
    ];
  };

  return (
    <div>
      <div className="alert alert-light border small py-2 mb-3">
        <i className="bi bi-bezier2 me-1 text-primary"></i>
        <b>Peta Tema (spider web)</b> menghubungkan satu tema dari realita anak Papua ke semua mata pelajaran: jaring mata pelajaran dengan
        kalibrasi, jaring konsep, dan peta mingguan <i>Realita → Imajinasi → Makna → Produk anak</i> (kurikulum PBPM). Pola mingguannya
        menjadi <b>jadwal kelas</b>. {bolehSusun(akses) ? "Kepala sekolah menyusun dan menetapkan; admin dapat mengisi atas nama kepala sekolah." : "Peta tema disusun dan ditetapkan kepala sekolah; Anda melihat peta yang sudah ditetapkan dan menerima sesinya di Jadwal."}
      </div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <div className="btn-group btn-group-sm" role="group" aria-label="Saring status peta tema">
          {[["", "Semua"], ["DRAF", "Draf"], ["DISETUJUI", "Ditetapkan"]].map(([k, label]) => (
            <button key={k} className={`btn ${status === k ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setStatus(k)}>{label}</button>
          ))}
        </div>
        <button className={`btn btn-sm ${selaras ? "btn-success" : "btn-outline-success"} ms-auto`} onClick={() => setSelaras((x) => !x)} aria-pressed={selaras}>
          <i className="bi bi-diagram-3 me-1"></i>Keselarasan PBPM ↔ Nasional</button>
        {bolehSusun(akses) && <button className="btn btn-sm btn-primary" onClick={() => setBaru(true)}><i className="bi bi-plus-lg me-1"></i>Peta tema baru</button>}
      </div>
      {selaras && <KeselarasanNasional referensi={referensi} onTutup={() => setSelaras(false)} />}
      {!daftar ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>
        : !daftar.length ? (
          <div className="text-center text-muted py-5"><i className="bi bi-bezier2 fs-1 d-block mb-2"></i>
            {status ? "Tidak ada peta tema dengan status ini." : bolehSusun(akses) ? <>Belum ada peta tema. Tekan <b>Peta tema baru</b>, tulis temanya (mis. <i>Aku dan Sukuku</i>), lalu <b>Susun dengan AI</b>.</> : "Belum ada peta tema yang ditetapkan kepala sekolah."}</div>
        ) : (
          <div className="row g-2">
            {daftar.map((t) => {
              const st = statusTema(t.status);
              return (
                <div key={t.id_peta} className="col-md-6 col-xl-4">
                  <div className="card shadow-sm h-100 kartu-tema" role="button" tabIndex={0} onClick={() => setBuka(t.id_peta)} onKeyDown={tombolKartu(() => setBuka(t.id_peta))}>
                    <div className="card-body py-2">
                      <div className="d-flex gap-2 align-items-start">
                        <div className="me-auto min-w-0">
                          {t.jaring?.kategori && <div className="small text-primary fw-semibold text-uppercase" style={{ letterSpacing: ".06em" }}>{t.jaring.kategori}</div>}
                          <div className="fw-semibold">{t.judul}</div>
                          <div className="small text-muted">{t.kelas?.nama_kelas || "Semua kelas"} · {t.jumlah_minggu} minggu · {t.jumlah_mapel} mapel · {t.jumlah_konsep} konsep · <Pengisi sebaris kosong="" guru={t.pembuat?.name} pengisi={t.penginput?.name} /></div>
                        </div>
                        <MenuAksi label={`Aksi untuk ${t.judul}`} items={itemTema(t)} />
                      </div>
                      <div className="d-flex flex-wrap gap-1 mt-2">
                        <span className={`badge text-bg-${st.warna}`}><i className={`bi ${st.icon} me-1`}></i>{st.label}</span>
                        {t.jadwal_dibuat_pada && <span className="badge text-bg-primary fw-normal"><i className="bi bi-calendar-check me-1"></i>Di Jadwal</span>}
                        {t.sumber === "AI" && <span className="badge text-bg-light border fw-normal"><i className="bi bi-magic me-1"></i>AI</span>}
                        {(t.jaring?.mapel || []).slice(0, 6).map((c, i) => <span key={c.id} className="badge fw-normal" style={{ background: `${WARNA_CABANG[i % WARNA_CABANG.length]}1f`, color: WARNA_CABANG[i % WARNA_CABANG.length] }}>{c.nama}</span>)}
                      </div>
                      {t.status === "REVISI" && t.catatan_revisi && <div className="small text-danger mt-1"><i className="bi bi-chat-left-text me-1"></i>{t.catatan_revisi}</div>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      {baru && <ModalTemaBaru referensi={referensi} onTutup={() => setBaru(false)} onDibuat={(id) => { setBaru(false); setBuka(id); }} />}
      {dariCatatan && <ModalTemaBaru referensi={referensi} idCatatan={dariCatatan} onTutup={() => setDariCatatan(null)}
        onDibuat={(id, k) => { setDariCatatan(null); setKonversi(k); setBuka(id); }} />}
    </div>
  );
}

/**
 * High Level tema (dulu "Kategori pusat"): satu dari master High Level semua mapel. Materi kelas ini nanti memakai
 * High Level yang sama secara otomatis. Kepala sekolah/admin bisa menambah High Level baru langsung dari sini.
 */
function PilihHighLevel({ id, nilai, daftar, bisa, onUbah, onDaftarBaru, saran }) {
  const tambah = async (awal = "") => {
    const r = await Swal.fire({ title: "High Level baru", input: "text", inputValue: awal, inputLabel: "Nama High Level (berlaku untuk semua mapel)", inputAttributes: { maxlength: 150 },
      inputValidator: (v) => (!v?.trim() ? "Tulis nama High Level." : undefined), showCancelButton: true, confirmButtonText: "Tambah", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try {
      const h = await minta("POST", "/perangkat-ajar/tema/high-level", { nama_kategori: r.value.trim() });
      const baru = h.data;
      if (!(daftar || []).some((k) => k.id_kategori === baru.id_kategori)) {
        onDaftarBaru([...(daftar || []), baru].sort((a, b) => a.nama_kategori.localeCompare(b.nama_kategori)));
      }
      onUbah(baru.id_kategori, baru.nama_kategori);
    } catch (err) { Swal.fire("Gagal", err.message, "error"); }
  };
  return (
    <>
      <select id={id} className="form-select form-select-sm" disabled={!bisa} value={nilai || ""}
        onChange={(e) => (e.target.value === "__baru" ? tambah() : onUbah(e.target.value || null))}>
        <option value="">— pilih High Level —</option>
        {(daftar || []).map((k) => <option key={k.id_kategori} value={k.id_kategori}>{k.nama_kategori}</option>)}
        {bisa && <option value="__baru">+ High Level baru…</option>}
      </select>
      {bisa && saran && <button type="button" className="btn btn-link btn-sm p-0 small" onClick={() => tambah(saran)}><i className="bi bi-stars me-1"></i>Saran AI: {saran} (belum ada, tambahkan)</button>}
    </>
  );
}

/**
 * Peta tema baru. Dengan idCatatan (Jadikan… dari Asisten AI / Notebook): isian disarankan dari catatan, lalu setelah
 * dibuat isi catatan langsung diubah apa adanya menjadi spider web (onDibuat(id, {idCatatan, mode})).
 */
function ModalTemaBaru({ referensi, onTutup, onDibuat, idCatatan = null }) {
  const aktif = referensi.periode.find((p) => p.status_aktif === "AKTIF");
  const [f, setF] = useState({ judul: "", id_kelas: "", id_periode: aktif?.id_periode || "", tanggal_mulai: "", jumlah_minggu: 3, id_kategori: "" });
  const [proses, setProses] = useState(false);
  const [highLevel, setHighLevel] = useState([]);
  const [catatan, setCatatan] = useState(null);
  const [mode, setMode] = useState(bacaAiMode());
  useEffect(() => { minta("GET", "/perangkat-ajar/tema/referensi").then((r) => setHighLevel(r.high_level || [])).catch(() => {}); }, []);
  useEffect(() => {
    if (!idCatatan) return;
    minta("GET", `/perangkat-ajar/tema/dari-catatan/${idCatatan}`).then((r) => {
      setCatatan(r.data);
      setF((x) => ({ ...x, judul: r.data.judul || x.judul, id_kelas: r.data.id_kelas || x.id_kelas, jumlah_minggu: r.data.jumlah_minggu || x.jumlah_minggu }));
    }).catch((err) => { Swal.fire("Catatan tidak bisa dibuka", err.message, "error"); onTutup(); });
  }, [idCatatan]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const simpan = async (e) => {
    e.preventDefault();
    setProses(true);
    try {
      const r = await minta("POST", "/perangkat-ajar/tema", { ...f, id_kelas: f.id_kelas || null, tanggal_mulai: f.tanggal_mulai || null, jumlah_minggu: Number(f.jumlah_minggu) || 3, id_kategori: f.id_kategori || null });
      if (idCatatan) simpanAiMode(mode);
      onDibuat(r.data.id_peta, idCatatan ? { idCatatan, mode } : null);
    } catch (err) { Swal.fire("Gagal", err.message, "error"); setProses(false); }
  };
  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label={idCatatan ? "Peta tema baru dari Asisten AI" : "Peta tema baru"} style={{ background: "rgba(15,23,42,.45)" }}>
      <div className="modal-dialog modal-dialog-centered">
        <form className="modal-content" onSubmit={simpan}>
          <div className="modal-header"><h5 className="modal-title"><i className="bi bi-bezier2 me-2"></i>{idCatatan ? "Peta tema baru dari Asisten AI" : "Peta tema baru"}</h5><button type="button" className="btn-close" aria-label="Tutup" onClick={onTutup}></button></div>
          <div className="modal-body row g-2">
            {idCatatan && (
              <div className="col-12">
                <div className="alert alert-info py-2 small mb-1" data-dari-catatan={idCatatan}>
                  <i className="bi bi-stars me-1"></i>{catatan ? <>Isi <b>{catatan.judul_catatan}</b> akan dipindahkan <b>apa adanya</b> menjadi spider web
                    (cabang, layer, konsep, peta mingguan). AI hanya merapikan struktur dan mencocokkan mapel serta TP sekolah; hasilnya
                    Anda periksa dulu sebelum disimpan.</> : <><span className="spinner-border spinner-border-sm me-1"></span>Membaca catatan…</>}
                </div>
                <label className="form-label small fw-semibold mb-0" htmlFor="ptModeAi">Penyedia AI</label>
                <select id="ptModeAi" className="form-select form-select-sm" value={mode} onChange={(e) => setMode(e.target.value)}>
                  {AI_MODES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </div>
            )}
            <div className="col-12">
              <label className="form-label small fw-semibold" htmlFor="ptJudul">Tema</label>
              <input id="ptJudul" className="form-control" required maxLength={200} placeholder="mis. Aku dan Sukuku, Main Bola, Kebun Sagu" value={f.judul} onChange={(e) => set("judul", e.target.value)} autoFocus />
            </div>
            <div className="col-12">
              <label className="form-label small fw-semibold" htmlFor="ptHlBaru">High Level</label>
              <PilihHighLevel id="ptHlBaru" nilai={f.id_kategori} daftar={highLevel} bisa onUbah={(v) => set("id_kategori", v || "")} onDaftarBaru={setHighLevel} />
              <div className="form-text">Pusat spider web; Materi kelas ini nanti otomatis memakai High Level ini.</div>
            </div>
            <div className="col-sm-6">
              <label className="form-label small fw-semibold" htmlFor="ptKelas">Kelas</label>
              <select id="ptKelas" className="form-select" value={f.id_kelas} onChange={(e) => set("id_kelas", e.target.value)}>
                <option value="">— semua kelas —</option>
                {referensi.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}{k.fase ? ` (Fase ${k.fase})` : ""}</option>)}
              </select>
            </div>
            <div className="col-sm-6">
              <label className="form-label small fw-semibold" htmlFor="ptPeriode">Semester</label>
              <select id="ptPeriode" className="form-select" value={f.id_periode} onChange={(e) => set("id_periode", e.target.value)}>
                {referensi.periode.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.semester} {p.tahun_ajaran}</option>)}
              </select>
            </div>
            <div className="col-sm-6">
              <label className="form-label small fw-semibold" htmlFor="ptMulai">Tanggal mulai (opsional)</label>
              <input id="ptMulai" type="date" className="form-control" value={f.tanggal_mulai} onChange={(e) => set("tanggal_mulai", e.target.value)} />
            </div>
            <div className="col-sm-6">
              <label className="form-label small fw-semibold" htmlFor="ptMinggu">Lama (minggu)</label>
              <input id="ptMinggu" type="number" min={1} max={12} className="form-control" value={f.jumlah_minggu} onChange={(e) => set("jumlah_minggu", e.target.value)} />
              {idCatatan && <div className="form-text">Mengikuti jumlah minggu di catatan bila ada.</div>}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-outline-secondary" onClick={onTutup}>Batal</button>
            <button className="btn btn-primary" disabled={proses || (idCatatan && !catatan)}>{proses ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className={`bi ${idCatatan ? "bi-stars" : "bi-plus-lg"} me-1`}></i>}{idCatatan ? "Buat dari catatan" : "Buat peta tema"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const Teks = ({ label, nilai, ubah, bisa, baris = 2, placeholder, id }) => (
  <textarea id={id} className="form-control form-control-sm" rows={baris} aria-label={label} placeholder={placeholder} value={nilai || ""} readOnly={!bisa} onChange={(e) => ubah(e.target.value)} />
);

/** Diagram SVG (dibuat jaring.js: sama persis dengan hasil cetak). Diagram besar bisa dilihat dalam ukuran asli (digulir). */
function Diagram({ svg, label, lebar }) {
  const [asli, setAsli] = useState(false);
  return (
    <div className="position-relative">
      {lebar > 1300 && (
        <button type="button" className="btn btn-sm btn-light border position-absolute top-0 end-0 m-1" style={{ zIndex: 1 }} onClick={() => setAsli((x) => !x)}
          aria-pressed={asli} aria-label={`${asli ? "Muatkan" : "Perbesar"} ${label}`}><i className={`bi ${asli ? "bi-arrows-angle-contract" : "bi-arrows-angle-expand"} me-1`}></i>{asli ? "Muat di layar" : "Ukuran asli"}</button>
      )}
      <div className={`pt-diagram${asli ? " asli" : ""}`} role="figure" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

/** Pilihan tampilan diagram: sampai layer n dan fokus satu cabang (anaknya melingkar di sekeliling cabang itu). */
function OpsiDiagram({ jenis, cabang, nilai, ubah }) {
  const label = jenis === "mapel" ? "mata pelajaran" : "konsep";
  return (
    <div className="pt-diagram-opsi ms-auto fw-normal">
      <select className="form-select form-select-sm w-auto" aria-label={`Tampilkan layer spider web ${label}`} value={nilai.sampai} onChange={(e) => ubah({ ...nilai, sampai: Number(e.target.value) })}>
        {Array.from({ length: MAKS_LAYER }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{n === MAKS_LAYER ? "Semua layer" : `Sampai layer ${n}`}</option>)}
      </select>
      <select className="form-select form-select-sm w-auto" style={{ maxWidth: 200 }} aria-label={`Fokus cabang spider web ${label}`} value={nilai.fokus} onChange={(e) => ubah({ ...nilai, fokus: e.target.value })}>
        <option value="">Semua cabang</option>
        {cabang.map((c) => <option key={c.id} value={c.id}>Fokus: {c.nama || "tanpa nama"}</option>)}
      </select>
    </div>
  );
}

function EditorTema({ id, referensi, akses, onKembali, konversiAwal = null }) {
  const [p, setP] = useState(null);
  const [ref, setRef] = useState(null); // mapel + TP untuk kelas peta ini
  const [kotor, setKotor] = useState(false);
  const [proses, setProses] = useState(null);
  const [pakaiAi, setPakaiAi] = useState(null);
  const [tpTerbuka, setTpTerbuka] = useState(null);
  const [saranHl, setSaranHl] = useState(null); // nama High Level usulan AI yang belum ada di master
  // Tampilan diagram: sampai layer n & fokus satu cabang (tidak mengubah data maupun ekspor)
  const [tampil, setTampil] = useState({ mapel: { sampai: MAKS_LAYER, fokus: "" }, konsep: { sampai: MAKS_LAYER, fokus: "" } });
  // Konversi catatan (dari Peta tema baru dari Asisten AI) dijalankan sekali setelah peta & referensi termuat
  const konversiRef = useRef(null);
  const sudahKonversi = useRef(false);

  const terima = useCallback((d) => { setP(d); setKotor(false); }, []);
  useEffect(() => { minta("GET", `/perangkat-ajar/tema/${id}`).then((r) => terima(r.data)).catch((err) => Swal.fire("Gagal memuat", err.message, "error")); }, [id, terima]);
  useEffect(() => {
    if (!p) return;
    minta("GET", `/perangkat-ajar/tema/referensi${p.id_kelas ? `?id_kelas=${p.id_kelas}` : ""}`).then(setRef).catch(() => setRef({ mapel: [] }));
  }, [p?.id_kelas]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!kotor) return;
    const tahan = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", tahan);
    return () => window.removeEventListener("beforeunload", tahan);
  }, [kotor]);

  useEffect(() => {
    if (!p || !ref || !konversiAwal || sudahKonversi.current) return;
    sudahKonversi.current = true;
    konversiRef.current?.();
  }, [p, ref, konversiAwal]);
  const diagram = useMemo(() => (p ? {
    mapel: diagramPeta(p, { sampai: tampil.mapel.sampai, fokusMapel: tampil.mapel.fokus }).mapel,
    konsep: diagramPeta(p, { sampai: tampil.konsep.sampai, fokusKonsep: tampil.konsep.fokus }).konsep,
  } : null), [p, tampil]);
  if (!p) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat peta tema…</div>;

  const bisa = bolehSusun(akses);
  const st = statusTema(p.status);
  const ubah = (patch) => { setP((x) => ({ ...x, ...patch })); setKotor(true); };
  const ubahJaring = (patch) => ubah({ jaring: { ...p.jaring, ...patch } });
  // TP yang dilepas dari cabang ikut lepas dari simpul di layer bawahnya
  const ubahCabang = (jenis, i, patch) => ubahJaring({ [jenis]: p.jaring[jenis].map((c, j) => (j !== i ? c
    : { ...c, ...patch, ...(jenis === "mapel" && patch.tp ? { anak: pangkasTp(patch.anak ?? c.anak ?? [], patch.tp) } : {}) })) });
  const geser = (jenis, i, arah) => {
    const d = [...p.jaring[jenis]];
    const j = i + arah;
    if (j < 0 || j >= d.length) return;
    [d[i], d[j]] = [d[j], d[i]];
    ubahJaring({ [jenis]: d });
  };
  const hapusCabang = (jenis, i) => ubahJaring({ [jenis]: p.jaring[jenis].filter((_, j) => j !== i) });
  const ubahJumlahMinggu = (n) => {
    const jumlah = Math.max(1, Math.min(12, Number(n) || 1));
    ubah({ jumlah_minggu: jumlah, minggu: Array.from({ length: jumlah }, (_, i) => p.minggu[i] || mingguKosong(i + 1)) });
  };
  const ubahMinggu = (i, k, v) => ubah({ minggu: p.minggu.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  const mapelRef = ref?.mapel || [];
  const tpMapel = (idMapel) => mapelRef.find((m) => m.id_mapel === idMapel)?.tp || [];
  const namaTp = (t) => p.tp_detail?.[t] || mapelRef.flatMap((m) => m.tp).find((x) => x.id_indikator === t)?.deskripsi || t;
  // TP yang tertaut ke cabang spider web: pilihan TP per minggu (pemetaan PBPM ↔ kurikulum nasional)
  const tpCabang = p.jaring.mapel.flatMap((c) => (c.tp || []).map((t) => ({ t, mapel: c.nama })));

  const payload = () => ({
    judul: p.judul, id_kelas: p.id_kelas || null, id_periode: p.id_periode || null, tanggal_mulai: p.tanggal_mulai || null,
    jumlah_minggu: p.jumlah_minggu, pendekatan: p.pendekatan, konteks_lokal: p.konteks_lokal, jaring: p.jaring, minggu: p.minggu, pola: p.pola,
    pola_slot: p.pola_slot, id_kategori: p.id_kategori || null,
  });
  const simpan = async () => {
    if (!p.judul?.trim()) { Swal.fire("Tema kosong", "Tulis tema peta ini dulu.", "info"); return false; }
    if (p.jadwal_dibuat_pada) {
      const ok = await Swal.fire({ title: "Simpan perubahan?", icon: "question", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
        text: `Peta tema ini sudah menjadi jadwal. Bila slot pola, tanggal mulai, atau lama tema berubah, sesi tema yang akan datang di Jadwal ikut menyesuaikan dan dihitung sebagai perubahan (${p.jumlah_perubahan || 0}/${p.batas_perubahan || 3}).` });
      if (!ok.isConfirmed) return false;
    }
    setProses("simpan");
    try {
      const r = await minta("PUT", `/perangkat-ajar/tema/${id}`, { ...payload(), ...(pakaiAi ? { sumber: "AI", ai_mode: pakaiAi } : {}) });
      terima(r.data); setPakaiAi(null);
      if (r.sinkron) Swal.fire({ icon: "success", title: "Peta tema disimpan", text: r.message });
      else Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Peta tema disimpan", showConfirmButton: false, timer: 1500 });
      return true;
    } catch (err) { Swal.fire("Gagal menyimpan", err.message, "error"); return false; }
    finally { setProses(null); }
  };

  const pilihMode = () => `<select id="aiMode" class="form-select mt-3" aria-label="Penyedia AI">${AI_MODES.map((x) => `<option value="${x.value}"${x.value === bacaAiMode() ? " selected" : ""}>${x.label}</option>`).join("")}</select>`;
  const jalankanAi = async (bagian, body, judulTunggu) => {
    simpanAiMode(body.ai_mode);
    setProses("ai");
    Swal.fire({ title: judulTunggu, html: "Biasanya 20–90 detik.", allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
    try {
      const r = await minta("POST", `/perangkat-ajar/tema/${id}/ai`, { bagian, judul: p.judul, jaring: p.jaring, konteks_lokal: p.konteks_lokal, ...body });
      ubah({ jaring: r.jaring, ...(r.minggu ? { minggu: r.minggu } : {}), ...(r.id_kategori ? { id_kategori: r.id_kategori } : {}),
        // Konversi catatan: jumlah minggu & konteks lokal mengikuti catatan
        ...(r.jumlah_minggu ? { jumlah_minggu: r.jumlah_minggu } : {}), ...(r.konteks_lokal && !p.konteks_lokal ? { konteks_lokal: r.konteks_lokal } : {}) });
      setSaranHl(r.kategori_saran || null);
      setPakaiAi(body.ai_mode);
      Swal.fire({ icon: (r.mapel_luar || []).length ? "warning" : "success", title: bagian === "kalibrasi" ? "Kalibrasi siap" : bagian === "catatan" ? "Catatan sudah menjadi peta tema" : "Draf peta tema siap", text: r.message });
    } catch (err) { Swal.fire("AI belum berhasil", err.message, "warning"); }
    finally { setProses(null); }
  };
  const susunAi = async () => {
    const notebook = await muatCatatanNotebook();
    const terpilih = new Set(p.jaring.mapel.map((c) => c.id_mapel).filter(Boolean));
    const r = await Swal.fire({
      title: "Susun peta tema dengan AI",
      width: 640,
      html: `<div class="text-start small">AI menyusun <b>jaring mata pelajaran</b> beserta kalibrasinya, <b>jaring konsep</b>, dan <b>peta mingguan</b> (${p.jumlah_minggu} minggu) untuk tema <b>${p.judul.replace(/</g, "&lt;")}</b>, memakai CP dan TP tiap mapel.`
        + `${p.jaring.mapel.length || p.jaring.konsep.length ? " <b>Jaring (termasuk layer di bawah cabang) & peta mingguan sekarang akan diganti</b> (belum tersimpan sampai Anda menekan Simpan)." : ""}</div>`
        + `<div class="text-start fw-semibold small mt-3 mb-1">Mata pelajaran yang menjadi cabang</div><div class="text-start d-flex flex-wrap gap-2" id="aiMapel">`
        + mapelRef.map((m) => `<label class="form-check-label small border rounded px-2 py-1"><input type="checkbox" class="form-check-input me-1" value="${m.id_mapel}"${terpilih.has(m.id_mapel) ? " checked" : ""}>${m.nama_mapel.replace(/</g, "&lt;")}</label>`).join("")
        + `</div><div id="aiKedalamanWrap" class="text-start mt-3"><label class="small fw-semibold" for="aiKedalaman">Kedalaman spider web</label>`
        + `<select id="aiKedalaman" class="form-select form-select-sm">${KEDALAMAN.map(([n, l]) => `<option value="${n}"${n === 2 ? " selected" : ""}>${l}</option>`).join("")}</select>`
        + `<div class="form-text">Layer di bawah tema yang disusun AI untuk tiap cabang mapel dan konsep. Satu simpul bisa diperdalam lagi nanti.</div></div>`
        + `<textarea id="aiKonteks" class="form-control mt-3" rows="2" placeholder="Konteks lokal (opsional), mis. anak dari suku Dani dan Mee, kampung dekat kebun sagu">${(p.konteks_lokal || "").replace(/</g, "&lt;")}</textarea>`
        + `<textarea id="aiCatatan" class="form-control mt-2" rows="2" placeholder="Catatan untuk AI (opsional), mis. tonjolkan kerja sama dan bahasa ibu"></textarea>${pilihMode()}` + pilihanNotebookHtml(notebook)
        + (notebook.length ? `<div id="aiCaraCatatan" class="text-start small mt-2" style="display:none">`
          + `<label class="form-check"><input class="form-check-input" type="radio" name="aiCara" value="ikuti" checked> <span class="form-check-label"><b>Ikuti isi catatan</b>: spider web, layer, konsep, dan peta mingguan dipindahkan apa adanya (centang mapel di atas diabaikan)</span></label>`
          + `<label class="form-check"><input class="form-check-input" type="radio" name="aiCara" value="bahan"> <span class="form-check-label">Pakai sebagai bahan saja: AI menyusun peta baru dengan catatan sebagai rujukan</span></label></div>` : ""),
      showCancelButton: true, confirmButtonText: "Susun", cancelButtonText: "Batal",
      didOpen: () => {
        const pilih = document.getElementById("aiNotebook"), cara = document.getElementById("aiCaraCatatan");
        if (!pilih || !cara) return;
        // Ikuti isi catatan: kedalaman mengikuti catatan, pilihan kedalaman disembunyikan
        const sesuai = () => {
          cara.style.display = pilih.value ? "" : "none";
          const ikuti = !!pilih.value && document.querySelector("input[name=aiCara]:checked")?.value === "ikuti";
          document.getElementById("aiKedalamanWrap").style.display = ikuti ? "none" : "";
        };
        pilih.addEventListener("change", sesuai);
        cara.addEventListener("change", sesuai);
        sesuai();
      },
      preConfirm: () => {
        const notebookDipilih = bacaPilihanNotebook();
        const ikuti = !!notebookDipilih && document.querySelector("input[name=aiCara]:checked")?.value === "ikuti";
        const mapel = [...document.querySelectorAll("#aiMapel input:checked")].map((x) => x.value);
        if (!ikuti && !mapel.length) { Swal.showValidationMessage("Centang minimal satu mata pelajaran."); return false; }
        return { mapel, ikuti, kedalaman: Number(document.getElementById("aiKedalaman").value), konteks: document.getElementById("aiKonteks").value, catatan: document.getElementById("aiCatatan").value, mode: document.getElementById("aiMode").value, notebook: notebookDipilih };
      },
    });
    if (!r.isConfirmed) return;
    if (r.value.ikuti) {
      if (r.value.konteks !== (p.konteks_lokal || "")) ubah({ konteks_lokal: r.value.konteks });
      jalankanAi("catatan", { ai_mode: r.value.mode, id_catatan_notebook: r.value.notebook }, "AI sedang memindahkan isi catatan…");
      return;
    }
    if (r.value.konteks !== (p.konteks_lokal || "")) ubah({ konteks_lokal: r.value.konteks });
    // Cabang yang dicentang tapi belum ada ikut dikirim agar AI mengisinya
    const nama = Object.fromEntries(mapelRef.map((m) => [m.id_mapel, m.nama_mapel]));
    const jaring = { ...p.jaring, mapel: r.value.mapel.map((idm) => p.jaring.mapel.find((c) => c.id_mapel === idm) || { id: idAcak(), id_mapel: idm, nama: nama[idm], kalibrasi: "", tp: [] }) };
    jalankanAi("semua", { ai_mode: r.value.mode, kedalaman: r.value.kedalaman, mapel: r.value.mapel, catatan: r.value.catatan || null, konteks_lokal: r.value.konteks || null, jaring, id_catatan_notebook: r.value.notebook }, "AI sedang menyusun peta tema…");
  };
  // "Perdalam dengan AI" satu simpul: path [] = cabang itu sendiri (anak mulai layer 2)
  const perdalamAi = async (jenis, i, path) => {
    const c = p.jaring[jenis][i];
    const simpul = path.length ? ambil(c.anak || [], path) : c;
    const nama = path.length ? simpul.label : (jenis === "mapel" ? c.nama : c.label);
    const layer = path.length + 1;
    const sisaLayer = MAKS_LAYER - layer;
    const ada = (simpul.anak || []).length;
    const r = await Swal.fire({
      title: "Perdalam dengan AI",
      width: 560,
      html: `<div class="text-start small">AI menyusun simpul di bawah <b>${esc(nama)}</b> (layer ${layer}) sesuai tema, cabang${jenis === "mapel" ? ", kalibrasi, dan TP cabang" : ""}.`
        + ` Hasilnya belum tersimpan sampai Anda menekan Simpan.</div>`
        + `<div class="text-start small mt-3" id="aiCaraPerdalam">`
        + `<label class="form-check"><input class="form-check-input" type="radio" name="aiCaraP" value="tambah" checked${ada >= MAKS_ANAK ? " disabled" : ""}> <span class="form-check-label"><b>Tambah</b>: lengkapi anak yang sudah ada (${ada}/${MAKS_ANAK})</span></label>`
        + `<label class="form-check"><input class="form-check-input" type="radio" name="aiCaraP" value="ganti"${ada >= MAKS_ANAK ? " checked" : ""}${ada ? "" : " disabled"}> <span class="form-check-label"><b>Ganti</b>: susun ulang anak simpul ini${ada ? ` (${ada} anak lama beserta layer di bawahnya dihapus)` : ""}</span></label></div>`
        + `<div class="text-start mt-2"><label class="small fw-semibold" for="aiKedalamanP">Kedalaman</label><select id="aiKedalamanP" class="form-select form-select-sm">`
        + Array.from({ length: sisaLayer }, (_, k) => `<option value="${k + 1}">${k + 1} layer di bawahnya (sampai layer ${layer + k + 1})</option>`).join("") + `</select></div>`
        + `<textarea id="aiCatatanP" class="form-control mt-2" rows="2" placeholder="Catatan untuk AI (opsional), mis. pakai permainan tradisional"></textarea>${pilihMode()}`,
      showCancelButton: true, confirmButtonText: "Perdalam", cancelButtonText: "Batal",
      preConfirm: () => ({ cara: document.querySelector("input[name=aiCaraP]:checked")?.value || "tambah", kedalaman: Number(document.getElementById("aiKedalamanP").value),
        catatan: document.getElementById("aiCatatanP").value, mode: document.getElementById("aiMode").value }),
    });
    if (!r.isConfirmed) return;
    simpanAiMode(r.value.mode);
    setProses("ai");
    Swal.fire({ title: `AI sedang memperdalam «${nama}»…`, html: "Biasanya 10–40 detik.", allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
    try {
      const h = await minta("POST", `/perangkat-ajar/tema/${id}/perdalam-ai`, { ai_mode: r.value.mode, jaring: p.jaring, pohon: jenis, cabang: c.id, path,
        cara: r.value.cara, kedalaman: r.value.kedalaman, catatan: r.value.catatan || null });
      ubahCabang(jenis, i, { anak: path.length ? ubahSimpul(c.anak || [], path, { anak: h.anak }) : h.anak });
      setPakaiAi(r.value.mode);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: h.message, showConfirmButton: false, timer: 3500 });
    } catch (err) { Swal.fire("AI belum berhasil", err.message, "warning"); }
    finally { setProses(null); }
  };
  konversiRef.current = () => konversiAwal && jalankanAi("catatan", { ai_mode: konversiAwal.mode, id_catatan_notebook: konversiAwal.idCatatan }, "AI sedang memindahkan isi catatan menjadi peta tema…");
  const kalibrasiAi = async () => {
    if (!p.jaring.mapel.length) return Swal.fire("Belum ada cabang", "Tambahkan cabang mata pelajaran dulu, lalu kalibrasi.", "info");
    const r = await Swal.fire({
      title: "Kalibrasi dengan AI",
      html: `<div class="small">AI mengisi isi konkret tiap cabang mata pelajaran (${p.jaring.mapel.length} cabang) sesuai tema, fase, CP, dan TP-nya. Konsep dan peta mingguan tidak diubah.</div>`
        + `<textarea id="aiCatatan" class="form-control mt-3" rows="2" placeholder="Catatan (opsional), mis. Math fokus pengukuran"></textarea>${pilihMode()}`,
      showCancelButton: true, confirmButtonText: "Kalibrasi", cancelButtonText: "Batal",
      preConfirm: () => ({ catatan: document.getElementById("aiCatatan").value, mode: document.getElementById("aiMode").value }),
    });
    if (r.isConfirmed) jalankanAi("kalibrasi", { ai_mode: r.value.mode, catatan: r.value.catatan || null }, "AI sedang mengkalibrasi cabang…");
  };

  const ambilPola = async () => {
    if (kotor && !(await simpan())) return;
    try {
      const r = await minta("GET", `/perangkat-ajar/tema/${id}/pola-jadwal`);
      if (!r.jumlah_sesi) {
        const t = await Swal.fire({
          icon: "info", title: "Jadwal kosong",
          text: `Belum ada sesi di Jadwal kelas ini untuk minggu mulai ${r.minggu_mulai}. Minta rekomendasi pola mingguan dari AI?`,
          showCancelButton: true, confirmButtonText: "Rekomendasikan pola", cancelButtonText: "Nanti",
        });
        if (t.isConfirmed) rekomendasiPola();
        return;
      }
      ubah({ pola: r.data });
      const kosong = HARI.filter(([k]) => k !== "sabtu" && !String(r.data?.[k] || "").trim()).map(([, l]) => l);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${r.jumlah_sesi} sesi diambil dari Jadwal`
        + (kosong.length ? `; ${kosong.join(", ")} masih kosong (bisa diisi Rekomendasi AI)` : ""), showConfirmButton: false, timer: kosong.length ? 4500 : 2000 });
    } catch (err) { Swal.fire("Gagal", err.message, "error"); }
  };

  // Rekomendasi pola mingguan: untuk kelas yang jadwalnya belum disusun / kosong sebagian. Hari yang sudah ada di Jadwal dipertahankan.
  const rekomendasiPola = async () => {
    if (!p.jaring.mapel.length) return Swal.fire("Belum ada cabang", "Tambahkan dulu cabang mata pelajaran di spider web; pola mingguan disusun dari mapel itu.", "info");
    if (kotor && !(await simpan())) return;
    const terisi = HARI.some(([k]) => String(p.pola?.[k] || "").trim());
    const pilihan = [{ value: "LOKAL", label: "Susun otomatis tanpa AI (aturan sederhana)" }, ...AI_MODES];
    const awal = bacaAiMode();
    const r = await Swal.fire({
      title: "Rekomendasi pola mingguan",
      width: 560,
      html: `<div class="small text-start">Disusun dari cabang mapel & kalibrasi spider web, alur Realita → Imajinasi → Makna → Produk, dan pola Jadwal kelas di minggu lain bila ada.`
        + (terisi ? ` <b>Isi pola sekarang akan diganti</b> (kecuali hari yang dipertahankan dari Jadwal).` : "") + `</div>`
        + `<div class="row g-2 mt-2 text-start">`
        + `<div class="col-4"><label class="form-label small mb-0" for="polaMasuk">Jam masuk</label><input id="polaMasuk" type="time" class="form-control form-control-sm" value="07:30"></div>`
        + `<div class="col-4"><label class="form-label small mb-0" for="polaPulang">Jam pulang</label><input id="polaPulang" type="time" class="form-control form-control-sm" value="12:30"></div>`
        + `<div class="col-4"><label class="form-label small mb-0" for="polaJp">Menit per JP</label><input id="polaJp" type="number" min="20" max="60" class="form-control form-control-sm" value="35"></div>`
        + `</div>`
        + `<div class="form-check text-start mt-2"><input class="form-check-input" type="checkbox" id="polaTetap" checked><label class="form-check-label small" for="polaTetap">Pertahankan hari yang sudah ada sesinya di Jadwal</label></div>`
        + `<div class="form-check text-start"><input class="form-check-input" type="checkbox" id="polaSabtu"><label class="form-check-label small" for="polaSabtu">Isi juga hari Sabtu</label></div>`
        + `<textarea id="polaCatatan" class="form-control mt-2" rows="2" placeholder="Catatan (opsional), mis. Jumat pagi senam, Rabu ada PAI di musala"></textarea>`
        + `<select id="polaMode" class="form-select mt-2" aria-label="Cara menyusun">${pilihan.map((x) => `<option value="${x.value}"${x.value === awal ? " selected" : ""}>${x.label}</option>`).join("")}</select>`,
      showCancelButton: true, confirmButtonText: "Susun pola", cancelButtonText: "Batal",
      preConfirm: () => {
        const v = (x) => document.getElementById(x);
        if (v("polaMasuk").value >= v("polaPulang").value) { Swal.showValidationMessage("Jam pulang harus setelah jam masuk."); return false; }
        return { jam_masuk: v("polaMasuk").value, jam_pulang: v("polaPulang").value, menit_jp: Number(v("polaJp").value) || 35,
          pertahankan_jadwal: v("polaTetap").checked, sabtu: v("polaSabtu").checked, catatan: v("polaCatatan").value || null, ai_mode: v("polaMode").value };
      },
    });
    if (!r.isConfirmed) return;
    if (r.value.ai_mode !== "LOKAL") simpanAiMode(r.value.ai_mode);
    setProses("ai");
    Swal.fire({ title: r.value.ai_mode === "LOKAL" ? "Menyusun pola…" : "AI sedang menyusun pola mingguan…", html: r.value.ai_mode === "LOKAL" ? "" : "Biasanya 15–60 detik.", allowOutsideClick: false, showConfirmButton: false, didOpen: () => Swal.showLoading() });
    try {
      const h = await minta("POST", `/perangkat-ajar/tema/${id}/pola-ai`, { ...r.value, judul: p.judul, jaring: p.jaring, minggu: p.minggu });
      ubah({ pola: h.data });
      if (r.value.ai_mode !== "LOKAL") setPakaiAi(r.value.ai_mode);
      const dariJadwal = h.hari_dari_jadwal ? `<div class="small text-muted mt-1">${h.hari_dari_jadwal} hari dipertahankan dari Jadwal.</div>` : "";
      Swal.fire({ icon: "success", title: "Pola mingguan siap", html: `${h.message}${h.alasan ? `<div class="small mt-2 fst-italic">${String(h.alasan).replace(/[<>&]/g, "")}</div>` : ""}${dariJadwal}` });
    } catch (err) { Swal.fire("Belum berhasil", err.message, "warning"); }
    finally { setProses(null); }
  };

  const aksi = async (jalur, konfirmasi, body) => {
    if (kotor && !(await simpan())) return;
    if (konfirmasi) {
      const ok = await Swal.fire({ title: konfirmasi, icon: "question", showCancelButton: true, confirmButtonText: "Ya", cancelButtonText: "Batal" });
      if (!ok.isConfirmed) return;
    }
    setProses(jalur);
    try {
      const r = await minta("POST", `/perangkat-ajar/tema/${id}/${jalur}`, body);
      Swal.fire({ icon: "success", title: r.message, timer: 2500, showConfirmButton: false });
      terima((await minta("GET", `/perangkat-ajar/tema/${id}`)).data);
    } catch (err) { Swal.fire("Belum bisa", err.message, "warning"); }
    finally { setProses(null); }
  };
  const hapus = async () => {
    const ok = await Swal.fire({ title: "Hapus peta tema ini?", text: p.jadwal_dibuat_pada ? "Sesi tema yang belum dimulai ikut dihapus dari Jadwal." : undefined, icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { const r = await minta("DELETE", `/perangkat-ajar/tema/${id}`); Swal.fire({ toast: true, position: "top-end", icon: "success", title: r.message, showConfirmButton: false, timer: 3000 }); onKembali(); } catch (err) { Swal.fire("Gagal", err.message, "error"); }
  };
  const tutup = async () => {
    if (kotor) {
      const ok = await Swal.fire({ title: "Perubahan belum disimpan", text: "Tinggalkan tanpa menyimpan?", icon: "warning", showCancelButton: true, confirmButtonText: "Tinggalkan", cancelButtonText: "Kembali" });
      if (!ok.isConfirmed) return;
    }
    onKembali();
  };
  const ekspor = async (fn) => { try { const hasil = await fn(); if (hasil === false) Swal.fire("Jendela cetak diblokir", "Izinkan pop-up untuk situs ini.", "info"); } catch (err) { Swal.fire("Gagal", err.message, "error"); } };

  return (
    <div className="editor-tema">
      <div className="d-flex flex-wrap align-items-start gap-2 mb-3">
        <button className="btn btn-sm btn-outline-secondary" onClick={tutup} aria-label="Kembali ke daftar peta tema"><i className="bi bi-arrow-left"></i></button>
        <div className="me-auto min-w-0">
          <div className="fw-bold fs-5">{p.jaring.kategori ? <span className="text-primary text-uppercase small me-2" style={{ letterSpacing: ".06em" }}>{p.jaring.kategori}</span> : null}{p.judul || "Tanpa tema"}</div>
          <div className="small text-muted">{p.kelas?.nama_kelas || "Semua kelas"}{p.fase && ` · Fase ${p.fase}`}{p.periode && ` · ${p.periode.semester} ${p.periode.tahun_ajaran}`} · {p.jumlah_minggu} minggu
            {" "}<span className={`badge text-bg-${st.warna} ms-1`}>{st.label}</span>{p.versi > 1 && <span className="badge text-bg-light border ms-1">v{p.versi}</span>}{kotor && <span className="badge text-bg-warning ms-1">belum disimpan</span>}</div>
          <div className="small text-muted mt-1">Kepala sekolah: <Pengisi sebaris kosong="-" guru={p.pembuat?.name} pengisi={p.penginput?.name} />{p.status === "DISETUJUI" && p.disetujui_pada && <> · ditetapkan {new Date(p.disetujui_pada).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</>}</div>
          {p.status === "REVISI" && p.catatan_revisi && <div className="alert alert-danger py-1 px-2 small mt-1 mb-0"><b>Catatan kepala sekolah:</b> {p.catatan_revisi}</div>}
        </div>
        <div className="d-flex flex-wrap gap-1">
          {bisa && <button className="btn btn-sm btn-outline-primary" onClick={susunAi} disabled={!!proses || !ref}><i className="bi bi-stars me-1"></i>Susun dengan AI</button>}
          {bisa && <button className="btn btn-sm btn-outline-primary" onClick={kalibrasiAi} disabled={!!proses || !ref}><i className="bi bi-sliders me-1"></i>Kalibrasi AI</button>}
          {bisa && <button className="btn btn-sm btn-primary" onClick={() => simpan()} disabled={!kotor || !!proses}><i className="bi bi-save me-1"></i>Simpan</button>}
          {bisa && p.status !== "DISETUJUI" && <button className="btn btn-sm btn-success" onClick={() => aksi("tetapkan", "Tetapkan peta tema ini? Guru dan wali kelas akan melihatnya.")} disabled={!!proses}><i className="bi bi-patch-check me-1"></i>Tetapkan</button>}
          <div className="dropdown">
            <button className="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false"><i className="bi bi-download me-1"></i>Ekspor</button>
            <ul className="dropdown-menu dropdown-menu-end">
              <li><button className="dropdown-item" onClick={() => ekspor(() => cetakPetaTema(p, referensi.sekolah))}><i className="bi bi-file-earmark-pdf me-2 text-danger"></i>Cetak / PDF resmi</button></li>
              <li><button className="dropdown-item" onClick={() => ekspor(() => unduhWordPetaTema(p, referensi.sekolah))}><i className="bi bi-file-earmark-word me-2 text-primary"></i>Word</button></li>
              <li><hr className="dropdown-divider" /></li>
              <li><button className="dropdown-item" onClick={() => ekspor(() => unduhPngPetaTema(p, "mapel"))}><i className="bi bi-image me-2"></i>PNG spider web mapel</button></li>
              <li><button className="dropdown-item" onClick={() => ekspor(() => unduhPngPetaTema(p, "konsep"))}><i className="bi bi-image me-2"></i>PNG spider web konsep</button></li>
            </ul>
          </div>
          {bisa && <button className="btn btn-sm btn-outline-danger" onClick={hapus} disabled={!!proses} aria-label="Hapus peta tema"><i className="bi bi-trash"></i></button>}
        </div>
      </div>

      {/* Identitas */}
      <div className="card shadow-sm mb-3">
        <div className="card-header fw-semibold">Identitas tema</div>
        <div className="card-body row g-2">
          <div className="col-md-5">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptTema">Tema</label>
            <input id="ptTema" className="form-control form-control-sm" maxLength={200} readOnly={!bisa} value={p.judul} onChange={(e) => ubah({ judul: e.target.value })} />
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptKategori">High Level</label>
            <PilihHighLevel id="ptKategori" nilai={p.id_kategori} daftar={ref?.high_level} bisa={bisa} saran={saranHl}
              onUbah={(v, namaBaru) => { const k = (ref?.high_level || []).find((x) => x.id_kategori === v); ubah({ id_kategori: v, jaring: { ...p.jaring, kategori: namaBaru || k?.nama_kategori || "" } }); setSaranHl(null); }}
              onDaftarBaru={(d) => setRef((r) => ({ ...r, high_level: d }))} />
            <div className="form-text">Pusat spider web. Materi kelas ini otomatis memakai High Level ini.</div>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptKelasE">Kelas</label>
            <select id="ptKelasE" className="form-select form-select-sm" disabled={!bisa} value={p.id_kelas || ""} onChange={(e) => ubah({ id_kelas: e.target.value || null })}>
              <option value="">— semua —</option>
              {referensi.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptJml">Lama (minggu)</label>
            <input id="ptJml" type="number" min={1} max={12} className="form-control form-control-sm" readOnly={!bisa} value={p.jumlah_minggu} onChange={(e) => ubahJumlahMinggu(e.target.value)} />
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptPeriodeE">Semester</label>
            <select id="ptPeriodeE" className="form-select form-select-sm" disabled={!bisa} value={p.id_periode || ""} onChange={(e) => ubah({ id_periode: e.target.value || null })}>
              {referensi.periode.map((x) => <option key={x.id_periode} value={x.id_periode}>{x.semester} {x.tahun_ajaran}</option>)}
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptMulaiE">Tanggal mulai</label>
            <input id="ptMulaiE" type="date" className="form-control form-control-sm" readOnly={!bisa} value={p.tanggal_mulai || ""} onChange={(e) => ubah({ tanggal_mulai: e.target.value || null })} />
          </div>
          <div className="col-md-6">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptKonteks">Konteks lokal</label>
            <Teks id="ptKonteks" label="Konteks lokal" bisa={bisa} nilai={p.konteks_lokal} ubah={(v) => ubah({ konteks_lokal: v })} placeholder="Suku, kampung, alam, atau kebiasaan anak yang menjadi titik berangkat" />
          </div>
          <div className="col-12">
            <label className="form-label small fw-semibold mb-0" htmlFor="ptPendekatan">Pendekatan</label>
            <Teks id="ptPendekatan" label="Pendekatan" bisa={bisa} nilai={p.pendekatan} ubah={(v) => ubah({ pendekatan: v })} />
          </div>
        </div>
      </div>

      {/* Jaring mapel */}
      <div className="card shadow-sm mb-3">
        <div className="card-header fw-semibold d-flex flex-wrap align-items-center gap-2">
          <i className="bi bi-bezier2 text-primary"></i>Spider web mata pelajaran
          <span className="badge text-bg-light border fw-normal" data-ringkas-jaring="mapel">{p.jaring.mapel.length} cabang · {totalSimpul(p.jaring.mapel)}/{MAKS_SIMPUL} simpul · {layerJaring(p.jaring.mapel)} layer</span>
          <OpsiDiagram jenis="mapel" cabang={p.jaring.mapel.map((c) => ({ id: c.id, nama: c.nama }))} nilai={tampil.mapel} ubah={(v) => setTampil((t) => ({ ...t, mapel: v }))} />
        </div>
        <div className="card-body row g-3">
          <div className={layerJaring(p.jaring.mapel) > 1 ? "col-12" : "col-xl-7"}><Diagram svg={diagram.mapel.svg} lebar={diagram.mapel.lebar} label="Spider web mata pelajaran" /></div>
          <div className={layerJaring(p.jaring.mapel) > 1 ? "col-12" : "col-xl-5"}>
            <div className="pt-cabang-list">
              {p.jaring.mapel.map((c, i) => {
                const warna = WARNA_CABANG[i % WARNA_CABANG.length];
                const pilihan = tpMapel(c.id_mapel);
                return (
                  <div key={c.id} className="pt-cabang" style={{ borderLeftColor: warna }}>
                    <div className="d-flex gap-1 align-items-center mb-1">
                      <select className="form-select form-select-sm fw-semibold" aria-label={`Mata pelajaran cabang ${i + 1}`} disabled={!bisa} value={c.id_mapel || ""}
                        onChange={(e) => ubahCabang("mapel", i, { id_mapel: e.target.value || null, nama: mapelRef.find((m) => m.id_mapel === e.target.value)?.nama_mapel || c.nama, tp: [] })}>
                        {!c.id_mapel && <option value="">{c.nama || "— pilih mapel —"}</option>}
                        {c.id_mapel && !mapelRef.some((m) => m.id_mapel === c.id_mapel) && <option value={c.id_mapel}>{c.nama}</option>}
                        {mapelRef.map((m) => <option key={m.id_mapel} value={m.id_mapel}>{m.nama_mapel}</option>)}
                      </select>
                      {bisa && <>
                        <button type="button" className="btn btn-sm btn-light" aria-label={`Naikkan ${c.nama}`} disabled={i === 0} onClick={() => geser("mapel", i, -1)}><i className="bi bi-arrow-up"></i></button>
                        <button type="button" className="btn btn-sm btn-light" aria-label={`Turunkan ${c.nama}`} disabled={i === p.jaring.mapel.length - 1} onClick={() => geser("mapel", i, 1)}><i className="bi bi-arrow-down"></i></button>
                        <button type="button" className="btn btn-sm btn-light text-danger" aria-label={`Hapus cabang ${c.nama}`} onClick={() => hapusCabang("mapel", i)}><i className="bi bi-x-lg"></i></button>
                      </>}
                    </div>
                    <Teks label={`Kalibrasi ${c.nama}`} bisa={bisa} nilai={c.kalibrasi} ubah={(v) => ubahCabang("mapel", i, { kalibrasi: v })} placeholder="Isi konkret mapel ini untuk tema, mis. hitung skor & ukuran lapangan" />
                    {/* Penanda PBPM cabang: materi mapel ini di kelas ini mewarisinya selama belum ditandai sendiri */}
                    <div className="mt-1" data-penanda-cabang={c.id_mapel || c.id}>
                      <PenandaStesAset id={`cabang-${c.id}`} ringkas disabled={!bisa} stes={c.stes || []} aset={c.aset || []}
                        onChange={({ stes, aset }) => ubahCabang("mapel", i, { stes, aset })} />
                    </div>
                    {c.id_mapel && (
                      <div className="d-flex flex-wrap gap-2 align-items-center mt-1 small pt-param" data-param={c.id_mapel}>
                        <label className="d-flex align-items-center gap-1 mb-0">JP/minggu
                          <input type="number" min={0} max={40} className="form-control form-control-sm" style={{ width: 64 }} aria-label={`JP per minggu ${c.nama}`} readOnly={!bisa} value={c.jp_minggu || 0} onChange={(e) => ubahCabang("mapel", i, { jp_minggu: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })} />
                        </label>
                        <select className="form-select form-select-sm w-auto" aria-label={`Frekuensi ${c.nama}`} disabled={!bisa} value={c.frekuensi || "PILIH"} onChange={(e) => ubahCabang("mapel", i, { frekuensi: e.target.value })}>
                          {FREKUENSI.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        {(c.frekuensi || "PILIH") !== "HARIAN" && (
                          <span className="d-inline-flex flex-wrap gap-2" role="group" aria-label={`Hari ${c.nama}`}>
                            {HARI_SLOT.map(([h, l]) => {
                              const on = (c.hari || []).includes(h);
                              return <label key={h} className="form-check form-check-inline mb-0 me-0"><input type="checkbox" className="form-check-input" disabled={!bisa} checked={on} aria-label={`${c.nama} hari ${l}`}
                                onChange={() => ubahCabang("mapel", i, { hari: on ? c.hari.filter((x) => x !== h) : [...(c.hari || []), h].sort() })} /><span className="form-check-label">{l.slice(0, 3)}</span></label>;
                            })}
                          </span>
                        )}
                        {(() => { const t = targetJp(c); const ada = jpDariSlot(p.pola_slot)[c.id_mapel] || 0; return t ? <span className={`badge fw-normal ${Math.abs(t - ada) < 0.5 ? "text-bg-light border" : "text-bg-warning"}`}>pola {ada} JP</span> : null; })()}
                      </div>
                    )}
                    <div className="d-flex flex-wrap gap-1 align-items-center mt-1">
                      {(c.tp || []).map((t) => (
                        <span key={t} className="badge text-bg-light border fw-normal text-wrap text-start pt-tp">{namaTp(t)}
                          {bisa && <button type="button" className="btn-close ms-1" style={{ fontSize: ".5rem" }} aria-label="Lepas TP" onClick={() => ubahCabang("mapel", i, { tp: c.tp.filter((x) => x !== t) })}></button>}</span>
                      ))}
                      {bisa && c.id_mapel && <button type="button" className="btn btn-sm btn-link p-0 small" onClick={() => setTpTerbuka(tpTerbuka === c.id ? null : c.id)}><i className="bi bi-link-45deg"></i> Tautkan TP</button>}
                    </div>
                    {tpTerbuka === c.id && (
                      <div className="border rounded p-2 mt-1 bg-body-tertiary pt-tp-pilih">
                        {!pilihan.length ? <div className="small text-muted">Belum ada TP untuk {c.nama} di kelas ini.</div>
                          : pilihan.map((t) => {
                            const on = (c.tp || []).includes(t.id_indikator);
                            return (
                              <label key={t.id_indikator} className="form-check small mb-1">
                                <input type="checkbox" className="form-check-input" checked={on} onChange={() => ubahCabang("mapel", i, { tp: on ? c.tp.filter((x) => x !== t.id_indikator) : [...(c.tp || []), t.id_indikator] })} />
                                <span className="form-check-label">{t.deskripsi} <span className="text-muted">· {t.nama_materi}</span></span>
                              </label>
                            );
                          })}
                      </div>
                    )}
                    <PohonSimpul anak={c.anak || []} bisa={bisa} warna={warna} namaCabang={c.nama} total={totalSimpul(p.jaring.mapel)}
                      tpCabang={c.tp || []} namaTp={namaTp} ubah={(anak) => ubahCabang("mapel", i, { anak })}
                      perdalam={proses ? null : (path) => perdalamAi("mapel", i, path)} />
                  </div>
                );
              })}
              {bisa && p.jaring.mapel.length < 12 && (
                <button type="button" className="btn btn-sm btn-outline-primary w-100" disabled={!ref}
                  onClick={() => { const sisa = mapelRef.find((m) => !p.jaring.mapel.some((c) => c.id_mapel === m.id_mapel)); ubahJaring({ mapel: [...p.jaring.mapel, { id: idAcak(), id_mapel: sisa?.id_mapel || null, nama: sisa?.nama_mapel || "Mata pelajaran", kalibrasi: "", tp: [], anak: [] }] }); }}>
                  <i className="bi bi-plus-lg me-1"></i>Tambah cabang mata pelajaran
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Jaring konsep */}
      <div className="card shadow-sm mb-3">
        <div className="card-header fw-semibold d-flex flex-wrap align-items-center gap-2">
          <i className="bi bi-diagram-2 text-primary"></i>Spider web konsep
          <span className="badge text-bg-light border fw-normal" data-ringkas-jaring="konsep">{p.jaring.konsep.length} konsep · {totalSimpul(p.jaring.konsep)}/{MAKS_SIMPUL} simpul · {layerJaring(p.jaring.konsep)} layer</span>
          <OpsiDiagram jenis="konsep" cabang={p.jaring.konsep.map((c) => ({ id: c.id, nama: c.label }))} nilai={tampil.konsep} ubah={(v) => setTampil((t) => ({ ...t, konsep: v }))} />
        </div>
        <div className="card-body row g-3">
          <div className={layerJaring(p.jaring.konsep) > 1 ? "col-12" : "col-xl-7"}><Diagram svg={diagram.konsep.svg} lebar={diagram.konsep.lebar} label="Spider web konsep" /></div>
          <div className={layerJaring(p.jaring.konsep) > 1 ? "col-12" : "col-xl-5"}>
            <div className="pt-cabang-list">
              {p.jaring.konsep.map((c, i) => (
                <div key={c.id} className="pt-cabang" style={{ borderLeftColor: WARNA_CABANG[i % WARNA_CABANG.length] }}>
                  <div className="d-flex gap-1 align-items-center mb-1">
                    <input className="form-control form-control-sm fw-semibold" maxLength={60} aria-label={`Konsep ${i + 1}`} placeholder="Nama konsep, mis. Aturan Permainan" readOnly={!bisa} value={c.label} onChange={(e) => ubahCabang("konsep", i, { label: e.target.value })} />
                    {bisa && <>
                      <button type="button" className="btn btn-sm btn-light" aria-label={`Naikkan konsep ${c.label}`} disabled={i === 0} onClick={() => geser("konsep", i, -1)}><i className="bi bi-arrow-up"></i></button>
                      <button type="button" className="btn btn-sm btn-light" aria-label={`Turunkan konsep ${c.label}`} disabled={i === p.jaring.konsep.length - 1} onClick={() => geser("konsep", i, 1)}><i className="bi bi-arrow-down"></i></button>
                      <button type="button" className="btn btn-sm btn-light text-danger" aria-label={`Hapus konsep ${c.label}`} onClick={() => hapusCabang("konsep", i)}><i className="bi bi-x-lg"></i></button>
                    </>}
                  </div>
                  <Teks label={`Rincian ${c.label}`} bisa={bisa} nilai={c.detail} ubah={(v) => ubahCabang("konsep", i, { detail: v })} placeholder="Rincian, mis. jumlah pemain, waktu, wasit, skor" />
                  <PohonSimpul anak={c.anak || []} bisa={bisa} warna={WARNA_CABANG[i % WARNA_CABANG.length]} namaCabang={c.label || `konsep ${i + 1}`}
                    total={totalSimpul(p.jaring.konsep)} ubah={(anak) => ubahCabang("konsep", i, { anak })}
                    perdalam={proses || !c.label ? null : (path) => perdalamAi("konsep", i, path)} />
                </div>
              ))}
              {bisa && p.jaring.konsep.length < 12 && (
                <button type="button" className="btn btn-sm btn-outline-primary w-100" onClick={() => ubahJaring({ konsep: [...p.jaring.konsep, { id: idAcak(), label: "", detail: "", anak: [] }] })}>
                  <i className="bi bi-plus-lg me-1"></i>Tambah konsep
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Peta mingguan */}
      <div className="card shadow-sm mb-3">
        <div className="card-header fw-semibold d-flex flex-wrap align-items-center gap-2">
          <span className="me-auto"><i className="bi bi-calendar-week me-1 text-primary"></i>Peta mingguan: Realita → Imajinasi → Makna → Produk anak</span>
          {bisa && tpCabang.length > 0 && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => ubah({ minggu: bagiTpKeMinggu(p.jaring, p.minggu) })}
            title="TP cabang yang belum punya minggu dibagikan berurutan ke minggu tema"><i className="bi bi-distribute-horizontal me-1"></i>Bagi TP ke minggu</button>}
        </div>
        <div className="card-body">
          <div className="table-responsive">
            <table className="table table-sm align-top pt-minggu mb-0">
              <thead><tr><th style={{ minWidth: 150 }}>Minggu</th>{KOLOM_MINGGU.map(([k, l, b]) => <th key={k} style={{ minWidth: 190 }}>{l}<div className="small fw-normal text-muted">{b}</div></th>)}
                <th style={{ minWidth: 220 }}>TP/IKTP dicapai<div className="small fw-normal text-muted">Kurikulum nasional (pelaporan)</div></th></tr></thead>
              <tbody>
                {p.minggu.map((m, i) => (
                  <tr key={m.ke}>
                    <td><div className="small fw-semibold mb-1">Minggu {m.ke}</div><input className="form-control form-control-sm" maxLength={80} aria-label={`Judul minggu ${m.ke}`} placeholder="mis. Aku" readOnly={!bisa} value={m.judul} onChange={(e) => ubahMinggu(i, "judul", e.target.value)} /></td>
                    {KOLOM_MINGGU.map(([k, l]) => <td key={k}><Teks label={`${l} minggu ${m.ke}`} bisa={bisa} baris={3} nilai={m[k]} ubah={(v) => ubahMinggu(i, k, v)} /></td>)}
                    <td data-tp-minggu={m.ke}>
                      <div className="d-flex flex-wrap gap-1">
                        {(m.tp || []).map((t) => (
                          <span key={t} className="badge text-bg-light border fw-normal text-wrap text-start">{namaTp(t)}
                            {bisa && <button type="button" className="btn-close ms-1" style={{ fontSize: ".5rem" }} aria-label="Lepas TP dari minggu" onClick={() => ubahMinggu(i, "tp", m.tp.filter((x) => x !== t))}></button>}</span>
                        ))}
                        {!(m.tp || []).length && <span className="small text-muted">{tpCabang.length ? "Belum ada TP" : "Tautkan TP ke cabang mapel dulu"}</span>}
                      </div>
                      {bisa && tpCabang.length > 0 && (
                        <select className="form-select form-select-sm mt-1" aria-label={`Tambah TP minggu ${m.ke}`} value="" onChange={(e) => e.target.value && ubahMinggu(i, "tp", [...(m.tp || []), e.target.value])}>
                          <option value="">+ Tambah TP…</option>
                          {tpCabang.filter(({ t }) => !(m.tp || []).includes(t)).map(({ t, mapel }) => <option key={t} value={t}>{mapel}: {namaTp(t).slice(0, 90)}</option>)}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pola mingguan → Jadwal */}
      <PolaJadwalTema id={id} p={p} ubah={ubah} bisa={bisa} kotor={kotor} simpan={simpan} proses={proses} setProses={setProses} terima={terima}
        rekomendasiPola={rekomendasiPola} ambilPola={ambilPola} Teks={Teks} HARI={HARI} />
      <CekKeselarasan id={id} kotor={kotor && bisa} simpan={simpan} />
    </div>
  );
}
