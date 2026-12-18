#!/bin/sh
# Menyiapkan (atau menyegarkan) situs uji coba demo.saprapor.com dari data produksi terkini.
#
#   cd infra && sh demo/siapkan-demo.sh
#
# 1. Kunci aplikasi demo (infra/demo/demo.env, sekali saja; tidak di git).
# 2. Salin basis data produksi -> school_platform_demo_awal, lalu samarkan (php artisan demo:anonimkan).
# 3. Berkas awal penyimpanan demo (ikon, logo, gambar soal, video, dokumen rujukan; tanpa foto/berkas pribadi).
# 4. Basis data demo dibuat dari templat (akun belum aktif), wadah core-api-demo & web-demo dijalankan.
# Uji coba lalu diaktifkan dari situs asli: Dasbor -> Uji Coba -> Aktifkan (sandi akun tampil sekali).
set -e
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1

DB_ASLI=school_platform
DB_AWAL=school_platform_demo_awal
DB_DEMO=school_platform_demo
ENV_DEMO=demo/demo.env

echo "== 1. Kunci aplikasi demo"
if [ ! -s "$ENV_DEMO" ]; then
  KUNCI=$(docker exec school_core_api php -r 'echo "base64:".base64_encode(random_bytes(32));')
  printf '# Kunci aplikasi situs uji coba (berbeda dari situs asli: tautan bertanda tangan demo tidak berlaku di situs asli)\nAPP_KEY=%s\n' "$KUNCI" > "$ENV_DEMO"
  echo "   dibuat: $ENV_DEMO"
else
  echo "   sudah ada: $ENV_DEMO"
fi
KUNCI_DEMO=$(sed -n 's/^APP_KEY=//p' "$ENV_DEMO")

echo "== 2. Salin basis data produksi -> $DB_AWAL"
docker exec school_db psql -U school_admin -d postgres -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS $DB_DEMO WITH (FORCE);" \
  -c "DROP DATABASE IF EXISTS $DB_AWAL WITH (FORCE);" \
  -c "CREATE DATABASE $DB_AWAL;"
docker exec school_db sh -c "pg_dump -U school_admin --no-owner $DB_ASLI | psql -U school_admin -q -v ON_ERROR_STOP=1 $DB_AWAL > /dev/null"
ASLI=$(docker exec school_db psql -U school_admin -tA -d $DB_ASLI -c "select count(*) from trans_nilai")
AWAL=$(docker exec school_db psql -U school_admin -tA -d $DB_AWAL -c "select count(*) from trans_nilai")
echo "   trans_nilai: asli $ASLI, salinan $AWAL"
[ "$ASLI" = "$AWAL" ] || { echo "Salinan tidak lengkap, berhenti."; exit 1; }

echo "== 3. Samarkan identitas & hapus data pribadi"
docker exec -e DB_DATABASE=$DB_AWAL -e DEMO_APP_KEY="$KUNCI_DEMO" school_core_api php artisan demo:anonimkan --paksa

echo "== 4. Berkas awal penyimpanan demo"
docker exec school_core_api sh -c '
  set -e
  A=/demo-storage/.awal/app
  rm -rf /demo-storage/.awal && mkdir -p $A/public $A/private
  for d in ikon logo soal video video-aset; do
    [ -d storage/app/public/$d ] && cp -r storage/app/public/$d $A/public/ || true
  done
  [ -d storage/app/private/dokumen-rujukan ] && cp -r storage/app/private/dokumen-rujukan $A/private/ || true
  chmod -R a+rwX /demo-storage
  du -sh $A
'

echo "== 5. Basis data demo dari templat, jalankan wadah demo"
docker exec school_core_api php artisan demo:ulang muat-ulang > /dev/null
docker compose --profile demo up -d --force-recreate core-api-demo web-demo
# (public/storage di kode bersama menunjuk ke /var/www/html/storage/app/public = volume demo di wadah demo)
docker exec school_core_api_demo php artisan migrate --force
docker exec school_core_api php artisan demo:ulang status | head -8
echo "== Selesai. Aktifkan uji coba dari situs asli (Dasbor -> Uji Coba) agar sandi akun dibuat."
