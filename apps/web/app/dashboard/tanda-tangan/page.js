"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";
import { useAkses } from "@/app/lib/akses";
import { ttdDataUrl } from "@/app/lib/ttd";
import { muatLogo } from "@/app/lib/dokumenResmi";
import { buatStempel, WARNA_STEMPEL, muatBerkasGambar, olahGambarCap } from "@/app/lib/stempel";
import PapanGores from "@/components/tte/PapanGores";
import BlokTandaTangan from "@/components/tte/BlokTandaTangan";

// Menu Tanda Tangan Digital: kepala sekolah & guru membuat tanda tangannya sendiri (goresan di layar atau blok TTE)
// dan PIN tanda tangan, tanpa unggah gambar. Admin & kepala sekolah memantau semua penanda tangan, mereset PIN,
// dan mengatur cap sekolah: dibuat otomatis dari logo atau diunggah (foto cap basah, latar dihapus), serta sakelar
// bubuhkan cap. Cap hanya untuk pengesahan kepala sekolah dan dibekukan pada setiap tanda tangan.
const toast = (title, icon = "success") => Swal.fire({ toast: true, position: "top-end", icon, title, showConfirmButton: false, timer: 2800 });
const pesanGalat = (e) => Object.values(e?.errors || {})?.[0]?.[0] || e?.message || "Terjadi kesalahan.";
const jam = (v) => (v ? new Date(v).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/**
 * Cap sekolah sebagai data URL: gambar unggahan baru (belum disimpan), gambar unggahan tersimpan (privat, dimuat dengan
 * akun staf), atau stempel otomatis yang dibuat ulang bila warna/teks/logo berubah.
 */
function useStempel(st) {
  const [logo, setLogo] = useState(undefined);
  const [otomatis, setGambar] = useState(null);
  const [unggahan, setUnggahan] = useState(null);
  useEffect(() => {
    if (st?.sumber !== "UNGGAH" || st?.gambarBaru || !st?.gambar_url) { setUnggahan(null); return; }
    let hidup = true;
    ttdDataUrl(st.gambar_url).then((u) => { if (hidup) setUnggahan(u); });
    return () => { hidup = false; };
  }, [st?.sumber, st?.gambarBaru, st?.gambar_url]);
  useEffect(() => {
    if (!st) return;
    muatLogo(st.ada_logo ? undefined : { logo_sekolah_url: null }).then(setLogo);
  }, [st?.ada_logo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!st || logo === undefined) return;
    buatStempel({ namaSekolah: st.nama_sekolah, teks: st.teks ?? st.teks_bawaan, warna: st.warna, logoDataUrl: logo }).then(setGambar);
  }, [st?.nama_sekolah, st?.teks, st?.teks_bawaan, st?.warna, logo]); // eslint-disable-line react-hooks/exhaustive-deps
  if (st?.sumber === "UNGGAH") return st.gambarBaru || unggahan;
  return otomatis;
}

export default function HalamanTandaTangan() {
  const a = useAkses();
  const punyaTtd = a.isKepsek || (a.isGuru && !!a.idGuru);
  const bolehKelola = a.isAdmin || a.isKepsek;
  const [tab, setTab] = useState(null);
  useEffect(() => { if (a.role && !tab) setTab(punyaTtd ? "saya" : "kelola"); }, [a.role, punyaTtd, tab]);

  if (!a.role) return null;
  if (!punyaTtd && !bolehKelola) {
    return <div className="alert alert-info">Tanda tangan digital hanya untuk kepala sekolah dan guru. Hubungi admin bila akun Anda belum tertaut ke data guru.</div>;
  }
  return (
    <div className="container-fluid px-0" data-halaman-tte>
      <div className="mb-3">
        <h4 className="fw-bold mb-1"><i className="bi bi-pen me-2 text-primary"></i>Tanda Tangan Digital</h4>
        <p className="text-muted small mb-0">
          Buat tanda tangan sendiri di aplikasi, tanpa memindai atau mengunggah gambar. Setiap pengesahan dikonfirmasi dengan PIN dan
          diberi kode serta QR yang bisa dicek siapa pun. Pengesahan kepala sekolah dibubuhi stempel sekolah.
        </p>
      </div>
      {punyaTtd && bolehKelola && (
        <ul className="nav nav-tabs mb-3">
          {[["saya", "Tanda tangan saya", "bi-person-check"], ["kelola", "Kelola & stempel", "bi-sliders"]].map(([id, l, ik]) => (
            <li className="nav-item" key={id}>
              <button type="button" className={`nav-link ${tab === id ? "active" : ""}`} onClick={() => setTab(id)} data-tte-tab={id}><i className={`bi ${ik} me-1`}></i>{l}</button>
            </li>
          ))}
        </ul>
      )}
      {tab === "saya" && punyaTtd && <TandaTanganSaya />}
      {tab === "kelola" && bolehKelola && <Kelola />}
    </div>
  );
}

