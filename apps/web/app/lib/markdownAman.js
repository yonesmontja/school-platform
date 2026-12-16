// Markdown → HTML yang aman untuk jawaban AI: semua teks di-escape dulu, lalu hanya pola Markdown yang dikenal diubah
// menjadi tag (judul, tebal/miring, kode, daftar, tabel, kutipan, garis, tautan http/https). Tidak ada HTML mentah lolos.

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function sebaris(teks) {
  const kode = [];
  let s = esc(teks).replace(/`([^`]+)`/g, (_, k) => { kode.push(k); return `\u0000${kode.length - 1}\u0000`; });
  s = s
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${kode[Number(i)]}</code>`);
}

const selTabel = (baris) => baris.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** Ubah teks Markdown menjadi HTML aman. */
export function markdownKeHtml(md) {
  const baris = String(md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < baris.length) {
    const b = baris[i];
    // Blok kode berpagar
    const pagar = b.match(/^\s*```\s*([\w+-]*)/);
    if (pagar) {
      const isi = [];
      i++;
      while (i < baris.length && !/^\s*```/.test(baris[i])) isi.push(baris[i++]);
      i++;
      out.push(`<pre class="md-kode"><code>${esc(isi.join("\n"))}</code></pre>`);
      continue;
    }
    if (!b.trim()) { i++; continue; }
    const judul = b.match(/^(#{1,6})\s+(.*)$/);
    if (judul) { const n = Math.min(6, judul[1].length + 2); out.push(`<h${n}>${sebaris(judul[2])}</h${n}>`); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(b)) { out.push("<hr>"); i++; continue; }
    // Tabel: baris header + baris pemisah |---|
    if (b.includes("|") && i + 1 < baris.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(baris[i + 1])) {
      const kepala = selTabel(b);
      i += 2;
      const isi = [];
      while (i < baris.length && baris[i].includes("|") && baris[i].trim()) isi.push(selTabel(baris[i++]));
      out.push(`<div class="table-responsive"><table class="table table-sm table-bordered md-tabel"><thead><tr>${kepala.map((c) => `<th>${sebaris(c)}</th>`).join("")}</tr></thead><tbody>${
        isi.map((r) => `<tr>${kepala.map((_, k) => `<td>${sebaris(r[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(b)) {
      const isi = [];
      while (i < baris.length && /^\s*>/.test(baris[i])) isi.push(baris[i++].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote class="md-kutip">${markdownKeHtml(isi.join("\n"))}</blockquote>`);
      continue;
    }
    // Daftar (bersarang sederhana menurut indentasi)
    if (/^\s*([-*+]|\d+[.)])\s+/.test(b)) {
      const item = [];
      while (i < baris.length && (/^\s*([-*+]|\d+[.)])\s+/.test(baris[i]) || (/^\s{2,}\S/.test(baris[i]) && item.length))) {
        const m = baris[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m) item.push({ indent: m[1].replace(/\t/g, "    ").length, urut: /\d/.test(m[2]), teks: m[3] });
        else item[item.length - 1].teks += ` ${baris[i].trim()}`;
        i++;
      }
      out.push(susunDaftar(item));
      continue;
    }
    const para = [];
    while (i < baris.length && baris[i].trim() && !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+[.)])\s+)/.test(baris[i])
      && !(baris[i].includes("|") && i + 1 < baris.length && /^\s*\|?\s*:?-{2,}/.test(baris[i + 1]))) para.push(sebaris(baris[i++]));
    out.push(`<p>${para.join("<br>")}</p>`);
  }
  return out.join("");
}

// ===================== Markdown → blok dokumen (untuk Word/PDF di eksporBlok) & tabel (Excel) =====================
const polos = (t) => String(t ?? "")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)")
  .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1$2").replace(/~~([^~]+)~~/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
const POLA_TABEL = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const AWAL_DAFTAR = /^\s*([-*+]|\d+[.)])\s+/;

/**
 * Ubah Markdown menjadi blok eksporBlok: { t: "judul" | "h" | "p" | "li" | "tabel" }.
 * Judul dokumen: "# …" pertama bila ada di baris paling atas, selain itu `judul` cadangan.
 */
