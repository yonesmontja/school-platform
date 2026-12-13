"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { eksporLiterasiPdf, eksporLiterasiXlsx } from "@/components/perpustakaan/cetakLiterasi";
import { gagal, tgl, toast, useTerbaru } from "@/app/dashboard/administrasi/bantu";

const namaPeriode = (p) => (p ? `${p.tahun_ajaran} ${p.semester}` : "");

/** Tab Literasi (Perpustakaan Tahap B): rekap jurnal membaca per kelas, target, dan pemeriksaan wali kelas. Tanpa peringkat. */
export default function Literasi() {
  const [pil, setPil] = useState(null);
  const [kelas, setKelas] = useState("");
  const [periode, setPeriode] = useState("");
  const [rekap, setRekap] = useState(null);
  const [jurnal, setJurnal] = useState([]);
  const [status, setStatus] = useState("BELUM");
  const [siswa, setSiswa] = useState("");
  const [pilih, setPilih] = useState([]);
  const terbaruRekap = useTerbaru();
  const terbaruJurnal = useTerbaru();

  useEffect(() => {
    minta("GET", "/perpustakaan/literasi/pilihan").then((r) => {
      setPil(r.data);
      setPeriode(r.data.id_periode || r.data.periode[0]?.id_periode || "");
      if (!r.data.semua && r.data.kelas.length) setKelas(r.data.kelas[0].id_kelas);
    }).catch(gagal);
  }, []);

  const muat = useCallback(() => {
    if (!pil || !periode) return;
    const q = new URLSearchParams({ id_periode: periode, ...(kelas ? { id_kelas: kelas } : {}) });
    terbaruRekap(minta("GET", `/perpustakaan/literasi/rekap?${q}`)).then((r) => setRekap(r.data)).catch(gagal);
    if (kelas) {
      q.set("status", status);
      if (siswa) q.set("id_siswa", siswa);
      terbaruJurnal(minta("GET", `/perpustakaan/literasi/jurnal?${q}`)).then((r) => { setJurnal(r.data); setPilih([]); }).catch(gagal);
    } else setJurnal([]);
  }, [pil, periode, kelas, status, siswa, terbaruRekap, terbaruJurnal]);
  useEffect(() => { setRekap(null); muat(); }, [muat]);
  // Setelah simpan/periksa selalu muat ulang dengan saringan terkini (bukan closure saat tombol ditekan)
  const muatTerkini = useRef(muat);
  muatTerkini.current = muat;

  if (!pil) return <div className="text-muted">Memuat…</div>;
  if (!pil.kelas.length) return <div className="alert alert-info">Rekap literasi tersedia untuk wali kelas, petugas perpustakaan, dan pengelola sekolah.</div>;
  const p = pil.periode.find((x) => x.id_periode === periode);
  const bolehPeriksa = rekap && kelas && rekap.boleh_periksa;

  const aturTarget = async () => {
    const { value, isConfirmed } = await Swal.fire({
      title: "Target membaca semester ini", input: "number", inputValue: rekap.target ?? "", inputAttributes: { min: 1, max: 200 },
      inputLabel: "Jumlah buku selesai dibaca per siswa (kosongkan untuk menghapus target)", showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
    });
    if (!isConfirmed) return;
    minta("PUT", "/perpustakaan/literasi/target", { id_kelas: kelas, id_periode: periode, target_buku: value === "" ? null : Number(value) })
      .then((r) => { toast(r.message); muatTerkini.current(); }).catch(gagal);
  };
  const periksa = async (id, batal = false) => {
    let tanggapan = null;
    if (!batal) {
      const r = await Swal.fire({ title: id.length > 1 ? `Tandai ${id.length} catatan sudah diperiksa` : "Tandai sudah diperiksa", input: "text",
        inputLabel: "Tanggapan singkat untuk siswa/orang tua (boleh kosong)", inputAttributes: { maxlength: 255 }, showCancelButton: true, confirmButtonText: "Tandai", cancelButtonText: "Batal" });
      if (!r.isConfirmed) return;
      tanggapan = r.value || null;
    }
    minta("POST", "/perpustakaan/literasi/periksa", { id, tanggapan, batal }).then((r) => { toast(r.message); muatTerkini.current(); }).catch(gagal);
  };
  const unduh = async (jenis) => {
    try {
      if (jenis === "pdf") return await eksporLiterasiPdf(rekap, namaPeriode(p));
      const q = new URLSearchParams({ id_kelas: kelas, id_periode: periode, status: "SEMUA" });
      const r = await minta("GET", `/perpustakaan/literasi/jurnal?${q}`);
      await eksporLiterasiXlsx(rekap, r.data, namaPeriode(p));
    } catch (e) { gagal(e); }
  };

  return (
    <div data-literasi>
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div>
          <label className="form-label small mb-1" htmlFor="lit-kelas">Kelas</label>
          <select id="lit-kelas" className="form-select form-select-sm" value={kelas} onChange={(e) => { setKelas(e.target.value); setSiswa(""); }}>
            {pil.semua && <option value="">Semua kelas (ringkasan)</option>}
            {pil.kelas.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label small mb-1" htmlFor="lit-periode">Semester</label>
          <select id="lit-periode" className="form-select form-select-sm" value={periode} onChange={(e) => setPeriode(e.target.value)}>
            {pil.periode.map((x) => <option key={x.id_periode} value={x.id_periode}>{namaPeriode(x)}{x.id_periode === pil.id_periode ? " (aktif)" : ""}</option>)}
          </select>
        </div>
        {rekap && kelas && (
          <div className="ms-auto d-flex gap-2">
            {bolehPeriksa && <button type="button" className="btn btn-sm btn-outline-primary" onClick={aturTarget} data-atur-target><i className="bi bi-bullseye me-1"></i>Target</button>}
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => unduh("pdf")}><i className="bi bi-filetype-pdf me-1"></i>PDF</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => unduh("xlsx")} data-unduh-literasi-xlsx><i className="bi bi-file-earmark-excel me-1"></i>Excel</button>
          </div>
        )}
      </div>

      {!rekap ? <div className="text-muted">Memuat rekap…</div> : !kelas ? (
        <div className="card"><div className="table-responsive"><table className="table table-sm align-middle mb-0" data-rekap-sekolah>
          <thead><tr><th>Kelas</th><th className="text-end">Siswa</th><th className="text-end">Mencatat bacaan</th><th className="text-end">Buku selesai</th><th className="text-end">Menit</th><th>Target</th><th className="text-end">Belum diperiksa</th></tr></thead>
          <tbody>{rekap.kelas.map((k) => (
            <tr key={k.id_kelas} role="button" onClick={() => setKelas(k.id_kelas)}>
              <td className="fw-semibold text-primary">{k.nama_kelas}</td><td className="text-end">{k.siswa}</td><td className="text-end">{k.aktif_membaca}</td>
              <td className="text-end">{k.buku_selesai}</td><td className="text-end">{k.menit}</td>
              <td>{k.target ? `${k.target} buku · ${k.tercapai} siswa tercapai` : <span className="text-muted">belum ada</span>}</td><td className="text-end">{k.belum_diperiksa}</td>
            </tr>
          ))}</tbody>
        </table></div></div>
      ) : (
        <>
          <div className="row g-2 mb-3">
            {[
              ["Target", rekap.target ? `${rekap.target} buku` : "Belum ada", rekap.target ? `${rekap.ringkas.tercapai} dari ${rekap.ringkas.siswa} siswa tercapai` : "wali kelas menetapkan target", "bi-bullseye"],
              ["Mencatat bacaan", `${rekap.ringkas.aktif_membaca} siswa`, `dari ${rekap.ringkas.siswa} siswa`, "bi-people"],
              ["Buku selesai", `${rekap.ringkas.buku_selesai}`, `${rekap.ringkas.menit} menit membaca`, "bi-book-half"],
              ["Belum diperiksa", `${rekap.ringkas.belum_diperiksa}`, "catatan jurnal", "bi-check2-square"],
            ].map(([j, n, sub, ikon]) => (
              <div key={j} className="col-6 col-lg-3"><div className="card h-100"><div className="card-body py-2">
                <div className="small text-muted"><i className={`bi ${ikon} me-1`}></i>{j}</div><div className="fs-5 fw-bold">{n}</div><div className="small text-muted">{sub}</div>
              </div></div></div>
            ))}
          </div>
          <div className="row g-3">
            <div className="col-lg-5">
              <div className="card"><div className="card-header small fw-semibold">Per siswa (urut nama)</div>
                <div className="table-responsive" style={{ maxHeight: 520 }}><table className="table table-sm align-middle mb-0" data-rekap-literasi>
                  <thead><tr><th>Nama</th><th className="text-end">Catatan</th><th className="text-end">Selesai</th><th className="text-end">Menit</th>{rekap.target ? <th></th> : null}</tr></thead>
                  <tbody>{rekap.siswa.map((s) => (
                    <tr key={s.id_siswa} role="button" className={siswa === s.id_siswa ? "table-primary" : ""} onClick={() => { setSiswa(siswa === s.id_siswa ? "" : s.id_siswa); setStatus("SEMUA"); }}>
                      <td>{s.nama_siswa}{s.belum_diperiksa ? <span className="badge text-bg-warning ms-1">{s.belum_diperiksa}</span> : null}</td>
                      <td className="text-end">{s.catatan}</td><td className="text-end">{s.buku_selesai}</td><td className="text-end">{s.menit}</td>
                      {rekap.target ? <td>{s.tercapai ? <i className="bi bi-check-circle-fill text-success" title="Target tercapai"></i> : null}</td> : null}
                    </tr>
                  ))}</tbody>
                </table></div>
              </div>
            </div>
            <div className="col-lg-7">
              <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                <div className="btn-group btn-group-sm" role="group" aria-label="Saring status">
                  {[["BELUM", "Belum diperiksa"], ["SUDAH", "Sudah diperiksa"], ["SEMUA", "Semua"]].map(([v, n]) => (
                    <button key={v} type="button" className={`btn ${status === v ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setStatus(v)}>{n}</button>
                  ))}
                </div>
                {siswa && <button type="button" className="btn btn-sm btn-link" onClick={() => setSiswa("")}>Semua siswa</button>}
                {bolehPeriksa && pilih.length > 0 && (
                  <button type="button" className="btn btn-sm btn-success ms-auto" onClick={() => periksa(pilih)} data-periksa-terpilih>
                    <i className="bi bi-check2-all me-1"></i>Tandai {pilih.length} diperiksa
                  </button>
                )}
              </div>
              {!jurnal.length ? <div className="text-muted small py-3">Tidak ada catatan jurnal.</div> : (
                <div className="list-group" data-jurnal-kelas>
                  {bolehPeriksa && jurnal.some((j) => !j.diperiksa) && (
                    <label className="list-group-item small text-muted">
                      <input type="checkbox" className="form-check-input me-2" checked={pilih.length > 0 && pilih.length === jurnal.filter((j) => !j.diperiksa).length}
                        onChange={(e) => setPilih(e.target.checked ? jurnal.filter((j) => !j.diperiksa).map((j) => j.id) : [])} />
                      Pilih semua yang belum diperiksa
                    </label>
                  )}
                  {jurnal.map((j) => (
                    <div key={j.id} className="list-group-item" data-jurnal={j.id}>
                      <div className="d-flex gap-2 align-items-start">
                        {bolehPeriksa && !j.diperiksa && (
                          <input type="checkbox" className="form-check-input mt-1" aria-label={`Pilih catatan ${j.judul}`} checked={pilih.includes(j.id)}
                            onChange={(e) => setPilih((x) => (e.target.checked ? [...x, j.id] : x.filter((y) => y !== j.id)))} />
                        )}
                        <div className="me-auto">
                          <div className="small text-muted">{j.nama_siswa} · {tgl(j.tanggal)}{j.nama_pencatat ? ` · dicatat ${j.nama_pencatat}` : ""}</div>
                          <div className="fw-semibold">{j.judul}{j.penulis ? <span className="text-muted fw-normal"> · {j.penulis}</span> : null}</div>
                          <div className="small text-muted">{[j.menit && `${j.menit} menit`, j.halaman && `${j.halaman} halaman`, j.selesai && "selesai dibaca"].filter(Boolean).join(" · ")}</div>
                          {j.kesan && <div className="small mt-1" style={{ whiteSpace: "pre-wrap" }}>{j.kesan}</div>}
                          {j.tanggapan && <div className="small mt-1 text-primary"><i className="bi bi-chat-quote me-1"></i>{j.tanggapan}</div>}
                        </div>
                        {j.diperiksa ? (
                          <div className="text-end">
                            <span className="badge text-bg-info">Diperiksa</span>
                            {bolehPeriksa && <div><button type="button" className="btn btn-link btn-sm p-0" onClick={() => periksa([j.id], true)}>Batalkan</button></div>}
                          </div>
                        ) : bolehPeriksa && <button type="button" className="btn btn-sm btn-outline-success" onClick={() => periksa([j.id])} data-periksa-satu>Diperiksa</button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="small text-muted mt-2">Rekap ini untuk pembinaan kebiasaan membaca: diurutkan menurut nama, tanpa peringkat, dan tidak masuk nilai rapor.</div>
        </>
      )}
    </div>
  );
}
