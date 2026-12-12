// Layanan cetak PDF (Dokumen Teknis): core-api mengirim HTML lengkap, Chrome headless milik Remotion mencetaknya ke PDF
// (ukuran kertas, margin, kepala/kaki halaman bernomor, bookmark dari judul). Hanya menerima permintaan berkunci
// X-Render-Secret yang sama dengan antrean render video. Satu cetakan dikerjakan dalam satu waktu.
// puppeteer-core ikut terpasang sebagai dependensi Revideo (node_modules/puppeteer-core).
import http from "node:http";
import puppeteer from "puppeteer-core";

const PORT_PDF = Number(process.env.PORT_PDF || 9124);
const BATAS_BYTE = 40 * 1024 * 1024;

let peramban = null;
let antrean = Promise.resolve();

async function buka(executablePath) {
  if (peramban?.connected) return peramban;
  peramban = await puppeteer.launch({
    executablePath,
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });
  return peramban;
}

/** Cetak satu dokumen HTML menjadi PDF (Buffer). opsi: kertas, margin, kepala, kaki, rentang. */
async function cetak(executablePath, { html, kertas = "A4", margin = {}, kepala = "", kaki = "", rentang = "" }) {
  const b = await buka(executablePath);
  const hal = await b.newPage();
  try {
    await hal.setContent(html, { waitUntil: "load", timeout: 60_000 });
    await hal.evaluate(() => document.fonts.ready);
    const pakaiKepalaKaki = Boolean(kepala || kaki);
    return Buffer.from(await hal.pdf({
      format: kertas,
      printBackground: true,
      margin,
      displayHeaderFooter: pakaiKepalaKaki,
      headerTemplate: kepala || "<span></span>",
      footerTemplate: kaki || "<span></span>",
      pageRanges: rentang || "",
      outline: true,
      tagged: true,
      timeout: 180_000,
    }));
  } finally {
    await hal.close().catch(() => {});
  }
}

export function mulaiLayananPdf({ kunci, executablePath, log }) {
  http.createServer((req, res) => {
    const tolak = (kode, pesan) => { res.writeHead(kode, { "Content-Type": "application/json" }); res.end(JSON.stringify({ message: pesan })); };
    if (req.method !== "POST" || req.url !== "/pdf") return tolak(404, "Tidak ditemukan.");
    if (!kunci || req.headers["x-render-secret"] !== kunci) return tolak(403, "Kunci render tidak cocok.");
    const potong = [];
    let ukuran = 0;
    req.on("data", (c) => { ukuran += c.length; if (ukuran <= BATAS_BYTE) potong.push(c); });
    req.on("end", () => {
      if (ukuran > BATAS_BYTE) return tolak(413, "HTML terlalu besar.");
      let opsi;
      try { opsi = JSON.parse(Buffer.concat(potong).toString("utf8")); } catch { return tolak(422, "JSON tidak valid."); }
      if (typeof opsi?.html !== "string" || !opsi.html) return tolak(422, "html wajib diisi.");
      const mulai = Date.now();
      // Antre agar dua cetakan besar tidak berebut memori dengan render video
      antrean = antrean.then(() => cetak(executablePath, opsi)).then((pdf) => {
        log("pdf selesai", `${(pdf.length / 1024).toFixed(0)} KB`, `${Date.now() - mulai} ms`, opsi.rentang ? `halaman ${opsi.rentang}` : "");
        res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": pdf.length });
        res.end(pdf);
      }).catch((e) => {
        log("pdf gagal", e.message);
        peramban?.close().catch(() => {});
        peramban = null;
        tolak(500, `Gagal mencetak PDF: ${e.message}`);
      });
    });
  }).listen(PORT_PDF, "0.0.0.0", () => log(`layanan PDF siap di :${PORT_PDF}`));
}
