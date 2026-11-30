// Kirim permintaan yang menandatangani dokumen secara elektronik. Kolom pin selalu dikirim (kosong dulu): akun yang sudah
// membuat PIN tanda tangan dimintai PIN dan permintaan diulang dengan PIN itu; akun yang belum membuat PIN berjalan seperti
// biasa. Server memeriksa PIN sebelum mengubah data, jadi PIN salah tidak menerbitkan apa pun.
import Swal from "sweetalert2";
import { API_URL, authHeaders } from "@/app/lib/akses";

const MINTA_PIN = "Masukkan PIN tanda tangan Anda.";

async function kirim(method, path, body) {
  const res = await fetch(`${API_URL}${path}`, { method, headers: authHeaders(true), body: JSON.stringify(body) });
  if (res.status === 401) { window.location.href = "/login"; throw new Error("Sesi berakhir, silakan masuk lagi."); }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** Dialog PIN 6 angka. Mengembalikan PIN, atau null bila dibatalkan. */
export async function mintaPin({ judul = "PIN tanda tangan", keterangan = "", galat = "" } = {}) {
  const r = await Swal.fire({
    title: judul,
    html: `${keterangan ? `<p class="small mb-2">${keterangan}</p>` : ""}${galat ? `<div class="alert alert-danger small py-2 mb-2" data-pin-galat>${galat.replace(/</g, "&lt;")}</div>` : ""}`,
    input: "password",
    inputAttributes: { inputmode: "numeric", maxlength: 6, autocomplete: "off", "aria-label": "PIN tanda tangan 6 angka", "data-pin-masuk": "1" },
    inputPlaceholder: "PIN 6 angka",
    showCancelButton: true, confirmButtonText: "Tandatangani", cancelButtonText: "Batal",
    inputValidator: (v) => (/^\d{6}$/.test(v || "") ? undefined : "PIN berupa 6 angka."),
    footer: '<a href="/dashboard/tanda-tangan" target="_blank" rel="noreferrer" class="small">Lupa PIN atau belum membuat? Buka menu Tanda Tangan Digital</a>',
  });
  return r.isConfirmed ? r.value : null;
}

/**
 * Seperti minta(), tetapi meminta PIN tanda tangan bila server memerlukannya. Melempar Error bila gagal;
 * mengembalikan null bila pengguna membatalkan dialog PIN.
 */
export async function mintaDenganPin(method, path, body = {}, { judul, keterangan } = {}) {
  let pin = "";
  for (;;) {
    const r = await kirim(method, path, { ...body, pin });
    if (r.ok) return r.data;
    const galatPin = r.status === 422 ? r.data?.errors?.pin?.[0] : null;
    if (!galatPin) throw new Error((r.data?.errors && Object.values(r.data.errors)[0]?.[0]) || r.data?.message || `Gagal (status ${r.status}).`);
    // Terkunci atau goresan belum dibuat: tidak ada gunanya meminta PIN lagi
    if (/terkunci|dikunci|belum dibuat|tidak punya/i.test(galatPin) && !/^PIN salah\. Sisa/.test(galatPin)) throw new Error(galatPin);
    pin = await mintaPin({ judul, keterangan, galat: galatPin === MINTA_PIN ? "" : galatPin });
    if (pin === null) return null;
  }
}
