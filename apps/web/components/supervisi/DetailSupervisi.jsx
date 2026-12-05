"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import Pengisi from "@/components/dashboard/Pengisi";
import { mintaDenganPin } from "@/components/tte/denganPin";
import { kecilkanFoto } from "@/app/lib/foto";
import { SKALA, WARNA_PREDIKAT, angka, hitung, panggilSupervisi, tahap, teksTanggal, urlFoto } from "@/app/lib/supervisi";
import FormJadwal from "./FormJadwal";
import { RiwayatGuru, TindakLanjut, kunciUsulanTl } from "./TindakLanjut";

const toast = (title, icon = "success") => Swal.fire({ toast: true, position: "top", icon, title, showConfirmButton: false, timer: 2600 });

function Langkah({ d }) {
  const daftar = [
    { label: "Pra-observasi", oleh: "Guru", ok: d.pra_diisi },
    { label: "Penilaian", oleh: "Supervisor", ok: d.status === "SELESAI" },
    { label: "Refleksi", oleh: "Guru", ok: d.refleksi_diisi },
    { label: "Tanda tangan", oleh: "Keduanya", ok: d.ttd_guru && d.ttd_supervisor },
  ];
  return (
    <ol className="list-unstyled d-flex flex-wrap gap-2 mb-3" aria-label="Tahap supervisi" data-langkah-supervisi>
      {daftar.map((l, i) => (
        <li key={l.label} className={`border rounded px-2 py-1 small ${l.ok ? "border-success bg-success-subtle" : "bg-body-tertiary"}`}>
          <i className={`bi ${l.ok ? "bi-check-circle-fill text-success" : "bi-circle text-muted"} me-1`} aria-hidden="true"></i>
          {i + 1}. {l.label} <span className="text-muted">({l.oleh})</span>
        </li>
      ))}
    </ol>
  );
}

