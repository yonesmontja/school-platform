#!/bin/sh
# Jadikan semua berkas yang ditulis aplikasi milik www-data (uid 33), pengguna yang menjalankan API, scheduler,
# dan perintah artisan. Perlu bila ada berkas yang dibuat sebagai root (mis. lewat "docker exec -u root"):
#
#   docker exec -u root school_core_api sh /usr/local/bin/perbaiki-izin.sh
set -eu
[ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root: docker exec -u root <wadah> sh /usr/local/bin/perbaiki-izin.sh"; exit 1; }
cd /var/www/html
for d in storage bootstrap/cache vendor /demo-storage .phpunit.result.cache; do
  [ -e "$d" ] || continue
  n=$(find "$d" ! -user www-data | wc -l)
  find "$d" ! -user www-data -exec chown -h www-data:www-data {} +
  echo "$d: $n berkas dirapikan"
done
