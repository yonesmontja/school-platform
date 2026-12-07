"use client";
import { useCallback, useEffect, useState } from "react";
import Swal from "sweetalert2";
import { panggilPengumuman } from "@/app/lib/pengumuman";

/**
 * Kabari WhatsApp orang tua/wali satu pengumuman (Tahap B).
 * - Menampilkan pesan siap kirim per siswa; otomatis lewat Fonnte bila aktif, atau disalin/dibuka satu per satu.
 * - Jam tenang 21.00–06.00 WIT menahan pengiriman otomatis, kecuali kategori Darurat; bisa dilewati dengan paksa.
 */
export default function KabariWa({ pengumuman, onTutup }) {
  const [data, setData] = useState(null);
  const [jendela, setJendela] = useState(null);
  const [otomatis, setOtomatis] = useState(false);
  const [pilih, setPilih] = useState([]);
  const [sibuk, setSibuk] = useState(false);
  const [riwayat, setRiwayat] = useState(null);

  const muat = useCallback(() => {
    panggilPengumuman(`/pengumuman/${pengumuman.id}/kabari`, { method: "POST", body: JSON.stringify({ mode: "siapkan" }) })
      .then((d) => { setData(d.data); setJendela(d.jendela); setOtomatis(d.wa_otomatis); setPilih(d.data.filter((k) => k.no_wa).map((k) => k.id_siswa)); })
      .catch((e) => { Swal.fire("Gagal menyiapkan pesan", e.message, "error"); onTutup(false); });
  }, [pengumuman.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { muat(); }, [muat]);

  const darurat = pengumuman.kategori === "DARURAT";
  const bernomor = (data || []).filter((k) => k.no_wa);
  const bolehSekarang = darurat || !jendela?.tenang;

  const kirim = async (paksa = false) => {
    setSibuk(true);
    try {
      const d = await panggilPengumuman(`/pengumuman/${pengumuman.id}/kabari`, {
        method: "POST", body: JSON.stringify({ mode: "kirim", id_siswa: pilih, paksa }),
      });
      setRiwayat(d.riwayat);
      Swal.fire({ icon: "success", title: "Terkirim", text: d.message, timer: 2600, showConfirmButton: false });
      onTutup(true);
    } catch (e) { Swal.fire("Gagal mengirim", e.message, "error"); } finally { setSibuk(false); }
  };

  const salin = async (k) => {
    try { await navigator.clipboard.writeText(k.pesan); Swal.fire({ toast: true, position: "top", icon: "success", title: "Pesan disalin.", showConfirmButton: false, timer: 1600 }); }
    catch { Swal.fire("Gagal menyalin", "Salin pesan secara manual.", "warning"); }
  };

  return (
    <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-label="Kabari WhatsApp" style={{ background: "rgba(15,23,42,.45)", zIndex: 1060 }} data-kabari-wa>
      <div className="modal-dialog modal-lg modal-dialog-scrollable modal-fullscreen-sm-down">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title"><i className="bi bi-whatsapp text-success me-2" aria-hidden="true"></i>Kabari orang tua: {pengumuman.judul}</h5>
            <button type="button" className="btn-close" onClick={() => onTutup(false)} aria-label="Tutup"></button>
          </div>
          <div className="modal-body">
            {!data ? <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyiapkan pesan…</div> : (
              <>
                {jendela && (
                  <div className={`alert ${jendela.tenang && !darurat ? "alert-warning" : "alert-light border"} small`} data-jendela-wa>
                    <i className={`bi ${jendela.tenang && !darurat ? "bi-moon-stars" : "bi-send-check"} me-1`} aria-hidden="true"></i>
                    {darurat ? "Kategori Darurat: pesan boleh dikirim kapan saja." : jendela.keterangan}
                    {riwayat?.kali > 0 && <div className="mt-1 text-muted">Sudah dikabarkan {riwayat.kali} kali (terakhir {new Date(riwayat.terakhir.waktu).toLocaleString("id-ID")} oleh {riwayat.terakhir.oleh}).</div>}
                  </div>
                )}
                {!otomatis && (
                  <div className="alert alert-info small">
                    <i className="bi bi-info-circle me-1" aria-hidden="true"></i>
                    WhatsApp otomatis belum aktif di Pengaturan Sekolah. Pesan bisa disalin lalu dikirim manual, atau tekan tautan WA per siswa.
                  </div>
                )}
                {bernomor.length === 0 ? (
                  <div className="text-muted small py-3 text-center">Tidak ada nomor WhatsApp orang tua/wali untuk penerima pengumuman ini.</div>
                ) : (
                  <>
                    <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                      <span className="small text-muted me-auto">{pilih.length} dari {bernomor.length} siswa dipilih
                        {data.length > bernomor.length && ` · ${data.length - bernomor.length} tanpa nomor WA`}</span>
                      <button type="button" className="btn btn-sm btn-light border" onClick={() => setPilih(pilih.length === bernomor.length ? [] : bernomor.map((k) => k.id_siswa))}>Pilih semua</button>
                    </div>
                    <div className="d-flex flex-column gap-2" style={{ maxHeight: 340, overflowY: "auto" }}>
                      {bernomor.map((k) => (
                        <div key={k.id_siswa} className="border rounded p-2" data-kontak-wa={k.nama_siswa}>
                          <div className="d-flex align-items-center gap-2">
                            <input className="form-check-input mt-0" type="checkbox" id={`wa-${k.id_siswa}`} checked={pilih.includes(k.id_siswa)}
                              onChange={() => setPilih((x) => x.includes(k.id_siswa) ? x.filter((v) => v !== k.id_siswa) : [...x, k.id_siswa])} />
                            <label className="form-check-label small fw-semibold" htmlFor={`wa-${k.id_siswa}`}>{k.nama_siswa}</label>
                            <span className="small text-muted">{k.nama_kelas}</span>
                            <span className="small text-muted ms-auto">{k.nama_ortu || "-"} · {k.no_wa}</span>
                            <button type="button" className="btn btn-sm btn-light border" onClick={() => salin(k)} title="Salin pesan"><i className="bi bi-clipboard" aria-hidden="true"></i><span className="visually-hidden">Salin</span></button>
                            {k.tautan_wa && <a className="btn btn-sm btn-outline-success" href={k.tautan_wa} target="_blank" rel="noreferrer" title="Buka WhatsApp"><i className="bi bi-whatsapp" aria-hidden="true"></i><span className="visually-hidden">Buka WA</span></a>}
                          </div>
                          <pre className="small text-body-secondary bg-body-tertiary border rounded p-2 mt-2 mb-0" style={{ whiteSpace: "pre-wrap" }}>{k.pesan}</pre>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onTutup(false)}>Tutup</button>
            {otomatis && bernomor.length > 0 && (
              <>
                <button type="button" className="btn btn-light border btn-sm" onClick={() => kirim(true)} disabled={sibuk || !pilih.length} data-kirim-wa-paksa>
                  Kirim sekarang (lewati jam tenang)
                </button>
                <button type="button" className="btn btn-success btn-sm" onClick={() => kirim(false)} disabled={sibuk || !pilih.length || !bolehSekarang} data-kirim-wa>
                  {sibuk && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>}
                  Kirim {pilih.length} pesan
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
