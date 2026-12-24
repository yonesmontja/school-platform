#!/bin/sh
# Backup otomatis database (pg_dump) dan file unggahan (tanda tangan, lampiran jadwal/jurnal).
#
#   sh /backup/backup.sh            → berjalan terus: tiap 10 menit cek apakah backup hari ini sudah ada
#   sh /backup/backup.sh sekarang   → buat satu backup saat ini juga
#
# Komputer sekolah belum tentu menyala tengah malam, jadi backup tidak menunggu jam tertentu:
# begitu lewat BACKUP_HOUR dan backup hari ini belum ada, backup langsung dibuat.
#
# Semua backup dienkripsi (lihat kunci.sh); tanpa BACKUP_KUNCI tidak ada backup yang dibuat.
set -eu
. /backup/kunci.sh

DIR=/backups
KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
KEEP_MONTHS=${BACKUP_KEEP_MONTHS:-12}
# Salinan di luar laptop (folder Google Drive/flashdisk, dipasang di /salinan bila BACKUP_SALINAN_DIR diisi)
SALINAN=/salinan
SALINAN_AKTIF=${BACKUP_SALINAN_AKTIF:-}
KEEP_SALINAN=${BACKUP_SALINAN_KEEP:-7}
JAM=${BACKUP_HOUR:-1}

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

backup_sekarang() {
  if ! ada_kunci; then
    log "GAGAL: BACKUP_KUNCI kosong di infra/.env; backup tidak dibuat tanpa enkripsi"; return 1
  fi
  stamp=$(date +%Y-%m-%d_%H%M)
  mkdir -p "$DIR/harian" "$DIR/bulanan"
  db="$DIR/harian/db_$stamp.dump.gpg"
  files="$DIR/harian/storage_$stamp.tar.gz.gpg"
  # sh tidak punya pipefail: kegagalan di sisi kiri pipa ditandai lewat berkas ini
  gagal=$(mktemp)

  # Tulis ke file sementara dulu agar backup setengah jadi tidak dianggap backup sah
  { pg_dump -Fc -Z 6 || echo pg_dump > "$gagal"; } | enkripsi "$db.tmp" || echo enkripsi >> "$gagal"
  if [ -s "$gagal" ]; then
    rm -f "$db.tmp" "$gagal"; log "GAGAL: backup database"; return 1
  fi
  # Pastikan arsip bisa dibuka (integritas penuh) dan dibaca pg_restore sebelum disimpan
  if ! dekripsi "$db.tmp" > /dev/null || ! dekripsi "$db.tmp" 2>/dev/null | pg_restore -l > /dev/null; then
    rm -f "$db.tmp" "$gagal"; log "GAGAL: arsip database rusak"; return 1
  fi
  mv "$db.tmp" "$db"

  { tar -cz -C /storage . || echo tar > "$gagal"; } | enkripsi "$files.tmp" || echo enkripsi >> "$gagal"
  [ -s "$gagal" ] || { dekripsi "$files.tmp" || echo dekripsi > "$gagal"; } | tar -tz > /dev/null || echo isi > "$gagal"
  if [ -s "$gagal" ]; then
    rm -f "$files.tmp" "$gagal"; log "GAGAL: arsip file unggahan"; return 1
  fi
  rm -f "$gagal"
  mv "$files.tmp" "$files"

  # Salinan pertama tiap bulan disimpan lebih lama
  bulan=$(date +%Y-%m)
  if ! ls "$DIR/bulanan/db_$bulan"-* > /dev/null 2>&1; then
    cp "$db" "$files" "$DIR/bulanan/"
    log "Salinan bulanan $bulan disimpan"
  fi

  find "$DIR/harian" -type f \( -name 'db_*' -o -name 'storage_*' \) -mtime +"$KEEP_DAYS" -delete
  find "$DIR/bulanan" -type f \( -name 'db_*' -o -name 'storage_*' \) -mtime +"$((KEEP_MONTHS * 31))" -delete

  log "Backup selesai: $(basename "$db") ($(du -h "$db" | cut -f1)), $(basename "$files") ($(du -h "$files" | cut -f1))"
  salin_ke_luar "$db" "$files" || log "PERINGATAN: salinan ke $SALINAN gagal; backup lokal tetap tersimpan"
}

# Salin backup terbaru ke folder kedua; simpan KEEP_SALINAN salinan terakhir
salin_ke_luar() {
  [ -n "$SALINAN_AKTIF" ] || return 0
  for f in "$@"; do
    cp "$f" "$SALINAN/$(basename "$f").tmp" && mv "$SALINAN/$(basename "$f").tmp" "$SALINAN/$(basename "$f")" || return 1
  done
  for pola in 'db_*.dump*' 'storage_*.tar.gz*'; do
    ls -1t "$SALINAN"/$pola 2>/dev/null | tail -n +"$((KEEP_SALINAN + 1))" | while read -r lama; do rm -f "$lama"; done
  done
  log "Salinan luar diperbarui ($SALINAN, simpan $KEEP_SALINAN terakhir)"
}

if [ "${1:-}" = "sekarang" ]; then
  backup_sekarang
  exit $?
fi

log "Layanan backup aktif: harian setelah jam $JAM, simpan $KEEP_DAYS hari + $KEEP_MONTHS bulan, folder $DIR"
ada_kunci && log "Enkripsi aktif (GPG AES-256)" || log "PERINGATAN: BACKUP_KUNCI kosong di infra/.env; backup tidak akan dibuat"
[ -n "$SALINAN_AKTIF" ] && log "Salinan luar aktif: $KEEP_SALINAN backup terakhir ikut disalin" || log "Salinan luar belum diatur (BACKUP_SALINAN_DIR di infra/.env)"
until pg_isready -q; do sleep 5; done
while true; do
  if [ "$(date +%-H)" -ge "$JAM" ] && ! ls "$DIR/harian/db_$(date +%Y-%m-%d)"_* > /dev/null 2>&1; then
    # Gagal hari ini dicoba lagi pada pengecekan berikutnya
    backup_sekarang || true
  fi
  sleep 600
done
