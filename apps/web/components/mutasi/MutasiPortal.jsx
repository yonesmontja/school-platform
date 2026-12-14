"use client";
import { useCallback, useEffect, useState } from "react";
import { minta } from "@/components/banksoal/api";
import { gagal, kirimForm, lihatBerkas, mintaAlasan, tgl, toast, yakin } from "@/app/dashboard/administrasi/bantu";
import { cetakSurat } from "@/app/dashboard/administrasi/surat/cetak";
import FormMutasi, { Kelengkapan, NAMA_BERKAS_STATUS, WARNA_BERKAS, WARNA_STATUS } from "./FormMutasi";
import { cetakSuratOrtu } from "./cetakMutasi";

const LANGKAH = [
  "Isi formulir pindah sekolah di bawah ini.",
  "Cetak Surat Permohonan dan Surat Pernyataan yang sudah terisi, tanda tangani (pernyataan di atas materai Rp10.000).",
  "Foto/pindai lalu unggah kedua surat. Bila ada, unggah juga surat keterangan bersedia menerima dari sekolah tujuan.",
  "Tata usaha memeriksa berkas; kepala sekolah menyetujui dan Surat Persetujuan Mutasi terbit bertanda tangan elektronik.",
  "Sekolah memproses Dapodik (Surat Keterangan Mutasi). Bawa surat persetujuan dan rapor ke sekolah tujuan.",
];