export function markdownKeBlok(md, { judul = "Dokumen", sub } = {}) {
  const baris = String(md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blok = [];
  let i = 0;
  while (i < baris.length && !baris[i].trim()) i++;
  const atas = baris[i]?.match(/^#\s+(.*)$/);
  blok.push({ t: "judul", teks: atas ? polos(atas[1]) : judul, sub });
  if (atas) i++;
  while (i < baris.length) {
    const b = baris[i];
    if (/^\s*```/.test(b)) {
      const isi = [];
      i++;
      while (i < baris.length && !/^\s*```/.test(baris[i])) isi.push(baris[i++]);
      i++;
      if (isi.length) blok.push({ t: "p", teks: isi.join("\n"), kecil: true });
      continue;
    }
    if (!b.trim() || /^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(b)) { i++; continue; }
    const h = b.match(/^#{1,6}\s+(.*)$/);
    if (h) { blok.push({ t: "h", teks: polos(h[1]) }); i++; continue; }
    if (b.includes("|") && i + 1 < baris.length && POLA_TABEL.test(baris[i + 1])) {
      const kolom = selTabel(b).map(polos);
      i += 2;
      const isi = [];
      while (i < baris.length && baris[i].includes("|") && baris[i].trim()) isi.push(selTabel(baris[i++]).map(polos));
      blok.push({ t: "tabel", kolom, baris: isi });
      continue;
    }
    if (/^\s*>/.test(b)) {
      const isi = [];
      while (i < baris.length && /^\s*>/.test(baris[i])) isi.push(polos(baris[i++].replace(/^\s*>\s?/, "")));
      blok.push({ t: "p", teks: isi.filter(Boolean).join("\n"), miring: true });
      continue;
    }
    if (AWAL_DAFTAR.test(b)) {
      while (i < baris.length && (AWAL_DAFTAR.test(baris[i]) || (/^\s{2,}\S/.test(baris[i]) && blok[blok.length - 1]?.t === "li"))) {
        const m = baris[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m) {
          const dalam = m[1].replace(/\t/g, "    ").length >= 2;
          blok.push({ t: "li", label: /\d/.test(m[2]) ? m[2].replace(")", ".") : dalam ? "–" : "•", teks: `${dalam ? "   " : ""}${polos(m[3])}` });
        } else blok[blok.length - 1].teks += ` ${polos(baris[i])}`;
        i++;
      }
      continue;
    }
    const para = [];
    while (i < baris.length && baris[i].trim() && !/^(#{1,6}\s|\s*```|\s*>)/.test(baris[i]) && !AWAL_DAFTAR.test(baris[i])
      && !(baris[i].includes("|") && i + 1 < baris.length && POLA_TABEL.test(baris[i + 1]))) para.push(baris[i++]);
    const tebal = para.length === 1 && /^\s*(\*\*|__)[^*_]+(\*\*|__)\s*:?\s*$/.test(para[0]);
    blok.push({ t: "p", teks: para.map(polos).join("\n"), tebal });
  }
  return blok;
}

/** Semua tabel Markdown dalam teks, masing-masing dengan judul terdekat di atasnya (untuk satu sheet Excel per tabel). */
export function tabelMarkdown(md) {
  let judul = null;
  const hasil = [];
  for (const b of markdownKeBlok(md)) {
    if (b.t === "h" || (b.t === "p" && b.tebal)) judul = b.teks.replace(/:$/, "");
    if (b.t === "tabel" && b.kolom.length) hasil.push({ judul: judul || `Tabel ${hasil.length + 1}`, kolom: b.kolom, baris: b.baris });
  }
  return hasil;
}

function susunDaftar(item) {
  let html = "";
  const tumpukan = [];
  for (const it of item) {
    while (tumpukan.length && it.indent < tumpukan[tumpukan.length - 1].indent) html += `</li></${tumpukan.pop().tag}>`;
    const atas = tumpukan[tumpukan.length - 1];
    if (!atas || it.indent > atas.indent) {
      const tag = it.urut ? "ol" : "ul";
      tumpukan.push({ indent: it.indent, tag });
      html += `<${tag}><li>${sebaris(it.teks)}`;
    } else {
      html += `</li><li>${sebaris(it.teks)}`;
    }
  }
  while (tumpukan.length) html += `</li></${tumpukan.pop().tag}>`;
  return html;
}
