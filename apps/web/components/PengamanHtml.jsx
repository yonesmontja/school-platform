"use client";
// Dipasang sekali di root layout: semua Swal.fire di aplikasi otomatis membersihkan html/title/footer (lihat lib/htmlAman).
import Swal from "sweetalert2";
import { pasangSwalAman } from "@/app/lib/htmlAman";

pasangSwalAman(Swal);

export default function PengamanHtml() {
  return null;
}
