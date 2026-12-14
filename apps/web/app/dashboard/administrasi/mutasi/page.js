"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAkses } from "@/app/lib/akses";
import { minta } from "@/components/banksoal/api";
import { mintaDenganPin } from "@/components/tte/denganPin";
import FormMutasi, { Kelengkapan, NAMA_BERKAS_STATUS, WARNA_BERKAS, WARNA_STATUS } from "@/components/mutasi/FormMutasi";
import { cetakSuratOrtu } from "@/components/mutasi/cetakMutasi";
import { cetakSurat } from "../surat/cetak";
import { gagal, gantiTabUrl, kirimForm, lihatBerkas, mintaAlasan, rp, tgl, toast, useTerbaru, yakin } from "../bantu";

const SARING = [["BERJALAN", "Berjalan"], ["DIAJUKAN", "Perlu diperiksa"], ["DIVERIFIKASI", "Menunggu persetujuan"], ["DISETUJUI", "Menunggu Dapodik"], ["SELESAI", "Selesai"], ["", "Semua"]];

/**
 * Mutasi Siswa (roadmap baris 41): Tahap A mutasi keluar dari pengajuan orang tua sampai Dapodik; Tahap B mutasi masuk
 * (siswa pindahan) diproses di SPMB jalur Pindahan dan ringkasannya tampil di tab Mutasi masuk.
 */
