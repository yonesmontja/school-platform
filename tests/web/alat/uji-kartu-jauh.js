// Batas jarak pembaca kartu: kartu makin kecil (sisi bingkai dalam px), diputar acak, buram & berderau.
// node alat/uji-kartu-jauh.js           → sapuan ukuran sintetis
// node alat/uji-kartu-jauh.js a.jpg ... → baca foto nyata (hasil "Simpan bingkai" dari HP)
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const omr = path.join(__dirname, "../../../apps/web/components/omr");
const kode = ["ljk.js", "kartu.js"].map((f) => fs.readFileSync(path.join(omr, f), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n");
const foto = process.argv.slice(2);

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent("<html><body></body></html>");
  await p.addScriptTag({ content: kode + "\nwindow.K = { gambarKartu, bacaKartu, alatCanvas, SISI_KARTU };" });
  if (foto.length) {
    for (const f of foto) {
      const data = "data:image/jpeg;base64," + fs.readFileSync(f).toString("base64");
      const r = await p.evaluate(async (data) => {
        const img = new Image(); img.src = data; await img.decode();
        const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext("2d"); x.drawImage(img, 0, 0);
        const t0 = performance.now();
        const h = window.K.bacaKartu(x.getImageData(0, 0, c.width, c.height));
        return { ukuran: `${c.width}×${c.height}`, ms: Math.round(performance.now() - t0), kartu: h.map((k) => `${k.nomor}:${k.huruf}(${k.jarak}, ${Math.round(Math.hypot(k.pojok[0][0] - k.pojok[1][0], k.pojok[0][1] - k.pojok[1][1]))}px)`) };
      }, data);
      console.log(path.basename(f), JSON.stringify(r));
    }
  } else {
    const r = await p.evaluate(() => {
      const { gambarKartu, bacaKartu, alatCanvas, SISI_KARTU } = window.K;
      const out = [];
      for (const blur of [0.6, 1.0, 1.4]) for (const ukuran of [14, 16, 18, 20, 22, 25, 28, 32, 36, 42]) {
        const W = 1920, H = 1080, n = 40;
        const foto = document.createElement("canvas"); foto.width = W; foto.height = H;
        const f = foto.getContext("2d");
        f.fillStyle = "#8a8070"; f.fillRect(0, 0, W, H);
        const k = (nomor) => { const c = document.createElement("canvas"); c.width = c.height = 600; const x = c.getContext("2d"); x.fillStyle = "#f4f1ea"; x.fillRect(0, 0, 600, 600); gambarKartu(alatCanvas(x, 4), { cx: 75, cy: 75, sisi: SISI_KARTU, nomor, nama: "Uji", kelas: "4A" }); return c; };
        const s = (ukuran * 150) / SISI_KARTU;
        const harap = [];
        for (let i = 0; i < n; i++) {
          const nomor = i + 1, sudut = Math.floor(Math.random() * 4) * 90 + (Math.random() - 0.5) * 30;
          const x = 60 + (i % 10) * 180, y = 120 + Math.floor(i / 10) * 240;
          f.save(); f.filter = `blur(${blur}px)`; f.translate(x, y); f.rotate((sudut * Math.PI) / 180); f.drawImage(k(nomor), -s / 2, -s / 2, s, s); f.restore();
          const putar = ((Math.round(sudut / 90) % 4) + 4) % 4;
          harap.push(`${nomor}:${["A", "D", "C", "B"][putar]}`);
        }
        const d = f.getImageData(0, 0, W, H);
        for (let i = 0; i < d.data.length; i += 4) { const z = (Math.random() - 0.5) * 30; d.data[i] += z; d.data[i + 1] += z; d.data[i + 2] += z; }
        const t0 = performance.now();
        const hh = bacaKartu(d); const h = hh.map((x) => `${x.nomor}:${x.huruf}`); const sl = hh.filter((x) => !harap.includes(`${x.nomor}:${x.huruf}`)).map((x) => `${x.nomor}:${x.huruf} j${x.jarak} (harap ${harap[x.nomor - 1]})`);
        const benar = h.filter((x) => harap.includes(x)).length;
        out.push(`blur ${blur} · bingkai ${ukuran}px (sel ${(ukuran / 7).toFixed(1)}px): benar ${benar}/${n}, salah ${h.length - benar}, ${Math.round(performance.now() - t0)} ms ${sl.join(" ")}`);
      }
      return out;
    });
    console.log(r.join("\n"));
  }
  await b.close();
})();
