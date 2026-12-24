"use client";

import { ASET, STES, labelAset, labelStes, rapikanAset, rapikanStes } from "@/app/lib/stesAset";

/**
 * Pilihan penanda PBPM (STES × Aset) berupa tombol saklar. Dipakai di formulir Materi & cabang Peta Tema.
 * - stes, aset: daftar kode terpilih; onChange({stes, aset}).
 * - warisan: {stes, aset, sumber} penanda yang berlaku bila pilihan ini kosong (mis. dari cabang Peta Tema).
 * - ringkas: tampilan rapat (cabang spider web).
 */
export default function PenandaStesAset({ stes = [], aset = [], onChange, warisan = null, ringkas = false, disabled = false, id = "penanda" }) {
  const pilihS = rapikanStes(stes);
  const pilihA = rapikanAset(aset);
  const kosong = !pilihS.length && !pilihA.length;
  const adaWarisan = warisan && (warisan.stes?.length || warisan.aset?.length);
  const ganti = (jenis, kode) => {
    const lama = jenis === "stes" ? pilihS : pilihA;
    const baru = lama.includes(kode) ? lama.filter((k) => k !== kode) : [...lama, kode];
    onChange?.({ stes: jenis === "stes" ? rapikanStes(baru) : pilihS, aset: jenis === "aset" ? rapikanAset(baru) : pilihA });
  };
  const tombol = (jenis, x, aktif, dariWarisan) => (
    <button key={x.kode} type="button" disabled={disabled}
      className={`btn btn-sm rounded-pill ${ringkas ? "py-0 px-2" : ""} ${aktif ? "text-white" : dariWarisan ? "" : "btn-outline-secondary"}`}
      style={aktif ? { background: x.warna, borderColor: x.warna } : dariWarisan ? { color: x.warna, borderColor: x.warna, borderStyle: "dashed" } : undefined}
      title={`${x.label}: ${x.arti}${dariWarisan ? " (ikut tema)" : ""}`} aria-pressed={aktif}
      data-penanda={`${jenis}-${x.kode}`} onClick={() => ganti(jenis, x.kode)}>
      <i className={`bi ${x.ikon} me-1`}></i>{x.label}
    </button>
  );
  return (
    <div className={ringkas ? "small" : ""} data-penanda-stes-aset={id}>
      <div className="d-flex flex-wrap align-items-center gap-1 mb-1">
        <span className="text-muted small me-1" style={{ minWidth: ringkas ? 34 : 44 }}>STES</span>
        {STES.map((x) => tombol("stes", x, pilihS.includes(x.kode), kosong && warisan?.stes?.includes(x.kode)))}
      </div>
      <div className="d-flex flex-wrap align-items-center gap-1">
        <span className="text-muted small me-1" style={{ minWidth: ringkas ? 34 : 44 }}>Aset</span>
        {ASET.map((x) => tombol("aset", x, pilihA.includes(x.kode), kosong && warisan?.aset?.includes(x.kode)))}
      </div>
      {!ringkas && kosong && (
        <div className="form-text" data-penanda-warisan={adaWarisan ? "ada" : "tidak"}>
          {adaWarisan ? (
            <>
              <i className="bi bi-bezier2 text-primary me-1"></i>
              Belum ditandai sendiri: ikut cabang {warisan.sumber || "Peta Tema"} ({[...(warisan.stes || []).map(labelStes), ...(warisan.aset || []).map(labelAset)].join(", ")}).
              <button type="button" className="btn btn-link btn-sm p-0 ms-1 align-baseline" disabled={disabled}
                onClick={() => onChange?.({ stes: rapikanStes(warisan.stes), aset: rapikanAset(warisan.aset) })}>Tetapkan sama</button>
            </>
          ) : (
            <span className="text-warning-emphasis"><i className="bi bi-exclamation-circle me-1"></i>Belum ditandai. Pilih minimal satu STES dan satu aset agar materi ini terhitung di heatmap STES × Aset.</span>
          )}
        </div>
      )}
    </div>
  );
}
