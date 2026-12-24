# Pembantu enkripsi backup, di-source oleh skrip lain di folder ini (". /backup/kunci.sh").
#
# Backup dienkripsi simetris dengan GPG (AES-256, integritas diperiksa saat dibuka) memakai kata sandi
# BACKUP_KUNCI dari infra/.env. Kata sandi dikirim lewat fd 3, jadi tidak tampak di daftar proses.
# Tanpa kata sandi itu backup tidak bisa dibuka: simpan salinannya di luar laptop.

GNUPGHOME=${GNUPGHOME:-/tmp/gnupg-backup}
export GNUPGHOME
mkdir -p "$GNUPGHOME" && chmod 700 "$GNUPGHOME"

ada_kunci() { [ -n "${BACKUP_KUNCI:-}" ]; }

_gpg() {
  gpg --batch --quiet --yes --no-tty --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<EOF
${BACKUP_KUNCI:-}
EOF
}

# stdin → berkas terenkripsi $1 (isi backup sudah terkompresi, jadi gpg tidak mengompres lagi)
enkripsi() {
  _gpg --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 \
    --compress-algo none -o "$1"
}

# berkas terenkripsi $1 → stdout; gagal bila kata sandi salah atau isinya berubah
dekripsi() { _gpg --decrypt "$1"; }

# Isi asli backup ke stdout; backup lama tanpa enkripsi tetap bisa dibaca
baca_backup() {
  case "$1" in
    *.gpg) ada_kunci || { echo "BACKUP_KUNCI kosong di infra/.env; $1 tidak bisa dibuka" >&2; return 1; }
           dekripsi "$1" ;;
    *) cat "$1" ;;
  esac
}
