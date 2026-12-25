"use client";
// Peta Pengetahuan (kurikulum PBPM), hanya baca: Filosofi lembaga → Peta Tema → cabang mapel → Materi (TP) → IKTP,
// per kelas & semester. Warna simpul = ketuntasan kelas (persen pasangan siswa × IKTP yang mencapai KKM; abu = belum
// dinilai). Klik simpul: sorot jalur ke atas & ke bawah, buka/tutup anaknya, dan panel rincian dengan tautan.
// Pohon SVG sendiri (tanpa pustaka graf). Guru melihat kelas yang diampu & dibina (dibatasi di server).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { bungkus } from "@/components/perangkatajar/jaring";
import { teksPenanda } from "@/app/lib/stesAset";

// Warna status dicadangkan untuk ketuntasan; selalu disertai ikon + teks (tidak hanya warna)
const STATUS = {
  tuntas: { label: "Tuntas", warna: "#2f9e44", ikon: "bi-check-circle-fill" },
  sebagian: { label: "Sebagian", warna: "#e8a100", ikon: "bi-exclamation-circle-fill" },
  rendah: { label: "Perlu perhatian", warna: "#e03131", ikon: "bi-x-circle-fill" },
  belum: { label: "Belum dinilai", warna: "#868e96", ikon: "bi-dash-circle" },
};
const JENIS = { akar: "Filosofi lembaga", tema: "Peta Tema", cabang: "Cabang mapel", materi: "Materi (TP)", iktp: "IKTP" };
const IKON = { akar: "bi-compass", tema: "bi-bullseye", cabang: "bi-diagram-2", materi: "bi-journal-text", iktp: "bi-check2-square" };
const KOLOM = { akar: 0, tema: 1, cabang: 2, materi: 3, iktp: 4 };

const LEBAR = 196, TINGGI = 54, JARAK_X = 232, BARIS = 64, TEPI = 12;
const potong = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const persen = (k) => (k.persen === null ? "–" : `${String(k.persen).replace(".", ",")}%`);

/** Pohon: id → simpul + anak (urut sesuai data). */
function susunPohon(simpul) {
  const peta = new Map(simpul.map((s) => [s.id, { ...s, anak: [] }]));
  for (const s of peta.values()) if (s.induk && peta.has(s.induk)) peta.get(s.induk).anak.push(s);
  // Tema "Belum masuk tema" paling akhir
  const akar = peta.get("akar");
  if (akar) akar.anak.sort((a, b) => (a.tanpa ? 1 : 0) - (b.tanpa ? 1 : 0));
  return peta;
}

/** Cocok dengan saringan: simpul sendiri, atau ada keturunan yang cocok. */
function cocokSaring(s, saring, memo) {
  if (saring === "semua") return true;
  if (memo.has(s.id)) return memo.get(s.id);
  const sendiri = s.anak.length === 0 && (saring === "rendah" ? s.ketuntasan.status === "rendah" : s.ketuntasan.status === "belum");
  const hasil = sendiri || s.anak.some((c) => cocokSaring(c, saring, memo));
  memo.set(s.id, hasil);
  return hasil;
}

/** Tata letak pohon mendatar: tiap daun yang tampak satu baris, induk di tengah anak-anaknya. */
function tataLetak(akar, buka, saring) {
  const memo = new Map();
  const posisi = [];
  const garis = [];
  let baris = 0;
  const jalan = (s) => {
    const anak = buka.has(s.id) ? s.anak.filter((c) => cocokSaring(c, saring, memo)) : [];
    let y;
    if (!anak.length) y = baris++ * BARIS;
    else {
      const ys = anak.map(jalan);
      y = (ys[0] + ys[ys.length - 1]) / 2;
      anak.forEach((c, i) => garis.push({ dari: s.id, ke: c.id, y1: y, y2: ys[i], x: KOLOM[s.jenis] }));
    }
    posisi.push({ s, x: KOLOM[s.jenis] * JARAK_X, y, tertutup: !buka.has(s.id) && s.anak.length > 0, jumlahAnak: s.anak.length });
    return y;
  };
  if (akar) jalan(akar);
  return { posisi, garis, tinggi: Math.max(1, baris) * BARIS };
}

