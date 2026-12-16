"use client";

const tgl = (d) => (d ? new Date(`${d}T00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "");
const LANGKAH = [["realita", "Realita", "bi-tree", "success"], ["imajinasi", "Imajinasi", "bi-lightbulb", "primary"], ["makna", "Makna", "bi-heart", "warning"], ["produk", "Produk anak", "bi-palette", "info"]];

/**
 * Tab portal "Tema PBPM" (UR-43): perjalanan tema kurikulum PBPM anak di semester ini — realita, imajinasi, makna,
 * produk tiap minggu — dan produk anak yang tertaut (karya dinilai & portofolio), tanpa angka atau peringkat.
 */
export default function TemaPbpmPortal({ tema }) {
  if (!tema?.length) {
    return (
      <div className="card shadow-sm border-0"><div className="card-body text-center text-muted py-5">
        <i className="bi bi-bezier2 fs-1 d-block mb-2"></i>Belum ada tema PBPM yang ditetapkan untuk kelas ini di semester ini.
      </div></div>
    );
  }
  return (
    <div className="d-flex flex-column gap-3" data-portal-pbpm>
      <div className="small text-muted">
        <i className="bi bi-info-circle me-1"></i><b>PBPM (Pengkajian Budaya Papua dan Modernisasi)</b> adalah kurikulum inti Sekolah Anak Papua: belajar
        berangkat dari realita anak, menjadi imajinasi dan makna, lalu produk anak yang dihargai tanpa peringkat.
      </div>
      {tema.map((t) => (
        <div key={t.id_peta} className="card shadow-sm border-0">
          <div className="card-header bg-white">
            {t.kategori && <div className="small text-success fw-semibold text-uppercase" style={{ letterSpacing: ".06em" }}>{t.kategori}</div>}
            <div className="fw-bold">{t.judul}</div>
            <div className="small text-muted">{t.jumlah_minggu} minggu{t.tanggal_mulai ? ` · mulai ${tgl(t.tanggal_mulai)}` : ""}{t.mapel?.length ? ` · ${t.mapel.join(", ")}` : ""}</div>
          </div>
          <div className="card-body">
            {t.minggu.map((m) => (
              <div key={m.ke} className="border rounded p-2 mb-2">
                <div className="fw-semibold small mb-1">Minggu {m.ke}{m.judul ? `: ${m.judul}` : ""}</div>
                <div className="row g-2">
                  {LANGKAH.map(([k, label, ikon, warna]) => (
                    <div key={k} className="col-12 col-md-6 col-xl-3">
                      <div className={`small text-${warna} fw-semibold`}><i className={`bi ${ikon} me-1`}></i>{label}</div>
                      <div className="small" style={{ whiteSpace: "pre-line" }}>{m[k] || <span className="text-muted">–</span>}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div className="fw-semibold small mt-3 mb-1"><i className="bi bi-palette me-1 text-info"></i>Produk anak</div>
            {t.produk.length === 0 ? <div className="small text-muted">Belum ada karya yang tercatat untuk tema ini.</div> : (
              <ul className="list-group list-group-flush small">
                {t.produk.map((p, i) => (
                  <li key={`${p.judul}-${i}`} className="list-group-item px-0">
                    <div className="fw-semibold">{p.judul}{p.unggulan && <span className="badge text-bg-warning ms-1 fw-normal">unggulan</span>}</div>
                    <div className="text-muted">{tgl(p.tanggal)}{p.minggu_ke ? ` · minggu ${p.minggu_ke}` : ""}</div>
                    {p.catatan && <div className="fst-italic">{p.catatan}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
