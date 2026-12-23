#!/usr/bin/env bash
# Restores one backup into an EMPTY database and an EMPTY file folder, then checks every
# available file against its recorded size and digest. It never overwrites existing data.
set -euo pipefail
umask 077

: "${BACKUP_PASSPHRASE:?}"
archive=${1:?Usage: restore.sh /backups/olivetrack-<date>.tar.gpg}
files_dir=/data/files
started=$(date +%s)
sql() { psql -X -v ON_ERROR_STOP=1 -At "$@"; }

tables=$(sql -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')")
[ "$tables" -eq 0 ] || { echo "Refused: the database already has $tables tables." >&2; exit 1; }
[ -z "$(find "$files_dir" -mindepth 1 -print -quit)" ] || { echo "Refused: the file folder is not empty." >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GNUPGHOME="$work/gnupg"
mkdir -p "$GNUPGHOME" "$work/content"

echo "Backup made at $(date -u -r "$archive" +%FT%TZ), $(((started - $(stat -c %Y "$archive")) / 60)) minutes ago."
cp "$archive" "$work/encrypted"
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$work/encrypted" 3<<<"$BACKUP_PASSPHRASE" \
  | tar -C "$work/content" -xf -
(cd "$work/content" && sha256sum --check --quiet SHA256SUMS)

pg_restore --no-owner --no-privileges --single-transaction --exit-on-error \
  --dbname="$PGDATABASE" "$work/content/database.dump"
# Keeps the numeric owner from the backup, so the API user can still read and write its files.
tar -C "$files_dir" --numeric-owner -xpf "$work/content/files.tar"

checked=0
damaged=0
if [ "$(sql -c "SELECT to_regclass('public.stored_file') IS NOT NULL")" = t ]; then
  sql -F ' ' -c "SELECT storage_key, byte_size, coalesce(content_hash, '-') FROM stored_file
                 WHERE available_at IS NOT NULL" > "$work/expected"
  while read -r key size hash; do
    checked=$((checked + 1))
    file="$files_dir/$key"
    if [ ! -f "$file" ] || [ "$(stat -c %s "$file")" != "$size" ] ||
      { [ "$hash" != - ] && [ "$(sha256sum "$file" | cut -d' ' -f1)" != "$hash" ]; }; then
      damaged=$((damaged + 1))
      echo "DAMAGED OR MISSING: $key" >&2
    fi
  done < "$work/expected"
else
  echo "The stored_file table does not exist in this backup, so files were not compared with it."
fi

echo "Restored in $(($(date +%s) - started))s; $checked available files checked, $damaged with problems."
[ "$damaged" -eq 0 ]
