#!/bin/sh
# Buka satu backup terenkripsi ke stdout, misalnya untuk memulihkan file unggahan (jalankan dari Git Bash di infra/):
#
#   docker compose exec -T db-backup sh /backup/buka.sh /backups/harian/storage_2026-12-24_0101.tar.gz.gpg \
#     | tar -xzf - -C ../services/core-api/storage/app
#
# Hasil tidak ditulis ke folder backups/, karena folder itu disinkronkan ke Google Drive.
set -eu
. /backup/kunci.sh

file=${1:-}
[ -n "$file" ] && [ -f "$file" ] || { echo "Pakai: sh /backup/buka.sh /backups/<harian|bulanan>/<berkas>.gpg" >&2; exit 1; }
baca_backup "$file" || { echo "Gagal membuka $file: kata sandi salah atau berkas rusak" >&2; exit 1; }
