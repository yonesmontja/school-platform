// Tanda tangan elektronik untuk dokumen cetak/ekspor (laporan, buku induk). Penanda tangannya sendiri yang mengekspor
// (kepala sekolah untuk kolom "Mengetahui, Kepala Sekolah"; wali kelas/guru untuk kolom miliknya) ditawari
// "Tandatangani dengan PIN". Tanpa itu, ruang tanda tangan dibiarkan kosong untuk tanda tangan basah.
import Swal from "sweetalert2";
import QRCode from "qrcode";
import { bacaUser } from "@/app/lib/akses";
import { minta } from "@/components/banksoal/api";
import { mintaDenganPin } from "./denganPin";
import { lengkapiTte } from "./gambarTte";

let statusSaya = null; // { waktu, janji } — status tanda tangan akun ini, disimpan 60 detik

async function ambilStatus() {
  if (!statusSaya || Date.now() - statusSaya.waktu > 60_000) {
    statusSaya = { waktu: Date.now(), janji: minta("GET", "/tte/saya").then((r) => r.data).catch(() => null) };
  }
  return statusSaya.janji;
}

const normal = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");

async function sidikDari(janjiIsi) {
  const isi = await janjiIsi; // boleh berupa Promise (data dimuat bersamaan)
  const teks = typeof isi === "string" ? isi : JSON.stringify(isi ?? "");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(teks));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Tawarkan tanda tangan elektronik untuk dokumen ini, lalu kembalikan sek yang dilengkapi:
 * sek.tteKepsek (kolom kepala sekolah) atau sek.tteKanan (kolom pihak kanan). Tanpa tanda tangan: sek apa adanya.
 *  jenis: kode dokumen (LEGER, IKTP, PROTA, ...), idDokumen: penanda dokumen, judul: nama dokumen untuk verifikasi,
 *  isi: data dokumen untuk sidik, kanan: { jabatan, nama } pihak kanan bila ada.
 */
export async function tandatanganiEkspor(sek, { jenis, idDokumen, judul, isi, kanan = null } = {}) {
  const u = bacaUser();
  if (!u || !["kepsek", "guru"].includes(u.role)) return sek;
  const st = await ambilStatus();
  if (!st?.pin_diatur) return sek;
  const sebagaiKepsek = u.role === "kepsek";
  // Guru hanya menandatangani kolom pihak kanan yang memang dirinya
  const milikSaya = !sebagaiKepsek && kanan?.nama && [st.identitas?.nama, u.name].some((n) => n && normal(n) === normal(kanan.nama));
  if (!sebagaiKepsek && !milikSaya) return sek;

  const peran = sebagaiKepsek ? "Kepala Sekolah" : kanan.jabatan || "Guru";
  const tanya = await Swal.fire({
    title: "Tandatangani dokumen ini?",
    html: `<p class="small mb-1"><b>${String(judul).replace(/</g, "&lt;")}</b></p><p class="small text-muted mb-0">Sebagai ${peran.replace(/</g, "&lt;")}${sebagaiKepsek ? ", dengan stempel sekolah" : ""}. Dokumen diberi kode dan QR yang bisa dicek. Tanpa tanda tangan, ruang tanda tangan dibiarkan kosong untuk ditandatangani di kertas.</p>`,
    icon: "question", showCancelButton: true, confirmButtonText: "Tandatangani dengan PIN", cancelButtonText: "Tanpa tanda tangan",
  });
  if (!tanya.isConfirmed) return sek;
  try {
    const r = await mintaDenganPin("POST", "/tte/saya/ekspor", {
      jenis, id_dokumen: String(idDokumen || jenis).slice(0, 80), judul: String(judul).slice(0, 250), sidik: await sidikDari(isi), jabatan: sebagaiKepsek ? null : peran,
    }, { judul: "Tandatangani dokumen", keterangan: "Masukkan PIN tanda tangan Anda." });
    if (!r) return sek;
    const t = await lengkapiTte(r.data, sek);
    t.tautan = `${window.location.origin}/verifikasi/tte/${t.kode}`;
    t.qr = await QRCode.toDataURL(t.tautan, { margin: 0, width: 160, errorCorrectionLevel: "M" }).catch(() => null);
    return sebagaiKepsek ? { ...sek, tteKepsek: t } : { ...sek, tteKanan: t };
  } catch (e) {
    await Swal.fire("Belum ditandatangani", `${e.message} Dokumen dibuat tanpa tanda tangan.`, "warning");
    return sek;
  }
}

/** Gambar tanda tangan elektronik di PDF (jsPDF) berpusat di cx, ruang tanda tangan mulai y (tinggi ±20 mm). */
export function ttePdf(doc, t, cx, y, teks = (v) => v) {
  if (!t) return;
  if (t.bentuk === "GORESAN" && t.gambar) {
    try { doc.addImage(t.gambar, "PNG", cx - 17, y + 1, 34, 17); } catch { /* gambar rusak: lewati */ }
  } else {
    doc.setDrawColor(30, 58, 138).setLineWidth(0.4).setFillColor(248, 250, 252).roundedRect(cx - 27, y + 1, 54, 17, 1.5, 1.5, "FD");
    if (t.qr) { try { doc.addImage(t.qr, "PNG", cx - 25.5, y + 2.5, 14, 14); } catch { /* lewati */ } }
    doc.setFont("helvetica", "bold").setFontSize(6.8).setTextColor(30, 58, 138).text("Ditandatangani secara elektronik", cx - 10, y + 7);
    doc.setFont("helvetica", "normal").setFontSize(6.8).setTextColor(17, 24, 39)
      .text(teks(new Date(t.waktu).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })), cx - 10, y + 11)
      .text(`Kode ${t.kode}`, cx - 10, y + 15);
    doc.setFontSize(10);
  }
  if (t.stempelGambar) { try { doc.addImage(t.stempelGambar, "PNG", cx - 33, y - 4, 25, 25); } catch { /* lewati */ } }
}

/** Baris kecil di bawah nama: kode tanda tangan untuk dicek. */
export function teksKodeTte(t) {
  return t ? `Ditandatangani secara elektronik · Kode ${t.kode}` : "";
}

/**
 * Untuk cetak lewat jendela baru: tawarkan tanda tangan dulu (dialog di jendela utama), baru buka jendela cetak.
 * Akun yang tidak mungkin menandatangani langsung mendapat jendela (seperti sebelumnya). Bila peramban memblokir
 * jendela setelah dialog, tombol "Buka dokumen" membukanya dengan klik baru. Mengembalikan { w, sek }.
 */
export async function jendelaBertanda(sekAtauJanji, info, siapkanJendela) {
  const u = bacaUser();
  const calon = u && (u.role === "kepsek" || (u.role === "guru" && info?.kanan?.nama));
  if (!calon) return { w: siapkanJendela(), sek: await sekAtauJanji };
  const awal = await sekAtauJanji;
  const sek = await tandatanganiEkspor(awal, info);
  const bertanda = sek !== awal;
  let w = bertanda ? null : siapkanJendela();
  if (!w) {
    const r = await Swal.fire({ icon: bertanda ? "success" : "info", title: bertanda ? "Dokumen ditandatangani" : "Dokumen siap", confirmButtonText: "Buka dokumen", showCancelButton: true, cancelButtonText: "Batal" });
    if (r.isConfirmed) w = siapkanJendela();
  }
  return { w, sek };
}
