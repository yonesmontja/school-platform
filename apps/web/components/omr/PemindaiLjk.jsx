"use client";
// Pemindai LJK bulatan dengan kamera HP (atau dari foto). Membaca terus-menerus; bila hasil yang sama terbaca dua kali
// berturut-turut, jawaban siswa itu dikirim ke onHasil lalu pemindai berhenti sejenak. Semua pembacaan di perangkat.
import { useCallback, useEffect, useRef, useState } from "react";
import { bacaLjk } from "./ljk";
import { bukaKamera, pesanKamera } from "./kamera";

const SISI = 1200; // sisi terpanjang gambar yang dibaca

function keImageData(sumber, w, h) {
  const s = Math.min(1, SISI / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(sumber, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export default function PemindaiLjk({ tata, siswa, onHasil, onTutup }) {
  const video = useRef(null);
  const [status, setStatus] = useState("Menyiapkan kamera…");
  const [terakhir, setTerakhir] = useState(null); // {nama, nomor, jawaban, peringatan, waktu}
  const [kamera, setKamera] = useState(true);
  const sebelum = useRef(null);
  const jeda = useRef(0);

  const sudahFoto = useRef(false); // ada foto yang sudah dibaca: pesan kamera gagal tidak menimpa hasilnya

  const proses = useCallback((img, paksa = false) => {
    const h = bacaLjk(img, tata);
    if (!h.ok) { setStatus(h.alasan); sebelum.current = null; return h; }
    const s = siswa[h.nomor - 1];
    if (!s) { setStatus(`No. urut ${h.nomor} tidak ada di daftar kelas ini.`); return h; }
    const kunci = `${h.nomor}|${JSON.stringify(h.jawaban)}`;
    if (!paksa && sebelum.current !== kunci) { sebelum.current = kunci; setStatus(`Terbaca: ${s.nama_siswa}. Tahan sebentar…`); return { ...h, stabil: false }; }
    sebelum.current = null;
    jeda.current = Date.now() + 2500;
    setTerakhir({ nama: s.nama_siswa, nomor: h.nomor, jawaban: h.jawaban, peringatan: h.peringatan, waktu: new Date() });
    setStatus(`Tersimpan: ${s.nama_siswa}. Arahkan ke lembar berikutnya.`);
    try { navigator.vibrate?.(120); } catch { /* tidak didukung */ }
    onHasil(s, h);
    return { ...h, stabil: true };
  }, [tata, siswa, onHasil]);

  useEffect(() => {
    if (!kamera) return;
    let aliran = null, aktif = true, pewaktu = null;
    (async () => {
      try {
        aliran = await bukaKamera([1920]);
        if (!aktif) { aliran.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = aliran;
        await video.current.play();
        if (!sudahFoto.current) setStatus("Arahkan kamera ke LJK sampai keempat penanda sudut terlihat.");
        const putar = () => {
          if (!aktif) return;
          const v = video.current;
          if (v && v.videoWidth && Date.now() > jeda.current) proses(keImageData(v, v.videoWidth, v.videoHeight));
          pewaktu = setTimeout(putar, 350);
        };
        putar();
      } catch (err) {
        if (!aktif) return;
        const pesan = await pesanKamera(err);
        if (aktif && !sudahFoto.current) setStatus(pesan);
        setKamera(false);
      }
    })();
    return () => { aktif = false; clearTimeout(pewaktu); aliran?.getTracks().forEach((t) => t.stop()); };
  }, [kamera, proses]);

  const dariFoto = async (berkas) => {
    if (!berkas) return;
    sudahFoto.current = true;
    jeda.current = Infinity; // kamera berhenti membaca selama foto diproses
    setStatus("Membaca foto…");
    try {
      const bmp = await createImageBitmap(berkas);
      sebelum.current = null;
      proses(keImageData(bmp, bmp.width, bmp.height), true); // foto diam: sekali baca langsung dianggap stabil
    } catch {
      setStatus("Foto tidak bisa dibuka. Pakai berkas gambar JPG/PNG.");
    }
    jeda.current = Date.now() + 5000; // hasil foto tetap terbaca beberapa detik sebelum kamera melanjutkan
  };

  return (
    <div className="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-75 d-flex align-items-center justify-content-center" style={{ zIndex: 1080 }} data-pemindai-ljk>
      <div className="bg-body rounded shadow p-2" style={{ width: "min(560px, 96vw)", maxHeight: "96vh", overflow: "auto" }}>
        <div className="d-flex align-items-center mb-2">
          <b className="me-auto"><i className="bi bi-upc-scan me-1"></i>Pindai LJK</b>
          <button type="button" className="btn-close" aria-label="Tutup" onClick={onTutup}></button>
        </div>
        {kamera && <video ref={video} playsInline muted className="w-100 rounded bg-black" style={{ maxHeight: "55vh", objectFit: "contain" }} />}
        <div className="small my-2" data-status-pindai>{status}</div>
        {!kamera && (
          <button type="button" className="btn btn-sm btn-outline-primary mb-2" onClick={() => { setStatus("Menyiapkan kamera…"); setKamera(true); }} data-coba-kamera>
            <i className="bi bi-camera me-1"></i>Coba lagi kamera
          </button>
        )}
        <label className="btn btn-outline-secondary btn-sm">
          <i className="bi bi-image me-1"></i>Pindai dari foto
          <input type="file" accept="image/*" className="d-none" data-pindai-foto onChange={(e) => { dariFoto(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {terakhir && (
          <div className="border rounded p-2 mt-2 small" data-hasil-pindai>
            <div className="fw-semibold">{terakhir.nama} <span className="text-muted">(no. {terakhir.nomor})</span></div>
            <div className="text-break">{tata.baris.filter((b, i, a) => a.findIndex((x) => x.idButir === b.idButir) === i).map((b) => `${b.nomor}:${terakhir.jawaban[b.idButir] || "-"}`).join("  ")}</div>
            {terakhir.peringatan?.length > 0 && <div className="text-warning-emphasis">{terakhir.peringatan.join("; ")}</div>}
          </div>
        )}
        {tata.dilewati.length > 0 && <div className="small text-muted mt-2">Nomor {tata.dilewati.join(", ")} tidak ada di LJK (bukan pilihan ganda/benar-salah); isi lewat lembar koreksi.</div>}
      </div>
    </div>
  );
}
