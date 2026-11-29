"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";

// Kalender Akademik Tahap B: tampilan Tahun (12 bulan) dan Bulan (agenda sebagai batang per pekan) dengan seret-lepas.
// - Seret batang agenda: geser tanggalnya; seret ujung kiri/kanan: ubah tanggal mulai/selesai.
// - Seret di hari kosong: buat agenda untuk rentang itu. Klik hari: rincian tanggal.
// - Selama menyeret, dampaknya dihitung server (tanpa menyimpan): minggu & hari efektif, tanggal yang menjadi libur
//   beserta data yang sudah ada di sana. Saat dilepas, perubahan dikonfirmasi lalu disimpan ke salinan kerja (bisa diurungkan).

const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI_PENDEK = ["Sn", "Sl", "Rb", "Km", "Jm", "Sb", "Mg"];
const JENIS_DATA = { nilai: "nilai", presensi: "presensi", jurnal: "jurnal", jadwal: "sesi jadwal", ujian: "sesi ujian" };

const keD = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const geserHari = (s, n) => { const d = keD(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const selisih = (a, b) => Math.round((keD(b) - keD(a)) / 864e5);
const hariIso = (s) => keD(s).getUTCDay() || 7;
const senin = (s) => geserHari(s, 1 - hariIso(s));
const t10 = (s) => String(s || "").slice(0, 10);
const tglPanjang = (s) => keD(s).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const tglPendek = (s) => keD(s).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const rentang = (a, b) => (a === b ? tglPendek(a) : `${tglPendek(a)} – ${tglPendek(b)}`);
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ringkasData = (d) => Object.entries(d || {}).map(([j, n]) => `${n} ${JENIS_DATA[j] || j}`).join(", ");

/** Daftar bulan "YYYY-MM" dari Juni tahun pertama sampai Juli tahun kedua (rentang tanggal agenda yang sah). */
function daftarBulan(tahunAjaran) {
  const a = Number(String(tahunAjaran).slice(0, 4));
  const hasil = [];
  for (let i = 0; i < 14; i++) {
    const m = 5 + i; // Juni = indeks 5
    hasil.push(`${a + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`);
  }
  return hasil;
}

export default function KalenderKaldik({ k, ringkasan, kategori, bolehUbah, saring, tampilan, onTampilan, onUbahAgenda, onAgendaBaru, onTersimpan }) {
  const [isiTanggal, setIsiTanggal] = useState({});
  const [bulan, setBulan] = useState(() => {
    const kini = new Date().toISOString().slice(0, 7);
    const ada = daftarBulan(k.tahun_ajaran);
    return ada.includes(kini) ? kini : t10(k.ganjil_mulai).slice(0, 7) || ada[1];
  });
  const [seret, setSeret] = useState(null);
  const [pratinjau, setPratinjau] = useState(null);
  const seretRef = useRef(null);
  const navTimer = useRef(null);
  const abaikanKlik = useRef(false); // klik yang menyusul seret-lepas tidak membuka rincian tanggal

  const muatIsi = useCallback(() => {
    if (!bolehUbah) return;
    minta("GET", `/kaldik/${k.id_kaldik}/isi-tanggal`).then((r) => setIsiTanggal(r.data || {})).catch(() => {});
  }, [k.id_kaldik, bolehUbah]);
  useEffect(() => { muatIsi(); }, [muatIsi]);

  const hari = useMemo(() => (k.hari_sekolah || [1, 2, 3, 4, 5]).map(Number), [k.hari_sekolah]);
  const sem = useMemo(() => [["Ganjil", t10(k.ganjil_mulai), t10(k.ganjil_selesai)], ["Genap", t10(k.genap_mulai), t10(k.genap_selesai)]], [k]);
  const semesterPada = useCallback((t) => sem.find(([, a, b]) => a && t >= a && t <= b)?.[0] || null, [sem]);

  // Agenda sebagaimana tampak saat ini (selama menyeret, agenda yang diseret memakai rentang barunya)
  const agendaTampak = useMemo(() => {
    let a = (k.agenda || []).map((g) => ({ ...g, mulai: t10(g.mulai), selesai: t10(g.selesai) }));
    if (seret?.gerak && seret.g) a = a.map((g) => (g.id === seret.g.id ? { ...g, mulai: seret.mulai, selesai: seret.selesai, diseret: true } : g));
    return a;
  }, [k.agenda, seret]);
  const agendaSaring = useMemo(() => agendaTampak.filter((g) => !saring || g.diseret || (saring === "CEK" ? g.perlu_cek : g.pengaruh === saring)), [agendaTampak, saring]);

  // Peta tanggal → agenda (semua agenda; warna hari mengikuti pengaruh sebenarnya)
  const perTanggal = useMemo(() => {
    const m = new Map();
    for (const g of agendaTampak) {
      for (let t = g.mulai, i = 0; t <= g.selesai && i < 400; t = geserHari(t, 1), i++) {
        if (!m.has(t)) m.set(t, []);
        m.get(t).push(g);
      }
    }
    return m;
  }, [agendaTampak]);


  const mingguPada = useMemo(() => {
    const m = new Map();
    for (const s of ["Ganjil", "Genap"]) for (const w of ringkasan?.[s]?.minggu || []) m.set(w.mulai, { ...w, semester: s });
    return m;
  }, [ringkasan]);

  /** Keadaan satu tanggal: libur / tidak efektif / bukan hari sekolah / luar semester / sekolah. */
  const keadaan = useCallback((t) => {
    const ag = perTanggal.get(t) || [];
    const h = hariIso(t);
    const sekolahPekan = h !== 7 && hari.includes(h);
    const dalamSem = !!semesterPada(t);
    const libur = ag.find((g) => g.pengaruh === "LIBUR");
    const te = ag.find((g) => g.pengaruh === "TIDAK_EFEKTIF");
    const kegiatan = ag.filter((g) => g.pengaruh === "KEGIATAN");
    let jenis = "sekolah";
    if (!sekolahPekan) jenis = "pekan";
    else if (libur) jenis = "libur";
    else if (!dalamSem) jenis = "luar";
    // Minggu yang tidak efektif (aturan Promes) diwarnai utuh, bukan hanya tanggal agendanya
    else if (te || mingguPada.get(senin(t))?.ditandai) jenis = "te";
    return { ag, jenis, libur, te, kegiatan, data: isiTanggal[t] };
  }, [perTanggal, hari, semesterPada, isiTanggal, mingguPada]);

  const dalamSeret = (t) => seret?.gerak && t >= seret.mulai && t <= seret.selesai;

  // ------------------------------------------------------------ seret-lepas (pointer: tetikus, sentuh, pena)
  const tanggalDi = (x, y) => document.elementsFromPoint(x, y).find((el) => el.dataset?.tgl)?.dataset.tgl || null;

  const mulaiSeret = (e, mode, g = null) => {
    if (!bolehUbah || (e.pointerType === "mouse" && e.button !== 0)) return;
    // Di layar sentuh, menyeret hari kosong dibiarkan untuk menggulir; ketuk tetap membuka rincian tanggal
    if (mode === "baru" && e.pointerType !== "mouse") return;
    const asal = tanggalDi(e.clientX, e.clientY);
    if (!asal) return;
    e.preventDefault();
    e.stopPropagation();
    const s = { mode, g, asal, mulai: g ? t10(g.mulai) : asal, selesai: g ? t10(g.selesai) : asal, gerak: false };
    seretRef.current = s;
    setSeret(s);
    setPratinjau(null);
  };

  const aktif = !!seret;
  useEffect(() => {
    if (!aktif) return undefined;
    const hitung = (s, t) => {
      if (s.mode === "geser") { const d = selisih(s.asal, t); return [geserHari(t10(s.g.mulai), d), geserHari(t10(s.g.selesai), d)]; }
      if (s.mode === "awal") return [t <= t10(s.g.selesai) ? t : t10(s.g.selesai), t10(s.g.selesai)];
      if (s.mode === "akhir") return [t10(s.g.mulai), t >= t10(s.g.mulai) ? t : t10(s.g.mulai)];
      return t < s.asal ? [t, s.asal] : [s.asal, t];
    };
    const gerak = (e) => {
      const s = seretRef.current;
      if (!s) return;
      const nav = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.dataset?.kdNav);
      if (nav && !navTimer.current) {
        navTimer.current = setTimeout(() => { navTimer.current = null; nav.click(); }, 550);
      } else if (!nav && navTimer.current) { clearTimeout(navTimer.current); navTimer.current = null; }
      const t = tanggalDi(e.clientX, e.clientY);
      if (!t) return;
      const [mulai, selesai] = hitung(s, t);
      if (mulai === s.mulai && selesai === s.selesai && (s.gerak || t === s.asal)) return;
      const baru = { ...s, mulai, selesai, gerak: true };
      seretRef.current = baru;
      setSeret(baru);
    };
    const selesai = (batal) => {
      const s = seretRef.current;
      seretRef.current = null;
      if (navTimer.current) { clearTimeout(navTimer.current); navTimer.current = null; }
      setSeret(null);
      if (s?.gerak) { abaikanKlik.current = true; setTimeout(() => { abaikanKlik.current = false; }, 0); }
      if (!s || batal) { setPratinjau(null); return; }
      if (!s.gerak) { setPratinjau(null); if (s.g) onUbahAgenda(s.g); return; }
      if (s.mode === "baru") { setPratinjau(null); onAgendaBaru({ mulai: s.mulai, selesai: s.selesai }); return; }
      if (s.mulai === t10(s.g.mulai) && s.selesai === t10(s.g.selesai)) { setPratinjau(null); return; }
      konfirmasi(s.g, s.mulai, s.selesai);
    };
    const lepas = () => selesai(false);
    const batal = () => selesai(true);
    const tombol = (e) => { if (e.key === "Escape") batal(); };
    window.addEventListener("pointermove", gerak);
    window.addEventListener("pointerup", lepas);
    window.addEventListener("pointercancel", batal);
    window.addEventListener("keydown", tombol);
    return () => {
      window.removeEventListener("pointermove", gerak);
      window.removeEventListener("pointerup", lepas);
      window.removeEventListener("pointercancel", batal);
      window.removeEventListener("keydown", tombol);
    };
  }, [aktif]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pratinjau dampak langsung (ditunda sebentar agar tidak memanggil server di setiap gerakan)
  const kunciPratinjau = seret?.gerak && seret.g ? `${seret.g.id}:${seret.mulai}:${seret.selesai}` : null;
  useEffect(() => {
    if (!kunciPratinjau) return undefined;
    const s = seretRef.current;
    let batal = false;
    const t = setTimeout(() => {
      minta("POST", `/kaldik/${k.id_kaldik}/simulasi`, { id: s.g.id, mulai: s.mulai, selesai: s.selesai })
        .then((r) => { if (!batal) setPratinjau({ kunci: kunciPratinjau, ...r }); })
        .catch(() => {});
    }, 220);
    return () => { batal = true; clearTimeout(t); };
  }, [kunciPratinjau, k.id_kaldik]);

  const konfirmasi = async (g, mulai, selesai) => {
    let d;
    try { d = await minta("POST", `/kaldik/${k.id_kaldik}/simulasi`, { id: g.id, mulai, selesai }); }
    catch (e) { setPratinjau(null); Swal.fire("Belum bisa", e.message, "warning"); return; }
    setPratinjau(null);
    const r = await Swal.fire({
      title: `Pindahkan "${g.nama}"?`, width: 640, icon: d.menghalangi.length ? "warning" : "question",
      html: `<div class="text-start small">
        <p class="mb-2">${esc(rentang(t10(g.mulai), t10(g.selesai)))} → <b>${esc(rentang(mulai, selesai))}</b></p>
        ${htmlDampak(d)}
        ${d.menghalangi.length ? `<div class="alert alert-danger py-2 mb-0">Tanggal bercetak merah sudah berisi nilai atau presensi. Perubahan tetap bisa disimpan di draf, tetapi Kaldik tidak bisa ditetapkan sebelum agenda ini diubah lagi.</div>` : ""}
      </div>`,
      showCancelButton: true, confirmButtonText: "Simpan perubahan", cancelButtonText: "Batal", focusConfirm: false,
    });
    if (!r.isConfirmed) return;
    const isi = (m, s) => ({ nama: g.nama, kategori: g.kategori, pengaruh: g.pengaruh, sumber: g.sumber, perlu_cek: !!g.perlu_cek, warna: g.warna || null, keterangan: g.keterangan || null, mulai: m, selesai: s });
    try {
      await minta("PUT", `/kaldik-agenda/${g.id}`, isi(mulai, selesai));
      onTersimpan();
      const u = await Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${g.nama}: ${rentang(mulai, selesai)}`, showConfirmButton: true, confirmButtonText: "Urungkan", timer: 6000, timerProgressBar: true });
      if (u.isConfirmed) { await minta("PUT", `/kaldik-agenda/${g.id}`, isi(t10(g.mulai), t10(g.selesai))); onTersimpan(); }
    } catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };

  const infoHari = (t) => {
    if (abaikanKlik.current) return;
    const s = keadaan(t);
    const smt = semesterPada(t);
    const w = mingguPada.get(senin(t));
    const status = { sekolah: "Hari sekolah (efektif)", libur: "Libur — tanpa KBM", te: "Hari sekolah, minggu tidak efektif", pekan: "Bukan hari sekolah", luar: "Di luar semester" }[s.jenis];
    const daftar = s.ag.map((g) => `<li class="d-flex align-items-center gap-2 py-1"><span class="rounded-circle d-inline-block flex-shrink-0" style="width:10px;height:10px;background:${esc(g.warna || kategori[g.kategori]?.warna || "#6c757d")}"></span>
      <span class="me-auto"><b>${esc(g.nama)}</b> <span class="text-muted">· ${esc(rentang(g.mulai, g.selesai))}${g.perlu_cek ? " · perlu dicek" : ""}</span></span>
      ${bolehUbah ? `<button type="button" class="btn btn-sm btn-outline-primary py-0" data-ubah-agenda="${g.id}">Ubah</button>` : ""}</li>`).join("");
    Swal.fire({
      title: tglPanjang(t), width: 600,
      html: `<div class="text-start small">
        <p class="mb-1"><b>${status}</b>${smt ? ` · Semester ${smt}` : ""}${w ? ` · ${w.efektif ? `minggu efektif ke-${w.ke_efektif}` : w.ditandai ? `minggu tidak efektif (${esc(w.ditandai)})` : "minggu tidak efektif"}` : ""}</p>
        ${s.data ? `<p class="mb-1 text-muted">Data di tanggal ini: ${esc(ringkasData(s.data))}.</p>` : ""}
        ${daftar ? `<ul class="list-unstyled mb-0">${daftar}</ul>` : `<p class="text-muted mb-0">Tidak ada agenda.</p>`}
      </div>`,
      showConfirmButton: bolehUbah, confirmButtonText: "Tambah agenda di tanggal ini", showCancelButton: true, cancelButtonText: "Tutup",
      didOpen: (el) => el.querySelectorAll("[data-ubah-agenda]").forEach((b) => b.addEventListener("click", () => {
        const g = (k.agenda || []).find((x) => String(x.id) === b.dataset.ubahAgenda);
        Swal.close();
        if (g) setTimeout(() => onUbahAgenda(g), 50);
      })),
    }).then((r) => { if (r.isConfirmed) onAgendaBaru({ mulai: t, selesai: t }); });
  };

  const bulanAda = daftarBulan(k.tahun_ajaran);
  const iBulan = bulanAda.indexOf(bulan);

  return (
    <div className={`kd-kal ${seret ? "kd-menyeret" : ""}`} data-kd-kalender={tampilan}>
      <Legenda />
      {tampilan === "tahun" ? (
        <div className="row g-3">
          {bulanAda.slice(1, 13).map((b) => (
            <div className="col-sm-6 col-lg-4 col-xxl-3" key={b}>
              <BulanMini b={b} keadaan={keadaan} agenda={agendaSaring} kategori={kategori} ringkasan={ringkasan} dalamSeret={dalamSeret}
                onMulai={mulaiSeret} onKlikHari={infoHari} onBuka={() => { setBulan(b); onTampilan("bulan"); }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="d-flex align-items-center gap-2 mb-2">
            <button type="button" className="btn btn-sm btn-outline-secondary" data-kd-nav="sebelum" aria-label="Bulan sebelumnya" disabled={iBulan <= 0} onClick={() => setBulan(bulanAda[iBulan - 1])}><i className="bi bi-chevron-left"></i></button>
            <select className="form-select form-select-sm w-auto" aria-label="Bulan" value={bulan} onChange={(e) => setBulan(e.target.value)} data-kd-bulan>
              {bulanAda.map((b) => <option key={b} value={b}>{NAMA_BULAN[Number(b.slice(5)) - 1]} {b.slice(0, 4)}</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-outline-secondary" data-kd-nav="sesudah" aria-label="Bulan berikutnya" disabled={iBulan >= bulanAda.length - 1} onClick={() => setBulan(bulanAda[iBulan + 1])}><i className="bi bi-chevron-right"></i></button>
            <span className="small text-muted ms-2 d-none d-md-inline">{bolehUbah ? "Seret batang agenda untuk memindahkan, seret ujungnya untuk mengubah rentang, seret di hari kosong untuk agenda baru. Esc membatalkan." : "Klik tanggal untuk rinciannya."}</span>
          </div>
          <BulanBesar b={bulan} keadaan={keadaan} agenda={agendaSaring} kategori={kategori} mingguPada={mingguPada} dalamSeret={dalamSeret}
            seret={seret} bolehUbah={bolehUbah} onMulai={mulaiSeret} onKlikHari={infoHari} onUbahAgenda={onUbahAgenda} />
        </>
      )}
      {seret?.gerak && <PanelPratinjau seret={seret} pratinjau={pratinjau?.kunci === kunciPratinjau ? pratinjau : null} />}
      <style jsx global>{`
        .kd-hari { position: relative; user-select: none; }
        .kd-sekolah { background: #fff; }
        .kd-libur { background: #f8d7da; color: #842029; }
        .kd-te { background: #fff3cd; color: #664d03; }
        .kd-pekan { background: #e9ecef; color: #6c757d; }
        .kd-luar { background: #f8f9fa; color: #adb5bd; }
        .kd-lain-bulan { opacity: .45; }
        .kd-sasaran { box-shadow: inset 0 0 0 2px #0d6efd; }
        .kd-kini .kd-angka { background: #0d6efd; color: #fff; border-radius: 50%; }
        .kd-menyeret, .kd-menyeret * { cursor: grabbing !important; }
        .kd-batang { touch-action: none; }
        .kd-batang:focus-visible { outline: 2px solid #212529; outline-offset: 1px; }
        .kd-pegangan { position: absolute; top: 0; bottom: 0; width: 7px; cursor: ew-resize; }
        .kd-pegangan:hover { background: rgba(255,255,255,.35); }
        [data-bs-theme="dark"] .kd-sekolah { background: #212529; }
        [data-bs-theme="dark"] .kd-libur { background: #58151c; color: #f1aeb5; }
        [data-bs-theme="dark"] .kd-te { background: #4d3a00; color: #ffe69c; }
        [data-bs-theme="dark"] .kd-pekan { background: #343a40; color: #adb5bd; }
        [data-bs-theme="dark"] .kd-luar { background: #2b3035; color: #6c757d; }
        @media print { .kd-legenda, [data-kd-nav] { display: none; } }
      `}</style>
    </div>
  );
}

function Legenda() {
  const item = [["kd-sekolah border", "Hari efektif"], ["kd-te", "Minggu tidak efektif"], ["kd-libur", "Libur"], ["kd-pekan", "Bukan hari sekolah"], ["kd-luar border", "Di luar semester"]];
  return (
    <div className="kd-legenda d-flex flex-wrap gap-3 small text-muted mb-2">
      {item.map(([c, l]) => <span key={l} className="d-inline-flex align-items-center gap-1"><span className={`d-inline-block rounded ${c}`} style={{ width: 14, height: 14 }}></span>{l}</span>)}
      <span className="d-inline-flex align-items-center gap-1"><span className="d-inline-block rounded-circle bg-info" style={{ width: 7, height: 7 }}></span>Kegiatan</span>
      <span className="d-inline-flex align-items-center gap-1"><i className="bi bi-dot fs-5 text-dark" style={{ lineHeight: 0 }}></i>Ada data (nilai/presensi/jadwal)</span>
    </div>
  );
}

function hariBulan(b) {
  const awal = `${b}-01`;
  const akhirBulan = iso(new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5)), 0)));
  const hasil = [];
  for (let t = senin(awal); t <= geserHari(senin(akhirBulan), 6); t = geserHari(t, 1)) hasil.push(t);
  return hasil;
}

function judulHari(t, s) {
  const bagian = [tglPanjang(t)];
  if (s.ag.length) bagian.push(s.ag.map((g) => g.nama).join(", "));
  if (s.data) bagian.push(`Data: ${ringkasData(s.data)}`);
  return bagian.join("\n");
}

function BulanMini({ b, keadaan, agenda, kategori, ringkasan, dalamSeret, onMulai, onKlikHari, onBuka }) {
  const hari = hariBulan(b);
  const kini = new Date().toLocaleDateString("en-CA");
  const nama = `${NAMA_BULAN[Number(b.slice(5)) - 1]} ${b.slice(0, 4)}`;
  const awal = `${b}-01`;
  const akhir = `${b}-31`;
  const daftar = agenda.filter((g) => g.mulai <= akhir && g.selesai >= awal).sort((x, y) => (x.mulai < y.mulai ? -1 : 1));
  const rekap = ["Ganjil", "Genap"].flatMap((s) => ringkasan?.[s]?.per_bulan || []).filter((x) => x.bulan === nama);
  const efektif = rekap.reduce((a, x) => a + x.efektif, 0);
  const hariEf = rekap.reduce((a, x) => a + x.hari_efektif, 0);
  return (
    <div className="card border-0 shadow-sm h-100" data-kd-bulan-mini={b}>
      <div className="card-body p-2">
        <div className="d-flex align-items-baseline mb-1">
          <button type="button" className="btn btn-link p-0 fw-semibold text-decoration-none me-auto" onClick={onBuka} title="Buka tampilan bulan">{nama}</button>
          {rekap.length > 0 && <span className="small text-muted">{efektif} mg · {hariEf} hr efektif</span>}
        </div>
        <div className="d-grid text-center small" style={{ gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
          {HARI_PENDEK.map((h) => <div key={h} className="text-muted" style={{ fontSize: ".7rem" }}>{h}</div>)}
          {hari.map((t) => {
            if (t.slice(0, 7) !== b) return <div key={t}></div>;
            const s = keadaan(t);
            return (
              <div key={t} data-tgl={t} title={judulHari(t, s)} onPointerDown={(e) => onMulai(e, "baru")} onClick={() => onKlikHari(t)}
                className={`kd-hari kd-${s.jenis} rounded ${dalamSeret(t) ? "kd-sasaran" : ""} ${t === kini ? "kd-kini" : ""}`} style={{ height: 28, lineHeight: "26px", cursor: "pointer" }}>
                <span className="kd-angka d-inline-block" style={{ width: 22, lineHeight: "22px" }}>{Number(t.slice(8))}</span>
                {s.kegiatan.length > 0 && <span className="position-absolute rounded-circle" style={{ width: 5, height: 5, top: 2, right: 2, background: s.kegiatan[0].warna || kategori[s.kegiatan[0].kategori]?.warna || "#0dcaf0" }}></span>}
                {s.data && <span className="position-absolute rounded-circle bg-dark" style={{ width: 4, height: 4, bottom: 2, left: "calc(50% - 2px)" }}></span>}
              </div>
            );
          })}
        </div>
        {daftar.length > 0 && (
          <ul className="list-unstyled small mb-0 mt-2" style={{ fontSize: ".75rem" }}>
            {daftar.slice(0, 7).map((g) => (
              <li key={g.id} className="text-truncate" title={g.nama}>
                <span className="d-inline-block rounded-circle me-1" style={{ width: 7, height: 7, background: g.warna || kategori[g.kategori]?.warna }}></span>
                <span className="text-muted">{rentang(g.mulai, g.selesai)}</span> {g.nama}
              </li>
            ))}
            {daftar.length > 7 && <li className="text-muted">+{daftar.length - 7} agenda lain</li>}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Susun batang agenda per pekan ke dalam lajur agar tidak bertumpuk. */
function lajurPekan(agenda, awal, akhir) {
  const seg = agenda
    .filter((g) => g.mulai <= akhir && g.selesai >= awal)
    .map((g) => {
      const a = g.mulai < awal ? awal : g.mulai;
      const z = g.selesai > akhir ? akhir : g.selesai;
      return { g, kolom: selisih(awal, a), lebar: selisih(a, z) + 1, awalAsli: g.mulai >= awal, akhirAsli: g.selesai <= akhir };
    })
    .sort((x, y) => x.kolom - y.kolom || y.lebar - x.lebar);
  const lajur = [];
  for (const s of seg) {
    let i = lajur.findIndex((akhirKolom) => akhirKolom < s.kolom);
    if (i < 0) { i = lajur.length; lajur.push(-1); }
    lajur[i] = s.kolom + s.lebar - 1;
    s.lajur = i;
  }
  return seg;
}

function BulanBesar({ b, keadaan, agenda, kategori, mingguPada, dalamSeret, seret, bolehUbah, onMulai, onKlikHari, onUbahAgenda }) {
  const hari = hariBulan(b);
  const kini = new Date().toLocaleDateString("en-CA");
  const pekan = [];
  for (let i = 0; i < hari.length; i += 7) pekan.push(hari.slice(i, i + 7));
  const hantu = seret?.gerak && seret.mode === "baru" ? { id: "baru", nama: "Agenda baru", mulai: seret.mulai, selesai: seret.selesai, diseret: true, hantu: true } : null;
  const semua = hantu ? [...agenda, hantu] : agenda;
  return (
    <div className="border rounded-3 overflow-hidden" data-kd-bulan-besar={b}>
      <div className="d-grid bg-light border-bottom small fw-semibold text-center" style={{ gridTemplateColumns: "52px repeat(7, 1fr)" }}>
        <div className="py-1 text-muted" title="Minggu efektif ke-n (aturan Promes)">Mg</div>
        {["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"].map((h) => <div key={h} className="py-1">{h}</div>)}
      </div>
      {pekan.map((p) => {
        const w = mingguPada.get(p[0]);
        const seg = lajurPekan(semua, p[0], p[6]);
        const jumlahLajur = seg.reduce((a, s) => Math.max(a, s.lajur + 1), 0);
        return (
          <div key={p[0]} className="d-grid border-bottom" style={{ gridTemplateColumns: "52px 1fr" }} data-kd-pekan={p[0]}>
            <div className="d-flex align-items-start justify-content-center pt-1 border-end small" title={w ? (w.efektif ? `Minggu efektif ke-${w.ke_efektif} semester ${w.semester} · ${w.hari_kbm} hari KBM` : `Tidak efektif${w.ditandai ? `: ${w.ditandai}` : ""} · ${w.hari_kbm} hari KBM`) : "Di luar semester"}>
              {w ? (w.efektif ? <span className="badge text-bg-success fw-normal">M{w.ke_efektif}</span> : <span className="badge text-bg-warning fw-normal">TE</span>) : <span className="text-muted">–</span>}
            </div>
            <div className="position-relative">
              <div className="position-absolute top-0 start-0 w-100 h-100 d-grid" style={{ gridTemplateColumns: "repeat(7, 1fr)" }}>
                {p.map((t) => {
                  const s = keadaan(t);
                  return (
                    <div key={t} data-tgl={t} title={judulHari(t, s)} onPointerDown={(e) => onMulai(e, "baru")}
                      className={`kd-hari kd-${s.jenis} border-end px-1 ${t.slice(0, 7) !== b ? "kd-lain-bulan" : ""} ${dalamSeret(t) ? "kd-sasaran" : ""} ${t === kini ? "kd-kini" : ""}`}
                      style={{ cursor: bolehUbah ? "cell" : "pointer" }} onClick={() => onKlikHari(t)}>
                      <div className="d-flex align-items-center small">
                        <span className="kd-angka d-inline-block text-center" style={{ width: 22, lineHeight: "22px" }}>{Number(t.slice(8))}</span>
                        {s.data && <span className="ms-auto text-muted" style={{ fontSize: ".65rem" }} title={ringkasData(s.data)}><i className="bi bi-journal-check me-1"></i>{Object.values(s.data).reduce((a, n) => a + n, 0)}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="position-relative d-grid" style={{ gridTemplateColumns: "repeat(7, 1fr)", gridAutoRows: "22px", rowGap: 3, paddingTop: 26, paddingBottom: 8, minHeight: 92, pointerEvents: "none" }}>
                {seg.map((s) => {
                  const g = s.g;
                  const warna = g.hantu ? "#0d6efd" : g.warna || kategori[g.kategori]?.warna || "#6c757d";
                  const r = `${s.awalAsli ? 6 : 0}px ${s.akhirAsli ? 6 : 0}px ${s.akhirAsli ? 6 : 0}px ${s.awalAsli ? 6 : 0}px`;
                  return (
                    <div key={`${g.id}-${p[0]}`} role={g.hantu ? undefined : "button"} tabIndex={g.hantu ? -1 : 0}
                      className="kd-batang position-relative text-white small text-truncate px-2"
                      data-kd-batang={g.hantu ? undefined : g.id}
                      title={`${g.nama} · ${rentang(g.mulai, g.selesai)}${g.perlu_cek ? " · perlu dicek" : ""}`}
                      style={{ gridColumn: `${s.kolom + 1} / span ${s.lebar}`, gridRow: s.lajur + 1, background: warna, borderRadius: r, margin: "0 3px", lineHeight: "22px",
                        pointerEvents: g.hantu ? "none" : "auto", opacity: g.diseret ? 0.8 : 1, outline: g.perlu_cek ? "1px dashed rgba(0,0,0,.55)" : undefined,
                        cursor: bolehUbah ? "grab" : "pointer", boxShadow: g.diseret ? "0 2px 8px rgba(0,0,0,.3)" : undefined }}
                      onPointerDown={g.hantu ? undefined : (e) => (bolehUbah ? onMulai(e, "geser", g) : null)}
                      onClick={bolehUbah || g.hantu ? undefined : () => onKlikHari(g.mulai)}
                      onKeyDown={(e) => { if (!g.hantu && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (bolehUbah) onUbahAgenda(g); else onKlikHari(g.mulai); } }}>
                      {bolehUbah && !g.hantu && s.awalAsli && <span className="kd-pegangan start-0" onPointerDown={(e) => onMulai(e, "awal", g)} aria-hidden="true"></span>}
                      {g.perlu_cek && <i className="bi bi-question-circle me-1"></i>}
                      {g.pengaruh === "LIBUR" && <i className="bi bi-moon-stars me-1"></i>}
                      {g.nama}
                      {bolehUbah && !g.hantu && s.akhirAsli && <span className="kd-pegangan end-0" onPointerDown={(e) => onMulai(e, "akhir", g)} aria-hidden="true"></span>}
                    </div>
                  );
                })}
                {jumlahLajur === 0 && <div></div>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function htmlDampak(d) {
  const sem = Object.entries(d.semester || {})
    .filter(([, x]) => x.minggu_efektif_sebelum !== x.minggu_efektif_sesudah || x.hari_efektif_sebelum !== x.hari_efektif_sesudah)
    .map(([s, x]) => `<li><b>${s}</b>: minggu efektif ${x.minggu_efektif_sebelum} → <b class="${x.kurang_target ? "text-danger" : ""}">${x.minggu_efektif_sesudah}</b>, hari efektif ${x.hari_efektif_sebelum} → <b>${x.hari_efektif_sesudah}</b></li>`).join("");
  const konflik = (d.konflik || []).map((x) => `<li class="${x.menghalangi ? "text-danger fw-semibold" : ""}">${esc(tglPendek(x.tanggal))}: ${esc(ringkasData(x.data))}</li>`).join("");
  return `<ul class="mb-2">
      ${sem || "<li>Minggu & hari efektif tidak berubah.</li>"}
      ${d.libur_baru?.length ? `<li>${d.libur_baru.length} tanggal menjadi libur</li>` : ""}
      ${d.kembali_sekolah?.length ? `<li>${d.kembali_sekolah.length} tanggal kembali menjadi hari sekolah</li>` : ""}
      ${d.minggu_berubah?.length ? `<li>${d.minggu_berubah.length} minggu berubah: ${d.minggu_berubah.slice(0, 6).map((m) => `${esc(tglPendek(m.mulai))} (${m.efektif_sebelum ? "efektif" : "TE"} → ${m.efektif_sesudah ? "efektif" : "TE"})`).join(", ")}</li>` : ""}
    </ul>
    ${konflik ? `<p class="mb-1 fw-semibold">Data yang sudah ada di tanggal yang menjadi libur:</p><ul class="mb-2" style="max-height:140px;overflow:auto">${konflik}</ul>` : ""}
    <p class="text-muted mb-2">Prota/Promes, jadwal, dan presensi baru mengikuti setelah kepala sekolah menetapkan Kaldik.</p>`;
}

function PanelPratinjau({ seret, pratinjau }) {
  const d = pratinjau;
  const label = seret.mode === "baru" ? "Agenda baru" : seret.g?.nama;
  const hari = selisih(seret.mulai, seret.selesai) + 1;
  return (
    <div className="position-fixed bottom-0 start-50 translate-middle-x mb-3 card shadow border-primary" style={{ zIndex: 1080, width: "min(560px, 94vw)", pointerEvents: "none" }} data-kd-pratinjau>
      <div className="card-body py-2 small">
        <div className="fw-semibold"><i className="bi bi-arrows-move me-1"></i>{label}: {rentang(seret.mulai, seret.selesai)} <span className="text-muted fw-normal">({hari} hari)</span></div>
        {seret.mode === "baru" ? <div className="text-muted">Lepas untuk mengisi nama, kategori, dan pengaruhnya.</div>
          : !d ? <div className="text-muted"><span className="spinner-border spinner-border-sm me-1"></span>Menghitung dampak…</div>
            : (
              <div data-kd-dampak>
                {Object.entries(d.semester).map(([s, x]) => (x.minggu_efektif_sebelum !== x.minggu_efektif_sesudah || x.hari_efektif_sebelum !== x.hari_efektif_sesudah) && (
                  <div key={s}>{s}: minggu efektif {x.minggu_efektif_sebelum} → <b className={x.kurang_target ? "text-danger" : ""}>{x.minggu_efektif_sesudah}</b> · hari efektif {x.hari_efektif_sebelum} → <b>{x.hari_efektif_sesudah}</b></div>
                ))}
                {Object.values(d.semester).every((x) => x.minggu_efektif_sebelum === x.minggu_efektif_sesudah && x.hari_efektif_sebelum === x.hari_efektif_sesudah) && <div className="text-muted">Minggu & hari efektif tidak berubah.</div>}
                {(d.libur_baru.length > 0 || d.kembali_sekolah.length > 0) && <div>{d.libur_baru.length} tanggal jadi libur · {d.kembali_sekolah.length} kembali hari sekolah</div>}
                {d.konflik.length > 0 && <div className={d.menghalangi.length ? "text-danger fw-semibold" : "text-warning-emphasis"}>
                  <i className="bi bi-exclamation-triangle me-1"></i>{d.konflik.length} tanggal sudah berisi data{d.menghalangi.length ? ` (${d.menghalangi.length} dengan nilai/presensi: menghalangi penetapan)` : " (jadwal/jurnal: hanya peringatan)"}
                </div>}
              </div>
            )}
      </div>
    </div>
  );
}
