#!/usr/bin/env bash
# Writes one encrypted archive with the database and the stored files, checks that it can be
# read back, and only then removes archives older than the retention period.
set -euo pipefail

# Bash reads a script while it runs. The function makes it load everything first, so updating
# the repository during a backup cannot break that backup.
main() {
  umask 077

  : "${BACKUP_PASSPHRASE:?}"
  backup_dir=/backups
  files_dir=/data/files
  retention_days=14

  started=$(date +%s)
  name="olivetrack-$(date -u -d "@$started" +%Y%m%dT%H%M%SZ).tar.gpg"
  # Global on purpose: the exit trap also needs them after main returns.
  work=$(mktemp -d)
  partial="$backup_dir/.$name.partial"
  trap 'rm -rf "$work" "$partial"' EXIT
  export GNUPGHOME="$work/gnupg"
  mkdir -p "$GNUPGHOME" "$work/content" "$work/check"

  # The database goes first. A record becomes available only after its object is stored, so every
  # file named in the dump already exists when the files are copied afterwards.
  pg_dump --format=custom --no-owner --no-privileges --file="$work/content/database.dump"

  # tar answers 1 when uploads change the folder while it reads. Stored objects never change, and
  # the restore checks each one against its digest, so only 2 or more is a failure.
  status=0
  tar -C "$files_dir" --exclude='*.part-*' -cf "$work/content/files.tar" . || status=$?
  [ "$status" -le 1 ] || { echo "Copying the stored files failed." >&2; exit 1; }

  (cd "$work/content" && sha256sum database.dump files.tar > SHA256SUMS)

  # No extra compression: the dump, PDF, JPEG and PNG files are already compressed.
  tar -C "$work/content" -cf - . \
    | gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 \
        --symmetric --cipher-algo AES256 --compress-algo none --output "$work/encrypted" 3<<<"$BACKUP_PASSPHRASE"

  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$work/encrypted" 3<<<"$BACKUP_PASSPHRASE" \
    | tar -C "$work/check" -xf -
  (cd "$work/check" && sha256sum --check --quiet SHA256SUMS)

  # Encrypting straight into the backup folder is very slow when it is a mounted or network folder.
  cp "$work/encrypted" "$partial"
  [ "$(sha256sum < "$partial")" = "$(sha256sum < "$work/encrypted")" ] || { echo "The copy differs." >&2; exit 1; }

  # The file time is the start of the backup, the moment that its data represents.
  touch -d "@$started" "$partial"
  mv "$partial" "$backup_dir/$name"

  # "-mtime +14" matches files of 15 full days or more, so at least 14 days are always kept.
  find "$backup_dir" -maxdepth 1 -name 'olivetrack-*.tar.gpg' -mtime "+$retention_days" -print -delete
  # Unfinished copies left by a power cut or a stopped container.
  find "$backup_dir" -maxdepth 1 -name '.olivetrack-*.partial' -mmin +1440 -print -delete

  echo "BACKUP OK $name $(stat -c %s "$backup_dir/$name") bytes in $(($(date +%s) - started))s"
}

main "$@"; exit
