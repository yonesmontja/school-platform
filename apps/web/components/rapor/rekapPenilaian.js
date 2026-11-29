// Rekap kelengkapan penilaian satu kelas: siswa × (mapel → jenis penilaian). Satu lembar = mapel + jenis + materi + tanggal.
// Setiap sel membandingkan lembar yang dimiliki siswa dengan lembar yang diadakan di kelas untuk mapel & jenis itu.
// Mapel agama digabung menjadi satu kolom dan hanya dihitung dari mapel agama siswa itu (sama dengan rapor/leger).
import { mapelBerlaku } from "@/components/rapor/raporDokumen";
import { singkatMapel } from "@/components/rapor/leger";

const kunciGrup = (nama) => (/agama/i.test(nama) ? "agama" : String(nama).trim().toLowerCase());
const kunciLembar = (n) => `${n.id_mapel}|${n.id_jenis}|${n.id_materi}|${n.tanggal}`;
const bulat1 = (v) => Math.round(v * 10) / 10;

/**
 * @param data  respons /rapor/data (students, subjects, kelas, periode, wali_kelas, settings)
 * @param rekap respons /rapor/rekap-penilaian (nilai, remedial, jenis)
 * @returns { grup: [{kunci,nama,singkat,kolom:[{kunci,id_jenis,jenis,lembar}]}], kolom, baris, statistik, kelas, periode, wali, sekolah }
 */
export function susunRekap(data, rekap) {
  const subjects = data?.subjects || [];
  const namaMapel = Object.fromEntries(subjects.map((m) => [m.id_mapel, String(m.nama_mapel || "").trim()]));
  const nilai = rekap?.nilai || [];
  const jenisList = rekap?.jenis || [];
  const tingkat = parseInt(String(data?.kelas?.nama_kelas || "").match(/\d+/)?.[0] || "0", 10);

  // Lembar yang diadakan di kelas
  const lembar = new Map();
  nilai.forEach((n) => { if (!lembar.has(kunciLembar(n))) lembar.set(kunciLembar(n), { kunci: kunciLembar(n), id_mapel: n.id_mapel, id_jenis: n.id_jenis, tanggal: n.tanggal, nama_materi: n.nama_materi }); });

  // Grup mapel (urutan mengikuti daftar mapel; mapel paralel bernama sama dan mapel agama digabung)
  const grup = [];
  subjects.forEach((m) => {
    const kunci = kunciGrup(m.nama_mapel);
    let g = grup.find((x) => x.kunci === kunci);
    if (!g) grup.push(g = { kunci, nama: kunci === "agama" ? "Pendidikan Agama" : String(m.nama_mapel).trim(), ids: [] });
    g.ids.push(m.id_mapel);
  });
  const semuaLembar = [...lembar.values()];
  grup.forEach((g) => {
    g.singkat = kunci2singkat(g);
    g.kolom = jenisList.map((j) => ({
      kunci: `${g.kunci}|${j.id_jenis}`, id_jenis: j.id_jenis, jenis: j.kategori_penilaian, asesmen: j.jenis_asesmen,
      lembar: semuaLembar.filter((l) => l.id_jenis === j.id_jenis && g.ids.includes(l.id_mapel)),
    })).filter((k) => k.lembar.length);
  });
  const grupTerpakai = grup.filter((g) => g.kolom.length);
  const kolom = grupTerpakai.flatMap((g) => g.kolom.map((k) => ({ ...k, grup: g })));

  // Nilai per siswa: kunci lembar → nilai
  const milik = {};
  nilai.forEach((n) => { (milik[n.id_siswa] ||= new Map()).set(kunciLembar(n), n.nilai); });
  const remedial = {};
  (rekap?.remedial || []).forEach((r) => { remedial[r.id_siswa] = (remedial[r.id_siswa] || 0) + Number(r.jumlah); });

  const baris = (data?.students || []).map((s) => {
    const agama = String(s.agama?.nama_agama || "").toLowerCase();
    const punyaSiswa = milik[s.id_siswa] || new Map();
    const sel = {};
    let punya = 0, total = 0;
    kolom.forEach((k) => {
      const lembarSiswa = k.lembar.filter((l) => mapelBerlaku(namaMapel[l.id_mapel] || "", agama, tingkat));
      if (!lembarSiswa.length) { sel[k.kunci] = null; return; } // mapel tidak berlaku bagi siswa ini (mis. agama lain)
      const ada = lembarSiswa.filter((l) => punyaSiswa.has(l.kunci));
      const angka = ada.map((l) => punyaSiswa.get(l.kunci));
      sel[k.kunci] = {
        punya: ada.length, total: lembarSiswa.length,
        rata: angka.length ? bulat1(angka.reduce((a, v) => a + v, 0) / angka.length) : null,
        kurang: lembarSiswa.filter((l) => !punyaSiswa.has(l.kunci)),
      };
      punya += ada.length;
      total += lembarSiswa.length;
    });
    return {
      id_siswa: s.id_siswa, nama: s.nama_siswa, nisn: s.nisn || "", jk: s.jenis_kelamin || "",
      sel, punya, total, persen: total ? Math.round((punya / total) * 100) : null, remedial: remedial[s.id_siswa] || 0,
    };
  });

  // Per kolom: berapa siswa lengkap dari siswa yang wajib
  const statistik = Object.fromEntries(kolom.map((k) => {
    const isi = baris.map((b) => b.sel[k.kunci]).filter(Boolean);
    return [k.kunci, { wajib: isi.length, lengkap: isi.filter((v) => v.punya === v.total).length }];
  }));

  return {
    grup: grupTerpakai, kolom, baris, statistik,
    lengkapKelas: baris.filter((b) => b.total && b.punya === b.total).length,
    kelas: data?.kelas || {}, periode: data?.periode || {}, wali: data?.wali_kelas || null, sekolah: data?.settings || {},
  };
}

function kunci2singkat(g) {
  return g.kunci === "agama" ? "AGAMA" : singkatMapel(g.nama);
}

/** Teks sel sesuai tampilan: "2/3" (kelengkapan) atau rata-rata nilai. */
export const teksSel = (v, tampil) => {
  if (!v) return "–";
  if (tampil === "rata") return v.rata === null ? "·" : String(v.rata).replace(".", ",");
  return `${v.punya}/${v.total}`;
};

/** Tingkat kelengkapan sel: lengkap | sebagian | kosong | null (tidak berlaku). */
export const tingkatSel = (v) => (!v ? null : v.punya === v.total ? "lengkap" : v.punya ? "sebagian" : "kosong");

export const tglPendek = (t) => new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