function PraObservasi({ d, onSimpan }) {
  const boleh = d.peran.guru && d.status !== "SELESAI";
  const [f, setF] = useState({ tujuan: d.pra?.tujuan || "", fokus: d.pra?.fokus || "", kendala: d.pra?.kendala || "" });
  const [simpan, setSimpan] = useState(false);
  const kirim = async () => {
    setSimpan(true);
    try { const r = await panggilSupervisi(`/supervisi/${d.id}/pra`, { method: "PUT", body: JSON.stringify(f) }); toast(r.message); onSimpan(); }
    catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };
  const BIDANG = [["tujuan", "Tujuan pembelajaran yang akan dicapai"], ["fokus", "Hal yang ingin diamati supervisor (fokus observasi)"], ["kendala", "Kendala atau kebutuhan bantuan"]];
  return (
    <section className="card shadow-sm mb-3" data-pra-observasi>
      <div className="card-header d-flex align-items-center"><strong className="me-auto">1. Pra-observasi</strong>{d.pra_diisi_pada && <small className="text-muted">diisi {new Date(d.pra_diisi_pada).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</small>}</div>
      <div className="card-body">
        {boleh ? (
          <>
            {BIDANG.map(([k, l]) => (
              <div key={k} className="mb-2">
                <label className="form-label small mb-1" htmlFor={`pra-${k}`}>{l}{k === "tujuan" && " *"}</label>
                <textarea id={`pra-${k}`} className="form-control form-control-sm" rows={2} maxLength={1500} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              </div>
            ))}
            <button type="button" className="btn btn-primary btn-sm" disabled={simpan || !f.tujuan.trim()} onClick={kirim} data-simpan-pra>Simpan pra-observasi</button>
          </>
        ) : d.pra ? (
          <dl className="small mb-0">{BIDANG.filter(([k]) => d.pra[k]).map(([k, l]) => <div key={k}><dt>{l}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{d.pra[k]}</dd></div>)}</dl>
        ) : <div className="small text-muted">Guru belum mengisi pra-observasi.</div>}
      </div>
    </section>
  );
}

function ModulRingkas({ m }) {
  const [buka, setBuka] = useState(false);
  const isi = m.isi || {};
  const LANGKAH = [["awal", "Awal"], ["memahami", "Memahami"], ["mengaplikasi", "Mengaplikasi"], ["merefleksi", "Merefleksi"], ["penutup", "Penutup"]];
  return (
    <section className="card shadow-sm mb-3" data-modul-supervisi>
      <div className="card-header d-flex align-items-center gap-2">
        <i className="bi bi-journal-text" aria-hidden="true"></i><strong className="me-auto">Modul ajar: {m.judul}</strong>
        {m.status && <span className="badge bg-body-secondary text-body-secondary border">{m.status}</span>}
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setBuka(!buka)} aria-expanded={buka}>{buka ? "Tutup" : "Lihat isi"}</button>
      </div>
      {buka && (
        <div className="card-body small">
          {isi.identifikasi?.peserta_didik && <><div className="fw-semibold">Peserta didik</div><p style={{ whiteSpace: "pre-wrap" }}>{isi.identifikasi.peserta_didik}</p></>}
          {isi.desain?.tujuan && <><div className="fw-semibold">Tujuan pembelajaran</div><p style={{ whiteSpace: "pre-wrap" }}>{isi.desain.tujuan}</p></>}
          {isi.desain?.praktik_pedagogis && <><div className="fw-semibold">Praktik pedagogis</div><p style={{ whiteSpace: "pre-wrap" }}>{isi.desain.praktik_pedagogis}</p></>}
          {(isi.pertemuan || []).map((p) => (
            <div key={p.ke} className="border-start ps-2 mb-2">
              <div className="fw-semibold">Pertemuan {p.ke}</div>
              {LANGKAH.filter(([k]) => p[k]).map(([k, l]) => <div key={k}><em>{l}:</em> <span style={{ whiteSpace: "pre-wrap" }}>{p[k]}</span></div>)}
            </div>
          ))}
          {["awal", "proses", "akhir"].some((k) => isi.asesmen?.[k]) && <><div className="fw-semibold">Asesmen</div>{["awal", "proses", "akhir"].filter((k) => isi.asesmen?.[k]).map((k) => <div key={k}><em>{k}:</em> {isi.asesmen[k]}</div>)}</>}
        </div>
      )}
    </section>
  );
}

