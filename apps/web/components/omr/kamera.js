// Kamera belakang untuk pemindai (Kartu Kelas, LJK) dan pesan galat yang menjelaskan cara memperbaikinya.

/** Buka kamera belakang: coba resolusi tertinggi dulu, lalu turun (HP lama / WebView menolak resolusi tinggi). */
export async function bukaKamera(lebar = [3840, 1920]) {
  const coba = [
    ...lebar.map((w) => ({ facingMode: "environment", width: { ideal: w }, height: { ideal: Math.round((w * 9) / 16) } })),
    { facingMode: "environment" },
    true,
  ];
  let galat = null;
  for (const video of coba) {
    try { return await navigator.mediaDevices.getUserMedia({ video, audio: false }); } catch (err) {
      galat = err;
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") break; // izin ditolak: resolusi lain tidak menolong
    }
  }
  throw galat || new Error("Kamera tidak tersedia");
}

/** Dibuka sebagai aplikasi terpasang (Android TWA / PWA): tidak ada bilah alamat dengan ikon gembok. */
const modeAplikasi = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || window.matchMedia?.("(display-mode: fullscreen)").matches || document.referrer.startsWith("android-app://"));

/** Pesan galat kamera dalam bahasa guru, termasuk langkah mengizinkan kamera. */
export async function pesanKamera(err) {
  if (!navigator.mediaDevices?.getUserMedia) return "Peramban ini tidak memberi akses kamera. Buka lewat Chrome (https), atau pakai Pindai dari foto.";
  switch (err?.name) {
    case "NotAllowedError": case "SecurityError": {
      // Header Permissions-Policy situs melarang kamera: izin HP tidak menolong, harus diperbaiki di server
      if (document.featurePolicy?.allowsFeature && !document.featurePolicy.allowsFeature("camera"))
        return "Kamera diblokir oleh pengaturan keamanan situs (bukan oleh HP). Laporkan ke admin SAPrapor; sementara pakai Pindai dari foto.";
      let izinSitus = "";
      try { izinSitus = (await navigator.permissions.query({ name: "camera" })).state; } catch { /* peramban tanpa Permissions API */ }
      // Situs belum ditolak tetapi kamera tetap ditolak → Android belum memberi izin Kamera ke Chrome
      if (izinSitus === "prompt" || izinSitus === "granted")
        return "Android belum mengizinkan Chrome memakai kamera. Buka Setelan HP → Aplikasi → Chrome → Izin → Kamera → Izinkan saat aplikasi digunakan, lalu kembali ke sini dan tekan Coba lagi kamera.";
      if (modeAplikasi())
        return "Izin kamera untuk SAPrapor ditolak. Buka aplikasi Chrome → ⋮ → Setelan → Setelan situs → Kamera → web.saprapor.com → Izinkan (bila Kamera di situ mati, nyalakan). Bila masih gagal, cek juga Setelan HP → Aplikasi → Chrome → Izin → Kamera. Lalu tekan Coba lagi kamera.";
      return "Izin kamera ditolak. Ketuk ikon gembok/pengaturan situs di bilah alamat, pilih Kamera → Izinkan, lalu tekan Coba lagi kamera. Bila tetap ditolak, buka Setelan HP → Aplikasi → Chrome → Izin → Kamera → Izinkan.";
    }
    case "NotReadableError": case "AbortError": return "Kamera sedang dipakai aplikasi lain (Kamera, WA, Zoom, dll.). Tutup aplikasi itu lalu tekan Coba lagi kamera.";
    case "NotFoundError": case "OverconstrainedError": return "Kamera belakang tidak ditemukan. Tekan Coba lagi kamera, atau pakai Pindai dari foto.";
    default: return `Kamera tidak bisa dibuka (${err?.name || err?.message || "galat"}). Tekan Coba lagi kamera, atau pakai Pindai dari foto.`;
  }
}
