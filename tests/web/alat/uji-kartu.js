// Uji cepat pembaca kartu kelas di Chromium tanpa server: node alat/uji-kartu.js
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const omr = path.join(__dirname, "../../../apps/web/components/omr");
const kode = ["ljk.js", "kartu.js"].map((f) => fs.readFileSync(path.join(omr, f), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n");

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent("<html><body></body></html>");
  await p.addScriptTag({ content: kode + "\nwindow.K = { gambarKartu, bacaKartu, alatCanvas, SISI_KARTU };" });
  const hasil = await p.evaluate(() => {
    const { gambarKartu, bacaKartu, alatCanvas, SISI_KARTU } = window.K;
    const kartu = (nomor, s) => {
      const c = document.createElement("canvas");
      c.width = 150 * s; c.height = 150 * s;
      const x = c.getContext("2d");
      x.fillStyle = "#f4f1ea"; x.fillRect(0, 0, c.width, c.height);
      gambarKartu(alatCanvas(x, s), { cx: 75, cy: 75, sisi: SISI_KARTU, nomor, nama: "Uji", kelas: "4A" });
      return c;
    };
    const foto = document.createElement("canvas");
    foto.width = 1920; foto.height = 1080;
    const f = foto.getContext("2d");
    const gr = f.createLinearGradient(0, 0, 1920, 1080); gr.addColorStop(0, "#6b6255"); gr.addColorStop(1, "#b9b0a0");
    f.fillStyle = gr; f.fillRect(0, 0, 1920, 1080);
    // [nomor, x, y, sudut putar (derajat), ukuran px]
    const susun = [[1, 200, 200, 0, 220], [2, 520, 220, 90, 180], [3, 820, 230, 180, 150], [4, 1100, 240, 270, 120], [5, 1360, 250, 8, 100],
      [6, 1600, 260, -10, 90], [12, 250, 620, 95, 80], [27, 520, 640, 172, 70], [50, 800, 650, 262, 64], [99, 1050, 660, 4, 60], [33, 1350, 700, 30, 140]];
    susun.forEach(([n, x, y, sudut, ukuran]) => {
      f.save(); f.translate(x, y); f.rotate((sudut * Math.PI) / 180);
      const k = kartu(n, 4); f.drawImage(k, -ukuran * 150 / SISI_KARTU / 2, -ukuran * 150 / SISI_KARTU / 2, ukuran * 150 / SISI_KARTU, ukuran * 150 / SISI_KARTU);
      f.restore();
    });
    const d = f.getImageData(0, 0, 1920, 1080);
    for (let i = 0; i < d.data.length; i += 4) { const z = (Math.random() - 0.5) * 36; d.data[i] += z; d.data[i + 1] += z; d.data[i + 2] += z; }
    const t0 = performance.now();
    const r = bacaKartu(d);
    return { ms: Math.round(performance.now() - t0), r: r.map((x) => `${x.nomor}:${x.huruf}(${x.jarak})`) };
  });
  console.log(JSON.stringify(hasil));
  await b.close();
})();
