// Membuka berkas privat (diambil dengan token) di tab baru dengan aman (HIGH-3).
// Tab blob: mewarisi asal situs, jadi berkas HTML/SVG/teks bisa menjalankan skrip dengan akses ke token login.
// Karena itu hanya PDF dan foto yang dibuka di tab; jenis lain selalu diunduh, dengan tipe netral.
const AMAN_DI_TAB = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];

/**
 * @param {Response} res respons fetch yang sudah ok
 * @param {Window|null} tab tab kosong yang dibuka sebelum fetch (agar tidak diblokir peramban)
 * @param {string} [nama] nama berkas untuk unduhan
 */
export async function bukaBlobAman(res, tab, nama = "berkas") {
  const asli = await res.blob();
  const tipe = (asli.type || "").split(";")[0].trim().toLowerCase();
  if (AMAN_DI_TAB.includes(tipe)) {
    const url = URL.createObjectURL(new Blob([asli], { type: tipe }));
    if (tab) tab.location.href = url; else window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  tab?.close();
  const url = URL.createObjectURL(new Blob([asli], { type: "application/octet-stream" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nama });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Nama berkas dari header Content-Disposition, bila ada. */
export function namaDariRespons(res, cadangan = "berkas") {
  const cd = res.headers.get("Content-Disposition") || "";
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  try { return m ? decodeURIComponent(m[1]) : cadangan; } catch { return m ? m[1] : cadangan; }
}
