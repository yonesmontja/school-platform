"use client";
import { useEffect, useState } from "react";

// Situs uji coba (demo.saprapor.com): status & hitung mundur dari /api/demo/status.
// Di situs asli API menjawab { demo: false } sehingga semua penanda uji coba tidak tampil.
let cache = null;
let janji = null;

function muatStatus(paksa = false) {
  if (!paksa && cache) return Promise.resolve(cache);
  if (!paksa && janji) return janji;
  janji = fetch("/api/demo/status", { headers: { Accept: "application/json" }, cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { data: { demo: false } }))
    .then((j) => { cache = { ...(j.data || { demo: false }), dimuat: Date.now() }; return cache; })
    .catch(() => ({ demo: false }))
    .finally(() => { janji = null; });
  return janji;
}

/** { demo, status, berakhir_pada, sisa_detik, ai_terpakai, ai_batas, ... } atau null selama dimuat. */
export function useSitusDemo({ segarkanTiap = 0 } = {}) {
  const [s, setS] = useState(cache);
  useEffect(() => {
    let hidup = true;
    muatStatus().then((x) => hidup && setS(x));
    if (!segarkanTiap) return () => { hidup = false; };
    const t = setInterval(() => muatStatus(true).then((x) => hidup && setS(x)), segarkanTiap);
    return () => { hidup = false; clearInterval(t); };
  }, [segarkanTiap]);
  return s;
}

/** "6 hari 23 jam", "5 jam 12 menit", "8 menit". */
export function sisaWaktu(detik) {
  if (detik == null) return "";
  const d = Math.max(0, Math.floor(detik));
  const hari = Math.floor(d / 86400);
  const jam = Math.floor((d % 86400) / 3600);
  const menit = Math.floor((d % 3600) / 60);
  if (hari > 0) return `${hari} hari ${jam} jam`;
  if (jam > 0) return `${jam} jam ${menit} menit`;
  return `${Math.max(menit, d > 0 ? 1 : 0)} menit`;
}

export const formatWaktu = (iso) => iso
  ? new Date(iso).toLocaleString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jayapura" }) + " WIT"
  : "";
