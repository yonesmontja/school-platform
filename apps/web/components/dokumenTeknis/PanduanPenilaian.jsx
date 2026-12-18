"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { NAMA_SHEET, unduhPanduanPenilaian } from "./eksporPenilaian";

const MODE = { 1: "Konvensional", 2: "Hibrida (STNKM)", 3: "Absolut (STNKM)" };
const tanggal = (iso) => (iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" }) : "-");

const ISI_SHEET = [
  [NAMA_SHEET.alur, "Alur kurikulum → nilai → jurnal → rapor, siapa melakukan apa"],
  [NAMA_SHEET.parameter, "Mode, bobot, KKTP, kebijakan remedial, matriks, KKM yang berlaku sekarang"],
  [NAMA_SHEET.rumus, "Rumus R1–R17 dengan padanan Excel"],
  [NAMA_SHEET.jurnal, "Mengapa jurnal bernilai negatif & positif, BONUS vs PISAH, kamus heuristik"],
  [NAMA_SHEET.sop, "SOP penilaian per peran"],
  [NAMA_SHEET.simulasi, "Simulasi satu siswa dengan rumus hidup"],
  [`${NAMA_SHEET.tNilai} · ${NAMA_SHEET.tJurnal} · ${NAMA_SHEET.tRapor}`, "Data telusur rombel terpilih (dianonimkan), hitung ulang rapor & kolom Cocok?"],
  [`${NAMA_SHEET.fitur} · ${NAMA_SHEET.sis} · ${NAMA_SHEET.istilah}`, "Fitur pendukung, lembar perbandingan dengan SIS, istilah"],
];

/**
 * Tab "Panduan Penilaian (Excel)" di Dokumen Teknis: dokumen teknis penilaian STNKM sampai rapor untuk pembanding
 * (mis. supervisor Test & Ukur), berisi parameter hidup dan data telusur satu rombel yang dianonimkan.
 */
export default function PanduanPenilaian() {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState("");
  const [periode, setPeriode] = useState("");
  const [kelas, setKelas] = useState("");
  const [memuat, setMemuat] = useState(false);
  const [mengunduh, setMengunduh] = useState(false);

  const muat = (idPeriode = periode, idKelas = kelas) => {
    setMemuat(true);
    setGalat("");
    const q = new URLSearchParams(Object.entries({ id_periode: idPeriode, id_kelas: idKelas }).filter(([, v]) => v)).toString();
    minta("GET", `/dokumen-teknis/penilaian${q ? `?${q}` : ""}`)
      .then((d) => { setData(d); setPeriode(d.periode?.id_periode || ""); setKelas(d.kelas_daftar.find((k) => k.nama_kelas === d.telusur?.kelas)?.id_kelas || idKelas); })
      .catch((e) => setGalat(e.message || "Gagal memuat data penilaian."))
      .finally(() => setMemuat(false));
  };
  useEffect(() => { muat("", ""); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const unduh = async () => {
    setMengunduh(true);
    try {
      await unduhPanduanPenilaian(data);
    } catch (e) {
      Swal.fire("Excel gagal dibuat", e.message || String(e), "error");
    } finally {
      setMengunduh(false);
    }
  };

  if (galat) {
    return <div className="alert alert-warning m-3">{galat} <button type="button" className="btn btn-sm btn-outline-secondary ms-2" onClick={() => muat()}>Coba lagi</button></div>;
  }
  if (!data) return <div className="p-4 text-muted"><span className="spinner-border spinner-border-sm me-2"></span>Mengambil parameter penilaian…</div>;

  const p = data.parameter;
  const t = data.telusur;
  const jurnalBonus = p.jurnal.BONUS.n;
  return (
    <div className="p-3" data-panduan-penilaian>
      <div className="d-flex flex-wrap align-items-start gap-3 mb-3">
        <div className="me-auto" style={{ maxWidth: 760 }}>
          <h5 className="fw-bold mb-1"><i className="bi bi-file-earmark-spreadsheet text-success me-2"></i>Panduan Teknis Penilaian STNKM sampai Nilai Rapor</h5>
          <div className="small text-muted">
            Buku kerja Excel untuk menjelaskan parameter, kriteria, rumus, dan SOP penilaian (akademik & jurnal) sampai nilai rapor,
            lengkap dengan data telusur satu rombel yang bisa dihitung ulang dan dicocokkan dengan aplikasi. Parameter diambil langsung
            dari aplikasi setiap kali diunduh, jadi dokumen selalu mengikuti perubahan aplikasi.
          </div>
        </div>
        <button type="button" className="btn btn-success" onClick={unduh} disabled={mengunduh || memuat} data-unduh-xlsx-penilaian>
          {mengunduh ? <><span className="spinner-border spinner-border-sm me-1"></span>Menyusun Excel…</> : <><i className="bi bi-download me-1"></i>Unduh Excel</>}
        </button>
      </div>

      <div className="row g-2 mb-3">
        <div className="col-sm-4 col-lg-3">
          <label className="form-label small fw-semibold mb-1" htmlFor="pp-periode">Semester ditelusuri</label>
          <select id="pp-periode" className="form-select form-select-sm" value={periode} disabled={memuat}
            onChange={(e) => { setPeriode(e.target.value); muat(e.target.value, kelas); }}>
            {data.periode_daftar.map((x) => <option key={x.id_periode} value={x.id_periode}>{x.tahun_ajaran} {x.semester}{x.status_aktif === "AKTIF" ? " (aktif)" : ""}</option>)}
          </select>
        </div>
        <div className="col-sm-4 col-lg-3">
          <label className="form-label small fw-semibold mb-1" htmlFor="pp-kelas">Rombel ditelusuri</label>
          <select id="pp-kelas" className="form-select form-select-sm" value={kelas} disabled={memuat}
            onChange={(e) => { setKelas(e.target.value); muat(periode, e.target.value); }}>
            {data.kelas_daftar.map((k) => <option key={k.id_kelas} value={k.id_kelas}>{k.nama_kelas}</option>)}
          </select>
        </div>
        {memuat && <div className="col-auto align-self-end small text-muted"><span className="spinner-border spinner-border-sm me-1"></span>Memuat…</div>}
      </div>

      <div className="row g-2 mb-3 small">
        {[
          ["Mode kalkulasi rapor", `${p.rapor.mode_kalkulasi} · ${MODE[p.rapor.mode_kalkulasi] || ""}`],
          ["KKTP (Cukup / Baik / Sangat Baik)", `${p.kktp.cukup} / ${p.kktp.baik} / ${p.kktp.sangat_baik}`],
          ["Kebijakan nilai remedial", p.batas_nilai_remedial === "KKM" ? "Dibatasi KKM" : "Apa adanya"],
          ["Jurnal semester ini", `${p.jurnal.PISAH.n} terpisah · ${jurnalBonus} intervensi`],
          ["Data telusur", t ? `${t.kelas}: ${t.siswa.length} siswa, ${t.nilai.length} nilai, ${t.jurnal.length} jurnal` : "-"],
          ["Aturan di kode terakhir diubah", tanggal(data.meta.rumus_diperbarui)],
        ].map(([l, v]) => (
          <div className="col-sm-6 col-lg-4" key={l}>
            <div className="border rounded p-2 h-100"><div className="text-muted">{l}</div><b data-ringkas={l}>{v}</b></div>
          </div>
        ))}
      </div>

      {jurnalBonus === 0 && p.jurnal.PISAH.n > 0 && (
        <div className="alert alert-info small py-2">
          <i className="bi bi-info-circle me-1"></i>Semua jurnal semester ini bermode <b>Terpisah</b>, jadi jurnal belum mengubah angka rapor siapa pun;
          nilai rapor sepenuhnya dari nilai akademik. Penjelasan nilai negatif/positif jurnal ada di sheet {NAMA_SHEET.jurnal}.
        </div>
      )}

      <h6 className="fw-bold mt-3">Isi buku kerja</h6>
      <table className="table table-sm small align-middle">
        <tbody>
          <tr><td className="fw-semibold" style={{ width: 300 }}>{NAMA_SHEET.sampul}</td><td>Identitas, kerahasiaan data, cara membaca, daftar isi bertaut</td></tr>
          {ISI_SHEET.map(([s, k]) => <tr key={s}><td className="fw-semibold">{s}</td><td>{k}</td></tr>)}
        </tbody>
      </table>
      <div className="small text-muted">
        <i className="bi bi-shield-check me-1"></i>Data dianonimkan: siswa menjadi Siswa-01…, guru menjadi Guru-01…, narasi jurnal tidak disertakan.
        Sel kuning boleh diubah; sel biru muda dihitung rumus Excel. Kolom <b>Cocok?</b> di {NAMA_SHEET.tRapor} membandingkan hitung ulang dengan angka aplikasi.
      </div>
    </div>
  );
}
