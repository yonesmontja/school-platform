"use client";
import { useState } from "react";
import {
  MAKS_LAYER, bisaNaik, bisaTambahAnak, bisaTurun, geserSimpul, hapusSimpul, layerDi, naikTingkat, tambahAnak, turunTingkat, ubahSimpul,
} from "./pohonJaring";

/**
 * Editor layer di bawah satu cabang spider web (sub-cabang → rincian → butir). Setiap simpul bisa diubah, diberi anak,
 * digeser naik/turun, dinaikkan/diturunkan tingkatnya, dilipat, atau dihapus. Pohon mapel boleh menandai TP, hanya dari
 * TP cabangnya (tpCabang).
 * @param {object[]} anak     daftar anak cabang
 * @param {Function} ubah     (anakBaru) => void
 * @param {number}   total    jumlah simpul seluruh spider web (batas MAKS_SIMPUL)
 * @param {string[]|null} tpCabang  TP cabang (pohon mapel) atau null (pohon konsep)
 * @param {Function|null} perdalam  (path) => void: "Perdalam dengan AI" (path [] = cabang); null = tombol nonaktif
 */
export default function PohonSimpul({ anak = [], ubah, bisa, warna, namaCabang, total, tpCabang = null, namaTp, perdalam = null }) {
  const [lipat, setLipat] = useState(() => new Set());
  const alihLipat = (id) => setLipat((s) => { const b = new Set(s); if (b.has(id)) b.delete(id); else b.add(id); return b; });

  const baris = (daftar, awal) => daftar.map((s, i) => {
    const path = [...awal, i];
    const layer = layerDi(path);
    const punyaAnak = (s.anak || []).length > 0;
    const terlipat = lipat.has(s.id);
    const nama = s.label || `simpul layer ${layer}`;
    return (
      <li key={s.id} className="pt-simpul" data-layer={layer} style={{ borderLeftColor: warna }}>
        <div className="d-flex gap-1 align-items-center">
          <button type="button" className="btn btn-sm btn-link p-0 text-body-secondary pt-lipat" style={{ width: 18, visibility: punyaAnak ? "visible" : "hidden" }}
            aria-label={`${terlipat ? "Buka" : "Lipat"} ${nama}`} aria-expanded={!terlipat} onClick={() => alihLipat(s.id)}>
            <i className={`bi ${terlipat ? "bi-caret-right-fill" : "bi-caret-down-fill"}`}></i></button>
          <span className="badge text-bg-light border fw-normal" title={`Layer ${layer}`}>L{layer}</span>
          <input className="form-control form-control-sm fw-semibold" maxLength={80} readOnly={!bisa} value={s.label}
            aria-label={`Label layer ${layer} ${namaCabang} ${path.map((x) => x + 1).join(".")}`} placeholder={layer === 2 ? "Sub-cabang" : layer === 3 ? "Rincian" : "Butir"}
            onChange={(e) => ubah(ubahSimpul(anak, path, { label: e.target.value }))} />
          {bisa && (
            <div className="btn-group btn-group-sm flex-shrink-0" role="group" aria-label={`Aksi ${nama}`}>
              <button type="button" className="btn btn-light" title="Tambah anak" aria-label={`Tambah anak di bawah ${nama}`} disabled={!bisaTambahAnak(anak, path, total)}
                onClick={() => { ubah(tambahAnak(anak, path)); setLipat((x) => { const b = new Set(x); b.delete(s.id); return b; }); }}><i className="bi bi-node-plus"></i></button>
              <button type="button" className="btn btn-light text-primary" title="Perdalam dengan AI" aria-label={`Perdalam ${nama} dengan AI`}
                disabled={!perdalam || !s.label || layer >= MAKS_LAYER} onClick={() => perdalam(path)}><i className="bi bi-stars"></i></button>
              <button type="button" className="btn btn-light" title="Naik" aria-label={`Naikkan ${nama}`} disabled={i === 0} onClick={() => ubah(geserSimpul(anak, path, -1))}><i className="bi bi-arrow-up"></i></button>
              <button type="button" className="btn btn-light" title="Turun" aria-label={`Turunkan ${nama}`} disabled={i === daftar.length - 1} onClick={() => ubah(geserSimpul(anak, path, 1))}><i className="bi bi-arrow-down"></i></button>
              <button type="button" className="btn btn-light" title="Naikkan tingkat (keluar dari induknya)" aria-label={`Naikkan tingkat ${nama}`} disabled={!bisaNaik(anak, path)} onClick={() => ubah(naikTingkat(anak, path))}><i className="bi bi-text-indent-right"></i></button>
              <button type="button" className="btn btn-light" title="Turunkan tingkat (jadi anak simpul di atasnya)" aria-label={`Turunkan tingkat ${nama}`} disabled={!bisaTurun(anak, path)} onClick={() => ubah(turunTingkat(anak, path))}><i className="bi bi-text-indent-left"></i></button>
              <button type="button" className="btn btn-light text-danger" title={punyaAnak ? "Hapus beserta anaknya" : "Hapus"} aria-label={`Hapus ${nama}`} onClick={() => ubah(hapusSimpul(anak, path))}><i className="bi bi-x-lg"></i></button>
            </div>
          )}
        </div>
        {!terlipat && (
          <div className="pt-simpul-isi">
            <textarea className="form-control form-control-sm mt-1" rows={1} maxLength={400} readOnly={!bisa} value={s.detail || ""} placeholder="Rincian (opsional)"
              aria-label={`Rincian layer ${layer} ${namaCabang} ${path.map((x) => x + 1).join(".")}`} onChange={(e) => ubah(ubahSimpul(anak, path, { detail: e.target.value }))} />
            {tpCabang && (tpCabang.length > 0 || (s.tp || []).length > 0) && (
              <div className="d-flex flex-wrap gap-1 align-items-center mt-1">
                {(s.tp || []).map((t) => (
                  <span key={t} className="badge text-bg-light border fw-normal text-wrap text-start pt-tp">{namaTp(t)}
                    {bisa && <button type="button" className="btn-close ms-1" style={{ fontSize: ".5rem" }} aria-label="Lepas TP dari simpul" onClick={() => ubah(ubahSimpul(anak, path, { tp: s.tp.filter((x) => x !== t) }))}></button>}</span>
                ))}
                {bisa && tpCabang.some((t) => !(s.tp || []).includes(t)) && (
                  <select className="form-select form-select-sm w-auto" style={{ maxWidth: 260 }} value="" aria-label={`Tandai TP ${nama}`}
                    onChange={(e) => e.target.value && ubah(ubahSimpul(anak, path, { tp: [...(s.tp || []), e.target.value] }))}>
                    <option value="">+ Tandai TP cabang…</option>
                    {tpCabang.filter((t) => !(s.tp || []).includes(t)).map((t) => <option key={t} value={t}>{namaTp(t).slice(0, 80)}</option>)}
                  </select>
                )}
              </div>
            )}
            {punyaAnak && <ul className="list-unstyled pt-pohon mb-0">{baris(s.anak, path)}</ul>}
          </div>
        )}
        {terlipat && punyaAnak && <div className="small text-muted ms-4">{(s.anak || []).length} anak terlipat</div>}
      </li>
    );
  });

  return (
    <div className="pt-pohon-wrap mt-2" data-pohon={namaCabang}>
      {anak.length > 0 && <ul className="list-unstyled pt-pohon mb-1">{baris(anak, [])}</ul>}
      {bisa && (
        <div className="d-flex flex-wrap gap-3">
          <button type="button" className="btn btn-sm btn-link p-0 small" disabled={!bisaTambahAnak(anak, [], total)}
            aria-label={`Tambah sub-cabang ${namaCabang}`} onClick={() => ubah(tambahAnak(anak, []))}>
            <i className="bi bi-diagram-3 me-1"></i>Tambah sub-cabang (layer 2 dari {MAKS_LAYER})</button>
          <button type="button" className="btn btn-sm btn-link p-0 small" disabled={!perdalam}
            aria-label={`Perdalam ${namaCabang} dengan AI`} onClick={() => perdalam([])}>
            <i className="bi bi-stars me-1"></i>Perdalam cabang dengan AI</button>
        </div>
      )}
    </div>
  );
}
