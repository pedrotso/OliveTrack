#!/usr/bin/env bash
# Makes a backup when the newest one is 23 hours old. The hour of margin leaves room for retries
# inside the 24-hour recovery point objective (REL-04). It also catches up after downtime.
set -uo pipefail

while true; do
  if ! find /backups -maxdepth 1 -name 'olivetrack-*.tar.gpg' -mmin -1380 | grep -q .; then
    bash /scripts/backup.sh || echo "BACKUP FAILED at $(date -u +%FT%TZ); next attempt in 5 minutes" >&2
  fi
  sleep 300
done
