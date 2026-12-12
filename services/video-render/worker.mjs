// Layanan render Video Belajar (Fase 19 Tahap C, jalur B). Mengambil antrean dari core-api, membuat narasi suara
// (Piper lokal, atau ElevenLabs/Gemini lewat core-api), merender MP4 + sampul dengan Remotion atau Revideo (sesuai
// mesin video), menyimpan hasil ke storage core-api (/hasil = storage/app/public), lalu melapor selesai/gagal.
// Satu video dikerjakan dalam satu waktu. Revideo (MIT) hanya untuk video rakitan Studio; templat lain tetap Remotion.
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { narasiPembuka, narasiPenutup } from "./templat/narasi.js";
import { mulaiLayananPdf } from "./pdf.mjs";

const API = process.env.API_INTERNAL || "http://core-api:8000";
const KUNCI = process.env.RENDER_SECRET || "";
const HASIL = process.env.HASIL || "/hasil";
const SUARA = "/tmp/suara";
const PORT = 9123;
const PUSTAKA = process.env.PUSTAKA || "/opt/pustaka"; // emoji 3D & ikon Studio (salinan apps/web/public/pustaka)
const MODEL_PIPER = process.env.MODEL_PIPER || "/opt/piper/id_ID-news_tts-medium.onnx";
const KONKURENSI = Number(process.env.KONKURENSI || 2);
// Antrean mesin yang dilayani (urut prioritas). MESIN=REMOTION menonaktifkan Revideo di layanan ini.
const MESIN = (process.env.MESIN || "REMOTION,REVIDEO").split(",").map((m) => m.trim().toUpperCase()).filter(Boolean);
const BROWSER_REVIDEO = process.env.REVIDEO_BROWSER || undefined;
const JEDA_MS = 5000;

const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const kepala = { "X-Render-Secret": KUNCI, Accept: "application/json" };

fs.mkdirSync(SUARA, { recursive: true });
fs.mkdirSync(path.join(HASIL, "video"), { recursive: true });

