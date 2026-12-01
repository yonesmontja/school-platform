// Cetak LJK bulatan (PDF A4): satu lembar per siswa dengan nama & nomor urut sudah terhitam, ditambah satu lembar kosong
// (siswa menghitamkan sendiri nomor urutnya). Nomor urut = urutan siswa di lembar koreksi paket.
import { susunTata, gambarLjk, alatPdf } from "./ljk";
import { muatSekolah } from "@/app/lib/dokumenResmi";

export async function cetakLjk(paket, siswa) {
  const tata = susunTata(paket.butir || []);
  if (!tata.baris.length) throw new Error("Paket ini tidak punya soal pilihan ganda atau benar/salah untuk LJK.");
  if (!tata.muat) throw new Error(`LJK memuat paling banyak ${tata.maks} baris jawaban; paket ini butuh ${tata.baris.length}.`);
  if (siswa.length > 99) throw new Error("LJK memuat paling banyak 99 siswa per paket.");
  const [{ default: jsPDF }, sek] = await Promise.all([import("jspdf"), muatSekolah(null)]);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const alat = alatPdf(doc);
  const judul = `${paket.judul || "Paket soal"}${paket.mapel?.nama_mapel ? ` · ${paket.mapel.nama_mapel}` : ""}`;
  const kelas = paket.kelas?.nama_kelas || "";
  [...siswa.map((s, i) => ({ nama: s.nama_siswa, nomor: i + 1 })), { nama: null, nomor: null }].forEach((x, i) => {
    if (i) doc.addPage();
    gambarLjk(alat, tata, { sekolah: sek?.nama_sekolah, judul, nama: x.nama, kelas, nomor: x.nomor });
  });
  doc.save(`LJK_${paket.judul || "paket"}_${kelas}.pdf`.replace(/[^\w.\-]+/g, "_"));
  return tata;
}