export default function MutasiPage() {
  const akses = useAkses();
  const [pil, setPil] = useState(null);
  const [galat, setGalat] = useState("");
  const [tab, setTab] = useState("pengajuan");
  const muatPilihan = useCallback(() => minta("GET", "/administrasi/mutasi/pilihan").then((r) => setPil(r.data)).catch((e) => setGalat(e.message)), []);
  useEffect(() => {
    muatPilihan();
    const t = new URLSearchParams(window.location.search).get("tab");
    if (["pengaturan", "masuk"].includes(t)) setTab(t);
  }, [muatPilihan]);

  if (galat) return <div className="container-fluid py-3"><div className="alert alert-warning">{galat}</div></div>;
  if (!pil) return <div className="container-fluid py-3 text-muted">Memuat…</div>;
  const bolehAtur = akses.isAdmin || akses.role === "kepsek";
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1300 }} data-mutasi>
      <div className="small text-muted"><Link href="/dashboard/administrasi">Administrasi Sekolah</Link></div>
      <h3 className="fw-bold mb-1"><i className="bi bi-arrow-left-right text-primary me-2"></i>Mutasi Siswa</h3>
      <p className="text-muted small mb-3">
        Mutasi keluar: orang tua mengajukan dari portal atau lewat tata usaha → berkas diperiksa → kepala sekolah menyetujui dan Surat Persetujuan Mutasi terbit
        → siswa dikeluarkan di Dapodik dan Surat Keterangan Mutasi diunggah → selesai. Mutasi masuk: orang tua mendaftar di SPMB jalur Pindahan → berkas diverifikasi
        → kepala sekolah menyetujui → data ditarik dari Dapodik → menjadi siswa.
      </p>
      <ul className="nav nav-pills gap-1 mb-3" role="tablist">
        {[["pengajuan", "Mutasi keluar", "bi-box-arrow-right"], ["masuk", "Mutasi masuk", "bi-box-arrow-in-left"], ...(bolehAtur ? [["pengaturan", "Pengaturan", "bi-gear"]] : [])].map(([id, n, ikon]) => (
          <li key={id} className="nav-item"><button type="button" role="tab" aria-selected={tab === id} className={`nav-link ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); gantiTabUrl(id); }}>
            <i className={`bi ${ikon} me-1`}></i>{n}</button></li>
        ))}
      </ul>
      {tab === "pengajuan" && <Pengajuan pil={pil} segarkanPilihan={muatPilihan} />}
      {tab === "masuk" && <MutasiMasuk />}
      {tab === "pengaturan" && bolehAtur && <Pengaturan pil={pil} onSimpan={muatPilihan} />}
    </div>
  );
}

/** Mutasi masuk: siswa pindahan dari SPMB jalur Pindahan (diproses di menu SPMB). */
function MutasiMasuk() {
  const [d, setD] = useState(null);
  useEffect(() => { minta("GET", "/administrasi/mutasi/masuk").then((r) => setD(r.data)).catch((e) => { gagal(e); setD({ daftar: [] }); }); }, []);
  if (!d) return <div className="text-muted small">Memuat…</div>;
  return (
    <div data-mutasi-masuk>
      <div className="alert alert-light border small">
        Siswa pindahan mendaftar lewat <a href="/spmb" target="_blank" rel="noopener">halaman SPMB</a> pada gelombang jalur <b>Pindahan</b>. Verifikasi berkas, persetujuan
        kepala sekolah (Surat Persetujuan Mutasi Siswa), dan Tarik Data PD Mutasi Dapodik dikerjakan di menu {d.boleh_spmb ? <Link href="/dashboard/administrasi/spmb?jalur=PINDAHAN">SPMB</Link> : "SPMB"}.
        {!d.ada_gelombang && <> Belum ada gelombang pindahan yang dibuka{d.boleh_spmb ? ": buat di SPMB → Gelombang baru → Jalur Pindahan." : "."}</>}
      </div>
      {!d.daftar.length ? <div className="text-center text-muted py-4 border rounded">Belum ada siswa pindahan.</div> : (
        <div className="table-responsive"><table className="table table-sm align-middle">
          <thead><tr><th>Nama</th><th>Sekolah asal</th><th>Didaftarkan</th><th>Surat persetujuan</th><th>Status</th></tr></thead>
          <tbody>{d.daftar.map((p) => (
            <tr key={p.id} data-baris-masuk={p.nama_siswa}>
              <td><div className="fw-semibold">{p.nama_siswa}</div><div className="small text-muted">{p.nomor_daftar}{p.nisn ? ` · NISN ${p.nisn}` : ""}</div></td>
              <td className="small">{p.sekolah_asal}<div className="text-muted">{[p.kelas_asal, p.kabupaten_asal].filter(Boolean).join(" · ")}</div></td>
              <td className="small">{tgl(p.dibuat)}</td>
              <td className="small">{p.nomor_surat || "-"}</td>
              <td><span className={`badge text-bg-${{ SELESAI: "success", DITERIMA: "primary", TIDAK_DITERIMA: "danger", PERLU_PERBAIKAN: "warning" }[p.status] || "secondary"} fw-normal`}>{p.nama_status}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Pengajuan({ pil, segarkanPilihan }) {
  const [status, setStatus] = useState("BERJALAN");
  const [q, setQ] = useState("");
  const [daftar, setDaftar] = useState(null);
  const [pilih, setPilih] = useState(null);
  const [baru, setBaru] = useState(false);
  const terbaru = useTerbaru();
  const atas = useRef(null);

  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    if (u.has("status")) setStatus(u.get("status"));
    if (u.get("id")) setPilih(Number(u.get("id")));
  }, []);
  const muat = useCallback(() => {
    const p = new URLSearchParams({ ...(status ? { status } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
    terbaru(minta("GET", `/administrasi/mutasi?${p}`)).then((r) => setDaftar(r.data)).catch(gagal);
  }, [status, q, terbaru]);
  useEffect(() => { const t = setTimeout(muat, 250); return () => clearTimeout(t); }, [muat]);
  const berubah = () => { muat(); segarkanPilihan(); };
  const buka = (id) => { setPilih(id); setTimeout(() => atas.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  return (
    <>
      <div ref={atas} />
      {pilih && <Rincian id={pilih} pil={pil} onTutup={() => setPilih(null)} onBerubah={berubah} onHapus={() => { setPilih(null); berubah(); }} />}
      {baru && <AjukanStaf pil={pil} onBatal={() => setBaru(false)} onSelesai={(m) => { setBaru(false); berubah(); buka(m.id); }} />}
      <div className="card shadow-sm border-0"><div className="card-body">
        <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
          <div className="btn-group btn-group-sm flex-wrap" role="group" aria-label="Saring status">
            {SARING.map(([k, n]) => (
              <button key={k || "semua"} type="button" className={`btn ${status === k ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setStatus(k)}>
                {n}{k && k !== "BERJALAN" && pil.jumlah?.[k] ? <span className="badge text-bg-light ms-1">{pil.jumlah[k]}</span> : null}
              </button>
            ))}
          </div>
          <input className="form-control form-control-sm ms-auto" style={{ maxWidth: 240 }} placeholder="Cari nama, nomor, sekolah tujuan" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari pengajuan" />
          {pil.boleh.kelola && !baru && <button type="button" className="btn btn-sm btn-success" onClick={() => setBaru(true)} data-ajukan-staf><i className="bi bi-plus-lg me-1"></i>Ajukan atas nama orang tua</button>}
        </div>
        {!daftar ? <div className="text-muted small">Memuat…</div> : !daftar.length ? <div className="text-muted small py-3 text-center">Tidak ada pengajuan.</div> : (
          <div className="table-responsive"><table className="table table-sm table-hover align-middle mb-0">
            <thead><tr><th>Nomor</th><th>Siswa</th><th>Sekolah tujuan</th><th>Status</th><th>Diajukan</th></tr></thead>
            <tbody>{daftar.map((m) => (
              <tr key={m.id} role="button" onClick={() => buka(m.id)} className={pilih === m.id ? "table-active" : ""} data-baris-mutasi={m.nama_siswa}>
                <td className="small text-nowrap">{m.nomor}</td>
                <td>{m.nama_siswa}<div className="small text-muted">{m.nama_kelas || "-"}</div></td>
                <td>{m.sekolah_tujuan}<div className="small text-muted">{[m.kabupaten_tujuan, m.provinsi_tujuan].filter(Boolean).join(", ")}</div></td>
                <td><span className={`badge text-bg-${WARNA_STATUS[m.status]}`}>{m.nama_status}</span></td>
                <td className="small text-nowrap">{tgl(m.diajukan_pada)}<div className="text-muted">{m.sumber === "PORTAL" ? "dari portal" : `oleh ${m.nama_pengaju || "TU"}`}</div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div></div>
    </>
  );
}

function AjukanStaf({ pil, onBatal, onSelesai }) {
  const [q, setQ] = useState("");
  const [hasil, setHasil] = useState([]);
  const [siswa, setSiswa] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setHasil([]); return; }
    const t = setTimeout(() => minta("GET", `/administrasi/mutasi/siswa?q=${encodeURIComponent(q.trim())}`).then((r) => setHasil(r.data)).catch(gagal), 300);
    return () => clearTimeout(t);
  }, [q]);
  const kirim = async (isi) => {
    setSibuk(true);
    try { const r = await minta("POST", "/administrasi/mutasi", { ...isi, id_siswa: siswa.id_siswa }); toast(r.message); onSelesai(r.data); } catch (e) { gagal(e); } finally { setSibuk(false); }
  };
  return (
    <div className="card shadow-sm border-success mb-3" data-form-ajukan-staf><div className="card-body">
      <div className="d-flex align-items-center mb-2"><h5 className="h6 fw-bold mb-0 me-auto">Ajukan mutasi atas nama orang tua</h5>
        <button type="button" className="btn-close" aria-label="Tutup" onClick={onBatal}></button></div>
      {!siswa ? (
        <>
          <label className="form-label small mb-1" htmlFor="mtCari">Cari siswa aktif</label>
          <input id="mtCari" className="form-control form-control-sm mb-2" placeholder="Ketik minimal 2 huruf nama siswa" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="list-group">{hasil.map((s) => (
            <button key={s.id_siswa} type="button" className="list-group-item list-group-item-action small" disabled={!!s.berjalan} onClick={() => setSiswa(s)} data-pilih-siswa={s.nama_siswa}>
              <b>{s.nama_siswa}</b> · {s.nama_kelas || "-"}{s.berjalan ? <span className="text-danger"> · sudah ada pengajuan {s.berjalan}</span> : ""}
            </button>
          ))}</div>
        </>
      ) : (
        <>
          <div className="small mb-2">Siswa: <b>{siswa.nama_siswa}</b> ({siswa.nama_kelas || "-"}) <button type="button" className="btn btn-link btn-sm p-0 ms-2" onClick={() => setSiswa(null)}>ganti</button></div>
          <FormMutasi awal={{ nama_pemohon: siswa.nama_pemohon, alamat_pemohon: siswa.alamat_pemohon }} hubungan={pil.hubungan} onKirim={kirim} onBatal={onBatal} sibuk={sibuk} tombol="Simpan pengajuan" idAwalan="smt" />
        </>
      )}
    </div></div>
  );
}

function Rincian({ id, pil, onTutup, onBerubah, onHapus }) {
  const [m, setM] = useState(null);
  const [ubah, setUbah] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const muat = useCallback(() => minta("GET", `/administrasi/mutasi/${id}`).then((r) => setM(r.data)).catch(gagal), [id]);
  useEffect(() => { setM(null); setUbah(false); muat(); }, [muat]);
  if (!m) return <div className="card shadow-sm border-primary mb-3"><div className="card-body text-muted small">Memuat pengajuan…</div></div>;

  const kelola = pil.boleh.kelola;
  const jalan = async (janji) => {
    setSibuk(true);
    try { const r = await janji; if (!r) return; toast(r.message); if (r.data) setM(r.data); setUbah(false); onBerubah(); } catch (e) { gagal(e); } finally { setSibuk(false); }
  };
  const awal = ["DIAJUKAN", "PERLU_PERBAIKAN"].includes(m.status);
  const berjalan = ["DIAJUKAN", "PERLU_PERBAIKAN", "DIVERIFIKASI", "DISETUJUI"].includes(m.status);
  const nama = Object.fromEntries(pil.berkas.map((b) => [b.kode, b.nama]));
  const perbaikan = async () => {
    const c = await mintaAlasan("Kembalikan ke orang tua untuk diperbaiki", { label: "Yang perlu diperbaiki", tombol: "Kembalikan" });
    if (c) jalan(minta("POST", `/administrasi/mutasi/${id}/perbaikan`, { catatan: c }));
  };
  const periksa = async (b, status) => {
    const catatan = status === "DITOLAK" ? await mintaAlasan(`Tolak ${b.nama_jenis}?`, { label: "Alasan", tombol: "Tolak berkas" }) : null;
    if (status === "DITOLAK" && !catatan) return;
    jalan(minta("POST", `/administrasi/mutasi/berkas/${b.id}/periksa`, { status, catatan }));
  };
  const unggah = async (e) => {
    e.preventDefault();
    const el = e.currentTarget;
    const berkas = el.querySelector("input[type=file]").files[0];
    if (!berkas) return gagal(new Error("Pilih berkas."));
    await jalan(kirimForm(`/administrasi/mutasi/${id}/berkas`, { jenis: el.querySelector("select").value, berkas }));
    el.reset();
  };
  const setujui = () => jalan(mintaDenganPin("POST", `/administrasi/mutasi/${id}/setujui`, {},
    { judul: "Setujui mutasi", keterangan: "Surat Persetujuan Mutasi terbit dengan nomor dan ditandatangani secara elektronik dengan stempel sekolah." }));
  const tolak = async () => { const a = await mintaAlasan("Tolak pengajuan mutasi?", { tombol: "Tolak" }); if (a) jalan(minta("POST", `/administrasi/mutasi/${id}/tolak`, { alasan: a })); };
  const batal = async () => {
    const a = await mintaAlasan("Batalkan pengajuan mutasi?", { text: m.surat?.status === "TERBIT" ? "Surat persetujuan yang sudah terbit ikut dibatalkan (nomornya tetap tercatat)." : undefined, tombol: "Batalkan" });
    if (a) jalan(minta("POST", `/administrasi/mutasi/${id}/batal`, { alasan: a }));
  };
  const hapus = async () => { if (await yakin("Hapus pengajuan?", `${m.nomor} beserta berkasnya dihapus permanen.`)) { try { const r = await minta("DELETE", `/administrasi/mutasi/${id}`); toast(r.message); onHapus(); } catch (e) { gagal(e); } } };
  const selesai = (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    jalan(minta("POST", `/administrasi/mutasi/${id}/selesaikan`, { tanggal_keluar: f.querySelector("#mtKeluar").value, nomor_sk_dapodik: f.querySelector("#mtSk").value.trim() || null, dapodik_keluar: f.querySelector("#mtDapodik").checked }));
  };
  const adaSk = m.berkas?.some((b) => b.jenis === "SK_DAPODIK");

  return (
    <div className="card shadow-sm border-primary mb-3" data-rincian-mutasi={m.nomor}><div className="card-body">
      <div className="d-flex flex-wrap gap-2 align-items-start mb-2">
        <div className="me-auto">
          <h5 className="h6 fw-bold mb-0">{m.nama_siswa} → {m.sekolah_tujuan}</h5>
          <div className="small text-muted">{m.nomor} · {m.nama_kelas || "-"} · diajukan {tgl(m.diajukan_pada)} {m.sumber === "PORTAL" ? "dari portal orang tua" : `oleh ${m.nama_pengaju || "TU"}`}</div>
        </div>
        <span className={`badge text-bg-${WARNA_STATUS[m.status]}`} data-status-mutasi>{m.nama_status}</span>
        <button type="button" className="btn-close" aria-label="Tutup rincian" onClick={onTutup}></button>
      </div>

      {m.tunggakan && <div className="alert alert-info small py-2 mb-2"><i className="bi bi-info-circle me-1"></i>Info: masih ada {m.tunggakan.jumlah} tagihan belum lunas ({rp(m.tunggakan.total)}). Tunggakan tidak menahan surat pindah.</div>}
      {m.catatan_perbaikan && m.status === "PERLU_PERBAIKAN" && <div className="alert alert-warning small py-2 mb-2">Dikembalikan ke orang tua: {m.catatan_perbaikan}</div>}
      {m.alasan_tolak && <div className="alert alert-secondary small py-2 mb-2">Ditolak: {m.alasan_tolak}</div>}
      {m.alasan_batal && <div className="alert alert-secondary small py-2 mb-2">Dibatalkan: {m.alasan_batal}</div>}

      {ubah ? (
        <FormMutasi awal={m} hubungan={pil.hubungan} onKirim={(isi) => jalan(minta("PUT", `/administrasi/mutasi/${id}`, isi))} onBatal={() => setUbah(false)} sibuk={sibuk} idAwalan={`smu${id}`} />
      ) : (
        <div className="row small g-2 mb-2">
          <div className="col-md-6"><div className="text-muted">Sekolah tujuan</div>{m.sekolah_tujuan}{m.npsn_tujuan ? ` (NPSN ${m.npsn_tujuan})` : ""}<br />{[m.kecamatan_tujuan && `Kec. ${m.kecamatan_tujuan}`, m.kabupaten_tujuan, m.provinsi_tujuan].filter(Boolean).join(", ")}{m.antar_kabupaten ? " · antar kabupaten/kota" : ""}</div>
          <div className="col-md-6"><div className="text-muted">Pemohon</div>{m.nama_pemohon} ({pil.hubungan.find((h) => h.kode === m.hubungan_pemohon)?.nama || m.hubungan_pemohon}){m.wa_pemohon ? ` · ${m.wa_pemohon}` : ""}<br />{m.alamat_pemohon || "-"}</div>
          <div className="col-md-8"><div className="text-muted">Alasan</div>{m.alasan}</div>
          <div className="col-md-4"><div className="text-muted">Rencana pindah</div>{tgl(m.rencana_pindah)}</div>
        </div>
      )}

      {berjalan && <><div className="small fw-semibold mt-2">Berkas wajib</div><Kelengkapan daftar={m.kelengkapan} /></>}
      {m.berkas?.length > 0 && (
        <ul className="list-group list-group-flush small mb-2" data-berkas-mutasi>
          {m.berkas.map((b) => (
            <li key={b.id} className="list-group-item px-0 d-flex flex-wrap gap-2 align-items-center">
              <button type="button" className="btn btn-link btn-sm p-0 text-start me-auto" onClick={() => lihatBerkas(`/administrasi/mutasi/berkas/${b.id}`)}><i className="bi bi-paperclip me-1"></i>{b.nama_jenis}<span className="text-muted"> · {b.nama}</span></button>
              <span className="text-muted">{b.pengunggah}</span>
              <span className={`badge text-bg-${WARNA_BERKAS[b.status]}`}>{NAMA_BERKAS_STATUS[b.status]}</span>
              {b.catatan && <span className="text-danger">{b.catatan}</span>}
              {kelola && berjalan && b.status !== "SAH" && <button type="button" className="btn btn-sm btn-outline-success py-0" onClick={() => periksa(b, "SAH")}>Sah</button>}
              {kelola && berjalan && b.status !== "DITOLAK" && b.jenis !== "SK_DAPODIK" && <button type="button" className="btn btn-sm btn-outline-danger py-0" onClick={() => periksa(b, "DITOLAK")}>Tolak</button>}
              {kelola && berjalan && <button type="button" className="btn btn-sm btn-link text-danger p-0" title="Hapus berkas" onClick={async () => { if (await yakin("Hapus berkas?", b.nama)) jalan(minta("DELETE", `/administrasi/mutasi/berkas/${b.id}`)); }}><i className="bi bi-trash"></i></button>}
            </li>
          ))}
        </ul>
      )}
      {kelola && berjalan && m.status !== "DISETUJUI" && (
        <form className="row g-2 align-items-end mb-3" onSubmit={unggah} data-unggah-mutasi>
          <div className="col-sm-5"><label className="form-label small mb-1" htmlFor={`sj-${id}`}>Unggah berkas yang diterima di sekolah</label>
            <select id={`sj-${id}`} className="form-select form-select-sm">{pil.berkas.filter((b) => b.kode !== "SK_DAPODIK").map((b) => <option key={b.kode} value={b.kode}>{b.nama}</option>)}</select></div>
          <div className="col-sm-5"><input type="file" accept="application/pdf,image/*" className="form-control form-control-sm" aria-label="Berkas" /></div>
          <div className="col-sm-2"><button type="submit" className="btn btn-sm btn-outline-primary w-100" disabled={sibuk}>Unggah</button></div>
        </form>
      )}

      {m.status === "DISETUJUI" && kelola && (
        <div className="border rounded p-2 mb-3 bg-body-tertiary" data-langkah-dapodik>
          <div className="fw-semibold small mb-1"><i className="bi bi-database-check me-1"></i>Langkah Dapodik</div>
          <ol className="small mb-2 ps-3">
            <li>Di aplikasi Dapodik, keluarkan <b>{m.nama_siswa}</b> dengan jenis keluar <b>Mutasi</b>, isi tanggal keluar dan alasan, lalu sinkronkan.</li>
            <li>Di sp.datadik, terbitkan dan unduh <b>Surat Keterangan Mutasi</b> siswa (sekolah tujuan akan menarik data siswa dari sana).</li>
            <li>Unggah surat itu di bawah, lalu selesaikan. Status siswa berubah menjadi Mutasi; riwayat rapor tetap tersimpan.</li>
          </ol>
          {!adaSk ? (
            <form className="row g-2 align-items-end" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget.querySelector("input[type=file]").files[0]; if (!f) return gagal(new Error("Pilih berkas Surat Keterangan Mutasi.")); jalan(kirimForm(`/administrasi/mutasi/${id}/berkas`, { jenis: "SK_DAPODIK", berkas: f })); }} data-unggah-sk>
              <div className="col-sm-9"><label className="form-label small mb-1" htmlFor={`sk-${id}`}>{nama.SK_DAPODIK}</label><input id={`sk-${id}`} type="file" accept="application/pdf,image/*" className="form-control form-control-sm" /></div>
              <div className="col-sm-3"><button type="submit" className="btn btn-sm btn-outline-primary w-100" disabled={sibuk}>Unggah</button></div>
            </form>
          ) : (
            <form className="row g-2 align-items-end" onSubmit={selesai} data-form-selesai>
              <div className="col-sm-3"><label className="form-label small mb-1" htmlFor="mtKeluar">Tanggal keluar</label><input id="mtKeluar" type="date" className="form-control form-control-sm" defaultValue={pil.hari_ini} required /></div>
              <div className="col-sm-4"><label className="form-label small mb-1" htmlFor="mtSk">Nomor surat Dapodik (bila ada)</label><input id="mtSk" className="form-control form-control-sm" maxLength={100} /></div>
              <div className="col-sm-5"><div className="form-check"><input className="form-check-input" type="checkbox" id="mtDapodik" /><label className="form-check-label small" htmlFor="mtDapodik">Siswa sudah dikeluarkan di Dapodik (jenis keluar: Mutasi)</label></div></div>
              <div className="col-12"><button type="submit" className="btn btn-sm btn-success" disabled={sibuk} data-selesaikan-mutasi>Selesaikan mutasi</button></div>
            </form>
          )}
        </div>
      )}

      <div className="d-flex flex-wrap gap-2">
        {awal && kelola && <>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSuratOrtu("/administrasi/mutasi", id, "permohonan")}><i className="bi bi-printer me-1"></i>Cetak permohonan</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSuratOrtu("/administrasi/mutasi", id, "pernyataan")}><i className="bi bi-printer me-1"></i>Cetak pernyataan</button>
          {!ubah && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setUbah(true)}>Ubah data</button>}
          {m.status === "DIAJUKAN" && <button type="button" className="btn btn-sm btn-outline-warning" disabled={sibuk} onClick={perbaikan} data-minta-perbaikan>Minta perbaikan</button>}
          <button type="button" className="btn btn-sm btn-primary" disabled={sibuk} onClick={() => jalan(minta("POST", `/administrasi/mutasi/${id}/verifikasi`))} data-verifikasi-mutasi><i className="bi bi-check2-all me-1"></i>Verifikasi &amp; ajukan ke kepala sekolah</button>
        </>}
        {m.surat && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSurat(m.surat.id, { path: `/administrasi/mutasi/${id}/surat` })} data-lihat-surat>
          <i className="bi bi-file-earmark-text me-1"></i>{m.surat.status === "TERBIT" ? `Cetak Surat Persetujuan ${m.surat.nomor}` : "Pratinjau Surat Persetujuan"}</button>}
        {m.status === "DIVERIFIKASI" && pil.boleh.setujui && <>
          <button type="button" className="btn btn-sm btn-success" disabled={sibuk} onClick={setujui} data-setujui-mutasi><i className="bi bi-pen me-1"></i>Setujui &amp; terbitkan surat</button>
          <button type="button" className="btn btn-sm btn-outline-danger" disabled={sibuk} onClick={tolak}>Tolak</button>
        </>}
        {m.status === "SELESAI" && <Link className="btn btn-sm btn-outline-secondary" href={`/dashboard/rekam-jejak?siswa=${encodeURIComponent(m.id_siswa)}`}><i className="bi bi-journal-bookmark me-1"></i>Rekam jejak & buku induk</Link>}
        {kelola && berjalan && <button type="button" className="btn btn-sm btn-link text-danger" disabled={sibuk} onClick={batal} data-batal-mutasi>Batalkan pengajuan</button>}
        {kelola && ["DIBATALKAN", "DITOLAK"].includes(m.status) && <button type="button" className="btn btn-sm btn-outline-danger" onClick={hapus} data-hapus-mutasi><i className="bi bi-trash me-1"></i>Hapus</button>}
      </div>
    </div></div>
  );
}