/** Portal orang tua, tab Pindah Sekolah: ajukan mutasi keluar, unggah berkas, pantau status, cetak surat. */
export default function MutasiPortal({ idSiswa }) {
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState(null);
  const [form, setForm] = useState(null); // null | "baru" | id pengajuan yang diubah
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(() => {
    if (!idSiswa) return;
    minta("GET", `/portal/mutasi?id_siswa=${encodeURIComponent(idSiswa)}`).then((d) => { setData(d.data); setGalat(null); }).catch((e) => setGalat(e.message));
  }, [idSiswa]);
  useEffect(() => { setData(null); setForm(null); muat(); }, [muat]);

  if (galat) return <div className="alert alert-warning">{galat}</div>;
  if (!data) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Memuat…</div>;

  const jalan = async (janji, pesan) => {
    setSibuk(true);
    try { const r = await janji; toast(pesan || r.message); if (r.data) setData(r.data); setForm(null); } catch (e) { gagal(e); } finally { setSibuk(false); }
  };
  const ajukan = (isi) => jalan(minta("POST", "/portal/mutasi", { ...isi, id_siswa: idSiswa }));
  const ubah = (m, isi) => jalan(minta("PUT", `/portal/mutasi/${m.id}`, isi));
  const unggah = (m) => async (e) => {
    e.preventDefault();
    const el = e.currentTarget;
    const berkas = el.querySelector("input[type=file]").files[0];
    if (!berkas) return gagal(new Error("Pilih berkas hasil pindaian/foto."));
    await jalan(kirimForm(`/portal/mutasi/${m.id}/berkas`, { jenis: el.querySelector("select").value, berkas }));
    el.reset();
  };
  const hapusBerkas = async (b) => { if (await yakin("Hapus berkas?", b.nama)) jalan(minta("DELETE", `/portal/mutasi/berkas/${b.id}`)); };
  const kirimUlang = (m) => jalan(minta("POST", `/portal/mutasi/${m.id}/kirim-ulang`));
  const batal = async (m) => {
    const alasan = await mintaAlasan("Batalkan pengajuan pindah sekolah?", { tombol: "Batalkan pengajuan" });
    if (alasan) jalan(minta("POST", `/portal/mutasi/${m.id}/batal`, { alasan }));
  };
  const nama = Object.fromEntries((data.pilihan?.berkas || []).map((b) => [b.kode, b.nama]));
  const berkasOrtu = (data.pilihan?.berkas_ortu || []);

  return (
    <div data-portal-mutasi>
      {!data.aktif && data.batas_portal && (
        <div className="alert alert-info small" data-portal-baca-saja><i className="bi bi-info-circle me-1"></i>
          Ananda sudah pindah sekolah. Portal ini masih dapat dibuka (baca dan unduh saja) sampai <b>{tgl(data.batas_portal)}</b>. Silakan unduh rapor dan dokumen yang diperlukan.
        </div>
      )}

      {data.boleh_ajukan && !form && (
        <div className="card shadow-sm border-0 mb-3"><div className="card-body">
          <h5 className="h6 fw-bold"><i className="bi bi-arrow-left-right text-primary me-1"></i>Mengajukan pindah sekolah</h5>
          <ol className="small mb-2 ps-3">{LANGKAH.map((l) => <li key={l}>{l}</li>)}</ol>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setForm("baru")} data-ajukan-mutasi><i className="bi bi-plus-lg me-1"></i>Ajukan pindah sekolah</button>
        </div></div>
      )}
      {form === "baru" && (
        <div className="card shadow-sm border-0 mb-3"><div className="card-body">
          <h5 className="h6 fw-bold mb-3">Formulir pindah sekolah</h5>
          <FormMutasi awal={data.bawaan} hubungan={data.pilihan.hubungan} onKirim={ajukan} onBatal={() => setForm(null)} sibuk={sibuk} tombol="Ajukan" idAwalan="pmt" />
        </div></div>
      )}

      {!data.mutasi.length && !data.boleh_ajukan && (
        <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-4">Tidak ada pengajuan pindah sekolah.</div></div>
      )}

      {data.mutasi.map((m) => {
        const bolehUbah = ["DIAJUKAN", "PERLU_PERBAIKAN"].includes(m.status);
        return (
          <div key={m.id} className="card shadow-sm border-0 mb-3" data-mutasi-portal={m.nomor}><div className="card-body">
            <div className="d-flex flex-wrap gap-2 align-items-start mb-2">
              <div className="me-auto">
                <div className="fw-bold">Pindah ke {m.sekolah_tujuan}</div>
                <div className="small text-muted">{m.nomor} · diajukan {tgl(m.diajukan_pada)}{m.kabupaten_tujuan ? ` · ${m.kabupaten_tujuan}` : ""}</div>
              </div>
              <span className={`badge text-bg-${WARNA_STATUS[m.status]}`} data-status-mutasi>{m.nama_status}</span>
            </div>
            {m.status === "PERLU_PERBAIKAN" && m.catatan_perbaikan && <div className="alert alert-warning small py-2 mb-2"><b>Catatan tata usaha:</b> {m.catatan_perbaikan}</div>}
            {m.status === "DITOLAK" && m.alasan_tolak && <div className="alert alert-secondary small py-2 mb-2"><b>Alasan ditolak:</b> {m.alasan_tolak}</div>}
            {m.status === "SELESAI" && <div className="alert alert-success small py-2 mb-2">Mutasi selesai{m.tanggal_keluar ? ` per ${tgl(m.tanggal_keluar)}` : ""}. Data ananda sudah dikeluarkan di Dapodik sehingga dapat ditarik sekolah tujuan.</div>}

            {form === m.id ? (
              <FormMutasi awal={m} hubungan={data.pilihan.hubungan} onKirim={(isi) => ubah(m, isi)} onBatal={() => setForm(null)} sibuk={sibuk} idAwalan={`pmu${m.id}`} />
            ) : (
              <div className="small mb-2">Alasan: {m.alasan}<br />Pemohon: {m.nama_pemohon}{m.alamat_pemohon ? ` · ${m.alamat_pemohon}` : ""}</div>
            )}

            {bolehUbah && <Kelengkapan daftar={m.kelengkapan} />}
            {m.berkas?.length > 0 && (
              <ul className="list-group list-group-flush small mb-2" data-berkas-mutasi>
                {m.berkas.map((b) => (
                  <li key={b.id} className="list-group-item px-0 d-flex gap-2 align-items-center">
                    <button type="button" className="btn btn-link btn-sm p-0 text-start me-auto" onClick={() => lihatBerkas(`/portal/mutasi/berkas/${b.id}`)}>
                      <i className="bi bi-paperclip me-1"></i>{b.nama_jenis}</button>
                    <span className={`badge text-bg-${WARNA_BERKAS[b.status]}`}>{NAMA_BERKAS_STATUS[b.status]}</span>
                    {b.catatan && <span className="text-danger">{b.catatan}</span>}
                    {bolehUbah && b.milik_saya && <button type="button" className="btn btn-sm btn-link text-danger p-0" title="Hapus" onClick={() => hapusBerkas(b)}><i className="bi bi-trash"></i></button>}
                  </li>
                ))}
              </ul>
            )}

            <div className="d-flex flex-wrap gap-2">
              {bolehUbah && <>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSuratOrtu("/portal/mutasi", m.id, "permohonan")} data-cetak-permohonan><i className="bi bi-printer me-1"></i>Cetak surat permohonan</button>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => cetakSuratOrtu("/portal/mutasi", m.id, "pernyataan")} data-cetak-pernyataan><i className="bi bi-printer me-1"></i>Cetak surat pernyataan</button>
              </>}
              {m.surat?.status === "TERBIT" && (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => cetakSurat(m.surat.id, { path: `/portal/mutasi/${m.id}/surat` })} data-cetak-persetujuan>
                  <i className="bi bi-file-earmark-check me-1"></i>Cetak Surat Persetujuan Mutasi</button>
              )}
              {bolehUbah && form !== m.id && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setForm(m.id)}>Ubah data</button>}
              {m.status === "PERLU_PERBAIKAN" && <button type="button" className="btn btn-sm btn-success" disabled={sibuk} onClick={() => kirimUlang(m)} data-kirim-ulang>Kirim ulang ke sekolah</button>}
              {bolehUbah && <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => batal(m)}>Batalkan pengajuan</button>}
            </div>

            {bolehUbah && (
              <form className="row g-2 align-items-end mt-2" onSubmit={unggah(m)} data-unggah-mutasi>
                <div className="col-sm-5"><label className="form-label small mb-1" htmlFor={`pj-${m.id}`}>Jenis berkas</label>
                  <select id={`pj-${m.id}`} className="form-select form-select-sm">{berkasOrtu.map((k) => <option key={k} value={k}>{nama[k]}</option>)}</select></div>
                <div className="col-sm-5"><label className="form-label small mb-1" htmlFor={`pb-${m.id}`}>Berkas (PDF/foto, maks. 10 MB)</label>
                  <input id={`pb-${m.id}`} type="file" accept="application/pdf,image/*" className="form-control form-control-sm" /></div>
                <div className="col-sm-2"><button type="submit" className="btn btn-sm btn-outline-primary w-100" disabled={sibuk}>Unggah</button></div>
              </form>
            )}
          </div></div>
        );
      })}
      <div className="small text-muted">Surat Keterangan Mutasi resmi terbit dari Dapodik dan diurus sekolah. Tunggakan administrasi tidak menahan surat pindah.</div>
    </div>
  );
}