function TandaTanganSaya() {
  const [d, setD] = useState(null);
  const [goresan, setGoresan] = useState(null);
  const [menggores, setMenggores] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pin, setPin] = useState({ pin: "", pin_confirmation: "", sandi: "" });
  const stempel = useStempel(d?.stempel ? d.stempel_sekolah : null);

  // Hanya respons terbaru yang dipakai: muatan awal yang lambat tidak boleh menimpa goresan yang baru disimpan
  const urutan = useRef(0);
  const muat = useCallback(async () => {
    const ke = ++urutan.current;
    const r = await minta("GET", "/tte/saya");
    const gambar = r.data.goresan_url ? await ttdDataUrl(r.data.goresan_url) : null;
    if (ke !== urutan.current) return;
    setD(r.data);
    setGoresan(gambar);
    setMenggores(!r.data.goresan_url);
  }, []);
  useEffect(() => { muat().catch((e) => Swal.fire("Gagal memuat", pesanGalat(e), "error")); }, [muat]);

  // gambarLokal: goresan yang baru digores (tidak perlu diunduh ulang dari server)
  const pakai = async (r, gambarLokal) => {
    const ke = ++urutan.current;
    const gambar = !r.data.goresan_url ? null : gambarLokal || await ttdDataUrl(r.data.goresan_url);
    if (ke !== urutan.current) return;
    setD((x) => ({ ...x, ...r.data }));
    setGoresan(gambar);
  };
  // Pilihan langsung berubah di layar; dikembalikan bila server menolak
  const ubahBentuk = async (bentuk) => {
    const lama = d.bentuk;
    setD((x) => ({ ...x, bentuk }));
    try { const r = await minta("PUT", "/tte/saya", { bentuk }); setD((x) => ({ ...x, bentuk: r.data.bentuk })); toast(r.message); }
    catch (e) { setD((x) => ({ ...x, bentuk: lama })); Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
  };
  const simpanGoresan = async (gambar) => {
    setMenyimpan(true);
    try { const r = await minta("POST", "/tte/saya/goresan", { gambar }); await pakai(r, gambar); setMenggores(false); toast("Goresan disimpan"); }
    catch (e) { Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
    finally { setMenyimpan(false); }
  };
  const hapusGoresan = async () => {
    const k = await Swal.fire({ title: "Hapus goresan?", text: "Dokumen yang memuat tanda tangan Anda akan dicetak tanpa goresan sampai Anda membuat yang baru.", icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal", confirmButtonColor: "#dc3545" });
    if (!k.isConfirmed) return;
    try { const r = await minta("DELETE", "/tte/saya/goresan"); await pakai(r); setMenggores(true); toast(r.message); } catch (e) { Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
  };
  const simpanPin = async (e) => {
    e.preventDefault();
    try {
      const r = await minta("POST", "/tte/saya/pin", pin);
      await pakai(r);
      setPin({ pin: "", pin_confirmation: "", sandi: "" });
      Swal.fire({ icon: "success", title: r.message, text: "Ingat PIN ini. PIN diminta setiap kali Anda menandatangani atau mengesahkan dokumen, dan tidak bisa dilihat siapa pun, termasuk admin." });
    } catch (er) { Swal.fire("Belum bisa", pesanGalat(er), "warning"); }
  };
  const cobaPin = async () => {
    const r = await Swal.fire({ title: "Coba PIN", input: "password", inputAttributes: { inputmode: "numeric", maxlength: 6, autocomplete: "off" }, inputPlaceholder: "6 angka", showCancelButton: true, confirmButtonText: "Periksa", cancelButtonText: "Batal" });
    if (!r.isConfirmed) return;
    try { const x = await minta("POST", "/tte/saya/cek-pin", { pin: r.value }); toast(x.message); } catch (e) { Swal.fire("PIN ditolak", pesanGalat(e), "warning"); muat(); }
  };

  if (!d) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;
  const nipLabel = "NIP";
  return (
    <div className="row g-3">
      <div className="col-lg-7">
        <div className="card border-0 shadow-sm mb-3">
          <div className="card-body">
            <h6 className="fw-bold mb-2">1. Bentuk tanda tangan</h6>
            <div className="row g-2">
              {[["GORESAN", "Goresan", "Tanda tangan digores di layar, seperti di kertas. Disertai QR kecil.", "bi-pen"],
                ["BLOK", "Blok TTE", "Tanpa goresan: kotak “Ditandatangani secara elektronik” berisi nama, tanggal, kode, dan QR.", "bi-qr-code"]].map(([id, l, ket, ik]) => (
                <div className="col-sm-6" key={id}>
                  <label className={`d-block border rounded-3 p-3 h-100 ${d.bentuk === id ? "border-primary bg-primary-subtle" : ""}`} style={{ cursor: "pointer" }}>
                    <input type="radio" className="form-check-input me-2" name="bentukTte" checked={d.bentuk === id} onChange={() => ubahBentuk(id)} data-tte-bentuk={id} />
                    <span className="fw-semibold"><i className={`bi ${ik} me-1`}></i>{l}</span>
                    <span className="d-block small text-muted mt-1">{ket}</span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card border-0 shadow-sm mb-3">
          <div className="card-body">
            <div className="d-flex align-items-center mb-2">
              <h6 className="fw-bold mb-0 me-auto">2. Goresan tanda tangan {d.bentuk === "BLOK" && <span className="fw-normal small text-muted">(cadangan untuk dokumen cetak lama)</span>}</h6>
              {!menggores && goresan && (
                <>
                  <button type="button" className="btn btn-sm btn-outline-primary me-2" onClick={() => setMenggores(true)} data-tte-gores-ulang><i className="bi bi-pen me-1"></i>Gores ulang</button>
                  <button type="button" className="btn btn-sm btn-outline-danger" onClick={hapusGoresan}><i className="bi bi-trash"></i></button>
                </>
              )}
            </div>
            {menggores ? (
              <>
                <PapanGores onSimpan={simpanGoresan} menyimpan={menyimpan} />
                {goresan && <button type="button" className="btn btn-link btn-sm px-0 mt-1" onClick={() => setMenggores(false)}>Batal, pakai goresan yang ada</button>}
              </>
            ) : goresan ? (
              <div className="border rounded-3 bg-white d-flex align-items-center justify-content-center" style={{ height: 120 }} data-tte-goresan-ada>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={goresan} alt="Goresan tanda tangan Anda" style={{ maxHeight: 100, maxWidth: "80%" }} />
              </div>
            ) : null}
            <div className="small text-muted mt-2">
              Disimpan privat: hanya staf yang masuk aplikasi yang bisa memuatnya, dan rapor di portal orang tua/siswa tidak menampilkan gambarnya.
              Dokumen cetak yang sekarang memuat tanda tangan Anda (rapor, surat, Kalender Akademik, laporan) memakai goresan ini.
            </div>
          </div>
        </div>

        <div className="card border-0 shadow-sm">
          <div className="card-body">
            <div className="d-flex align-items-center mb-2">
              <h6 className="fw-bold mb-0 me-auto">3. PIN tanda tangan</h6>
              {d.pin_diatur && <span className="badge text-bg-success me-2" data-tte-pin-status="diatur"><i className="bi bi-shield-check me-1"></i>Sudah dibuat</span>}
              {d.pin_diatur && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={cobaPin}>Coba PIN</button>}
            </div>
            {d.pin_terkunci_sampai && <div className="alert alert-danger small py-2">PIN terkunci sampai {jam(d.pin_terkunci_sampai)} karena salah berulang kali. Admin bisa mereset PIN Anda.</div>}
            <p className="small text-muted">
              6 angka, berbeda dari kata sandi login. Diminta setiap kali menandatangani, jadi orang yang meminjam HP Anda yang sedang masuk tidak bisa mengesahkan dokumen.
              Salah 5 kali, PIN terkunci 15 menit.
            </p>
            <form className="row g-2" onSubmit={simpanPin} autoComplete="off">
              <div className="col-sm-4">
                <label className="form-label small mb-1" htmlFor="tPin">{d.pin_diatur ? "PIN baru" : "PIN"}</label>
                <input id="tPin" type="password" inputMode="numeric" maxLength={6} pattern="\d{6}" className="form-control" value={pin.pin} onChange={(e) => setPin({ ...pin, pin: e.target.value.replace(/\D/g, "") })} required autoComplete="new-password" />
              </div>
              <div className="col-sm-4">
                <label className="form-label small mb-1" htmlFor="tPin2">Ulangi PIN</label>
                <input id="tPin2" type="password" inputMode="numeric" maxLength={6} pattern="\d{6}" className="form-control" value={pin.pin_confirmation} onChange={(e) => setPin({ ...pin, pin_confirmation: e.target.value.replace(/\D/g, "") })} required autoComplete="new-password" />
              </div>
              <div className="col-sm-4">
                <label className="form-label small mb-1" htmlFor="tSandi">Kata sandi login</label>
                <input id="tSandi" type="password" className="form-control" value={pin.sandi} onChange={(e) => setPin({ ...pin, sandi: e.target.value })} required autoComplete="current-password" />
              </div>
              <div className="col-12"><button className="btn btn-primary btn-sm" data-tte-pin-simpan><i className="bi bi-key me-1"></i>{d.pin_diatur ? "Ganti PIN" : "Buat PIN"}</button></div>
            </form>
          </div>
        </div>
      </div>

      <div className="col-lg-5">
        <div className="card border-0 shadow-sm mb-3">
          <div className="card-body">
            <h6 className="fw-bold mb-3">Pratinjau di dokumen</h6>
            <div className="border rounded-3 bg-white p-4 d-flex justify-content-center" data-tte-pratinjau>
              <BlokTandaTangan bentuk={d.bentuk} goresan={goresan} stempel={d.stempel ? stempel : null} identitas={d.identitas} labelNip={nipLabel} />
            </div>
            <div className="small text-muted mt-2">
              Contoh dengan kode tiruan. Pada dokumen asli, kode dan QR mengarah ke halaman verifikasi yang menunjukkan siapa yang menandatangani, kapan, dan untuk dokumen apa.
              {d.stempel ? " Stempel sekolah hanya dibubuhkan pada pengesahan kepala sekolah." : " Tanda tangan guru tidak memakai stempel sekolah."}
            </div>
          </div>
        </div>
        {d.riwayat?.length > 0 && (
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <h6 className="fw-bold mb-2">Riwayat tanda tangan</h6>
              <ul className="list-unstyled small mb-0">
                {d.riwayat.map((r) => (
                  <li key={r.kode} className="py-2 border-bottom d-flex gap-2">
                    <div className="me-auto">
                      <div className="fw-semibold">{r.judul}</div>
                      <div className="text-muted">{jam(r.created_at)} · {r.jabatan}{r.stempel ? " · berstempel" : ""}</div>
                    </div>
                    <a href={`/verifikasi/tte/${r.kode}`} target="_blank" rel="noreferrer" className={r.dicabut_pada ? "text-danger" : ""}>{r.kode}{r.dicabut_pada ? " (dicabut)" : ""}</a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Kelola() {
  const [d, setD] = useState(null);
  const [st, setSt] = useState(null);
  const gambarStempel = useStempel(st);

  const muat = useCallback(async () => {
    const r = await minta("GET", "/tte/kelola");
    setD(r.data);
    setSt(r.stempel);
  }, []);
  useEffect(() => { muat().catch((e) => Swal.fire("Gagal memuat", pesanGalat(e), "error")); }, [muat]);

  const asli = useRef(null); // gambar cap asli yang dipilih, diolah ulang saat penggeser latar digeser
  const [ambang, setAmbang] = useState(50);
  const olah = (img, a) => {
    try { setSt((s) => ({ ...s, gambarBaru: olahGambarCap(img, a) })); }
    catch (e) { Swal.fire("Belum bisa", e.message, "warning"); }
  };
  const pilihBerkasCap = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) return Swal.fire("Terlalu besar", "Pilih foto cap maksimal 15 MB.", "warning");
    try { asli.current = await muatBerkasGambar(f); olah(asli.current, ambang); }
    catch (er) { Swal.fire("Belum bisa", er.message, "warning"); }
  };
  const simpanStempel = async () => {
    try {
      const r = await minta("PUT", "/tte/stempel", {
        warna: st.warna, teks: st.teks ?? "", sumber: st.sumber, aktif: !!st.aktif, ...(st.gambarBaru ? { gambar: st.gambarBaru } : {}),
      });
      asli.current = null;
      setSt(r.stempel); toast(r.message);
    } catch (e) { Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
  };
  const hapusGambarCap = async () => {
    const k = await Swal.fire({ title: "Hapus gambar cap?", text: "Cap kembali dibuat otomatis dari logo. Dokumen yang sudah ditandatangani tetap memakai cap lamanya.", icon: "warning", showCancelButton: true, confirmButtonText: "Hapus", cancelButtonText: "Batal" });
    if (!k.isConfirmed) return;
    try { const r = await minta("PUT", "/tte/stempel", { warna: st.warna, teks: st.teks ?? "", sumber: "OTOMATIS", aktif: !!st.aktif, hapus_gambar: true }); asli.current = null; setSt(r.stempel); toast("Gambar cap dihapus."); }
    catch (e) { Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
  };
  const resetPin = async (b) => {
    const k = await Swal.fire({ title: `Reset PIN ${b.nama}?`, text: "PIN lama tidak berlaku. Pemiliknya membuat PIN baru di menu Tanda Tangan Digital sebelum bisa menandatangani lagi.", icon: "warning", showCancelButton: true, confirmButtonText: "Reset PIN", cancelButtonText: "Batal" });
    if (!k.isConfirmed) return;
    try { const r = await minta("POST", `/tte/kelola/${b.id}/reset-pin`); toast(r.message); muat(); } catch (e) { Swal.fire("Belum bisa", pesanGalat(e), "warning"); }
  };
  const unduhStempel = () => {
    if (!gambarStempel) return;
    const a = document.createElement("a");
    a.href = gambarStempel; a.download = "stempel-sekolah.png"; a.click();
  };

  if (!d) return <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2"></span>Memuat…</div>;
  const siap = d.filter((b) => (b.bentuk === "BLOK" || b.ada_goresan) && b.pin_diatur).length;
  return (
    <div className="row g-3">
      <div className="col-lg-4">
        <div className="card border-0 shadow-sm">
          <div className="card-body">
            <h6 className="fw-bold mb-1">Cap sekolah</h6>
            <p className="small text-muted">Hanya dibubuhkan pada pengesahan kepala sekolah, di atas tanda tangan elektroniknya. Perubahan berlaku untuk tanda tangan berikutnya; dokumen yang sudah ditandatangani tetap memakai capnya.</p>
            <div className="form-check form-switch mb-3">
              <input className="form-check-input" type="checkbox" role="switch" id="capAktif" data-tte-cap-aktif checked={!!st.aktif} onChange={(e) => setSt({ ...st, aktif: e.target.checked })} />
              <label className="form-check-label small fw-semibold" htmlFor="capAktif">Bubuhkan cap di atas tanda tangan elektronik</label>
            </div>
            <div className={st.aktif ? "" : "opacity-50"}>
            <div className="btn-group btn-group-sm w-100 mb-3" role="group" aria-label="Sumber cap">
              <input type="radio" className="btn-check" name="sumberCap" id="capOtomatis" checked={st.sumber !== "UNGGAH"} onChange={() => setSt({ ...st, sumber: "OTOMATIS" })} />
              <label className="btn btn-outline-primary" htmlFor="capOtomatis">Otomatis dari logo</label>
              <input type="radio" className="btn-check" name="sumberCap" id="capUnggah" data-tte-cap-unggah checked={st.sumber === "UNGGAH"} onChange={() => setSt({ ...st, sumber: "UNGGAH" })} />
              <label className="btn btn-outline-primary" htmlFor="capUnggah">Unggah gambar cap</label>
            </div>
            <div className="d-flex justify-content-center mb-3" data-tte-stempel-pratinjau>
              {gambarStempel
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={gambarStempel} alt="Pratinjau cap sekolah" width={190} height={190} style={{ objectFit: "contain", borderRadius: 8, background: "repeating-conic-gradient(#eef0f3 0 25%, #fff 0 50%) 0 0 / 16px 16px" }} />
                : <div className="bg-light rounded-circle d-flex align-items-center justify-content-center small text-muted text-center p-3" style={{ width: 190, height: 190 }}>{st.sumber === "UNGGAH" ? "Belum ada gambar cap" : ""}</div>}
            </div>
            {st.sumber === "UNGGAH" ? (
              <>
                <label className="form-label small fw-semibold mb-1" htmlFor="berkasCap">Foto atau pindaian cap basah</label>
                <input id="berkasCap" type="file" accept="image/png,image/jpeg,image/webp" className="form-control form-control-sm mb-2" data-tte-cap-berkas onChange={pilihBerkasCap} />
                <label className="form-label small fw-semibold mb-0" htmlFor="ambangCap">Hapus latar: {ambang}</label>
                <input id="ambangCap" type="range" className="form-range" min={0} max={100} value={ambang} disabled={!asli.current}
                  onChange={(e) => { const a = Number(e.target.value); setAmbang(a); if (asli.current) olah(asli.current, a); }} />
                <div className="form-text small mb-3">Cap di atas kertas putih, difoto lurus dan terang. Latar terang dihapus otomatis; geser ke kanan bila sisa kertas masih terlihat, ke kiri bila tinta ikut hilang. Gambar disimpan privat dan tidak tampil di portal orang tua/siswa.</div>
              </>
            ) : (
              <>
            {!st.ada_logo && <div className="alert alert-warning small py-2">Logo sekolah belum diunggah (Pengaturan Sekolah), jadi tengah stempel berisi tulisan “SAH”.</div>}
            <label className="form-label small fw-semibold mb-1">Warna tinta</label>
            <div className="d-flex flex-wrap gap-2 mb-3 align-items-center">
              {WARNA_STEMPEL.map(([w, l]) => (
                <button key={w} type="button" title={l} aria-label={l} aria-pressed={st.warna === w} onClick={() => setSt({ ...st, warna: w })}
                  className={`btn p-0 rounded-circle border ${st.warna === w ? "border-3 border-dark" : ""}`} style={{ width: 30, height: 30, background: w }} />
              ))}
              <input type="color" className="form-control form-control-color" value={st.warna} onChange={(e) => setSt({ ...st, warna: e.target.value })} title="Warna lain" />
            </div>
            <label className="form-label small fw-semibold mb-1" htmlFor="stTeks">Teks lingkar bawah</label>
            <input id="stTeks" className="form-control form-control-sm mb-3" maxLength={80} value={st.teks ?? ""} placeholder={st.teks_bawaan || "mis. Kabupaten Nabire"} onChange={(e) => setSt({ ...st, teks: e.target.value })} />
              </>
            )}
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary btn-sm" onClick={simpanStempel} data-tte-stempel-simpan><i className="bi bi-check2 me-1"></i>Simpan cap</button>
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={unduhStempel} disabled={!gambarStempel}><i className="bi bi-download me-1"></i>Unduh PNG</button>
              {st.gambar_url && <button type="button" className="btn btn-outline-danger btn-sm" onClick={hapusGambarCap} data-tte-cap-hapus><i className="bi bi-trash me-1"></i>Hapus gambar cap</button>}
            </div>
          </div>
        </div>
      </div>
      <div className="col-lg-8">
        <div className="card border-0 shadow-sm">
          <div className="card-body">
            <div className="d-flex align-items-baseline mb-2">
              <h6 className="fw-bold mb-0 me-auto">Penanda tangan</h6>
              <span className="small text-muted">{siap} dari {d.length} siap menandatangani</span>
            </div>
            <div className="table-responsive">
              <table className="table table-sm align-middle small mb-0" data-tte-daftar>
                <thead><tr><th>Nama</th><th>Bentuk</th><th>Goresan</th><th>PIN</th><th className="text-end">Pengesahan</th><th></th></tr></thead>
                <tbody>
                  {d.map((b) => (
                    <tr key={b.id} data-tte-akun={b.username}>
                      <td><div className="fw-semibold">{b.nama}</div><div className="text-muted">{b.role === "kepsek" ? "Kepala Sekolah" : "Guru"}</div></td>
                      <td>{b.bentuk === "BLOK" ? "Blok TTE" : "Goresan"}</td>
                      <td>{b.ada_goresan ? <span className="text-success"><i className="bi bi-check-circle me-1"></i>{b.goresan_lama ? "Gambar lama" : "Ada"}</span> : <span className="text-muted">Belum</span>}</td>
                      <td>
                        {b.pin_terkunci_sampai ? <span className="badge text-bg-danger">Terkunci s.d. {jam(b.pin_terkunci_sampai)}</span>
                          : b.pin_diatur ? <span className="badge text-bg-success">Sudah</span> : <span className="badge text-bg-light border">Belum</span>}
                      </td>
                      <td className="text-end">{b.jumlah_pengesahan || "–"}</td>
                      <td className="text-end">
                        {(b.pin_diatur || b.pin_terkunci_sampai) && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => resetPin(b)} data-tte-reset-pin><i className="bi bi-key me-1"></i>Reset PIN</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="small text-muted mt-2">Goresan dan PIN dibuat sendiri oleh pemiliknya. Admin tidak bisa melihat atau membuat tanda tangan orang lain, hanya mereset PIN yang lupa atau terkunci.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
