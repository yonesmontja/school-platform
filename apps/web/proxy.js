import { NextResponse } from "next/server";

// Host yang dilayani situs ini. X-Forwarded-Host/Host bisa diisi pengunjung, jadi tidak dipakai mentah untuk pengalihan
// (pengalihan terbuka ke situs lain / meracuni cache): host di luar daftar diganti alamat utama.
const HOST_UTAMA = "web.saprapor.com";
const HOST_SAH = /^(?:[a-z0-9-]+\.)*saprapor\.com$|^(?:localhost|127\.0\.0\.1|host\.docker\.internal)(?::\d{1,5})?$/;

function hostSah(mentah) {
  const host = String(mentah || "").split(",")[0].trim().toLowerCase();
  return HOST_SAH.test(host) ? host : HOST_UTAMA;
}

// Akses publik lewat Cloudflare (tunnel) wajib HTTPS. Cloudflare mengirim header cf-visitor berisi
// skema asli pengunjung; X-Forwarded-Proto tidak bisa dipakai karena Next.js sendiri mengisinya "http"
// untuk akses langsung ke localhost.
export function proxy(request) {
  const host = hostSah(request.headers.get("x-forwarded-host") || request.headers.get("host"));
  if (/"scheme":\s*"http"/.test(request.headers.get("cf-visitor") || "")) {
    return NextResponse.redirect(`https://${host}${request.nextUrl.pathname}${request.nextUrl.search}`, 308);
  }
  // Situs uji coba (demo.saprapor.com): tidak diindeks mesin pencari, tanpa beranda publik (langsung ke halaman masuk)
  if (host.startsWith("demo.")) {
    const res = request.nextUrl.pathname === "/"
      ? NextResponse.redirect(new URL("/login", `https://${host}`), 307)
      : NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
