"use client";
// Atlas Papua (kurikulum PBPM, "Mencintai dan Memiliki Daerahnya"): peta Tanah Papua → provinsi → kabupaten → distrik
// Nabire dengan isi sosial-budaya per wilayah (suku, bahasa, potensi alam, budaya) yang diisi kepala sekolah/admin,
// ditautkan ke materi bertanda Aset dan Peta Tema. Sebaran siswa hanya jumlah per suku (disembunyikan bila < 5);
// tidak ada alamat atau lokasi siswa. Identitas wilayah lewat label, bukan warna: abu = wilayah lain,
// biru muda = provinsi/kabupaten yang sedang dilihat, biru tegas = wilayah terpilih.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { teksPenanda } from "@/app/lib/stesAset";

const TINGKAT = { tanah: "Tanah Papua", provinsi: "Provinsi", kabupaten: "Kabupaten/kota", distrik: "Distrik" };
const WARNA = { lain: "var(--bs-secondary-bg)", lihat: "#84b9f3", pilih: "#257de0", garis: "var(--bs-body-bg)" };
const luas = (v) => `${Number(v).toLocaleString("id-ID", { maximumFractionDigits: 1 })} km²`;

function kotakGabung(daftar) {
  if (!daftar.length) return null;
  return daftar.reduce((a, k) => [Math.min(a[0], k[0]), Math.min(a[1], k[1]), Math.max(a[2], k[2]), Math.max(a[3], k[3])], [1e9, 1e9, -1e9, -1e9]);
}

function Peta({ peta, wilayah, pilih, onPilih }) {
  const w = useMemo(() => new Map(wilayah.map((x) => [x.kode, x])), [wilayah]);
  const sel = w.get(pilih);
  // Provinsi & kabupaten yang menjadi fokus tampilan
  const kabPilih = sel?.tingkat === "kabupaten" ? sel.nama : sel?.tingkat === "distrik" ? "Nabire" : null;
  const provKode = sel?.tingkat === "provinsi" ? sel.kode : kabPilih ? w.get(`kab:${kabPilih}`)?.induk : null;
  const provKey = provKode?.replace("prov:", "") || null;

  const viewBox = useMemo(() => {
    let k = null;
    if (kabPilih) k = peta.kabupaten.find((x) => x.nama === kabPilih)?.kotak;
    else if (provKey) k = kotakGabung(peta.kabupaten.filter((x) => x.provinsi === provKey).map((x) => x.kotak));
    if (!k) return `0 0 ${peta.lebar} ${peta.tinggi}`;
    const pad = Math.max(k[2] - k[0], k[3] - k[1]) * 0.12 + 8;
    return `${k[0] - pad} ${k[1] - pad} ${k[2] - k[0] + pad * 2} ${k[3] - k[1] + pad * 2}`;
  }, [peta, kabPilih, provKey]);
  const skala = useMemo(() => Number(viewBox.split(" ")[2]) / peta.lebar, [viewBox, peta.lebar]);

  // Label: nama provinsi di tampilan Tanah Papua; nama kabupaten saat provinsi/kabupaten dibuka
  const label = useMemo(() => {
    if (!provKey) {
      const per = {};
      peta.kabupaten.forEach((k) => { (per[k.provinsi] ||= []).push(k.pusat); });
      return Object.entries(per).map(([p, titik]) => ({
        kode: `prov:${p}`, teks: w.get(`prov:${p}`)?.nama || p,
        x: titik.reduce((a, t) => a + t[0], 0) / titik.length, y: titik.reduce((a, t) => a + t[1], 0) / titik.length,
      }));
    }
    return peta.kabupaten.filter((k) => k.provinsi === provKey).map((k) => ({ kode: `kab:${k.nama}`, teks: k.nama, x: k.pusat[0], y: k.pusat[1] }));
  }, [peta, provKey, w]);

  return (
    <svg viewBox={viewBox} className="w-100 d-block" style={{ maxHeight: "62vh" }} role="img" aria-label="Peta Tanah Papua" data-peta-atlas>
      {peta.kabupaten.map((k) => {
        const kode = `kab:${k.nama}`;
        const isi = k.nama === kabPilih ? WARNA.pilih : provKey && k.provinsi === provKey ? WARNA.lihat : !provKey && k.provinsi === "PAPUA_TENGAH" ? WARNA.lihat : WARNA.lain;
        return (
          <path key={k.nama} d={k.d} fill={isi} stroke={WARNA.garis} strokeWidth={1.2 * skala} strokeLinejoin="round"
            style={{ cursor: "pointer" }} data-kabupaten={k.nama}
            onClick={() => onPilih(provKey && k.provinsi === provKey ? kode : `prov:${k.provinsi}`)}>
            <title>{k.nama} · {w.get(`prov:${k.provinsi}`)?.nama}</title>
          </path>
        );
      })}
      {label.map((l) => (
        <text key={l.kode} x={l.x} y={l.y} textAnchor="middle" dominantBaseline="middle" fontSize={(provKey ? 11 : 15) * skala}
          fontWeight={l.kode === pilih ? 700 : 600} fill="var(--bs-body-color)" stroke="var(--bs-body-bg)" strokeWidth={3 * skala} paintOrder="stroke"
          style={{ pointerEvents: "none" }}>{l.teks}</text>
      ))}
    </svg>
  );
}

