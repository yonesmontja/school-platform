// Leger nilai rapor satu kelas: siswa × mapel dengan nilai akhir yang dihitung persis seperti rapor (hitungRapor),
// ditambah jumlah, rata-rata, mapel di bawah KKM, ketidakhadiran, statistik per mapel, dan peringkat opsional.
import { hitungRapor, kelompokMapel, KELOMPOK_MULOK } from "@/components/rapor/raporDokumen";

// Singkatan lazim untuk judul kolom yang sempit; selain itu diambil dari kurung "(PJOK)" atau huruf awal tiap kata
const SINGKATAN = {
  "matematika": "MTK", "bahasa indonesia": "B.IND", "bahasa inggris": "B.ING", "ilmu pengetahuan alam": "IPA",
  "ilmu pengetahuan sosial": "IPS", "ipa": "IPA", "ips": "IPS", "ipas": "IPAS", "pendidikan pancasila": "PP",
  "pendidikan pancasila dan kewarganegaraan": "PPKn", "ppkn": "PPKn", "seni budaya": "SB", "seni budaya dan prakarya": "SBdP",
  "seni rupa": "SR", "seni musik": "SM", "seni tari": "ST", "bahasa daerah": "B.DA", "muatan lokal": "MULOK", "komsos": "KOMSOS",
};
const KATA_SAMBUNG = new Set(["dan", "&", "serta", "untuk"]);

export function singkatMapel(nama) {
  const n = String(nama || "").trim();
  const kurung = n.match(/\(([^)]{2,10})\)\s*$/);
  if (kurung) return kurung[1].trim();
  const kunci = n.toLowerCase();
  if (SINGKATAN[kunci]) return SINGKATAN[kunci];
  if (/agama/i.test(n)) return "AGAMA";
  if (n.length <= 8) return n.toUpperCase();
  return n.split(/\s+/).filter((k) => k && !KATA_SAMBUNG.has(k.toLowerCase())).map((k) => k[0].toUpperCase()).join("");
}

// Mapel agama dari berbagai agama digabung menjadi satu kolom (setiap siswa hanya punya mapel agamanya sendiri)
const kunciKolom = (nama) => (/agama/i.test(nama) ? "agama" : String(nama).trim().toLowerCase());

/**
 * Susun leger. `terbit` (opsional) = peta id_siswa → rapor resmi berlaku, untuk status per siswa.
 * Mengembalikan { kolom, baris, statistik, kelas, periode, wali, modeKalkulasi }.
 */
// ambil(id_siswa): rapor pengganti (mis. dari arsip rapor resmi semester yang sudah tetap); null → dihitung dari data
export function susunLeger(data, modeKalkulasi, bobot, terbit = {}, ambil = null) {
  const kolom = [];
  const tambahKolom = (row) => {
    const kunci = kunciKolom(row.nama);
    let k = kolom.find((x) => x.kunci === kunci);
    if (!k) kolom.push(k = { kunci, nama: kunci === "agama" ? "Pendidikan Agama" : row.nama, kkm: row.kkm, ragam: new Set(), mulok: kelompokMapel(row.kelompok) === KELOMPOK_MULOK });
    k.ragam.add(row.nama);
    return k;
  };

  const baris = (data?.students || []).map((s) => {
    const r = ambil?.(s.id_siswa) || hitungRapor(data, s.id_siswa, modeKalkulasi, bobot);
    const nilai = {};
    (r?.mapelRows || []).forEach((m) => {
      const k = tambahKolom(m);
      nilai[k.kunci] = { nilai: m.nilai, kkm: m.kkm, nama: m.nama };
    });
    const terisi = Object.values(nilai).filter((v) => v.nilai !== null);
    const jumlah = terisi.reduce((a, v) => a + v.nilai, 0);
    return {
      id_siswa: s.id_siswa, nama: s.nama_siswa, nisn: s.nisn || "", jk: s.jenis_kelamin || "",
      agama: r?.agamaTeks || "",
      nilai,
      jumlah: terisi.length ? jumlah : null,
      rata: terisi.length ? Math.round((jumlah / terisi.length) * 10) / 10 : null,
      bawahKkm: terisi.filter((v) => v.nilai < v.kkm).length,
      presensi: r?.presensi || { sakit: 0, izin: 0, alpa: 0 },
      terbit: terbit[s.id_siswa] || null,
    };
  });

  // Peringkat berdasarkan rata-rata (nilai sama → peringkat sama); siswa tanpa nilai tidak diberi peringkat
  const urut = baris.filter((b) => b.rata !== null).sort((a, b) => b.rata - a.rata);
  urut.forEach((b, i) => { b.peringkat = i > 0 && urut[i - 1].rata === b.rata ? urut[i - 1].peringkat : i + 1; });

  const statistik = Object.fromEntries(kolom.map((k) => {
    const v = baris.map((b) => b.nilai[k.kunci]).filter((x) => x && x.nilai !== null);
    const angka = v.map((x) => x.nilai);
    return [k.kunci, {
      rata: angka.length ? Math.round((angka.reduce((a, b) => a + b, 0) / angka.length) * 10) / 10 : null,
      maks: angka.length ? Math.max(...angka) : null,
      min: angka.length ? Math.min(...angka) : null,
      tuntas: v.filter((x) => x.nilai >= x.kkm).length,
      dinilai: v.length,
    }];
  }));
  const rataKelas = baris.filter((b) => b.rata !== null);

  // Mapel umum dulu, lalu muatan lokal (urutan stabil di dalam kelompok)
  kolom.sort((a, b) => Number(a.mulok) - Number(b.mulok));
  // Singkatan unik untuk judul kolom
  const dipakai = new Map();
  kolom.forEach((k) => {
    let s = singkatMapel(k.nama);
    const n = (dipakai.get(s) || 0) + 1;
    dipakai.set(s, n);
    if (n > 1) s = `${s}${n}`;
    k.singkat = s;
    k.keterangan = (k.kunci === "agama" ? [...k.ragam].join(" / ") : k.nama) + (k.mulok ? " (Muatan Lokal)" : "");
  });

  return {
    kolom, baris, statistik,
    rataKelas: rataKelas.length ? Math.round((rataKelas.reduce((a, b) => a + b.rata, 0) / rataKelas.length) * 10) / 10 : null,
    kelas: data?.kelas || {}, periode: data?.periode || {}, wali: data?.wali_kelas || null, sekolah: data?.settings || {},
    modeKalkulasi,
    // Tanggal rapor resmi semester (pengaturan kepala sekolah/admin) untuk tanda tangan leger
    tanggal: data?.pengaturan?.tanggal_rapor || null,
  };
}

export const angkaLeger = (v) => (v === null || v === undefined ? "–" : String(v).replace(".", ","));
