import { NextResponse } from "next/server";

// Akses publik lewat Cloudflare (tunnel) wajib HTTPS. Cloudflare mengirim header cf-visitor berisi
// skema asli pengunjung; X-Forwarded-Proto tidak bisa dipakai karena Next.js sendiri mengisinya "http"
// untuk akses langsung ke localhost.
export function proxy(request) {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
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