// Berkas suara (dan gambar aset Studio dari storage core-api) dilayani lewat HTTP lokal agar bisa dipakai saat render
const TIPE_GAMBAR = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav", ".mp4": "video/mp4", ".webm": "video/webm" };
http.createServer((req, res) => {
  const jalur = decodeURIComponent(req.url.split("?")[0]);
  const pustaka = /^\/pustaka\/(emoji|ikon\/outline|ikon\/filled)\/[\w-]+\.(webp|svg)$/.exec(jalur);
  // Aset Studio, dan narasi/musik unduhan API render v1 (storage publik render-api/aset)
  const folder = jalur.startsWith("/storage/video-aset/") ? "video-aset" : jalur.startsWith("/storage/render-api/aset/") ? path.join("render-api", "aset") : null;
  const aset = !!pustaka || !!folder;
  const f = pustaka ? path.join(PUSTAKA, pustaka[1], path.basename(jalur))
    : folder ? path.join(HASIL, folder, path.basename(jalur)) : path.join(SUARA, path.basename(jalur));
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const tipe = aset ? TIPE_GAMBAR[path.extname(f).toLowerCase()] || "application/octet-stream" : "audio/wav";
  const ukuran = fs.statSync(f).size;
  // Permintaan Range (dipakai elemen <video> saat mencari posisi klip)
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (r && ukuran > 0) {
    const awal = r[1] === "" ? Math.max(0, ukuran - Number(r[2])) : Number(r[1]);
    const akhir = r[1] !== "" && r[2] !== "" ? Math.min(ukuran - 1, Number(r[2])) : ukuran - 1;
    if (awal > akhir || awal >= ukuran) { res.writeHead(416, { "Content-Range": `bytes */${ukuran}` }); return res.end(); }
    res.writeHead(206, { "Content-Type": tipe, "Access-Control-Allow-Origin": "*", "Accept-Ranges": "bytes", "Content-Range": `bytes ${awal}-${akhir}/${ukuran}`, "Content-Length": akhir - awal + 1 });
    return fs.createReadStream(f, { start: awal, end: akhir }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": tipe, "Access-Control-Allow-Origin": "*", "Accept-Ranges": "bytes", "Content-Length": ukuran });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, "127.0.0.1");

/** Lama WAV dalam detik dari kepala berkasnya. */
function durasiWav(file) {
  const b = fs.readFileSync(file);
  const byteRate = b.readUInt32LE(28);
  let i = 12;
  while (i < b.length - 8) {
    const id = b.toString("ascii", i, i + 4), size = b.readUInt32LE(i + 4);
    if (id === "data") return size / byteRate;
    i += 8 + size;
  }
  return (b.length - 44) / byteRate;
}

/** Piper: teks → WAV (sedikit lebih lambat dan berjeda agar mudah diikuti anak). */
function piper(teks, keluar) {
  return new Promise((ok, gagal) => {
    const p = spawn("python3", ["-m", "piper", "-m", MODEL_PIPER, "-f", keluar, "--length-scale", "1.12", "--sentence-silence", "0.35"]);
    let err = "";
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (kode) => (kode === 0 && fs.existsSync(keluar) ? ok() : gagal(new Error(`Piper gagal: ${err.slice(-300)}`))));
    p.stdin.end(teks);
  });
}

async function suaraBerbayar(suara, teks, keluar, opsi = {}) {
  // opsi.voice & opsi.laju dipakai suara Azure (API render v1): nama suara dari payload, bacaan dipercepat agar muat
  const res = await fetch(`${API}/api/internal/render/suara`, {
    method: "POST", headers: { ...kepala, "Content-Type": "application/json" }, body: JSON.stringify({ suara, teks, ...opsi }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Suara ${suara} gagal (HTTP ${res.status}).`);
  fs.writeFileSync(keluar, Buffer.from(await res.arrayBuffer()));
}

/** Buat semua narasi dan tempel audio + lamanya ke props. */
async function siapkanNarasi(job, props) {
  if (!job.suara || job.suara === "TANPA") return [];
  const perAdegan = (props.adegan || []).map((a, i) => [`a${i}`, a.narasi, (v) => { Object.assign(props.adegan[i], v); }, a.laju]);
  // Video rakitan Studio tidak punya layar pembuka/penutup otomatis
  const bagian = job.templat === "Rakitan" ? perAdegan : [
    ["pembuka", narasiPembuka(props.judul), (v) => { props.pembuka = { ...(props.pembuka || {}), ...v }; }],
    ...perAdegan,
    ["penutup", narasiPenutup(props.penutup?.teks), (v) => { props.penutup = { ...(props.penutup || {}), ...v }; }],
  ];
  const berkas = [];
  for (const [kunci, teks, pasang, laju] of bagian) {
    if (!String(teks || "").trim()) continue;
    const nama = `${job.id_video}-${kunci}-${crypto.randomBytes(4).toString("hex")}.wav`;
    const f = path.join(SUARA, nama);
    if (job.suara === "LOKAL") await piper(String(teks), f);
    // API render v1: Azure memakai nama suara payload; Gemini memakai suara pilihan (bawaan Charon) dengan gaya narator berita
    else await suaraBerbayar(job.suara, String(teks), f, job.suara === "AZURE" ? { voice: props.voice, laju: laju > 1 ? laju : undefined }
      : job.suara === "GEMINI" && props.voice_gemini ? { voice: props.voice_gemini, gaya: "berita", laju: laju > 1 ? laju : undefined } : {});
    berkas.push(f);
    pasang({ audio: `http://127.0.0.1:${PORT}/${nama}`, detik: Math.round(durasiWav(f) * 100) / 100 });
  }
  return berkas;
}

async function lapor(id, jalur, isi) {
  const res = await fetch(`${API}/api/internal/render/${id}/${jalur}`, { method: "POST", headers: { ...kepala, "Content-Type": "application/json" }, body: JSON.stringify(isi) });
  if (!res.ok) log(`Lapor ${jalur} gagal: HTTP ${res.status}`);
}

async function kerjakan(job, serveUrl) {
  const props = JSON.parse(JSON.stringify(job.props || {}));
  props.judul = props.judul || job.judul;
  props.asetDasar = `http://127.0.0.1:${PORT}`; // gambar /storage/video-aset/… dibaca dari storage lokal
  const revideo = job.mesin === "REVIDEO";
  if (revideo && job.templat !== "Rakitan") throw new Error("Mesin Revideo hanya untuk video rakitan Studio; templat ini dirender dengan Remotion.");
  log(`Render ${job.id_video} (${job.templat}, mesin ${revideo ? "Revideo" : "Remotion"}, suara ${job.suara}, ${props.adegan?.length || 0} adegan)`);
  const berkasSuara = await siapkanNarasi(job, props);
  try {
    if (revideo) {
      const { renderRevideo } = await import("./revideo/render.mjs");
      const nama = `vid_${crypto.randomBytes(10).toString("hex")}`;
      const mp4 = path.join(HASIL, "video", `${nama}.mp4`);
      const { detik } = await renderRevideo(props, mp4, path.join(HASIL, "video", `poster_${nama}.jpg`), { browser: BROWSER_REVIDEO });
      await lapor(job.id_video, "selesai", { file_url: `/storage/video/${nama}.mp4`, poster_url: `/storage/video/poster_${nama}.jpg`, durasi_detik: Math.max(1, Math.round(detik)) });
      log(`Selesai ${job.id_video} (Revideo): ${(fs.statSync(mp4).size / 1024 / 1024).toFixed(1)} MB, ${Math.round(detik)} detik`);
      return;
    }
    const composition = await selectComposition({ serveUrl, id: job.templat, inputProps: props });
    const nama = `vid_${crypto.randomBytes(10).toString("hex")}`;
    const mp4 = path.join(HASIL, "video", `${nama}.mp4`);
    const jpg = path.join(HASIL, "video", `poster_${nama}.jpg`);
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 26, outputLocation: mp4, inputProps: props, concurrency: KONKURENSI });
    await renderStill({ composition, serveUrl, output: jpg, inputProps: props, frame: Math.min(composition.durationInFrames - 1, Math.round(composition.fps * 6)), imageFormat: "jpeg", jpegQuality: 80 });
    await lapor(job.id_video, "selesai", { file_url: `/storage/video/${nama}.mp4`, poster_url: `/storage/video/poster_${nama}.jpg`, durasi_detik: Math.max(1, Math.round(composition.durationInFrames / composition.fps)) });
    log(`Selesai ${job.id_video}: ${(fs.statSync(mp4).size / 1024 / 1024).toFixed(1)} MB, ${Math.round(composition.durationInFrames / composition.fps)} detik`);
  } finally {
    berkasSuara.forEach((f) => fs.rmSync(f, { force: true }));
  }
}

async function utama() {
  if (!KUNCI) { log("RENDER_SECRET belum diisi; layanan render berhenti."); process.exit(1); }
  await ensureBrowser();
  // Cetak PDF Dokumen Teknis memakai Chrome headless yang sama (berjalan berdampingan dengan antrean video)
  mulaiLayananPdf({ kunci: KUNCI, executablePath: BROWSER_REVIDEO, log });
  log("Menyiapkan bundel templat…");
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.jsx") });
  log(`Layanan render siap (mesin: ${MESIN.join(", ")}); menunggu antrean.`);
  for (;;) {
    let job = null;
    for (const mesin of MESIN) {
      try {
        const res = await fetch(`${API}/api/internal/render/berikut?mesin=${mesin}`, { headers: kepala });
        job = res.ok ? (await res.json()).data : null;
        if (!res.ok) log(`Antrean ${mesin} tidak bisa dibaca: HTTP ${res.status}`);
      } catch (e) { log(`core-api belum bisa dihubungi: ${e.message}`); break; }
      if (job) break;
    }
    if (!job) { await tunggu(JEDA_MS); continue; }
    try { await kerjakan(job, serveUrl); }
    catch (e) {
      log(`Gagal ${job.id_video}: ${e.message}`);
      await lapor(job.id_video, "gagal", { pesan: String(e.message || e).slice(0, 1500) });
    }
  }
}

utama();