function FormIsi({ w, pilihan, onBatal, onSimpan }) {
  const isi = w.isi || {};
  const [f, setF] = useState({
    suku: (isi.suku || []).map((s) => ({ id_suku: s.id_suku || "", nama: s.nama })),
    bahasa: (isi.bahasa || []).join(", "),
    potensi_alam: isi.potensi_alam || "", budaya: isi.budaya || "", catatan: isi.catatan || "", sumber: isi.sumber || "",
    materi: (isi.materi || []).map((m) => m.id_materi), tema: (isi.tema || []).map((t) => t.id_peta),
  });
  const [sukuBaru, setSukuBaru] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const ubah = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const tambahSuku = (id) => {
    const nama = id ? pilihan.suku.find((s) => s.id_suku === id)?.nama_suku : sukuBaru.trim();
    if (!nama || f.suku.some((s) => s.nama === nama)) return;
    ubah("suku", [...f.suku, { id_suku: id || "", nama }]);
    setSukuBaru("");
  };
  const alih = (k, id) => ubah(k, f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id]);

  const kirim = async (e) => {
    e.preventDefault();
    setSibuk(true);
    try {
      await minta("PUT", `/atlas-papua/${encodeURIComponent(w.kode)}`, {
        ...f, suku: f.suku.map((s) => ({ id_suku: s.id_suku || null, nama: s.nama })),
        bahasa: f.bahasa.split(",").map((b) => b.trim()).filter(Boolean),
      });
      onSimpan();
    } catch (err) { Swal.fire("Gagal menyimpan", err.message, "error"); }
    finally { setSibuk(false); }
  };

  return (
    <form onSubmit={kirim} className="small" data-form-atlas>
      <div className="mb-2">
        <label className="form-label fw-semibold mb-1">Suku</label>
        <div className="d-flex flex-wrap gap-1 mb-1">
          {f.suku.map((s) => (
            <span key={s.nama} className="badge text-bg-light border">
              {s.nama}{s.id_suku ? " ·" : ""}{s.id_suku && <i className="bi bi-link-45deg" title="Tertaut ke data suku siswa"></i>}
              <button type="button" className="btn-close btn-close-sm ms-1" style={{ fontSize: ".55rem" }} aria-label={`Hapus ${s.nama}`} onClick={() => ubah("suku", f.suku.filter((x) => x.nama !== s.nama))}></button>
            </span>
          ))}
        </div>
        <div className="input-group input-group-sm">
          <select className="form-select" value="" onChange={(e) => tambahSuku(e.target.value)} aria-label="Tambah suku dari data induk">
            <option value="">+ dari data suku…</option>
            {pilihan.suku.map((s) => <option key={s.id_suku} value={s.id_suku}>{s.nama_suku}</option>)}
          </select>
          <input className="form-control" placeholder="atau ketik nama suku" value={sukuBaru} onChange={(e) => setSukuBaru(e.target.value)} aria-label="Nama suku lain" />
          <button type="button" className="btn btn-outline-secondary" onClick={() => tambahSuku(null)}>Tambah</button>
        </div>
      </div>
      <div className="mb-2">
        <label className="form-label fw-semibold mb-1" htmlFor="at-bahasa">Bahasa daerah (pisahkan dengan koma)</label>
        <input id="at-bahasa" className="form-control form-control-sm" value={f.bahasa} onChange={(e) => ubah("bahasa", e.target.value)} />
      </div>
      {[["potensi_alam", "Potensi alam"], ["budaya", "Budaya & kearifan lokal"], ["catatan", "Catatan untuk guru"], ["sumber", "Sumber informasi"]].map(([k, l]) => (
        <div key={k} className="mb-2">
          <label className="form-label fw-semibold mb-1" htmlFor={`at-${k}`}>{l}</label>
          <textarea id={`at-${k}`} className="form-control form-control-sm" rows={k === "sumber" ? 1 : 3} maxLength={k === "sumber" ? 2000 : 5000} value={f[k]} onChange={(e) => ubah(k, e.target.value)} />
        </div>
      ))}
      <div className="mb-2">
        <div className="fw-semibold mb-1">Materi bertanda Aset (semester aktif)</div>
        <div className="border rounded p-2" style={{ maxHeight: 180, overflowY: "auto" }}>
          {pilihan.materi.map((m) => (
            <div key={m.id_materi} className="form-check">
              <input className="form-check-input" type="checkbox" id={`at-m-${m.id_materi}`} checked={f.materi.includes(m.id_materi)} onChange={() => alih("materi", m.id_materi)} />
              <label className="form-check-label" htmlFor={`at-m-${m.id_materi}`}>{m.nama_materi} <span className="text-muted">· {m.mapel} · {m.kelas} · {teksPenanda(m.stes, m.aset)}</span></label>
            </div>
          ))}
          {!pilihan.materi.length && <div className="text-muted">Belum ada materi bertanda Aset di semester aktif.</div>}
        </div>
      </div>
      <div className="mb-3">
        <div className="fw-semibold mb-1">Peta Tema (semester aktif)</div>
        <div className="border rounded p-2" style={{ maxHeight: 140, overflowY: "auto" }}>
          {pilihan.tema.map((t) => (
            <div key={t.id_peta} className="form-check">
              <input className="form-check-input" type="checkbox" id={`at-t-${t.id_peta}`} checked={f.tema.includes(t.id_peta)} onChange={() => alih("tema", t.id_peta)} />
              <label className="form-check-label" htmlFor={`at-t-${t.id_peta}`}>{t.judul} <span className="text-muted">· {t.kelas}</span></label>
            </div>
          ))}
          {!pilihan.tema.length && <div className="text-muted">Belum ada Peta Tema di semester aktif.</div>}
        </div>
      </div>
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-sm btn-primary" disabled={sibuk} data-simpan-atlas>{sibuk && <span className="spinner-border spinner-border-sm me-1"></span>}Simpan</button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={onBatal}>Batal</button>
      </div>
    </form>
  );
}

