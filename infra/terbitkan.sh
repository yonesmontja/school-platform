#!/bin/sh
# Terbitkan perubahan ke situs publik (web.saprapor.com) setelah dicek di jalur kerja (localhost:3001).
#
#   sh infra/terbitkan.sh           → tes backend + tes alur web, build web produksi, muat ulang API & scheduler
#   sh infra/terbitkan.sh --lengkap → seperti di atas, ditambah semua halaman di desktop & HP
#   sh infra/terbitkan.sh --cepat   → tanpa tes (mis. hanya ubah teks)
#   sh infra/terbitkan.sh --uji     → build & tes saja, situs publik tidak diubah
#
# Agar singkat, tes backend berjalan bersamaan dengan build web, lalu tes web dijalankan pada build
# produksi yang baru (wadah sementara di :3002, halamannya sudah terkompilasi) sebelum menggantikan situs.
set -eu
cd "$(dirname "$0")"

UJI=school_web_uji
LOG_BACKEND=$(mktemp)
bersihkan() { docker rm -f "$UJI" > /dev/null 2>&1 || true; rm -f "$LOG_BACKEND"; }
trap bersihkan EXIT

if [ "${1:-}" != "--cepat" ]; then
  echo "== Tes backend (berjalan di latar belakang)"
  (MSYS_NO_PATHCONV=1 docker exec school_core_api php artisan test > "$LOG_BACKEND" 2>&1; echo $? >> "$LOG_BACKEND") &
  PID_BACKEND=$!
fi

echo "== Build web produksi"
docker compose build -q web

if [ "${1:-}" != "--cepat" ]; then
  # Tes web (tests/web): build baru di :3002, semua /api dialihkan ke API tes berisi sekolah fiktif
  echo "== Tes web pada build baru"
  docker rm -f "$UJI" > /dev/null 2>&1 || true
  docker run -d --name "$UJI" -p 127.0.0.1:3002:3000 infra-web > /dev/null
  [ -d ../tests/web/node_modules ] || (cd ../tests/web && npm ci --no-audit --no-fund && npx playwright install chromium)
  if [ "${1:-}" = "--lengkap" ]; then
    (cd ../tests/web && WEB_URL=http://localhost:3002 npx playwright test --reporter=dot)
  else
    (cd ../tests/web && WEB_URL=http://localhost:3002 npx playwright test --reporter=dot --project=desktop tes/masuk.spec.js tes/alur.spec.js tes/offline.spec.js tes/banksoal.spec.js tes/perangkatajar.spec.js tes/pustaka.spec.js tes/studio.spec.js tes/pemakaian.spec.js tes/administrasi.spec.js tes/spmb.spec.js tes/keuangan.spec.js tes/surat.spec.js tes/inventaris.spec.js tes/stimulus.spec.js tes/android.spec.js tes/notebook-riset.spec.js tes/foto-siswa.spec.js tes/peringatan-dini.spec.js tes/hari-ini.spec.js tes/cari-global.spec.js tes/kartu.spec.js tes/pesan-ortu.spec.js tes/pindahlembar.spec.js tes/stnkmrincian.spec.js tes/aksesWa.spec.js tes/dokumenTeknis.spec.js tes/ttdElektronik.spec.js tes/bukuInduk.spec.js tes/mapelGabungan.spec.js tes/leger.spec.js tes/pengaturanRapor.spec.js tes/stnkmIktp.spec.js tes/materiPenilaian.spec.js tes/rekapPenilaian.spec.js tes/iktpKetuntasan.spec.js tes/kaldik.spec.js tes/tandaTanganDigital.spec.js tes/sakelarNisn.spec.js tes/kakiRapor.spec.js tes/riwayatCetak.spec.js tes/gladiSemester.spec.js tes/penilaianKarya.spec.js tes/ljk.spec.js tes/kartuKelas.spec.js tes/ekskul.spec.js tes/tugas.spec.js tes/supervisi.spec.js tes/pengumuman.spec.js tes/pengumumanKonfirmasi.spec.js tes/pengumumanPublik.spec.js tes/pengumumanBeranda.spec.js tes/kehadiranStaf.spec.js tes/izinStaf.spec.js tes/perpustakaan.spec.js tes/literasi.spec.js tes/karakter.spec.js tes/bimbingan.spec.js tes/uks.spec.js tes/uksLanjut.spec.js tes/mutasi.spec.js tes/mutasiMasuk.spec.js tes/petatema.spec.js tes/asisten.spec.js)
  fi

  echo "== Menunggu tes backend"
  wait "$PID_BACKEND" || true
  grep -E "Tests:|FAIL" "$LOG_BACKEND" | tail -3
  if [ "$(tail -1 "$LOG_BACKEND")" != "0" ]; then
    cat "$LOG_BACKEND"
    echo "== Tes backend gagal; situs publik tidak diubah."
    exit 1
  fi
fi

if [ "${1:-}" = "--uji" ]; then
  echo "== Semua tes lulus (situs publik tidak diubah)."
  exit 0
fi

echo "== Ganti situs publik dengan build baru"
docker compose up -d web

echo "== Muat ulang API & scheduler (perubahan .env/konfigurasi ikut terbaca)"
docker compose up -d --build core-api scheduler
docker compose restart core-api scheduler

echo "== Perbarui layanan render video (templat & suara)"
docker compose up -d --build --force-recreate video-render

# Situs uji coba (bila sudah disiapkan dengan demo/siapkan-demo.sh): templat & basis data demo ikut dimigrasi,
# wadahnya memakai build web & kode terbaru. Data penguji yang sedang berjalan tidak diubah selain migrasi.
if docker ps -a --format '{{.Names}}' | grep -qx school_core_api_demo; then
  echo "== Perbarui situs uji coba (demo.saprapor.com)"
  docker exec -e DB_DATABASE=school_platform_demo_awal school_core_api php artisan migrate --force
  docker compose --profile demo up -d --build --force-recreate core-api-demo web-demo
  docker exec school_core_api_demo php artisan migrate --force
fi

echo "== Selesai. Situs publik memakai versi terbaru."
