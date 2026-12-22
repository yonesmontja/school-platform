// Pengaman HTML di peramban: escape teks dan bersihkan HTML yang disusun dari data (nama, catatan, hasil AI, pesan server)
// sebelum dimasukkan ke SweetAlert atau jendela cetak. Jendela cetak (window.open "") satu origin dengan aplikasi,
// jadi skrip yang lolos ke sana bisa membaca token login; karena itu keduanya dibersihkan di satu titik.
import DOMPurify from "dompurify";

/** Escape teks biasa agar tampil apa adanya di dalam HTML. */
export const escHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Atribut formulir yang dipakai dialog (label for, input pola, dsb.) selain bawaan DOMPurify
const ATRIBUT_TAMBAHAN = ["for", "list", "autocomplete", "inputmode", "pattern", "accept", "capture", "target", "colspan", "rowspan"];

/** Buang skrip, atribut on*, dan URL javascript: dari HTML; tag tampilan, formulir, SVG, dan <style> tetap. */
export function bersihHtml(html) {
  if (html == null || html === "") return html;
  if (typeof window === "undefined" || !DOMPurify.isSupported) return escHtml(html);
  return DOMPurify.sanitize(String(html), { ADD_ATTR: ATRIBUT_TAMBAHAN, FORCE_BODY: true });
}

let terpasang = false;

/**
 * Pasang pembersih pada Swal.fire sekali untuk seluruh aplikasi: html, title, dan footer selalu dibersihkan
 * (bentuk Swal.fire(judul, html, ikon) juga). Semua berkas memakai modul sweetalert2 yang sama, jadi cukup sekali.
 */
export function pasangSwalAman(Swal) {
  if (terpasang || typeof window === "undefined" || !Swal?.fire) return;
  terpasang = true;
  const asli = Swal.fire.bind(Swal);
  const bersihOpsi = (o) => {
    if (!o || typeof o !== "object") return o;
    const b = { ...o };
    for (const k of ["html", "title", "footer"]) if (typeof b[k] === "string") b[k] = bersihHtml(b[k]);
    return b;
  };
  Swal.fire = (...arg) => {
    if (arg.length && typeof arg[0] === "object" && arg[0] !== null) return asli(bersihOpsi(arg[0]), ...arg.slice(1));
    const [judul, html, ...sisa] = arg;
    return asli(typeof judul === "string" ? bersihHtml(judul) : judul, typeof html === "string" ? bersihHtml(html) : html, ...sisa);
  };
}
