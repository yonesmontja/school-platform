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
