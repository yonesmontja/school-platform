"use client";
import { urlBerkas, ukuranBerkas } from "@/app/lib/tugas";

/**
 * Daftar lampiran/berkas kiriman tugas: foto sebagai gambar kecil (besar = pratinjau lebar), PDF sebagai tautan.
 * onHapus(n) opsional menampilkan tombol hapus.
 */
export default function BerkasTugas({ daftar = [], besar = false, onHapus, label = "Berkas" }) {
  if (!daftar.length) return null;
  return (
    <div className="d-flex flex-wrap gap-2" data-berkas-tugas>
      {daftar.map((b) => {
        const src = urlBerkas(b);
        const foto = (b.mime || "").startsWith("image/");
        return (
          <div key={`${b.n}-${b.nama}`} className="position-relative">
            {foto ? (
              <a href={src} target="_blank" rel="noopener noreferrer" title={b.nama}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`${label} ${b.n + 1}`} loading="lazy" className="border rounded"
                  style={besar ? { maxWidth: "100%", maxHeight: 420, objectFit: "contain" } : { width: 72, height: 72, objectFit: "cover" }} />
              </a>
            ) : (
              <a href={src} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-outline-secondary text-start">
                <i className="bi bi-file-earmark-pdf text-danger me-1" aria-hidden="true"></i>{b.nama}
                {b.ukuran ? <small className="text-muted ms-1">({ukuranBerkas(b.ukuran)})</small> : null}
              </a>
            )}
            {onHapus && (
              <button type="button" className="btn btn-sm btn-danger position-absolute top-0 end-0 p-0 px-1" style={{ fontSize: ".7rem" }}
                onClick={() => onHapus(b.n)} aria-label={`Hapus ${b.nama}`}><i className="bi bi-x"></i></button>
            )}
          </div>
        );
      })}
    </div>
  );
}
