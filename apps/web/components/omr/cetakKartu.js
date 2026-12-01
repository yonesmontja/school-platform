// Cetak kartu jawaban kelas (PDF A4, dua kartu per halaman). Nomor kartu = nomor urut siswa di lembar koreksi
// (sama dengan nomor LJK), jadi kartu yang sama dipakai untuk semua paket soal kelas itu selama daftar siswanya tetap.
import { gambarKartu, POSISI_KARTU, SISI_KARTU, MAKS_KARTU } from "./kartu";
import { alatPdf } from "./ljk";

export async function cetakKartu(siswa, kelas) {
  if (!siswa.length) throw new Error("Belum ada siswa di kelas ini.");
  if (siswa.length > MAKS_KARTU) throw new Error(`Kartu kelas memuat paling banyak ${MAKS_KARTU} siswa.`);
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const alat = alatPdf(doc);
  siswa.forEach((s, i) => {
    const pos = POSISI_KARTU[i % 2];
    if (i && i % 2 === 0) doc.addPage();
    if (i % 2 === 0) {
      alat.garis(8, 148.5, 202, 148.5);
      alat.teks("Gunting di sini · Pegang kartu di tepi putih, jangan menutupi kotak hitam", 105, 146.5, 7, { rata: "center" });
    }
    gambarKartu(alat, { ...pos, sisi: SISI_KARTU, nomor: i + 1, nama: s.nama_siswa, kelas });
  });
  doc.save(`Kartu_Kelas_${kelas || "kelas"}.pdf`.replace(/[^\w.\-]+/g, "_"));
}