function Pengaturan({ pil, onSimpan }) {
  const [f, setF] = useState({ ...pil.aturan });
  const [sibuk, setSibuk] = useState(false);
  const simpan = async (e) => {
    e.preventDefault();
    setSibuk(true);
    try { const r = await minta("PUT", "/administrasi/mutasi/pengaturan", f); toast(r.message); onSimpan(); } catch (er) { gagal(er); } finally { setSibuk(false); }
  };
  const cek = (k, label) => (
    <div className="form-check mb-2"><input className="form-check-input" type="checkbox" id={`atur-${k}`} checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />
      <label className="form-check-label small" htmlFor={`atur-${k}`}>{label}</label></div>
  );
  return (
    <div className="card shadow-sm border-0" style={{ maxWidth: 680 }}><div className="card-body">
      <form onSubmit={simpan}>
        <label className="form-label small mb-1" htmlFor="aturKode">Kode klasifikasi Surat Persetujuan Mutasi</label>
        <input id="aturKode" className="form-control form-control-sm mb-1" style={{ maxWidth: 180 }} maxLength={20} value={f.kode_klasifikasi || ""} onChange={(e) => setF({ ...f, kode_klasifikasi: e.target.value })} />
        <div className="small text-muted mb-3">Masuk ke nomor surat sesuai format penomoran di Surat &amp; Arsip. Sesuaikan dengan kode klasifikasi arsip yang dipakai dinas.</div>
        {cek("rekomendasi_keluar_antar_kab", "Mutasi keluar ke kabupaten/kota lain wajib melampirkan surat rekomendasi Dinas Pendidikan")}
        {cek("rekomendasi_masuk_antar_kab", "Mutasi masuk dari kabupaten/kota lain wajib melampirkan surat rekomendasi Dinas Pendidikan (SPMB jalur Pindahan)")}
        <div className="small text-muted mb-3">Berkas wajib selalu: surat permohonan orang tua, ditambah surat kesediaan menerima dari sekolah tujuan <i>atau</i> surat pernyataan orang tua bermaterai Rp10.000.</div>
        <button type="submit" className="btn btn-sm btn-primary" disabled={sibuk}>Simpan pengaturan</button>
      </form>
    </div></div>
  );
}
