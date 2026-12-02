"use client";
// Layar proyektor Kartu Kelas: dibuka di laptop yang tersambung ke proyektor/smart TV (akun guru yang sama).
// HP guru tetap memindai; keadaannya dikirim ke server (cache sementara) dan layar ini membacanya tiap detik:
// soal yang sedang dipindai, siapa yang sudah menjawab, dan (bila guru mengaktifkan di HP) benar/salah + sebaran.
import { useEffect, useRef, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { srcGambar, srcSvg } from "@/components/banksoal/PratinjauSoal";
import { kunciKartu } from "./kartu";

export const WARNA_KARTU = { A: "#d63384", B: "#0d6efd", C: "#fd7e14", D: "#198754" };

/** Isi soal besar (teks, gambar, pilihan berwarna) untuk layar kelas. `kunci` diberi bila jawaban benar boleh terlihat. */
export function IsiSoal({ b, kunci = null, sebaran = null, ukuran = 1 }) {
  const s = b.soal;
  const opsi = s.bentuk === "BENAR_SALAH" ? ["Benar", "Salah"] : s.isi?.pilihan || [];
  return (
    <>
      <div className="text-muted mb-2" style={{ fontSize: `${1.5 * ukuran}rem` }}>Soal {b.nomor}</div>
      <div className="fw-semibold mb-3" style={{ fontSize: `clamp(${1.4 * ukuran}rem, ${3.2 * ukuran}vw, ${2.6 * ukuran}rem)`, whiteSpace: "pre-wrap" }}>
        {s.bentuk === "BENAR_SALAH" ? s.isi?.pernyataan?.[0] || s.pertanyaan : s.pertanyaan}
      </div>
      {s.bentuk === "BENAR_SALAH" && s.pertanyaan && <div className="fs-4 text-muted mb-3">{s.pertanyaan}</div>}
      {(s.gambar_svg || s.gambar_url) && <img src={s.gambar_svg ? srcSvg(s.gambar_svg) : srcGambar(s.gambar_url)} alt="Gambar soal" className="d-block mb-3 border rounded" style={{ maxWidth: "100%", maxHeight: "38vh" }} />}
      <div className="row g-3">
        {opsi.map((o, i) => {
          const h = "ABCD"[i];
          const benar = kunci === h;
          return (
            <div key={i} className="col-md-6">
              <div className={`rounded-3 p-3 d-flex align-items-center gap-3 h-100 ${benar ? "border border-4 border-success bg-success-subtle" : "border"}`} style={{ fontSize: `clamp(${1.2 * ukuran}rem, ${2.6 * ukuran}vw, ${2.1 * ukuran}rem)` }} data-opsi-layar={h}>
                <span className="rounded-circle text-white fw-bold d-inline-flex align-items-center justify-content-center flex-shrink-0" style={{ width: "2.2em", height: "2.2em", background: WARNA_KARTU[h] }}>{h}</span>
                <span className="flex-grow-1">{o}</span>
                {sebaran && <span className="fw-bold text-nowrap">{sebaran[h] || 0}</span>}
                {benar && <i className="bi bi-check-circle-fill text-success"></i>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function detikLalu(waktu, sekarang) {
  if (!waktu) return Infinity;
  return Math.max(0, (new Date(sekarang).getTime() - new Date(waktu).getTime()) / 1000);
}

export default function LayarProyektor({ idPaket, butir, siswa, onTutup }) {
  const ref = useRef(null);
  const [st, setSt] = useState(null); // keadaan dari HP guru
  const [lalu, setLalu] = useState(Infinity);
  const [galat, setGalat] = useState("");

  useEffect(() => { ref.current?.requestFullscreen?.().catch(() => {}); }, []);
  useEffect(() => {
    let aktif = true, pewaktu = null;
    const ambil = async () => {
      try {
        const r = await minta("GET", `/paket-soal/${idPaket}/kartu-langsung`);
        if (!aktif) return;
        setSt(r.data || null);
        setLalu(detikLalu(r.data?.waktu, r.sekarang));
        setGalat("");
      } catch (err) { if (aktif) setGalat(err.message || "Gagal tersambung"); }
      if (aktif) pewaktu = setTimeout(ambil, 1000);
    };
    ambil();
    return () => { aktif = false; clearTimeout(pewaktu); };
  }, [idPaket]);

  const tutup = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); onTutup(); };
  const b = st ? butir.find((x) => String(x.id) === String(st.id_butir)) : null;
  const jawab = (st && !Array.isArray(st.jawab) && st.jawab) || {};
  const tampil = !!st?.tampil;
  const kunci = b ? kunciKartu(b.soal) : null;
  const daftar = siswa.map((s, i) => ({ s, nomor: i + 1, huruf: jawab[i + 1] || null }));
  const sudah = daftar.filter((d) => d.huruf);
  const sebaran = {};
  sudah.forEach((d) => { sebaran[d.huruf] = (sebaran[d.huruf] || 0) + 1; });
  const nBenar = kunci ? sudah.filter((d) => d.huruf === kunci).length : 0;
  const tersambung = lalu < 20;

  return (
    <div ref={ref} className="position-fixed top-0 start-0 w-100 h-100 bg-white text-dark overflow-auto" style={{ zIndex: 1095 }} data-layar-proyektor>
      <div className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
        <span className={`badge ${tersambung ? "text-bg-success" : "text-bg-secondary"}`} data-sambung-layar>
          <i className={`bi ${tersambung ? "bi-broadcast" : "bi-phone"} me-1`}></i>
          {tersambung ? "Langsung dari HP guru" : st ? "HP guru belum mengirim lagi…" : "Menunggu HP guru membuka Kartu Kelas…"}
        </span>
        {galat && <span className="small text-danger">{galat}</span>}
        <button type="button" className="btn btn-outline-secondary btn-sm ms-auto" onClick={tutup}><i className="bi bi-x-lg me-1"></i>Tutup</button>
      </div>
      {!b ? (
        <div className="d-flex flex-column align-items-center justify-content-center text-center text-muted p-5" style={{ minHeight: "70vh" }}>
          <i className="bi bi-phone display-1 mb-3"></i>
          <div className="fs-3">Buka <b>Kartu Kelas</b> di HP guru (akun yang sama), lalu pilih soal.</div>
          <div className="fs-5 mt-2">Soal dan siswa yang sudah dipindai akan muncul di sini secara langsung.</div>
        </div>
      ) : (
        <div className="row g-0">
          <div className="col-lg-7 p-4" data-soal-layar>
            <IsiSoal b={b} kunci={tampil ? kunci : null} sebaran={tampil ? sebaran : null} />
            <div className="text-muted mt-4 fs-5">Putar kartu sehingga huruf jawabanmu berada di atas, lalu angkat kartunya.</div>
          </div>
          <div className="col-lg-5 p-4 bg-body-tertiary" style={{ minHeight: "calc(100vh - 50px)" }}>
            <div className="d-flex align-items-baseline gap-3 mb-3">
              <div className="display-5 fw-bold" data-jumlah-layar>{sudah.length}<span className="fs-3 text-muted"> / {siswa.length}</span></div>
              <div className="fs-4 text-muted">sudah menjawab</div>
              {tampil && kunci && <div className="fs-4 ms-auto text-success fw-semibold" data-benar-layar>{nBenar} benar</div>}
            </div>
            <div className="d-grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }} data-daftar-layar>
              {daftar.map((d) => {
                const benar = tampil && d.huruf && kunci ? d.huruf === kunci : null;
                const gaya = !d.huruf ? "bg-white border text-body-secondary" : benar === true ? "bg-success text-white" : benar === false ? "bg-danger text-white" : "bg-primary text-white";
                return (
                  <div key={d.nomor} className={`rounded-3 px-2 py-2 d-flex align-items-center gap-2 ${gaya}`} style={{ fontSize: "1.15rem", transition: "background-color .3s" }} data-layar-siswa={d.nomor}>
                    <span className="fw-bold">{d.nomor}</span>
                    <span className="text-truncate flex-grow-1">{String(d.s.nama_siswa || "").split(" ")[0]}</span>
                    {d.huruf && (tampil ? <span className="fw-bold">{d.huruf}</span> : <i className="bi bi-check-lg"></i>)}
                  </div>
                );
              })}
            </div>
            {st?.tersimpan != null && <div className="small text-muted mt-3"><i className="bi bi-cloud-check me-1"></i>Tersimpan {st.tersimpan} jawaban untuk soal ini.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