function Pohon({ pohon, buka, pilih, onPilih, saring }) {
  const akar = pohon.get("akar");
  const { posisi, garis, tinggi } = useMemo(() => tataLetak(akar, buka, saring), [akar, buka, saring]);
  const sorot = useMemo(() => {
    if (!pilih || !pohon.has(pilih)) return null;
    const ids = new Set([pilih]);
    for (let s = pohon.get(pilih); s?.induk; s = pohon.get(s.induk)) ids.add(s.induk);
    const turun = (s) => s.anak.forEach((c) => { ids.add(c.id); turun(c); });
    turun(pohon.get(pilih));
    return ids;
  }, [pilih, pohon]);
  const kolomMaks = Math.max(0, ...posisi.map((p) => KOLOM[p.s.jenis]));
  const W = kolomMaks * JARAK_X + LEBAR + TEPI * 2 + 30, H = tinggi + TEPI * 2;

  return (
    <div className="border rounded-3 bg-body overflow-auto" style={{ maxHeight: "72vh" }} data-pohon>
      <svg width={W} height={H} viewBox={`${-TEPI} ${-TEPI} ${W} ${H}`} role="tree" aria-label="Peta Pengetahuan" style={{ display: "block", fontFamily: "inherit" }}>
        {garis.map((g) => {
          const x1 = g.x * JARAK_X + LEBAR, x2 = (g.x + 1) * JARAK_X, tengah = (x1 + x2) / 2;
          const nyala = sorot ? sorot.has(g.dari) && sorot.has(g.ke) : true;
          return <path key={`${g.dari}>${g.ke}`} d={`M${x1},${g.y1 + TINGGI / 2} C${tengah},${g.y1 + TINGGI / 2} ${tengah},${g.y2 + TINGGI / 2} ${x2},${g.y2 + TINGGI / 2}`}
            fill="none" stroke={nyala && sorot ? "var(--bs-emphasis-color)" : "var(--bs-border-color)"} strokeWidth={nyala && sorot ? 2 : 1.5} opacity={nyala ? 1 : 0.35} />;
        })}
        {posisi.map(({ s, x, y, tertutup, jumlahAnak }) => {
          const st = STATUS[s.ketuntasan.status];
          const redup = sorot && !sorot.has(s.id);
          const dipilih = pilih === s.id;
          const baris = bungkus(s.label, 27, 2);
          const ket = `${JENIS[s.jenis]}: ${s.label}. ${st.label}${s.ketuntasan.dinilai ? `, ${s.ketuntasan.tuntas} dari ${s.ketuntasan.dinilai} tuntas (${persen(s.ketuntasan)})` : ""}${jumlahAnak ? `. ${jumlahAnak} anak${tertutup ? ", tertutup" : ""}` : ""}`;
          return (
            <g key={s.id} transform={`translate(${x},${y})`} opacity={redup ? 0.35 : 1} style={{ cursor: "pointer" }}
              role="treeitem" aria-selected={dipilih} aria-expanded={jumlahAnak ? !tertutup : undefined} aria-label={ket} tabIndex={0}
              data-simpul={s.id} data-jenis={s.jenis} data-status={s.ketuntasan.status}
              onClick={() => onPilih(s.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPilih(s.id); } }}>
              <title>{ket}</title>
              <rect width={LEBAR} height={TINGGI} rx={8} fill={`color-mix(in srgb, ${st.warna} 14%, var(--bs-body-bg))`}
                stroke={dipilih ? "var(--bs-emphasis-color)" : st.warna} strokeWidth={dipilih ? 2.5 : 1.5} />
              <rect width={5} height={TINGGI - 8} x={4} y={4} rx={2} fill={st.warna} />
              <text x={14} y={baris.length > 1 ? 17 : 23} fontSize={12} fontWeight={s.jenis === "akar" || s.jenis === "tema" ? 700 : 500} fill="var(--bs-body-color)">
                {baris.map((b, i) => <tspan key={i} x={14} dy={i ? 14 : 0}>{b}</tspan>)}
              </text>
              <text x={14} y={TINGGI - 7} fontSize={10} fill="var(--bs-secondary-color)">
                {potong((s.sub ? `${s.sub} · ` : "") + (s.ketuntasan.dinilai ? persen(s.ketuntasan) : st.label), 32)}
              </text>
              {jumlahAnak > 0 && (
                <g transform={`translate(${LEBAR + 4},${TINGGI / 2 - 9})`}>
                  <rect width={22} height={18} rx={9} fill="var(--bs-tertiary-bg)" stroke="var(--bs-border-color)" />
                  <text x={11} y={13} fontSize={10} textAnchor="middle" fill="var(--bs-body-color)">{tertutup ? jumlahAnak : "–"}</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Tampilan daftar bertingkat (untuk HP & pembaca layar). */
function Daftar({ s, pilih, onPilih, saring, memo }) {
  const anak = s.anak.filter((c) => cocokSaring(c, saring, memo));
  const st = STATUS[s.ketuntasan.status];
  return (
    <li className="mb-1">
      <button type="button" className={`btn btn-sm text-start p-1 ${pilih === s.id ? "btn-secondary" : "btn-link text-body text-decoration-none"}`} onClick={() => onPilih(s.id, true)} data-daftar-simpul={s.id}>
        <i className={`bi ${st.ikon} me-1`} style={{ color: st.warna }} aria-hidden="true"></i>
        <span className="text-muted small me-1">{JENIS[s.jenis]}:</span>{s.label}
        <span className="small text-muted ms-1">({s.ketuntasan.dinilai ? persen(s.ketuntasan) : st.label})</span>
      </button>
      {anak.length > 0 && <ul className="list-unstyled ps-3 border-start ms-2">{anak.map((c) => <Daftar key={c.id} s={c} pilih={pilih} onPilih={onPilih} saring={saring} memo={memo} />)}</ul>}
    </li>
  );
}

function Rincian({ s, pohon, onPilih }) {
  if (!s) return <div className="text-muted small p-3" data-rincian-kosong>Klik sebuah simpul untuk melihat rinciannya. Jalurnya ke atas (tema, filosofi) dan ke bawah (materi, IKTP) akan disorot.</div>;
  const st = STATUS[s.ketuntasan.status];
  const r = s.rincian || {};
  const jalur = [];
  for (let x = s; x; x = x.induk ? pohon.get(x.induk) : null) jalur.unshift(x);
  const hitung = s.anak.reduce((a, c) => ({ ...a, [c.ketuntasan.status]: (a[c.ketuntasan.status] || 0) + 1 }), {});
  const penanda = teksPenanda(r.stes, r.aset);
  return (
    <div className="p-3" data-rincian={s.id}>
      <nav aria-label="Jalur" className="small mb-2">
        {jalur.map((x, i) => (
          <span key={x.id}>{i > 0 && <i className="bi bi-chevron-right mx-1 text-muted"></i>}
            {x.id === s.id ? <span className="fw-semibold">{JENIS[x.jenis]}</span> : <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => onPilih(x.id, true)}>{JENIS[x.jenis]}</button>}
          </span>
        ))}
      </nav>
      <h6 className="fw-bold mb-1"><i className={`bi ${IKON[s.jenis]} me-1 text-primary`}></i>{s.label}</h6>
      {s.sub && <div className="small text-muted mb-2">{s.sub}</div>}
      <div className="d-flex align-items-center gap-2 mb-2" data-rincian-status={s.ketuntasan.status}>
        <span className="badge rounded-pill" style={{ background: st.warna }}><i className={`bi ${st.ikon} me-1`}></i>{st.label}</span>
        {s.ketuntasan.dinilai > 0 && <span className="small">{s.ketuntasan.tuntas} dari {s.ketuntasan.dinilai} pasangan siswa × IKTP tuntas ({persen(s.ketuntasan)})</span>}
      </div>
      {s.ketuntasan.dinilai > 0 && (
        <div className="progress mb-2" style={{ height: 6 }} role="img" aria-label={`Tuntas ${persen(s.ketuntasan)}`}>
          <div className="progress-bar" style={{ width: `${s.ketuntasan.persen}%`, background: st.warna }}></div>
        </div>
      )}
      {s.jenis !== "iktp" && <div className="small text-muted mb-2">{s.ketuntasan.iktp} IKTP di bawah simpul ini.</div>}

      {s.jenis === "akar" && (
        <>
          {r.lembaga && <div className="small mb-1">{r.lembaga}</div>}
          {s.sub && <div className="small fw-semibold mb-1">{s.sub}</div>}
          {!!r.misi?.length && <ul className="small mb-2 ps-3">{r.misi.map((m, i) => <li key={i}><b>{m.judul}</b>{m.nilai ? `: ${m.nilai}` : ""}</li>)}</ul>}
          <Link href="/dashboard/stes-aset?tab=filosofi" className="small">Filosofi Lembaga</Link>
        </>
      )}
      {s.jenis === "tema" && !s.tanpa && (
        <>
          {r.konteks_lokal && <div className="small mb-1"><span className="text-muted">Konteks lokal:</span> {r.konteks_lokal}</div>}
          {r.jumlah_minggu && <div className="small mb-1"><span className="text-muted">Lama:</span> {r.jumlah_minggu} minggu</div>}
        </>
      )}
      {s.jenis === "tema" && s.tanpa && <div className="small mb-2">Materi di sini belum masuk cabang Peta Tema mana pun untuk kelas & semester ini. Susun atau lengkapi Peta Tema agar materi tersambung ke tema.</div>}
      {s.jenis === "cabang" && (
        <>
          {r.kalibrasi && <div className="small mb-1"><span className="text-muted">Kalibrasi:</span> {r.kalibrasi}</div>}
          <div className="small mb-1"><span className="text-muted">STES × Aset cabang:</span> {penanda || "belum ditandai"}</div>
        </>
      )}
      {s.jenis === "materi" && (
        <>
          <div className="small mb-1"><span className="text-muted">Tujuan pembelajaran:</span> {r.tp || <i className="text-muted">belum diisi</i>}</div>
          <div className="small mb-1"><span className="text-muted">STES × Aset:</span> {penanda || "belum ditandai"}{penanda && r.penanda_dari === "tema" ? " (ikut cabang tema)" : ""}</div>
          <div className="small mb-1"><span className="text-muted">KKM:</span> {r.kkm}</div>
          {r.salinan && <div className="small text-muted mb-1">Salinan mapel gabungan (mengikuti materi asal).</div>}
          {!r.iktp && <div className="small text-warning-emphasis mb-1"><i className="bi bi-exclamation-triangle me-1"></i>Belum ada IKTP aktif.</div>}
        </>
      )}
      {s.jenis === "iktp" && (
        <div className="small mb-1"><span className="text-muted">Rata kelas:</span> {r.rata ?? "–"} <span className="text-muted">(KKM {r.kkm})</span></div>
      )}
      {s.anak.length > 0 && (
        <div className="small mt-2" data-rincian-anak>
          <span className="text-muted">{s.anak.length} anak:</span>{" "}
          {Object.entries(STATUS).filter(([k]) => hitung[k]).map(([k, v]) => <span key={k} className="me-2 text-nowrap"><i className={`bi ${v.ikon} me-1`} style={{ color: v.warna }}></i>{hitung[k]} {v.label.toLowerCase()}</span>)}
        </div>
      )}
      {s.tautan && <Link href={s.tautan} className="btn btn-sm btn-outline-primary mt-3" data-rincian-tautan>
        <i className="bi bi-box-arrow-up-right me-1"></i>Buka {s.jenis === "iktp" ? "IKTP & Ketuntasan" : s.jenis === "materi" ? "Materi" : "Peta Tema"}
      </Link>}
    </div>
  );
}

export default function PetaPengetahuanPage() {
  const [periodes, setPeriodes] = useState([]);
  const [f, setF] = useState({ id_periode: "", id_kelas: "" });
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [buka, setBuka] = useState(() => new Set(["akar"]));
  const [pilih, setPilih] = useState(null);
  const [saring, setSaring] = useState("semua");
  const [tampil, setTampil] = useState("pohon");

  useEffect(() => {
    minta("GET", "/periodes")
      .then((p) => {
        const d = p.data || [];
        setPeriodes(d);
        setF((x) => ({ ...x, id_periode: d.find((y) => y.status_aktif === "AKTIF")?.id_periode || d[0]?.id_periode || "" }));
      })
      .catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, []);

  const muat = useCallback(async () => {
    if (!f.id_periode) return;
    setMemuat(true);
    try {
      const r = await minta("GET", `/analitik/peta-pengetahuan?${new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))}`);
      setData(r.data);
      // Awal: filosofi & tema terbuka, cabang tertutup (materi bisa ratusan)
      setBuka(new Set(["akar", ...r.data.simpul.filter((s) => s.jenis === "tema").map((s) => s.id)]));
      setPilih(null);
    } catch (e) {
      Swal.fire("Gagal memuat Peta Pengetahuan", e.message, "error");
    } finally {
      setMemuat(false);
    }
  }, [f]);
  useEffect(() => { muat(); }, [muat]);

  const pohon = useMemo(() => (data ? susunPohon(data.simpul) : new Map()), [data]);

  // Klik: pilih + buka/tutup anaknya; dari panel/daftar: pilih dan pastikan jalurnya terbuka
  const onPilih = useCallback((id, pastikanTerbuka = false) => {
    setBuka((lama) => {
      const baru = new Set(lama);
      for (let s = pohon.get(pohon.get(id)?.induk); s; s = pohon.get(s.induk)) baru.add(s.id);
      if (pastikanTerbuka || !baru.has(id)) baru.add(id);
      else baru.delete(id);
      return baru;
    });
    setPilih(id);
  }, [pohon]);

  const bukaSampai = (jenis) => {
    const batas = KOLOM[jenis];
    setBuka(new Set(data.simpul.filter((s) => KOLOM[s.jenis] < batas).map((s) => s.id)));
  };
  // Saringan: buka semua agar yang cocok terlihat
  const ubahSaring = (v) => { setSaring(v); if (v !== "semua" && data) setBuka(new Set(data.simpul.map((s) => s.id))); };

  const r = data?.ringkas;
  const memoDaftar = new Map();

  return (
    <div className="container-fluid py-3">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h4 className="fw-bold mb-0"><i className="bi bi-diagram-3 text-primary me-2"></i>Peta Pengetahuan</h4>
        <span className="text-muted small">Dari filosofi lembaga ke tema, cabang mapel, materi, sampai IKTP, dengan warna ketuntasan kelas.</span>
      </div>

      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <select className="form-select form-select-sm w-auto" aria-label="Semester" value={f.id_periode} onChange={(e) => setF({ ...f, id_periode: e.target.value })} data-saring-periode>
          {periodes.map((p) => <option key={p.id_periode} value={p.id_periode}>{p.tahun_ajaran} ({p.semester}){p.status_aktif === "AKTIF" ? " ⭐" : ""}</option>)}
        </select>
        <select className="form-select form-select-sm w-auto" aria-label="Kelas" value={f.id_kelas || data?.kelas?.id_kelas || ""} onChange={(e) => setF({ ...f, id_kelas: e.target.value })} data-saring-kelas>
          {(data?.daftar_kelas || []).map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
        </select>
        <select className="form-select form-select-sm w-auto" aria-label="Tampilkan" value={saring} onChange={(e) => ubahSaring(e.target.value)} data-saring-status>
          <option value="semua">Semua simpul</option>
          <option value="rendah">Hanya perlu perhatian (&lt;{data?.ambang.sebagian ?? 50}%)</option>
          <option value="belum">Hanya belum dinilai</option>
        </select>
        <div className="btn-group btn-group-sm" role="group" aria-label="Buka pohon">
          <button type="button" className="btn btn-outline-secondary" disabled={!data} onClick={() => bukaSampai("cabang")} data-buka="tema">Tema</button>
          <button type="button" className="btn btn-outline-secondary" disabled={!data} onClick={() => bukaSampai("materi")} data-buka="materi">Sampai materi</button>
          <button type="button" className="btn btn-outline-secondary" disabled={!data} onClick={() => bukaSampai("iktp")} data-buka="iktp">Sampai IKTP</button>
        </div>
        <div className="btn-group btn-group-sm ms-md-auto" role="group" aria-label="Tampilan">
          <button type="button" className={`btn ${tampil === "pohon" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTampil("pohon")} data-tampil="pohon"><i className="bi bi-diagram-3 me-1"></i>Pohon</button>
          <button type="button" className={`btn ${tampil === "daftar" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTampil("daftar")} data-tampil="daftar"><i className="bi bi-list-nested me-1"></i>Daftar</button>
        </div>
      </div>

      {memuat && !data && <div className="text-muted small">Memuat…</div>}
      {data && (
        <>
          <div className="d-flex flex-wrap gap-2 mb-2 small align-items-center" data-ringkas>
            <span className="badge text-bg-light border fw-normal fs-6">{r.tema} tema</span>
            <span className="badge text-bg-light border fw-normal fs-6">{r.materi} materi</span>
            <span className="badge text-bg-light border fw-normal fs-6">{r.iktp} IKTP</span>
            {r.tanpa_tema > 0 && <span className="badge text-bg-warning fw-normal fs-6" data-ringkas-tanpa-tema>{r.tanpa_tema} materi belum masuk tema</span>}
            <span className="ms-md-auto d-flex flex-wrap gap-3" data-legenda>
              {Object.entries(STATUS).map(([k, v]) => (
                <span key={k} className="text-nowrap" title={k === "tuntas" ? `≥ ${data.ambang.tuntas}% tuntas` : k === "sebagian" ? `${data.ambang.sebagian}–${data.ambang.tuntas}%` : k === "rendah" ? `< ${data.ambang.sebagian}%` : "Belum ada nilai"}>
                  <i className={`bi ${v.ikon} me-1`} style={{ color: v.warna }}></i>{v.label} <span className="text-muted">({r.status[k]} IKTP)</span>
                </span>
              ))}
            </span>
          </div>
          <div className="row g-3">
            <div className="col-xxl-9">
              {tampil === "pohon"
                ? <Pohon pohon={pohon} buka={buka} pilih={pilih} onPilih={onPilih} saring={saring} />
                : <div className="border rounded-3 p-2 overflow-auto" style={{ maxHeight: "72vh" }} data-daftar>
                    <ul className="list-unstyled mb-0">{pohon.get("akar") && <Daftar s={pohon.get("akar")} pilih={pilih} onPilih={onPilih} saring={saring} memo={memoDaftar} />}</ul>
                  </div>}
              <div className="small text-muted mt-2">
                Warna = persen pasangan siswa × IKTP yang mencapai KKM (nilai IKTP efektif seperti di rapor: remedial terbaru menggantikan, diagnostik tidak dihitung).
                Hijau ≥ {data.ambang.tuntas}%, kuning {data.ambang.sebagian}–{data.ambang.tuntas}%, merah di bawah {data.ambang.sebagian}%, abu belum dinilai. Angka di ujung simpul = jumlah anak yang masih tertutup.
              </div>
            </div>
            <div className="col-xxl-3">
              <div className="card shadow-sm position-sticky" style={{ top: 72 }}>
                <Rincian s={pilih ? pohon.get(pilih) : null} pohon={pohon} onPilih={onPilih} />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