function Rincian({ w, anak, jalur, minSiswa, bolehUbah, onPilih, onUbah }) {
  const isi = w.isi;
  return (
    <div className="card shadow-sm" data-rincian-atlas={w.kode}>
      <div className="card-header bg-white">
        <nav aria-label="Jalur wilayah" className="small mb-1">
          {jalur.map((j, i) => (
            <span key={j.kode}>{i > 0 && <span className="text-muted mx-1">›</span>}
              {j.kode === w.kode ? <span className="fw-semibold">{j.nama}</span> : <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => onPilih(j.kode)}>{j.nama}</button>}
            </span>
          ))}
        </nav>
        <div className="d-flex justify-content-between align-items-start gap-2">
          <div>
            <h5 className="mb-0 fw-bold">{w.nama}</h5>
            <small className="text-muted">{TINGKAT[w.tingkat]}{w.ibu_kota ? ` · ibu kota ${w.ibu_kota}` : ""}{w.luas_km2 ? ` · ${luas(w.luas_km2)}` : ""}</small>
          </div>
          {bolehUbah && <button type="button" className="btn btn-sm btn-outline-primary" onClick={onUbah} data-ubah-atlas><i className="bi bi-pencil me-1" aria-hidden="true"></i>{isi ? "Ubah" : "Isi"}</button>}
        </div>
      </div>
      <div className="card-body small">
        {!isi ? (
          <p className="text-muted mb-2" data-atlas-kosong>Belum ada isi atlas untuk wilayah ini.{bolehUbah ? " Tekan Isi untuk menambahkan suku, bahasa, potensi alam, dan budaya." : " Kepala sekolah atau admin dapat mengisinya."}</p>
        ) : (
          <>
            {isi.suku?.length > 0 && (
              <div className="mb-2"><div className="fw-semibold">Suku</div>
                <div className="d-flex flex-wrap gap-1">
                  {isi.suku.map((s) => (
                    <span key={s.nama} className="badge text-bg-light border fw-normal">{s.nama}
                      {s.id_suku && <span className="text-muted ms-1">· {s.jumlah_siswa ? `${s.jumlah_siswa} siswa` : `< ${minSiswa} siswa atau belum ada`}</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {isi.bahasa?.length > 0 && <div className="mb-2"><div className="fw-semibold">Bahasa daerah</div>{isi.bahasa.join(", ")}</div>}
            {[["potensi_alam", "Potensi alam"], ["budaya", "Budaya & kearifan lokal"], ["catatan", "Catatan untuk guru"]].map(([k, l]) => isi[k] && (
              <div key={k} className="mb-2"><div className="fw-semibold">{l}</div><div style={{ whiteSpace: "pre-wrap" }}>{isi[k]}</div></div>
            ))}
            {isi.materi?.length > 0 && (
              <div className="mb-2"><div className="fw-semibold">Materi terkait</div>
                <ul className="mb-0 ps-3">{isi.materi.map((m) => <li key={m.id_materi}><Link href="/dashboard/master-materi">{m.nama_materi}</Link> <span className="text-muted">· {m.mapel} · {m.kelas} · {teksPenanda(m.stes, m.aset)}</span></li>)}</ul>
              </div>
            )}
            {isi.tema?.length > 0 && (
              <div className="mb-2"><div className="fw-semibold">Peta Tema terkait</div>
                <ul className="mb-0 ps-3">{isi.tema.map((t) => <li key={t.id_peta}><Link href="/dashboard/perangkat-ajar?tab=tema">{t.judul}</Link> <span className="text-muted">· {t.kelas}</span></li>)}</ul>
              </div>
            )}
            {isi.sumber && <div className="text-muted mb-2"><i className="bi bi-book me-1" aria-hidden="true"></i>Sumber: {isi.sumber}</div>}
            {isi.diperbarui && <div className="text-muted">Diperbarui {new Date(isi.diperbarui).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}{isi.pengubah ? ` oleh ${isi.pengubah}` : ""}</div>}
          </>
        )}
        {anak.length > 0 && (
          <div className="mt-3" data-anak-atlas>
            <div className="fw-semibold mb-1">{anak[0].tingkat === "distrik" ? `${anak.length} distrik (BPS 2020)` : anak[0].tingkat === "provinsi" ? "Provinsi" : "Kabupaten/kota"}</div>
            <div className="list-group list-group-sm">
              {anak.map((a) => (
                <button key={a.kode} type="button" className="list-group-item list-group-item-action py-1 d-flex justify-content-between" onClick={() => onPilih(a.kode)} data-anak={a.kode}>
                  <span>{a.nama}</span>
                  <span className="text-muted">{a.luas_km2 ? luas(a.luas_km2) : ""}{a.isi ? <i className="bi bi-journal-check ms-2 text-primary" title="Sudah ada isi atlas"></i> : ""}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AtlasPapua() {
  const [data, setData] = useState(null);
  const [peta, setPeta] = useState(null);
  const [pilih, setPilih] = useState("prov:PAPUA_TENGAH");
  // Tautan dari Profil per suku (Laporan STNKM): ?kode=kab:Nabire membuka wilayah itu
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("kode");
    if (k) setPilih(k);
  }, []);
  const [ubah, setUbah] = useState(false);
  const [pilihan, setPilihan] = useState(null);

  const muat = useCallback(async () => {
    try { setData((await minta("GET", "/atlas-papua")).data); } catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, []);
  useEffect(() => {
    muat();
    fetch("/atlas/papua-kabupaten.json").then((r) => r.json()).then(setPeta).catch(() => setPeta(null));
  }, [muat]);

  const peta_w = useMemo(() => new Map((data?.wilayah || []).map((w) => [w.kode, w])), [data]);
  const w = peta_w.get(pilih);
  const jalur = useMemo(() => {
    const j = [];
    let x = w;
    while (x) { j.unshift(x); x = x.induk ? peta_w.get(x.induk) : null; }
    return j;
  }, [w, peta_w]);
  const anak = useMemo(() => (data?.wilayah || []).filter((x) => x.induk === pilih), [data, pilih]);

  const bukaUbah = async () => {
    try {
      if (!pilihan) setPilihan((await minta("GET", "/atlas-papua/pilihan")).data);
      setUbah(true);
    } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const pilihWilayah = (kode) => { setUbah(false); setPilih(kode); };

  return (
    <div className="container-fluid mb-5">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h3 className="fw-bold text-primary mb-0"><i className="bi bi-map me-2" aria-hidden="true"></i>Atlas Papua</h3>
          <small className="text-muted">Atlas sosial-budaya Tanah Papua → Papua Tengah → Nabire untuk pembelajaran berbasis aset daerah</small>
        </div>
        <ol className="breadcrumb mb-0 small">
          <li className="breadcrumb-item"><Link href="/dashboard">Dashboard</Link></li>
          <li className="breadcrumb-item">Perencanaan Ajar</li>
          <li className="breadcrumb-item active" aria-current="page">Atlas Papua</li>
        </ol>
      </div>

      {!data || !w ? (
        <div className="card shadow-sm"><div className="card-body text-center py-5 text-muted"><div className="spinner-border text-primary mb-2"></div><div>Memuat atlas…</div></div></div>
      ) : (
        <div className="row g-3">
          <div className="col-xl-8">
            <div className="card shadow-sm mb-3">
              <div className="card-header bg-white d-flex flex-wrap gap-2 align-items-center">
                {[["tanah-papua", "Tanah Papua"], ["prov:PAPUA_TENGAH", "Papua Tengah"], ["kab:Nabire", "Nabire"]].map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={pilih === k} className={`btn btn-sm ${pilih === k ? "btn-primary" : "btn-outline-primary"}`} onClick={() => pilihWilayah(k)} data-loncat={k}>{l}</button>
                ))}
                <span className="small text-muted ms-auto" data-legenda-atlas>
                  <span className="d-inline-block rounded me-1 align-middle" style={{ width: 12, height: 12, background: WARNA.pilih }}></span>terpilih
                  <span className="d-inline-block rounded ms-3 me-1 align-middle" style={{ width: 12, height: 12, background: WARNA.lihat }}></span>dilihat
                  <span className="d-inline-block rounded ms-3 me-1 align-middle border" style={{ width: 12, height: 12, background: WARNA.lain }}></span>wilayah lain
                </span>
              </div>
              <div className="card-body p-2">
                {peta ? <Peta peta={peta} wilayah={data.wilayah} pilih={pilih} onPilih={pilihWilayah} /> : <div className="text-muted small p-3">Peta tidak termuat.</div>}
                <div className="small text-muted px-2 pt-1">Klik kabupaten untuk membuka provinsinya, lalu klik lagi untuk memilih kabupaten itu. Distrik Nabire dipilih dari daftar di panel.</div>
              </div>
            </div>
            <div className="card shadow-sm" data-sebaran-suku>
              <div className="card-header bg-white fw-semibold small"><i className="bi bi-people me-1" aria-hidden="true"></i>Siswa per suku (kelas aktif)</div>
              <div className="card-body small">
                <div className="d-flex flex-wrap gap-2">
                  {data.suku.map((s) => (
                    <span key={s.id_suku} className="badge text-bg-light border fw-normal fs-6">
                      {s.nama_suku} <span className="fw-semibold ms-1">{s.jumlah ?? (s.sedikit ? `< ${data.min_siswa}` : "0")}</span>
                    </span>
                  ))}
                  {!data.suku.length && <span className="text-muted">Data suku belum diisi.</span>}
                </div>
                <div className="text-muted mt-2">Hanya jumlah. Suku dengan kurang dari {data.min_siswa} siswa ditulis &lt; {data.min_siswa} agar tidak menunjuk anak tertentu. Atlas tidak memuat alamat atau lokasi siswa.</div>
              </div>
            </div>
          </div>
          <div className="col-xl-4">
            <div style={{ position: "sticky", top: 70 }}>
              {ubah && pilihan ? (
                <div className="card shadow-sm"><div className="card-header bg-white fw-semibold">Isi atlas · {w.nama}</div>
                  <div className="card-body"><FormIsi w={w} pilihan={pilihan} onBatal={() => setUbah(false)} onSimpan={() => { setUbah(false); muat(); Swal.fire({ icon: "success", title: "Tersimpan", timer: 1200, showConfirmButton: false }); }} /></div>
                </div>
              ) : (
                <Rincian w={w} anak={anak} jalur={jalur} minSiswa={data.min_siswa} bolehUbah={data.boleh_ubah} onPilih={pilihWilayah} onUbah={bukaUbah} />
              )}
              <div className="small text-muted mt-2" data-sumber-atlas>
                Sumber wilayah: {data.sumber.map((s, i) => <span key={s.url}>{i > 0 && "; "}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.nama}</a></span>)}.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
