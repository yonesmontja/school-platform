"use client";
import { mintaDenganPin } from "@/components/tte/denganPin";
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { MenuAksi, aksiHapus, aksiUbah } from "@/components/dashboard/menuAksi";
import KalenderKaldik from "@/components/kaldik/KalenderKaldik";

// Kalender Akademik: salinan kerja disusun admin & kepala sekolah (tampilan Tahun/Bulan dengan seret-lepas, atau Daftar),
// ditetapkan kepala sekolah, lalu disinkronkan ke semester, hari libur, jadwal, presensi, dan Prota/Promes.
const STATUS = {
  DRAF: ["secondary", "Draf — belum berlaku"],
  DITETAPKAN: ["success", "Ditetapkan — berlaku"],
  DIUBAH: ["warning", "Ada perubahan — belum ditetapkan ulang"],
};
const PENGARUH_WARNA = { LIBUR: "danger", TIDAK_EFEKTIF: "warning", KEGIATAN: "info" };
const PENGARUH_PENDEK = { LIBUR: "Libur", TIDAK_EFEKTIF: "Tidak efektif", KEGIATAN: "Kegiatan" };
const HARI = [[1, "Senin"], [2, "Selasa"], [3, "Rabu"], [4, "Kamis"], [5, "Jumat"], [6, "Sabtu"]];
const tgl = (t, opsi = { day: "numeric", month: "short", year: "numeric" }) => (t ? new Date(`${String(t).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", opsi) : "–");
const rentangTeks = (a, b) => (String(a).slice(0, 10) === String(b).slice(0, 10) ? tgl(a, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : `${tgl(a, { day: "numeric", month: "short" })} – ${tgl(b)}`);
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const toast = (title, icon = "success") => Swal.fire({ toast: true, position: "top-end", icon, title, showConfirmButton: false, timer: 2800 });

export default function KaldikPage() {
  const [ref, setRef] = useState(null);
  const [tahun, setTahun] = useState("");
  const [isi, setIsi] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [saring, setSaring] = useState("");
  const [tampilan, setTampilanAsli] = useState("tahun");
  useEffect(() => { const t = localStorage.getItem("kaldik_tampilan"); if (["tahun", "bulan", "daftar"].includes(t)) setTampilanAsli(t); }, []);
  const setTampilan = (t) => { setTampilanAsli(t); localStorage.setItem("kaldik_tampilan", t); };

  const muatRef = useCallback(() => minta("GET", "/kaldik").then((r) => { setRef(r); return r; }), []);
  useEffect(() => {
    muatRef().then((r) => {
      const q = new URLSearchParams(window.location.search).get("tahun");
      setTahun(q || r.tahun_aktif || r.data[0]?.tahun_ajaran || r.tahun_ajaran[0] || "");
    }).catch((e) => Swal.fire("Gagal memuat", e.message, "error"));
  }, [muatRef]);

  const kaldikTahun = ref?.data.find((k) => k.tahun_ajaran === tahun);
  const muat = useCallback(() => {
    if (!kaldikTahun) { setIsi(null); return; }
    setMemuat(true);
    minta("GET", `/kaldik/${kaldikTahun.id_kaldik}`).then(setIsi).catch((e) => Swal.fire("Gagal memuat", e.message, "error")).finally(() => setMemuat(false));
  }, [kaldikTahun?.id_kaldik]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { muat(); }, [muat]);
  const segarkan = () => { muatRef(); muat(); };

  const daftarTahun = useMemo(() => {
    const s = new Set([...(ref?.tahun_ajaran || []), ...(ref?.data || []).map((k) => k.tahun_ajaran)]);
    if (s.size) {
      const terakhir = [...s].sort().pop();
      const a = Number(terakhir.slice(0, 4)) + 1;
      s.add(`${a}/${a + 1}`);
    }
    if (tahun) s.add(tahun);
    return [...s].sort().reverse();
  }, [ref, tahun]);
  const kategori = useMemo(() => Object.fromEntries((ref?.kategori || []).map((k) => [k.id, k])), [ref]);
  const boleh = ref?.boleh || {};
  const k = isi?.data;

  // Kaldik sebelumnya yang bisa disalin: tahun ajaran terdekat sebelum tahun yang dipilih
  const sumberSalin = (ref?.data || []).filter((x) => x.tahun_ajaran < tahun).sort((a, b) => (a.tahun_ajaran < b.tahun_ajaran ? 1 : -1))[0];
  const buat = async () => {
    const s = sumberSalin;
    const r = await Swal.fire({
      title: `Buat Kaldik ${tahun}`, width: 620,
      html: `<div class="text-start small">
        ${s ? `<div class="form-check mb-2"><input class="form-check-input" type="radio" name="kdCara" id="kdSalin" value="salin" checked>
          <label class="form-check-label" for="kdSalin"><b>Salin dari Kaldik ${s.tahun_ajaran}</b>${s.versi > 0 ? ` (versi ${s.versi} yang berlaku)` : " (draf)"}: tanggal semester dan agenda sekolah digeser ke hari yang sama (Senin tetap Senin), libur bertanggal tetap (17 Agustus, 25 Desember, 5 Februari, …) ikut, libur bergerak (Idulfitri, Paskah, Nyepi, …) ditandai <b>perlu dicek</b> terhadap SKB 3 Menteri.</label></div>` : ""}
        <div class="form-check"><input class="form-check-input" type="radio" name="kdCara" id="kdBaru" value="baru"${s ? "" : " checked"}>
          <label class="form-check-label" for="kdBaru"><b>Susun dari data yang ada</b>: tanggal semester dan hari libur di aplikasi.</label></div>
        <div class="form-check ms-4 mt-1"><input class="form-check-input" type="checkbox" id="kdStandar" checked>
          <label class="form-check-label" for="kdStandar">Tambahkan agenda baku SD (hari pertama, MPLS, asesmen, class meeting, pembagian rapor, libur semester, peringatan hari besar). Bertanda <b>perlu dicek</b>.</label></div>
      </div>`,
      showCancelButton: true, confirmButtonText: "Buat draf", cancelButtonText: "Batal", focusConfirm: false,
      preConfirm: () => ({ cara: document.querySelector('input[name="kdCara"]:checked')?.value || "baru", standar: document.getElementById("kdStandar").checked }),
    });
    if (!r.isConfirmed) return;
    try {
      const x = r.value.cara === "salin"
        ? await minta("POST", `/kaldik/${s.id_kaldik}/salin`, { tahun_ajaran: tahun })
        : await minta("POST", "/kaldik", { tahun_ajaran: tahun, standar: r.value.standar });
      toast(x.message);
      await muatRef();
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };

  const formAgenda = async (g) => {
    const opsiKat = (ref?.kategori || []).map((x) => `<option value="${x.id}"${(g?.kategori || "LAINNYA") === x.id ? " selected" : ""}>${esc(x.label)}</option>`).join("");
    const opsi = (obj, pilih) => Object.entries(obj).map(([id, l]) => `<option value="${id}"${pilih === id ? " selected" : ""}>${esc(l)}</option>`).join("");
    const r = await Swal.fire({
      title: g?.id ? "Ubah agenda" : "Tambah agenda", width: 640,
      html: `<div class="text-start row g-2">
        <div class="col-12"><label class="form-label small mb-1" for="agNama">Nama agenda</label><input id="agNama" class="form-control" maxlength="150" value="${esc(g?.nama || "")}" placeholder="mis. Asesmen sumatif akhir semester"></div>
        <div class="col-md-6"><label class="form-label small mb-1" for="agKat">Kategori</label><select id="agKat" class="form-select">${opsiKat}</select></div>
        <div class="col-md-6"><label class="form-label small mb-1" for="agPengaruh">Pengaruh ke KBM</label><select id="agPengaruh" class="form-select">${opsi(ref.pengaruh, g?.pengaruh || kategori[g?.kategori || "LAINNYA"]?.pengaruh)}</select></div>
        <div class="col-md-6"><label class="form-label small mb-1" for="agMulai">Mulai</label><input id="agMulai" type="date" class="form-control" value="${esc(String(g?.mulai || "").slice(0, 10))}"></div>
        <div class="col-md-6"><label class="form-label small mb-1" for="agSelesai">Selesai</label><input id="agSelesai" type="date" class="form-control" value="${esc(String(g?.selesai || "").slice(0, 10))}"></div>
        <div class="col-md-6"><label class="form-label small mb-1" for="agSumber">Sumber</label><select id="agSumber" class="form-select">${opsi(ref.sumber, g?.sumber || "SEKOLAH")}</select></div>
        <div class="col-md-6 d-flex align-items-end"><div class="form-check"><input class="form-check-input" type="checkbox" id="agCek"${g?.perlu_cek ? " checked" : ""}><label class="form-check-label small" for="agCek">Perlu dicek (perkiraan)</label></div></div>
        <div class="col-12"><label class="form-label small mb-1" for="agKet">Keterangan</label><textarea id="agKet" class="form-control" rows="2" maxlength="1000">${esc(g?.keterangan || "")}</textarea></div>
        <div class="col-12 small text-muted"><b>Libur</b>: tanpa KBM, tanggal ditolak untuk jadwal/presensi/nilai. <b>Tidak efektif</b>: minggu tidak dihitung efektif bila KBM tersisa &lt; 3 hari. <b>Kegiatan</b>: informasi, hari tetap efektif.</div>
      </div>`,
      didOpen: () => {
        const kat = document.getElementById("agKat");
        kat.addEventListener("change", () => { document.getElementById("agPengaruh").value = kategori[kat.value]?.pengaruh || "KEGIATAN"; });
        document.getElementById("agMulai").addEventListener("change", (e) => { const s = document.getElementById("agSelesai"); if (!s.value || s.value < e.target.value) s.value = e.target.value; });
      },
      showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal", focusConfirm: false,
      preConfirm: () => {
        const v = {
          nama: document.getElementById("agNama").value.trim(), kategori: document.getElementById("agKat").value, pengaruh: document.getElementById("agPengaruh").value,
          mulai: document.getElementById("agMulai").value, selesai: document.getElementById("agSelesai").value || document.getElementById("agMulai").value,
          sumber: document.getElementById("agSumber").value, perlu_cek: document.getElementById("agCek").checked, keterangan: document.getElementById("agKet").value.trim() || null,
        };
        if (!v.nama || !v.mulai) { Swal.showValidationMessage("Isi nama dan tanggal mulai."); return false; }
        return v;
      },
    });
    if (!r.isConfirmed) return;
    try { const x = await minta(g?.id ? "PUT" : "POST", g?.id ? `/kaldik-agenda/${g.id}` : `/kaldik/${k.id_kaldik}/agenda`, r.value); toast(x.message); segarkan(); }
    catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const hapusAgenda = async (g) => {
    if (!(await Swal.fire({ title: `Hapus "${g.nama}"?`, icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" })).isConfirmed) return;
    try { await minta("DELETE", `/kaldik-agenda/${g.id}`); segarkan(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const tandaiCek = async (g) => {
    try { await minta("PUT", `/kaldik-agenda/${g.id}`, { ...g, mulai: String(g.mulai).slice(0, 10), selesai: String(g.selesai).slice(0, 10), perlu_cek: false }); segarkan(); }
    catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };
  const hapusDraf = async () => {
    if (!(await Swal.fire({ title: `Hapus draf Kaldik ${k.tahun_ajaran}?`, text: "Semua agendanya ikut terhapus.", icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" })).isConfirmed) return;
    try { await minta("DELETE", `/kaldik/${k.id_kaldik}`); setIsi(null); await muatRef(); } catch (e) { Swal.fire("Gagal", e.message, "error"); }
  };

  // Ekspor dokumen resmi: versi yang berlaku (penetap dibekukan) atau salinan kerja (draf, bertanda air)
  const ekspor = async () => {
    const adaVersi = k.versi > 0;
    const pilihSumber = adaVersi && k.status !== "DITETAPKAN";
    const r = await Swal.fire({
      title: `Ekspor Kaldik ${k.tahun_ajaran}`, width: 560,
      html: `<div class="text-start small">
        <label class="form-label mb-1" for="ekFormat">Format</label>
        <select id="ekFormat" class="form-select mb-2">
          <option value="pdf">PDF: dokumen resmi (kalender 12 bulan, rekap, agenda, penetapan)</option>
          <option value="xlsx">XLSX: lembar Kalender, Rekap Minggu Efektif, Agenda</option>
          <option value="png">PNG: satu gambar (untuk dibagikan / ditempel)</option>
        </select>
        ${pilihSumber ? `<label class="form-label mb-1" for="ekSumber">Isi</label>
          <select id="ekSumber" class="form-select mb-2"><option value="${k.versi}">Versi ${k.versi} yang berlaku (resmi)</option><option value="">Salinan kerja dengan perubahan terbaru (draf, bertanda air)</option></select>`
          : `<p class="mb-2 text-muted">${adaVersi ? `Versi ${k.versi} yang berlaku, dengan tanda tangan kepala sekolah penetap.` : "Kaldik belum ditetapkan: berkas diberi tanda air DRAF dan tanpa tanda tangan."}</p>`}
        <label class="form-label mb-1" for="ekKertas">Kertas (PDF/XLSX, lanskap)</label>
        <select id="ekKertas" class="form-select"><option value="a4">A4</option><option value="f4">F4 / Folio</option></select>
      </div>`,
      showCancelButton: true, confirmButtonText: "Unduh", cancelButtonText: "Batal", focusConfirm: false,
      preConfirm: () => ({
        format: document.getElementById("ekFormat").value,
        versi: pilihSumber ? document.getElementById("ekSumber").value || null : adaVersi ? k.versi : null,
        kertas: document.getElementById("ekKertas").value,
      }),
    });
    if (!r.isConfirmed) return;
    Swal.fire({ title: "Menyiapkan berkas…", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const m = await import("@/components/kaldik/eksporKaldik");
      const e = await m.siapkanEkspor(k.id_kaldik, r.value.versi);
      if (r.value.format === "pdf") await m.unduhPdfKaldik(e, { kertas: r.value.kertas });
      else if (r.value.format === "xlsx") await m.unduhXlsxKaldik(e, { kertas: r.value.kertas });
      else await m.unduhPngKaldik(e);
      Swal.close();
      toast("Berkas Kaldik diunduh.");
    } catch (er) { Swal.fire("Gagal mengekspor", er.message, "error"); }
  };

  const tetapkan = async () => {
    let d;
    try { d = await minta("GET", `/kaldik/${k.id_kaldik}/dampak`); } catch (e) { Swal.fire("Gagal", e.message, "error"); return; }
    const revisi = k.versi > 0;
    const sabtu = d.libur_baru.filter((x) => x.nama === "Bukan hari sekolah").length;
    const sem = Object.entries(d.semester).map(([s, x]) => `<li><b>${s}</b>: ${x.akan_diperbarui ? `minggu efektif ${x.minggu_efektif_sebelum ?? "–"} → <b>${x.minggu_efektif_sesudah}</b>, tanggal & minggu tidak efektif diperbarui` : x.id_periode ? `dilewati — ${esc(x.tertutup)}` : "semester belum dibuat; akan mengikuti saat dibuat"}</li>`).join("");
    const konflik = d.konflik.map((x) => `<li class="${x.menghalangi ? "text-danger fw-semibold" : ""}">${tgl(x.tanggal, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} (${esc(x.alasan)}): ${Object.entries(x.data).map(([j, n]) => `${n} ${j}`).join(", ")}</li>`).join("");
    const r = await Swal.fire({
      title: revisi ? `Tetapkan revisi Kaldik ${k.tahun_ajaran} (versi ${k.versi + 1})` : `Tetapkan Kaldik ${k.tahun_ajaran}`, width: 720, icon: d.menghalangi.length ? "error" : "question",
      html: `<div class="text-start small">
        <p class="mb-1">Setelah ditetapkan, Kaldik ini <b>berlaku di seluruh aplikasi</b>:</p>
        <ul class="mb-2">${sem}
          <li>${d.jumlah_libur_baru - sabtu} tanggal menjadi libur${sabtu ? `, ${sabtu} hari Sabtu bukan hari sekolah` : ""}; ${d.jumlah_kembali_sekolah} tanggal kembali menjadi hari sekolah.</li></ul>
        ${konflik ? `<p class="mb-1 fw-semibold">Data yang sudah ada di tanggal yang menjadi bukan hari sekolah:</p><ul class="mb-2" style="max-height:160px;overflow:auto">${konflik}</ul>` : ""}
        ${d.menghalangi.length ? `<div class="alert alert-danger py-2">Tanggal bercetak merah sudah berisi nilai atau presensi, jadi tidak bisa dijadikan libur. Ubah agendanya dulu.</div>`
          : `${konflik ? `<div class="alert alert-warning py-2 mb-2">Sesi jadwal/jurnal di tanggal itu tetap tersimpan; periksa dan batalkan atau pindahkan bila perlu.</div>` : ""}
          <div class="row g-2"><div class="col-md-7"><label class="form-label mb-1" for="kdSk">Nomor SK Kaldik sekolah (opsional)</label><input id="kdSk" class="form-control form-control-sm" maxlength="120" placeholder="mis. 421.2/014/SAP/VII/2026"></div>
          <div class="col-md-5"><label class="form-label mb-1" for="kdTgl">Tanggal penetapan</label><input id="kdTgl" type="date" class="form-control form-control-sm" value="${new Date().toLocaleDateString("en-CA")}"></div>
          ${revisi ? `<div class="col-12"><label class="form-label mb-1" for="kdAlasan">Alasan revisi (wajib)</label><textarea id="kdAlasan" class="form-control form-control-sm" rows="2" maxlength="1000"></textarea></div>` : ""}</div>`}
      </div>`,
      showCancelButton: true, showConfirmButton: !d.menghalangi.length, confirmButtonText: "Tetapkan", cancelButtonText: d.menghalangi.length ? "Tutup" : "Batal", focusConfirm: false,
      preConfirm: () => {
        const v = { nomor_sk: document.getElementById("kdSk").value.trim() || null, tanggal_penetapan: document.getElementById("kdTgl").value || null, alasan: document.getElementById("kdAlasan")?.value.trim() || null };
        if (revisi && (v.alasan || "").length < 5) { Swal.showValidationMessage("Tulis alasan revisi (minimal 5 karakter)."); return false; }
        return v;
      },
    });
    if (!r.isConfirmed) return;
    try {
      const x = await mintaDenganPin("POST", `/kaldik/${k.id_kaldik}/tetapkan`, r.value,
        { judul: "Tetapkan Kaldik", keterangan: "Masukkan PIN tanda tangan Anda. Kalender Akademik ditandatangani secara elektronik dan dibubuhi stempel sekolah." });
      if (!x) return;
      await Swal.fire({ icon: "success", title: "Kaldik ditetapkan", html: `<p class="small">${esc(x.message)}</p><ul class="small text-start">${(x.sinkron?.periode || []).map((p) => `<li>${esc(p)}</li>`).join("")}<li>${x.sinkron?.libur ?? 0} tanggal libur diterapkan</li></ul>` });
      segarkan();
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };

  const agenda = (k?.agenda || []).filter((g) => !saring || (saring === "CEK" ? g.perlu_cek : g.pengaruh === saring));
  const perluCek = (k?.agenda || []).filter((g) => g.perlu_cek).length;

  return (
    <div className="container-fluid mt-3 mb-5" style={{ maxWidth: 1200 }}>
      <div className="d-flex flex-wrap align-items-start gap-2 mb-3">
        <div className="me-auto">
          <h3 className="fw-bold text-primary mb-1"><i className="bi bi-calendar2-range me-2"></i>Kalender Akademik</h3>
          <p className="text-muted small mb-0">Ditetapkan kepala sekolah. Setelah ditetapkan, tanggal semester, minggu efektif, hari libur, dan hari sekolah dipakai Jadwal, Presensi, Nilai, Jurnal, Sesi Ujian, dan Prota/Promes.</p>
        </div>
        {k && kaldikTahun && <button type="button" className="btn btn-outline-primary" onClick={ekspor} data-kaldik-ekspor><i className="bi bi-download me-1"></i>Ekspor</button>}
        <select className="form-select w-auto" aria-label="Tahun ajaran" value={tahun} onChange={(e) => setTahun(e.target.value)} data-kaldik-tahun>
          {daftarTahun.map((t) => <option key={t} value={t}>{t}{ref?.data.find((x) => x.tahun_ajaran === t) ? "" : " (belum ada)"}</option>)}
        </select>
      </div>

      {!ref ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>
        : !kaldikTahun ? (
          <div className="text-center text-muted py-5 border rounded-3 bg-light">
            <i className="bi bi-calendar2-plus fs-1 d-block mb-2"></i>
            Belum ada Kalender Akademik {tahun}.
            {boleh.ubah ? <div className="mt-3"><button className="btn btn-primary" onClick={buat} data-kaldik-buat><i className="bi bi-plus-lg me-1"></i>Buat draf Kaldik {tahun}</button>
                {sumberSalin && <div className="small mt-2">Bisa disalin dari Kaldik {sumberSalin.tahun_ajaran}.</div>}</div>
              : <div className="small mt-1">Admin atau kepala sekolah menyusunnya.</div>}
          </div>
        ) : !k || memuat && !isi ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>
        : (
          <>
            <StatusKaldik k={k} berlaku={isi.berlaku} boleh={boleh} onTetapkan={tetapkan} onHapus={hapusDraf} />
            {isi.peringatan.length > 0 && (
              <div className="alert alert-warning py-2 small"><ul className="mb-0 ps-3">{isi.peringatan.map((p) => <li key={p}>{p}</li>)}</ul></div>
            )}
            <div className="row g-3 mb-3">
              {["Ganjil", "Genap"].map((s) => <div className="col-md-6" key={s}><KartuSemester nama={s} r={isi.ringkasan[s]} target={k.target_minggu} /></div>)}
            </div>
            <div className="small text-muted mb-3" data-ringkasan-tahun>
              Setahun: <b>{isi.ringkasan.tahun.minggu_efektif}</b> minggu efektif (target {isi.ringkasan.tahun.target}) · <b>{isi.ringkasan.tahun.hari_efektif}</b> hari efektif KBM ·
              hari sekolah {(k.hari_sekolah || []).map((h) => HARI.find((x) => x[0] === h)?.[1]).join(", ")}
            </div>

            <Pengaturan k={k} boleh={boleh.ubah} onSimpan={segarkan} />

            <div className="card shadow-sm border-0 mb-3">
              <div className="card-header bg-white d-flex flex-wrap align-items-center gap-2">
                <h6 className="mb-0"><i className="bi bi-calendar3 me-1"></i>Agenda ({k.agenda.length})</h6>
                <div className="btn-group btn-group-sm me-auto" role="group" aria-label="Tampilan agenda">
                  {[["tahun", "bi-grid-3x3", "Tahun"], ["bulan", "bi-calendar-week", "Bulan"], ["daftar", "bi-list-ul", "Daftar"]].map(([id, ikon, l]) => (
                    <button key={id} type="button" className={`btn btn-outline-primary ${tampilan === id ? "active" : ""}`} aria-pressed={tampilan === id} onClick={() => setTampilan(id)} data-kd-tampilan={id}><i className={`bi ${ikon} me-1`}></i>{l}</button>
                  ))}
                </div>
                <select className="form-select form-select-sm w-auto" aria-label="Saring agenda" value={saring} onChange={(e) => setSaring(e.target.value)}>
                  <option value="">Semua agenda</option>
                  {Object.entries(PENGARUH_PENDEK).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                  <option value="CEK">Perlu dicek ({perluCek})</option>
                </select>
                {boleh.ubah && <button className="btn btn-sm btn-primary" onClick={() => formAgenda(null)} data-tambah-agenda><i className="bi bi-plus-lg me-1"></i>Tambah agenda</button>}
              </div>
              {tampilan !== "daftar" ? (
                <div className="card-body">
                  <KalenderKaldik key={k.id_kaldik} k={k} ringkasan={isi.ringkasan} kategori={kategori} bolehUbah={boleh.ubah} saring={saring} tampilan={tampilan}
                    onTampilan={setTampilan} onUbahAgenda={formAgenda} onAgendaBaru={formAgenda} onTersimpan={segarkan} />
                </div>
              ) : (
              <div className="table-responsive">
                <table className="table table-sm table-hover align-middle mb-0 small">
                  <thead className="table-light"><tr><th style={{ width: 210 }}>Tanggal</th><th>Agenda</th><th>Kategori</th><th>Pengaruh</th><th>Sumber</th>{boleh.ubah && <th style={{ width: 48 }}></th>}</tr></thead>
                  <tbody>
                    {agenda.map((g) => (
                      <tr key={g.id} data-agenda={g.id}>
                        <td className="text-nowrap">{rentangTeks(g.mulai, g.selesai)}</td>
                        <td>
                          <span className="fw-semibold">{g.nama}</span>
                          {g.perlu_cek && <span className="badge text-bg-light border fw-normal ms-1" data-agenda-cek>perlu dicek</span>}
                          {g.keterangan && <div className="text-muted">{g.keterangan}</div>}
                        </td>
                        <td><span className="d-inline-block rounded-circle me-1" style={{ width: 10, height: 10, background: g.warna || kategori[g.kategori]?.warna }}></span>{kategori[g.kategori]?.label || g.kategori}</td>
                        <td><span className={`badge text-bg-${PENGARUH_WARNA[g.pengaruh]} fw-normal`}>{PENGARUH_PENDEK[g.pengaruh]}</span></td>
                        <td className="text-muted">{ref.sumber[g.sumber] || g.sumber}</td>
                        {boleh.ubah && <td><MenuAksi label={`Aksi untuk ${g.nama}`} items={[
                          aksiUbah(() => formAgenda(g)),
                          ...(g.perlu_cek ? [{ label: "Tandai sudah dicek", ikon: "bi-check2-circle", onClick: () => tandaiCek(g) }] : []),
                          { label: "Buat pengumuman", ikon: "bi-megaphone", onClick: () => {
                            // Draf pengumuman dari agenda: pengguna meninjau & menyimpan di halaman Pengumuman (belum tayang)
                            const tanggal = `${tgl(g.mulai)}${g.selesai && g.selesai !== g.mulai ? ` sampai ${tgl(g.selesai)}` : ""}`;
                            sessionStorage.setItem("pengumuman-draf", JSON.stringify({ judul: g.nama, isi: `<p>${tanggal}.</p>`,
                              kategori: g.kategori === "LIBUR" ? "LIBUR" : "AKADEMIK", sasaran: "SEMUA", sumber: { jenis: "KALDIK", id_agenda: g.id } }));
                            window.location.assign("/dashboard/pengumuman");
                          } },
                          aksiHapus(() => hapusAgenda(g)),
                        ]} /></td>}
                      </tr>
                    ))}
                    {!agenda.length && <tr><td colSpan={6} className="text-center text-muted py-4">Tidak ada agenda.</td></tr>}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            {isi.riwayat.length > 0 && (
              <div className="card shadow-sm border-0">
                <div className="card-header bg-white"><h6 className="mb-0"><i className="bi bi-clock-history me-1"></i>Riwayat penetapan</h6></div>
                <ul className="list-group list-group-flush small">
                  {isi.riwayat.map((v) => (
                    <li key={v.id} className="list-group-item">
                      <b>Versi {v.versi}</b> · {tgl(v.tanggal_penetapan)} · {v.penetap?.nama}{v.penetap?.nip ? ` (NIP ${v.penetap.nip})` : ""}{v.nomor_sk ? ` · SK ${v.nomor_sk}` : ""}
                      <span className="text-muted"> · Ganjil {v.ringkasan?.Ganjil?.minggu_efektif ?? "–"} / Genap {v.ringkasan?.Genap?.minggu_efektif ?? "–"} minggu efektif</span>
                      {v.alasan && <div className="text-muted">Alasan: {v.alasan}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
    </div>
  );
}

function StatusKaldik({ k, berlaku, boleh, onTetapkan, onHapus }) {
  const [warna, label] = STATUS[k.status] || STATUS.DRAF;
  return (
    <div className={`alert alert-${warna === "success" ? "success" : warna === "warning" ? "warning" : "secondary"} d-flex flex-wrap align-items-center gap-2`} data-kaldik-status={k.status}>
      <i className={`bi ${k.status === "DITETAPKAN" ? "bi-patch-check-fill" : k.status === "DIUBAH" ? "bi-pencil-square" : "bi-file-earmark"} fs-4`}></i>
      <div className="me-auto small">
        <div className="fw-semibold">Kaldik {k.tahun_ajaran}: {label}</div>
        {berlaku ? <div>Berlaku versi {berlaku.versi}, ditetapkan {tgl(berlaku.tanggal_penetapan)} oleh {berlaku.penetap?.nama}{berlaku.nomor_sk ? ` · SK ${berlaku.nomor_sk}` : ""}.</div>
          : <div>Belum berlaku. Sistem masih memakai tanggal semester dan hari libur yang lama sampai kepala sekolah menetapkannya.</div>}
        {k.status === "DIUBAH" && <div>Perubahan terbaru belum berlaku sampai ditetapkan ulang.</div>}
      </div>
      {boleh.tetapkan && k.status !== "DITETAPKAN" && <button className="btn btn-success" onClick={onTetapkan} data-tetapkan-kaldik><i className="bi bi-patch-check me-1"></i>{k.versi > 0 ? "Tetapkan revisi" : "Tetapkan Kaldik"}</button>}
      {!boleh.tetapkan && boleh.ubah && k.status !== "DITETAPKAN" && <span className="small text-muted">Penetapan oleh kepala sekolah.</span>}
      {boleh.ubah && k.versi === 0 && <button className="btn btn-outline-danger btn-sm" onClick={onHapus}>Hapus draf</button>}
    </div>
  );
}

function KartuSemester({ nama, r, target }) {
  return (
    <div className="card shadow-sm border-0 h-100" data-ringkasan={nama}>
      <div className="card-body">
        <div className="d-flex align-items-baseline gap-2 mb-2">
          <h6 className="mb-0 me-auto">Semester {nama}</h6>
          <span className="small text-muted">{tgl(r.mulai)} – {tgl(r.selesai)}</span>
        </div>
        <div className="d-flex gap-4 mb-2">
          <div><div className={`fs-3 fw-bold ${r.kurang_target ? "text-danger" : "text-success"}`} data-minggu-efektif>{r.minggu_efektif}</div><div className="small text-muted">minggu efektif / target {target}</div></div>
          <div><div className="fs-3 fw-bold">{r.minggu_tidak_efektif}</div><div className="small text-muted">tidak efektif</div></div>
          <div><div className="fs-3 fw-bold">{r.hari_efektif}</div><div className="small text-muted">hari efektif KBM</div></div>
        </div>
        <table className="table table-sm small mb-0">
          <thead><tr><th>Bulan</th><th className="text-end">Minggu</th><th className="text-end">Efektif</th><th className="text-end">Hari efektif</th></tr></thead>
          <tbody>{r.per_bulan.map((b) => <tr key={b.bulan}><td>{b.bulan}</td><td className="text-end">{b.minggu}</td><td className="text-end">{b.efektif}</td><td className="text-end">{b.hari_efektif}</td></tr>)}</tbody>
        </table>
        {r.minggu.some((m) => m.ditandai) && (
          <div className="small text-muted mt-2">Tidak efektif: {r.minggu.filter((m) => m.ditandai).map((m) => `${tgl(m.mulai, { day: "numeric", month: "short" })} (${m.ditandai})`).join(" · ")}</div>
        )}
      </div>
    </div>
  );
}

function Pengaturan({ k, boleh, onSimpan }) {
  const awal = () => ({
    ganjil_mulai: String(k.ganjil_mulai || "").slice(0, 10), ganjil_selesai: String(k.ganjil_selesai || "").slice(0, 10),
    genap_mulai: String(k.genap_mulai || "").slice(0, 10), genap_selesai: String(k.genap_selesai || "").slice(0, 10),
    hari_sekolah: k.hari_sekolah || [1, 2, 3, 4, 5], target_minggu: k.target_minggu, rujukan: k.rujukan || "", catatan: k.catatan || "",
  });
  const [f, setF] = useState(awal);
  const [buka, setBuka] = useState(false);
  useEffect(() => { setF(awal()); }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  const ubah = (kunci) => (e) => setF((x) => ({ ...x, [kunci]: e.target.value }));
  const simpan = async () => {
    try { const x = await minta("PUT", `/kaldik/${k.id_kaldik}`, { ...f, target_minggu: Number(f.target_minggu) }); toast(x.message); onSimpan(); }
    catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const sabtu = f.hari_sekolah.includes(6);
  return (
    <div className="card shadow-sm border-0 mb-3">
      <button type="button" className="card-header bg-white border-0 text-start d-flex align-items-center" onClick={() => setBuka(!buka)} aria-expanded={buka}>
        <h6 className="mb-0 me-auto"><i className="bi bi-sliders me-1"></i>Pengaturan semester & hari sekolah</h6>
        <span className="small text-muted me-2">{k.rujukan ? `Rujukan: ${k.rujukan}` : "Rujukan Dinas belum diisi"}</span>
        <i className={`bi bi-chevron-${buka ? "up" : "down"}`}></i>
      </button>
      {buka && (
        <div className="card-body">
          <fieldset disabled={!boleh}>
            <div className="row g-2 small">
              {[["ganjil_mulai", "Ganjil mulai"], ["ganjil_selesai", "Ganjil selesai"], ["genap_mulai", "Genap mulai"], ["genap_selesai", "Genap selesai"]].map(([id, l]) => (
                <div className="col-6 col-md-3" key={id}><label className="form-label mb-1" htmlFor={`kd-${id}`}>{l}</label><input id={`kd-${id}`} type="date" className="form-control form-control-sm" value={f[id]} onChange={ubah(id)} /></div>
              ))}
              <div className="col-md-5">
                <div className="form-label mb-1">Hari sekolah</div>
                <div className="d-flex flex-wrap gap-2">
                  {HARI.map(([n, l]) => (
                    <div className="form-check form-check-inline me-0" key={n}>
                      <input className="form-check-input" type="checkbox" id={`kd-hari-${n}`} checked={f.hari_sekolah.includes(n)} disabled={n < 6}
                        onChange={() => setF((x) => ({ ...x, hari_sekolah: sabtu ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6] }))} />
                      <label className="form-check-label" htmlFor={`kd-hari-${n}`}>{l}</label>
                    </div>
                  ))}
                </div>
                <div className="text-muted">{sabtu ? "Sekolah 6 hari." : "Sekolah 5 hari: Sabtu libur (ditolak untuk jadwal, presensi, nilai, jurnal)."}</div>
              </div>
              <div className="col-6 col-md-2"><label className="form-label mb-1" htmlFor="kd-target">Target minggu efektif / semester</label><input id="kd-target" type="number" min="10" max="26" className="form-control form-control-sm" value={f.target_minggu} onChange={ubah("target_minggu")} /></div>
              <div className="col-md-5"><label className="form-label mb-1" htmlFor="kd-rujukan">Rujukan (SK Kaldik Dinas Pendidikan)</label><input id="kd-rujukan" className="form-control form-control-sm" maxLength="300" placeholder="mis. SK Kadis Pendidikan Kab. Nabire No. …" value={f.rujukan} onChange={ubah("rujukan")} /></div>
              <div className="col-12"><label className="form-label mb-1" htmlFor="kd-catatan">Catatan</label><textarea id="kd-catatan" rows="2" className="form-control form-control-sm" maxLength="2000" value={f.catatan} onChange={ubah("catatan")} /></div>
            </div>
          </fieldset>
          {boleh && <div className="text-end mt-2"><button className="btn btn-sm btn-primary" onClick={simpan} data-simpan-pengaturan-kaldik>Simpan pengaturan</button></div>}
        </div>
      )}
    </div>
  );
}

