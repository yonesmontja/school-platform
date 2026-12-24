#!/bin/sh
# Enkripsi backup lama yang dibuat sebelum enkripsi aktif, lalu hapus versi tanpa enkripsinya.
#
#   docker compose exec db-backup sh /backup/enkripsi-lama.sh
#
# Setiap berkas dienkripsi, dibuka kembali dan dicocokkan sidik SHA-256-nya dengan aslinya; hanya bila cocok
# berkas asli dihapus. Waktu ubah berkas dipertahankan agar masa simpan harian/bulanan tetap benar.
set -eu
. /backup/kunci.sh
ada_kunci || { echo "BACKUP_KUNCI kosong di infra/.env"; exit 1; }

hasil=0; jumlah=0
for f in /backups/harian/* /backups/bulanan/* /salinan/*; do
  case "$f" in *.dump|*.tar.gz) ;; *) continue ;; esac
  [ -f "$f" ] || continue
  enkripsi "$f.gpg.tmp" < "$f"
  asli=$(sha256sum < "$f")
  buka=$(dekripsi "$f.gpg.tmp" | sha256sum)
  if [ "$asli" != "$buka" ]; then
    rm -f "$f.gpg.tmp"; echo "GAGAL (dibiarkan): $f"; hasil=1; continue
  fi
  touch -r "$f" "$f.gpg.tmp"
  mv "$f.gpg.tmp" "$f.gpg"
  rm -f "$f"
  jumlah=$((jumlah + 1))
  echo "OK: $f.gpg"
done
echo "$jumlah berkas dienkripsi."
exit "$hasil"