function FotoBukti({ d, jumlah, setJumlah, boleh }) {
  const [url, setUrl] = useState([]);
  const [unggah, setUnggah] = useState(false);
  useEffect(() => {
    let batal = false;
    const dibuat = [];
    Promise.all(Array.from({ length: jumlah }, (_, n) => urlFoto(d.id, n).then((u) => { dibuat.push(u); return u; }).catch(() => null)))
      .then((x) => { if (!batal) setUrl(x); });
    return () => { batal = true; dibuat.forEach((u) => URL.revokeObjectURL(u)); };
  }, [d.id, jumlah]);

  const pilih = async (e) => {
    const berkas = [...(e.target.files || [])];
    e.target.value = "";
    if (!berkas.length) return;
    setUnggah(true);
    try {
      for (const b of berkas) {
        const fd = new FormData();
        fd.append("berkas", await kecilkanFoto(b));
        const r = await panggilSupervisi(`/supervisi/${d.id}/foto`, { method: "POST", body: fd });
        setJumlah(r.jumlah_foto);
      }
      toast("Foto bukti tersimpan.");
    } catch (err) { Swal.fire("Foto belum tersimpan", err.message, "warning"); } finally { setUnggah(false); }
  };
  const hapus = async (n) => {
    try { const r = await panggilSupervisi(`/supervisi/${d.id}/foto/${n}`, { method: "DELETE" }); setJumlah(r.jumlah_foto); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  if (!boleh && !jumlah) return null;
  return (
    <div className="mb-3" data-foto-bukti>
      <div className="small fw-semibold mb-1">Foto bukti ({jumlah}/6)</div>
      <div className="d-flex flex-wrap gap-2">
        {url.map((u, n) => (
          <div key={n} className="position-relative">
            {u ? <a href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Foto bukti ${n + 1}`} style={{ width: 110, height: 82, objectFit: "cover" }} className="rounded border" /></a> : <div className="border rounded bg-body-tertiary" style={{ width: 110, height: 82 }}></div>}
            {boleh && <button type="button" className="btn btn-sm btn-danger position-absolute top-0 end-0 py-0 px-1" onClick={() => hapus(n)} aria-label={`Hapus foto ${n + 1}`}><i className="bi bi-x"></i></button>}
          </div>
        ))}
        {boleh && jumlah < 6 && (
          <label className="btn btn-outline-secondary d-flex flex-column justify-content-center align-items-center" style={{ width: 110, height: 82 }}>
            {unggah ? <span className="spinner-border spinner-border-sm" aria-hidden="true"></span> : <><i className="bi bi-camera fs-5" aria-hidden="true"></i><small>Ambil/unggah</small></>}
            <input type="file" accept="image/*" capture="environment" multiple className="d-none" onChange={pilih} disabled={unggah} aria-label="Ambil atau unggah foto bukti" />
          </label>
        )}
      </div>
    </div>
  );
}

function Penilaian({ d, onSimpan }) {
  const boleh = d.peran.menilai && d.status !== "SELESAI";
  const [skor, setSkor] = useState(() => JSON.parse(JSON.stringify(d.skor || {})));
  const [catatan, setCatatan] = useState(() => ({ ...(d.catatan || {}) }));
  const [akhir, setAkhir] = useState({ kekuatan: d.kekuatan || "", perbaikan: d.perbaikan || "", rekomendasi: d.rekomendasi || "" });
  const [simpan, setSimpan] = useState(false);
  const [ubah, setUbah] = useState(false);
  const [jumlahFoto, setJumlahFoto] = useState(d.jumlah_foto || 0);
  const h = useMemo(() => hitung(d.instrumen, skor), [d.instrumen, skor]);

  const beri = (ins, butir, v) => { setUbah(true); setSkor((s) => ({ ...s, [ins]: { ...(s[ins] || {}), [butir]: v } })); };
  const kirim = async (selesai) => {
    if (selesai) {
      const ok = await Swal.fire({ icon: "question", title: "Selesaikan supervisi?", html: `Nilai <b>${angka(h.nilai)}</b> (${h.predikat || "-"}). Setelah selesai, penilaian terkunci dan hasilnya terlihat oleh guru.`, showCancelButton: true, confirmButtonText: "Selesaikan", cancelButtonText: "Batal" });
      if (!ok.isConfirmed) return;
    }
    setSimpan(true);
    try {
      const r = await panggilSupervisi(`/supervisi/${d.id}/penilaian`, { method: "PUT", body: JSON.stringify({ skor, catatan, ...akhir, selesai }) });
      toast(r.message);
      setUbah(false);
      // Simpan draf tidak memuat ulang formulir agar isian yang sedang diketik tidak hilang
      if (selesai) onSimpan();
    } catch (e) { Swal.fire(selesai ? "Belum bisa diselesaikan" : "Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };

  const [mode, setMode] = useState("GEMINI");
  const [sibukAi, setSibukAi] = useState(false);
  const usulkanAi = async () => {
    if (Object.values(akhir).some((v) => v.trim())) {
      const ok = await Swal.fire({ icon: "question", title: "Ganti isian dengan usulan AI?", text: "Kekuatan, area perbaikan, dan rekomendasi yang sudah ditulis akan diganti. Anda tetap bisa mengubahnya.", showCancelButton: true, confirmButtonText: "Ganti", cancelButtonText: "Batal" });
      if (!ok.isConfirmed) return;
    }
    setSibukAi(true);
    try {
      const r = await panggilSupervisi(`/supervisi/${d.id}/ai`, { method: "POST", body: JSON.stringify({ ai_mode: mode, skor, catatan }) });
      setAkhir({ kekuatan: r.data.kekuatan, perbaikan: r.data.perbaikan, rekomendasi: r.data.rekomendasi });
      setUbah(true);
      sessionStorage.setItem(kunciUsulanTl(d.id), JSON.stringify(r.data.tindak_lanjut || []));
      toast(r.data.tindak_lanjut?.length ? "Usulan AI diisi. Usulan tindak lanjut bisa ditambahkan setelah Selesai." : "Usulan AI diisi; periksa dan sesuaikan.");
    } catch (e) { Swal.fire("Usulan AI gagal", e.message, "warning"); } finally { setSibukAi(false); }
  };

  if (!d.hasil_terbuka) {
    return (
      <section className="card shadow-sm mb-3" data-penilaian>
        <div className="card-header"><strong>2. Penilaian supervisor</strong></div>
        <div className="card-body small text-muted"><i className="bi bi-eye-slash me-1" aria-hidden="true"></i>Skor dan catatan supervisor terlihat setelah supervisi diselesaikan.</div>
      </section>
    );
  }

  return (
    <section className="card shadow-sm mb-3" data-penilaian>
      <div className="card-header d-flex flex-wrap align-items-center gap-2">
        <strong className="me-auto">2. Penilaian supervisor</strong>
        {d.diisi_oleh && <Pengisi guru={d.nama_supervisor} idGuru={null} pengisi={d.diisi_oleh.name} idGuruPengisi={d.diisi_oleh.id_guru} sebaris />}
        <span className="small">Nilai <strong data-nilai-supervisi>{angka(h.nilai)}</strong></span>
        {h.predikat && <span className={`badge bg-${WARNA_PREDIKAT[h.predikat]}`} data-predikat-supervisi>{h.predikat}</span>}
      </div>
      <div className="card-body">
        {d.instrumen.map((ins) => {
          let kel = null;
          return (
            <div key={ins.kode} className="mb-4" data-penilaian-instrumen={ins.kode}>
              <div className="d-flex align-items-center gap-2 mb-1">
                <h3 className="h6 mb-0 me-auto">{ins.nama}</h3>
                <span className="small text-muted">{h.per[ins.kode] !== null ? `${angka(h.per[ins.kode])}` : `${h.kurang[ins.kode] || 0} butir belum diskor`}</span>
              </div>
              {ins.petunjuk && <div className="small text-body-secondary mb-1">{ins.petunjuk}</div>}
              <div className="table-responsive">
                <table className="table table-sm align-middle mb-1">
                  <tbody>
                    {ins.butir.map((b, i) => {
                      const judul = b.kelompok !== kel ? (kel = b.kelompok) : null;
                      const v = skor?.[ins.kode]?.[b.kode];
                      return [
                        judul && <tr key={`${b.kode}-k`} className="table-light"><td colSpan={3} className="small fw-semibold text-uppercase text-body-secondary">{judul}</td></tr>,
                        <tr key={b.kode}>
                          <td className="small text-muted" style={{ width: 28 }}>{i + 1}</td>
                          <td className="small">{b.uraian}</td>
                          <td className="text-nowrap text-end" style={{ width: 180 }}>
                            <div className="btn-group btn-group-sm" role="group" aria-label={`Skor butir ${i + 1}`}>
                              {[1, 2, 3, 4].map((n) => (
                                <button key={n} type="button" title={SKALA[n]} disabled={!boleh} aria-pressed={v === n} data-skor={`${b.kode}-${n}`}
                                  className={`btn ${v === n ? (n >= 3 ? "btn-success" : n === 2 ? "btn-warning" : "btn-danger") : "btn-outline-secondary"}`} onClick={() => beri(ins.kode, b.kode, n)}>{n}</button>
                              ))}
                            </div>
                          </td>
                        </tr>,
                      ];
                    })}
                  </tbody>
                </table>
              </div>
              {boleh ? (
                <textarea className="form-control form-control-sm" rows={2} maxLength={3000} aria-label={`Catatan ${ins.nama}`} placeholder="Catatan pengamatan (opsional)" value={catatan[ins.kode] || ""} onChange={(e) => { setUbah(true); setCatatan({ ...catatan, [ins.kode]: e.target.value }); }} />
              ) : catatan[ins.kode] ? <div className="small border-start ps-2" style={{ whiteSpace: "pre-wrap" }}><em>Catatan:</em> {catatan[ins.kode]}</div> : null}
            </div>
          );
        })}
        <FotoBukti d={d} jumlah={jumlahFoto} setJumlah={setJumlahFoto} boleh={boleh} />
        {boleh && (
          <div className="d-flex flex-wrap gap-2 align-items-center mb-2" data-ai-supervisi>
            <label className="visually-hidden" htmlFor="sv-ai-mode">Penyedia AI</label>
            <select id="sv-ai-mode" className="form-select form-select-sm w-auto" value={mode} onChange={(e) => setMode(e.target.value)}>
              {["GEMINI", "CLAUDE", "QWEN", "DEEPSEEK", "OPENKEY"].map((m) => <option key={m} value={m}>{m === "OPENKEY" ? "OpenAI" : m.charAt(0) + m.slice(1).toLowerCase()}</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-outline-primary" disabled={sibukAi} onClick={usulkanAi} data-usulkan-ai>
              {sibukAi ? <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span> : <i className="bi bi-stars me-1" aria-hidden="true"></i>}Usulkan kesimpulan dengan AI
            </button>
            <small className="text-muted">Dari skor dan catatan di atas, tanpa nama guru maupun siswa.</small>
          </div>
        )}
        <div className="row g-2">
          {[["kekuatan", "Kekuatan"], ["perbaikan", "Area perbaikan"], ["rekomendasi", "Rekomendasi / tindak lanjut"]].map(([k, l]) => (
            <div key={k} className="col-md-4">
              <label className="form-label small fw-semibold mb-1" htmlFor={`sv-${k}`}>{l}</label>
              {boleh ? <textarea id={`sv-${k}`} className="form-control form-control-sm" rows={4} maxLength={3000} value={akhir[k]} onChange={(e) => { setUbah(true); setAkhir({ ...akhir, [k]: e.target.value }); }} />
                : <div id={`sv-${k}`} className="small border rounded p-2 bg-body-tertiary" style={{ whiteSpace: "pre-wrap", minHeight: 60 }}>{akhir[k] || "-"}</div>}
            </div>
          ))}
        </div>
        {boleh && (
          <div className="d-flex flex-wrap gap-2 justify-content-end mt-3">
            {ubah && <span className="small text-warning align-self-center me-auto"><i className="bi bi-exclamation-circle me-1" aria-hidden="true"></i>Ada perubahan belum disimpan</span>}
            <button type="button" className="btn btn-outline-primary btn-sm" disabled={simpan} onClick={() => kirim(false)} data-simpan-penilaian>Simpan draf</button>
            <button type="button" className="btn btn-success btn-sm" disabled={simpan} onClick={() => kirim(true)} data-selesai-supervisi><i className="bi bi-check2-circle me-1" aria-hidden="true"></i>Selesai</button>
          </div>
        )}
      </div>
    </section>
  );
}

function Refleksi({ d, onSimpan }) {
  const boleh = d.peran.guru && d.status === "SELESAI" && !d.ttd_guru;
  const [teks, setTeks] = useState(d.refleksi || "");
  const [simpan, setSimpan] = useState(false);
  if (d.status !== "SELESAI") return null;
  const kirim = async () => {
    setSimpan(true);
    try { const r = await panggilSupervisi(`/supervisi/${d.id}/refleksi`, { method: "PUT", body: JSON.stringify({ refleksi: teks }) }); toast(r.message); onSimpan(); }
    catch (e) { Swal.fire("Belum tersimpan", e.message, "warning"); } finally { setSimpan(false); }
  };
  return (
    <section className="card shadow-sm mb-3" data-refleksi>
      <div className="card-header"><strong>3. Refleksi guru</strong></div>
      <div className="card-body">
        {boleh ? (
          <>
            <label className="form-label small" htmlFor="sv-refleksi">Apa yang Anda pelajari dari hasil supervisi ini dan apa yang akan Anda perbaiki?</label>
            <textarea id="sv-refleksi" className="form-control form-control-sm mb-2" rows={4} maxLength={3000} value={teks} onChange={(e) => setTeks(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm" disabled={simpan || !teks.trim()} onClick={kirim} data-simpan-refleksi>Simpan refleksi</button>
          </>
        ) : d.refleksi ? <div className="small" style={{ whiteSpace: "pre-wrap" }}>{d.refleksi}</div> : <div className="small text-muted">Guru belum menulis refleksi.</div>}
      </div>
    </section>
  );
}

function TandaTangan({ d, onSimpan, onPdf }) {
  if (d.status !== "SELESAI") return null;
  const bolehGuru = d.peran.guru && !d.peran.supervisor && !d.ttd_guru;
  const bolehSup = d.peran.supervisor && !d.ttd_supervisor;
  const tandatangani = async () => {
    try {
      const r = await mintaDenganPin("POST", `/supervisi/${d.id}/tandatangan`, {}, { judul: "Tandatangani lembar supervisi", keterangan: "Masukkan PIN tanda tangan Anda." });
      if (!r) return;
      toast(r.message);
      onSimpan();
    } catch (e) { Swal.fire("Belum ditandatangani", e.message, "warning"); }
  };
  const Kolom = ({ judul, t, ok }) => (
    <div className="col-md-6">
      <div className="border rounded p-2 h-100">
        <div className="small text-muted">{judul}</div>
        {ok && t ? <div className="small"><i className="bi bi-patch-check-fill text-success me-1" aria-hidden="true"></i><strong>{t.nama}</strong> · {new Date(t.waktu).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}<div className="text-muted">Kode {t.kode}</div></div>
          : <div className="small text-muted">Belum ditandatangani</div>}
      </div>
    </div>
  );
  return (
    <section className="card shadow-sm mb-3" data-tanda-tangan-supervisi>
      <div className="card-header d-flex align-items-center gap-2">
        <strong className="me-auto">4. Tanda tangan</strong>
        <button type="button" className="btn btn-sm btn-outline-danger" onClick={onPdf} data-pdf-supervisi><i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>Lembar PDF</button>
      </div>
      <div className="card-body">
        <div className="row g-2 mb-2">
          <Kolom judul="Guru yang disupervisi" t={d.tte_guru} ok={d.ttd_guru} />
          <Kolom judul="Supervisor" t={d.tte_supervisor} ok={d.ttd_supervisor} />
        </div>
        {(bolehGuru || bolehSup) && (
          bolehGuru && !d.refleksi ? <div className="small text-muted">Tulis refleksi dulu, lalu tandatangani.</div>
            : <button type="button" className="btn btn-primary btn-sm" onClick={tandatangani} data-ttd-supervisi><i className="bi bi-pen me-1" aria-hidden="true"></i>Tandatangani dengan PIN</button>
        )}
      </div>
    </section>
  );
}

/** Detail satu supervisi: pra-observasi → penilaian → refleksi → tanda tangan, lembar PDF. */
export default function DetailSupervisi({ id, data: induk, onKembali }) {
  const [d, setD] = useState(null);
  const [kunci, setKunci] = useState(0);
  const [form, setForm] = useState(false);
  const [daftar, setDaftar] = useState(induk);

  const muat = useCallback(async () => {
    try { const r = await panggilSupervisi(`/supervisi/${id}`); setD(r.data); setKunci((k) => k + 1); }
    catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  }, [id]);
  useEffect(() => { muat(); }, [muat]);

  if (!d) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat supervisi…</div>;
  const t = tahap(d);

  const hapus = async () => {
    const ok = await Swal.fire({ icon: "warning", title: "Hapus jadwal supervisi ini?", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!ok.isConfirmed) return;
    try { const r = await panggilSupervisi(`/supervisi/${d.id}`, { method: "DELETE" }); toast(r.message); onKembali(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const buka = async () => {
    const r = await Swal.fire({ icon: "warning", title: "Buka kembali supervisi?", text: "Penilaian bisa diubah lagi dan tanda tangan yang sudah ada dicabut.", input: "text", inputPlaceholder: "Alasan", inputValidator: (v) => (v?.trim() ? undefined : "Isi alasannya."), showCancelButton: true, confirmButtonText: "Buka kembali", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try { const x = await panggilSupervisi(`/supervisi/${d.id}/buka`, { method: "POST", body: JSON.stringify({ alasan: r.value }) }); toast(x.message); muat(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const bukaForm = async () => {
    try { if (!daftar) setDaftar(await panggilSupervisi(`/supervisi?id_periode=${encodeURIComponent(d.id_periode)}`)); setForm(true); }
    catch (e) { Swal.fire("Gagal memuat", e.message, "error"); }
  };
  const pdf = async () => {
    try { const { eksporLembarSupervisi } = await import("./eksporSupervisi"); await eksporLembarSupervisi(d); }
    catch (e) { Swal.fire("PDF gagal dibuat", e.message, "error"); }
  };

  return (
    <div className="container-fluid py-3" data-detail-supervisi={d.id}>
      <button type="button" className="btn btn-link px-0 mb-2" onClick={onKembali}><i className="bi bi-arrow-left me-1" aria-hidden="true"></i>Daftar supervisi</button>
      <div className="d-flex flex-wrap align-items-start gap-2 mb-2">
        <div className="me-auto">
          <h1 className="h4 mb-1">Supervisi {d.nama_guru}</h1>
          <div className="small text-body-secondary">
            {teksTanggal(d.tanggal)}{d.jam_mulai ? `, ${d.jam_mulai.replace(":", ".")}` : ""}{d.nama_mapel ? ` · ${d.nama_mapel}` : ""}{d.nama_kelas ? ` · ${d.nama_kelas}` : ""}
            <br />Supervisor: <strong>{d.nama_supervisor}</strong>{d.supervisor_kepsek ? " (Kepala Sekolah)" : ""}
          </div>
        </div>
        <span className={`badge bg-${t.warna} fs-6`} data-tahap-supervisi><i className={`bi ${t.ikon} me-1`} aria-hidden="true"></i>{t.label}</span>
        {d.peran.kelola && d.status !== "SELESAI" && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={bukaForm}><i className="bi bi-pencil me-1" aria-hidden="true"></i>Ubah jadwal</button>}
        {d.peran.kelola && d.status !== "SELESAI" && <button type="button" className="btn btn-sm btn-outline-danger" onClick={hapus} aria-label="Hapus jadwal supervisi"><i className="bi bi-trash"></i></button>}
        {d.peran.kelola && d.status === "SELESAI" && <button type="button" className="btn btn-sm btn-outline-warning" onClick={buka} data-buka-supervisi><i className="bi bi-unlock me-1" aria-hidden="true"></i>Buka kembali</button>}
      </div>
      <Langkah d={d} />
      <PraObservasi key={`p${kunci}`} d={d} onSimpan={muat} />
      {d.modul && <ModulRingkas m={d.modul} />}
      <Penilaian key={`n${kunci}`} d={d} onSimpan={muat} />
      <Refleksi key={`r${kunci}`} d={d} onSimpan={muat} />
      <TandaTangan d={d} onSimpan={muat} onPdf={pdf} />
      <TindakLanjut d={d} onUbah={muat} />
      {d.boleh_riwayat && <RiwayatGuru idGuru={d.id_guru} idAktif={d.id} />}
      {form && daftar && (
        <FormJadwal awal={{ ...d, ada_skor: !!d.skor && Object.keys(d.skor).length > 0 }} guru={daftar.guru} supervisor={daftar.supervisor} idPeriode={d.id_periode}
          onTutup={() => setForm(false)} onSimpan={() => { setForm(false); muat(); }} />
      )}
    </div>
  );
}
