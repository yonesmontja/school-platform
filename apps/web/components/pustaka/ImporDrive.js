"use client";
// Impor Google Drive ke Pustaka Dokumen (admin & kepala sekolah).
// Google Picker + Google Identity Services dengan izin drive.file: aplikasi hanya bisa membuka berkas yang Anda pilih.
// Token Google hanya disimpan di memori halaman (±1 jam) dan dikirim per permintaan; server tidak menyimpannya.
import { useCallback, useEffect, useRef, useState } from "react";
import Swal from "sweetalert2";
import { minta } from "@/components/banksoal/api";

const LINGKUP = "https://www.googleapis.com/auth/drive.file";
const PER_KIRIM = 10; // sama dengan batas server per panggilan
const LABEL_HASIL = {
  DIIMPOR: ["success", "Diimpor"], DIPERBARUI: ["primary", "Diperbarui"], TETAP: ["secondary", "Tidak berubah"],
  TEKS_KOSONG: ["warning", "Teks kosong"], GAGAL: ["danger", "Gagal"],
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const muatSkrip = (() => {
  const janji = {};
  return (src) => (janji[src] ??= new Promise((ok, gagal) => {
    const s = Object.assign(document.createElement("script"), { src, async: true, onload: ok, onerror: () => { delete janji[src]; gagal(new Error("Skrip Google tidak termuat. Periksa koneksi internet.")); } });
    document.head.appendChild(s);
  }));
})();

function tampilkanHasil(judul, r) {
  const baris = (r.data || []).map((h) => {
    const [w, l] = LABEL_HASIL[h.status] || ["secondary", h.status];
    return `<li class="list-group-item d-flex justify-content-between align-items-start gap-2 text-start small">
      <div class="min-w-0"><div class="fw-semibold text-break">${esc(h.judul || h.id)}</div>${h.pesan ? `<div class="text-danger">${esc(h.pesan)}</div>` : ""}</div>
      <span class="badge text-bg-${w}">${l}</span></li>`;
  }).join("");
  const gagal = (r.data || []).some((h) => h.status === "GAGAL");
  return Swal.fire({ title: judul, icon: gagal ? "warning" : "success", html: `<div class="small mb-2">${esc(r.message)}</div><ul class="list-group">${baris}</ul>`, width: 560 });
}

export default function ImporDrive({ jenisOpsi, onSelesai }) {
  const [k, setK] = useState(null); // konfig Google; null = belum dimuat / tidak berhak
  const [sibuk, setSibuk] = useState("");
  const token = useRef(null); // { nilai, habis }

  const muat = useCallback(() => minta("GET", "/dokumen-rujukan/drive/konfig").then((r) => setK(r.data)).catch(() => setK(null)), []);
  useEffect(() => { muat(); }, [muat]);

  /** Minta token akses Google (jendela izin Google muncul bila perlu). */
  const ambilToken = useCallback(async (paksa = false) => {
    if (!paksa && token.current && token.current.habis > Date.now() + 60000) return token.current.nilai;
    await muatSkrip("https://accounts.google.com/gsi/client");
    return new Promise((ok, gagal) => {
      const klien = window.google.accounts.oauth2.initTokenClient({
        client_id: k.client_id, scope: LINGKUP,
        callback: (t) => {
          if (t.error) return gagal(new Error(t.error === "access_denied" ? "Izin Google Drive tidak diberikan." : `Google: ${t.error_description || t.error}`));
          token.current = { nilai: t.access_token, habis: Date.now() + (Number(t.expires_in) || 3600) * 1000 };
          ok(t.access_token);
        },
        error_callback: (e) => gagal(new Error(e?.type === "popup_closed" ? "Jendela izin Google ditutup." : "Jendela izin Google diblokir peramban. Izinkan pop-up untuk situs ini.")),
      });
      klien.requestAccessToken({ prompt: token.current ? "" : "consent" });
    });
  }, [k]);

  const pilihBerkas = useCallback(async (t) => {
    await muatSkrip("https://apis.google.com/js/api.js");
    await new Promise((ok) => window.gapi.load("picker", ok));
    const g = window.google.picker;
    return new Promise((ok) => {
      const tampilan = new g.DocsView(g.ViewId.DOCS).setMimeTypes(k.mime.join(",")).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(g.DocsViewMode.LIST);
      new g.PickerBuilder()
        .addView(tampilan).addView(new g.DocsView(g.ViewId.DOCS).setMimeTypes(k.mime.join(",")).setEnableDrives(true).setIncludeFolders(true))
        .enableFeature(g.Feature.MULTISELECT_ENABLED).enableFeature(g.Feature.SUPPORT_DRIVES)
        .setOAuthToken(t).setDeveloperKey(k.api_key).setAppId(k.app_id).setLocale("id").setTitle("Pilih dokumen untuk Pustaka (bisa lebih dari satu)")
        .setCallback((d) => {
          if (d.action === g.Action.PICKED) ok((d.docs || []).map((x) => ({ id: x.id, nama: x.name })));
          else if (d.action === g.Action.CANCEL) ok([]);
        })
        .build().setVisible(true);
    });
  }, [k]);

  const impor = async () => {
    try {
      setSibuk("impor");
      const t = await ambilToken();
      const berkas = await pilihBerkas(t);
      if (!berkas.length) return;
      const { value: jenis } = await Swal.fire({
        title: `Impor ${berkas.length} dokumen`, input: "select", inputOptions: Object.fromEntries(jenisOpsi.map((j) => [j.value, j.label])), inputValue: "KURIKULUM",
        html: `<div class="small text-start text-body-secondary">Nama lengkap siswa terdaftar di dalam teks otomatis disamarkan menjadi Siswa-01, Siswa-02, … sebelum dibaca AI. Dokumen langsung dipakai AI.</div>`,
        inputLabel: "Jenis dokumen", showCancelButton: true, confirmButtonText: "Impor", cancelButtonText: "Batal",
      });
      if (!jenis) return;
      Swal.fire({ title: "Mengimpor dari Google Drive…", text: "Membaca dan menyamarkan isi dokumen.", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const gabung = { data: [], message: "" };
      for (let i = 0; i < berkas.length; i += PER_KIRIM) {
        const r = await minta("POST", "/dokumen-rujukan/drive/impor", { token: t, jenis, berkas: berkas.slice(i, i + PER_KIRIM).map((b) => b.id) });
        gabung.data.push(...r.data);
        gabung.message = r.message;
      }
      if (berkas.length > PER_KIRIM) gabung.message = `${gabung.data.filter((h) => h.status !== "GAGAL").length} dari ${gabung.data.length} berkas berhasil.`;
      await tampilkanHasil("Impor Google Drive", gabung);
      onSelesai?.();
    } catch (e) {
      Swal.fire("Gagal", e.message, "error");
    } finally { setSibuk(""); }
  };

  const perbarui = async () => {
    try {
      setSibuk("perbarui");
      const t = await ambilToken();
      Swal.fire({ title: "Memeriksa perubahan di Drive…", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const r = await minta("POST", "/dokumen-rujukan/drive/perbarui", { token: t });
      await tampilkanHasil("Perbarui dari Google Drive", r);
      onSelesai?.();
    } catch (e) {
      Swal.fire("Gagal", e.message, "error");
    } finally { setSibuk(""); }
  };

  const atur = async () => {
    const { value } = await Swal.fire({
      title: "Hubungkan Google Drive", width: 620, showCancelButton: true, confirmButtonText: "Simpan", cancelButtonText: "Batal",
      html: `<div class="text-start small">
        <p class="text-body-secondary">Isi dari proyek Google Cloud sekolah (gratis). Ketiganya bukan sandi, aman disimpan. Langkahnya ada di Panduan → Pustaka Dokumen.</p>
        <label class="form-label fw-semibold mb-1" for="gdCid">OAuth Client ID</label>
        <input id="gdCid" class="form-control form-control-sm mb-2" placeholder="1234…-abc.apps.googleusercontent.com" value="${esc(k?.client_id)}">
        <label class="form-label fw-semibold mb-1" for="gdKey">API key (dibatasi ke Picker API)</label>
        <input id="gdKey" class="form-control form-control-sm mb-2" placeholder="AIza…" value="${esc(k?.api_key)}">
        <label class="form-label fw-semibold mb-1" for="gdApp">Nomor proyek (Project number)</label>
        <input id="gdApp" class="form-control form-control-sm" inputmode="numeric" placeholder="123456789012" value="${esc(k?.app_id)}">
      </div>`,
      preConfirm: async () => {
        const nilai = (id) => document.getElementById(id).value.trim();
        try { return await minta("PUT", "/dokumen-rujukan/drive/konfig", { client_id: nilai("gdCid"), api_key: nilai("gdKey"), app_id: nilai("gdApp") }); }
        catch (e) { Swal.showValidationMessage(e.message); return false; }
      },
    });
    if (value) { Swal.fire({ toast: true, position: "top-end", icon: "success", title: value.message, showConfirmButton: false, timer: 3000 }); token.current = null; muat(); }
  };

  if (!k) return null;
  return (
    <div className="card shadow-sm mb-3" data-testid="imporDrive"><div className="card-body py-2 d-flex flex-wrap align-items-center gap-2">
      <span className="fw-semibold"><i className="bi bi-google me-1"></i>Google Drive</span>
      {k.aktif ? (
        <>
          <button className="btn btn-sm btn-outline-primary" onClick={impor} disabled={!!sibuk}>
            {sibuk === "impor" ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-cloud-download me-1"></i>}Impor dari Google Drive
          </button>
          <button className="btn btn-sm btn-outline-secondary" onClick={perbarui} disabled={!!sibuk}>
            {sibuk === "perbarui" ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-arrow-repeat me-1"></i>}Perbarui dari Drive
          </button>
          <span className="small text-body-secondary">Google Docs/Sheets/Slides, PDF, Word, Excel, PowerPoint, teks. Hanya berkas yang Anda pilih yang bisa dibuka aplikasi; nama siswa disamarkan.</span>
        </>
      ) : (
        <span className="small text-body-secondary">{k.atur ? "Belum terhubung: isi Client ID, API key, dan nomor proyek Google Cloud sekolah." : "Belum terhubung. Minta admin menghubungkan Google Drive."}</span>
      )}
      {k.atur && <button className="btn btn-sm btn-link ms-auto" onClick={atur}><i className="bi bi-gear me-1"></i>Atur Google Drive</button>}
    </div></div>
  );
}
