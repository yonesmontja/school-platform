"use client";
// Kartu jawaban kelas (mirip Plickers): guru menampilkan satu soal, siswa mengangkat kartu dengan huruf jawabannya di atas,
// guru memindai seluruh kelas dengan kamera HP. Jawaban per kartu diperbarui terus (siswa boleh mengganti), lalu disimpan
// ke lembar koreksi paket untuk soal itu. Semua pembacaan di perangkat.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bacaKartu, kunciKartu, teksKartu } from "./kartu";
import { srcGambar, srcSvg } from "@/components/banksoal/PratinjauSoal";

const SISI = 1920; // kartu di belakang kelas kecil, jadi baca resolusi penuh kamera
const WARNA = { A: "#d63384", B: "#0d6efd", C: "#fd7e14", D: "#198754" };

function keImageData(sumber, w, h) {
  const s = Math.min(1, SISI / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(sumber, 0, 0, c.width, c.height);
  return { img: ctx.getImageData(0, 0, c.width, c.height), skala: s };
}

/** Tampilan soal besar untuk proyektor/layar kelas. */
function LayarSoal({ b, onTutup }) {
  const s = b.soal;
  const opsi = s.bentuk === "BENAR_SALAH" ? ["Benar", "Salah"] : s.isi?.pilihan || [];
  const ref = useRef(null);
  useEffect(() => { ref.current?.requestFullscreen?.().catch(() => {}); }, []);
  const tutup = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); onTutup(); };
  return (
    <div ref={ref} className="position-fixed top-0 start-0 w-100 h-100 bg-white text-dark p-4 overflow-auto" style={{ zIndex: 1090 }} data-layar-soal>
      <button type="button" className="btn btn-outline-secondary position-absolute top-0 end-0 m-3" onClick={tutup}><i className="bi bi-x-lg me-1"></i>Tutup</button>
      <div className="mx-auto" style={{ maxWidth: 1100 }}>
        <div className="text-muted fs-4 mb-2">Soal {b.nomor}</div>
        <div className="fw-semibold mb-3" style={{ fontSize: "clamp(1.4rem, 3.2vw, 2.6rem)", whiteSpace: "pre-wrap" }}>
          {s.bentuk === "BENAR_SALAH" ? s.isi?.pernyataan?.[0] || s.pertanyaan : s.pertanyaan}
        </div>
        {s.bentuk === "BENAR_SALAH" && s.pertanyaan && <div className="fs-4 text-muted mb-3">{s.pertanyaan}</div>}
        {(s.gambar_svg || s.gambar_url) && <img src={s.gambar_svg ? srcSvg(s.gambar_svg) : srcGambar(s.gambar_url)} alt="Gambar soal" className="d-block mb-3 border rounded" style={{ maxWidth: "100%", maxHeight: "38vh" }} />}
        <div className="row g-3">
          {opsi.map((o, i) => (
            <div key={i} className="col-md-6">
              <div className="border rounded-3 p-3 d-flex align-items-center gap-3 h-100" style={{ fontSize: "clamp(1.2rem, 2.6vw, 2.1rem)" }}>
                <span className="rounded-circle text-white fw-bold d-inline-flex align-items-center justify-content-center flex-shrink-0" style={{ width: "2.2em", height: "2.2em", background: WARNA["ABCD"[i]] }}>{"ABCD"[i]}</span>
                <span>{o}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="text-muted mt-4 fs-5">Putar kartu sehingga huruf jawabanmu berada di atas, lalu angkat kartunya.</div>
      </div>
    </div>
  );
}

export default function KartuKelas({ butir, siswa, onSimpan, onTutup }) {
  const video = useRef(null);
  const lapis = useRef(null);
  const [idx, setIdx] = useState(0);
  const [jawab, setJawab] = useState({}); // nomor kartu → huruf
  const [tampil, setTampil] = useState(false); // tampilkan huruf & sebaran
  const [layar, setLayar] = useState(false);
  const [kamera, setKamera] = useState(true);
  const [status, setStatus] = useState("Menyiapkan kamera…");
  const [menyimpan, setMenyimpan] = useState(false);
  const sudahFoto = useRef(false);
  const b = butir[idx];

  const proses = useCallback((img, skala) => {
    const hasil = bacaKartu(img);
    if (hasil.length) setJawab((j) => ({ ...j, ...Object.fromEntries(hasil.map((h) => [h.nomor, h.huruf])) }));
    const c = lapis.current;
    if (c) { // gambar kotak kartu yang terbaca di atas video
      const v = video.current;
      c.width = v?.videoWidth || img.width / skala; c.height = v?.videoHeight || img.height / skala;
      const x = c.getContext("2d");
      x.clearRect(0, 0, c.width, c.height);
      x.lineWidth = Math.max(3, c.width / 300); x.strokeStyle = "#20c997"; x.fillStyle = "#20c997"; x.font = `bold ${Math.max(16, c.width / 50)}px Arial`;
      hasil.forEach((h) => {
        const p = h.pojok.map(([px, py]) => [px / skala, py / skala]);
        x.beginPath(); p.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.stroke();
        x.fillText(String(h.nomor), p[0][0], p[0][1] - 6);
      });
    }
    return hasil;
  }, []);

  useEffect(() => {
    if (!kamera) return;
    let aliran = null, aktif = true, pewaktu = null;
    (async () => {
      try {
        aliran = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!aktif) return;
        video.current.srcObject = aliran;
        await video.current.play();
        setStatus("Arahkan kamera ke kelas. Kartu yang terbaca diberi kotak hijau.");
        const putar = () => {
          if (!aktif) return;
          const v = video.current;
          if (v && v.videoWidth) { const { img, skala } = keImageData(v, v.videoWidth, v.videoHeight); proses(img, skala); }
          pewaktu = setTimeout(putar, 250);
        };
        putar();
      } catch {
        if (!sudahFoto.current) setStatus("Kamera tidak bisa dibuka. Izinkan akses kamera, atau pakai Pindai dari foto.");
        setKamera(false);
      }
    })();
    return () => { aktif = false; clearTimeout(pewaktu); aliran?.getTracks().forEach((t) => t.stop()); };
  }, [kamera, proses]);

  const dariFoto = async (berkas) => {
    if (!berkas) return;
    sudahFoto.current = true;
    try {
      const bmp = await createImageBitmap(berkas);
      const { img, skala } = keImageData(bmp, bmp.width, bmp.height);
      const h = proses(img, skala);
      setStatus(h.length ? `Terbaca ${h.length} kartu dari foto.` : "Tidak ada kartu yang terbaca di foto ini.");
    } catch { setStatus("Foto tidak bisa dibuka. Pakai berkas gambar JPG/PNG."); }
  };

  // Jawaban per siswa (nomor kartu = nomor urut di lembar koreksi)
  const daftar = useMemo(() => siswa.map((s, i) => ({ s, nomor: i + 1, huruf: jawab[i + 1] || null })), [siswa, jawab]);
  const asing = Object.keys(jawab).map(Number).filter((n) => n > siswa.length);
  const kunci = b ? kunciKartu(b.soal) : null;
  const opsi = b ? (b.soal.bentuk === "BENAR_SALAH" ? ["A", "B"] : "ABCD".slice(0, (b.soal.isi?.pilihan || []).length).split("")) : [];
  const sudah = daftar.filter((d) => d.huruf);
  const sebaran = opsi.map((o) => ({ o, n: sudah.filter((d) => d.huruf === o).length }));
  const tidakSah = sudah.filter((d) => !opsi.includes(d.huruf));

  const pindah = (i) => { setIdx(i); setJawab({}); setTampil(false); setStatus("Soal berganti. Minta siswa mengangkat kartu lagi."); };

  const simpan = async (lanjut) => {
    const isi = sudah.map((d) => ({ s: d.s, teks: teksKartu(b.soal, d.huruf) })).filter((d) => d.teks);
    if (!isi.length) { setStatus("Belum ada jawaban kartu yang sah untuk disimpan."); return; }
    setMenyimpan(true);
    try {
      await onSimpan(b.id, isi);
      setStatus(`Tersimpan: ${isi.length} jawaban untuk soal ${b.nomor}.`);
      if (lanjut && idx < butir.length - 1) pindah(idx + 1);
    } catch (err) {
      setStatus(`Belum tersimpan: ${err.message}`);
    } finally { setMenyimpan(false); }
  };

  if (!b) return null;
  return (
    <div className="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-75 d-flex align-items-center justify-content-center" style={{ zIndex: 1080 }} data-kartu-kelas>
      <div className="bg-body rounded shadow p-2" style={{ width: "min(760px, 98vw)", maxHeight: "98vh", overflow: "auto" }}>
        <div className="d-flex align-items-center gap-2 mb-2">
          <b className="me-auto"><i className="bi bi-person-badge me-1"></i>Kartu Kelas</b>
          <button type="button" className="btn-close" aria-label="Tutup" onClick={onTutup}></button>
        </div>
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={idx === 0} onClick={() => pindah(idx - 1)} aria-label="Soal sebelumnya"><i className="bi bi-chevron-left"></i></button>
          <select className="form-select form-select-sm w-auto" value={idx} onChange={(e) => pindah(Number(e.target.value))} aria-label="Pilih soal">
            {butir.map((x, i) => <option key={x.id} value={i}>Soal {x.nomor}: {String(x.soal.pertanyaan || "").slice(0, 50)}</option>)}
          </select>
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={idx >= butir.length - 1} onClick={() => pindah(idx + 1)} aria-label="Soal berikutnya"><i className="bi bi-chevron-right"></i></button>
          <button type="button" className="btn btn-sm btn-outline-primary ms-auto" onClick={() => setLayar(true)} data-tampil-soal><i className="bi bi-display me-1"></i>Tampilkan soal</button>
        </div>
        {kamera && (
          <div className="position-relative mb-2">
            <video ref={video} playsInline muted className="w-100 rounded bg-black d-block" style={{ maxHeight: "48vh", objectFit: "contain" }} />
            <canvas ref={lapis} className="position-absolute top-0 start-0 w-100 h-100" style={{ objectFit: "contain", pointerEvents: "none" }} />
          </div>
        )}
        {!kamera && <canvas ref={lapis} className="d-none" />}
        <div className="small mb-2" data-status-kartu>{status}</div>
        <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
          <span className="badge text-bg-secondary" data-jumlah-kartu>{sudah.length} dari {siswa.length} menjawab</span>
          <div className="form-check form-switch mb-0 small">
            <input className="form-check-input" type="checkbox" id="tampilJawabKartu" checked={tampil} onChange={(e) => setTampil(e.target.checked)} />
            <label className="form-check-label" htmlFor="tampilJawabKartu">Tampilkan jawaban</label>
          </div>
          <label className="btn btn-outline-secondary btn-sm ms-auto mb-0">
            <i className="bi bi-image me-1"></i>Pindai dari foto
            <input type="file" accept="image/*" className="d-none" data-kartu-foto onChange={(e) => { dariFoto(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {tampil && (
          <div className="mb-2" data-sebaran-kartu>
            {sebaran.map(({ o, n }) => (
              <div key={o} className="d-flex align-items-center gap-2 small mb-1">
                <b style={{ width: "1.5em", color: WARNA[o] }}>{o}</b>
                <div className="flex-grow-1 bg-body-secondary rounded" style={{ height: 14 }}>
                  <div className="rounded h-100" style={{ width: `${sudah.length ? (n / sudah.length) * 100 : 0}%`, background: WARNA[o] }}></div>
                </div>
                <span style={{ width: "4.5em" }}>{n} siswa{kunci === o ? " ✓" : ""}</span>
              </div>
            ))}
          </div>
        )}
        <div className="d-flex flex-wrap gap-1 mb-2" data-daftar-kartu>
          {daftar.map((d) => {
            const benar = tampil && d.huruf && kunci ? d.huruf === kunci : null;
            const kelas = !d.huruf ? "border text-body-secondary" : benar === true ? "text-bg-success" : benar === false ? "text-bg-danger" : "text-bg-primary";
            return (
              <span key={d.nomor} className={`badge fw-normal ${kelas}`} title={d.s.nama_siswa} data-kartu-siswa={d.nomor}>
                {d.nomor}. {String(d.s.nama_siswa || "").split(" ")[0]}{tampil && d.huruf ? `: ${d.huruf}` : d.huruf ? " ✓" : ""}
              </span>
            );
          })}
        </div>
        {asing.length > 0 && <div className="small text-warning-emphasis mb-1">Kartu no. {asing.join(", ")} tidak ada di daftar kelas ini.</div>}
        {tidakSah.length > 0 && <div className="small text-warning-emphasis mb-1">Jawaban di luar pilihan soal ini (tidak disimpan): {tidakSah.map((d) => `${d.nomor}:${d.huruf}`).join(", ")}.</div>}
        <div className="d-flex gap-2 justify-content-end">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setJawab({})} disabled={!sudah.length && !asing.length}>Ulang soal ini</button>
          <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => simpan(false)} disabled={menyimpan} data-simpan-kartu>Simpan</button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => simpan(true)} disabled={menyimpan || idx >= butir.length - 1}>Simpan & soal berikutnya</button>
        </div>
        <div className="small text-muted mt-2">Nomor kartu = nomor urut siswa di lembar koreksi (sama dengan nomor LJK). Siswa boleh mengganti jawaban selama pemindaian; yang terbaca terakhir yang disimpan.</div>
      </div>
      {layar && <LayarSoal b={b} onTutup={() => setLayar(false)} />}
    </div>
  );
}
