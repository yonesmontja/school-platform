#!/bin/sh
# Pulihkan database dari file backup. Data saat ini DITIMPA, jadi perlu konfirmasi "YA".
#
#   docker compose exec db-backup sh /backup/restore.sh /backups/harian/db_2026-11-02_0100.dump.gpg YA
#
# Sebelum menimpa, kondisi database saat ini dibackup dulu sebagai pengaman.
# Backup terenkripsi (.gpg) dibuka dengan BACKUP_KUNCI; backup lama tanpa enkripsi juga diterima.
set -eu
. /backup/kunci.sh

file=${1:-}
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "Pakai: sh /backup/restore.sh /backups/<harian|bulanan>/db_<tanggal>.dump.gpg YA"
  echo "Backup yang tersedia:"
  ls -1 /backups/harian/db_* /backups/bulanan/db_* 2>/dev/null || echo "  (belum ada)"
  exit 1
fi

# Isi yang sudah dibuka hanya ada di dalam wadah selama restore, lalu dihapus
tmp=$(mktemp /tmp/pulih.XXXXXX)
trap 'rm -f "$tmp"' EXIT
baca_backup "$file" > "$tmp" || { echo "Gagal membuka $file: kata sandi salah atau berkas rusak"; exit 1; }
pg_restore -l "$tmp" > /dev/null || { echo "File bukan arsip pg_dump yang valid: $file"; exit 1; }

if [ "${2:-}" != "YA" ]; then
  echo "Database '$PGDATABASE' akan DITIMPA dengan isi $file."
  echo "Jalankan ulang dengan argumen YA di akhir untuk melanjutkan."
  exit 1
fi

echo "Membuat backup pengaman kondisi saat ini..."
sh /backup/backup.sh sekarang

echo "Memulihkan $file ..."
# Satu transaksi: bila gagal di tengah jalan, database kembali seperti semula
pg_restore --clean --if-exists --no-owner --single-transaction -d "$PGDATABASE" "$tmp"
echo "Selesai. File unggahan dipulihkan terpisah dari storage_<tanggal>.tar.gz.gpg (lihat README)."
